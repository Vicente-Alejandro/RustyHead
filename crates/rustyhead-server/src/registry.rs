//! Thread-safe room registry managing active room actors, IP quotas, and public listings.

use crate::config::ServerConfig;
use crate::protocol::{PublicRoomSummary, RoomPhase, ServerMsg};
use crate::room::{spawn_room_actor, RoomCmd, RoomInit};
use rand::Rng;
use rustyhead_core::HouseRules;
use std::collections::HashMap;
use std::net::IpAddr;
use std::sync::{Arc, RwLock};
use tokio::sync::mpsc;
use tokio_util::sync::CancellationToken;

const CODE_ALPHABET: &[u8] = b"ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

/// Handle used by WebSocket tasks to send commands to a single room actor.
#[derive(Clone)]
pub struct RoomHandle {
    pub code: String,
    pub tx: mpsc::Sender<RoomCmd>,
}

struct RoomEntry {
    handle: RoomHandle,
    creator_ip: IpAddr,
}

#[derive(Default)]
struct RegistryInner {
    rooms: HashMap<String, RoomEntry>,
    ip_counts: HashMap<IpAddr, usize>,
    public_rooms: HashMap<String, PublicRoomSummary>,
}

/// Shared registry wrapping a short-lived synchronous `RwLock` (never held across `.await`).
#[derive(Clone)]
pub struct RoomRegistry {
    config: Arc<ServerConfig>,
    shutdown: CancellationToken,
    inner: Arc<RwLock<RegistryInner>>,
}

impl RoomRegistry {
    pub fn new(config: ServerConfig, shutdown: CancellationToken) -> Self {
        Self {
            config: Arc::new(config),
            shutdown,
            inner: Arc::new(RwLock::new(RegistryInner::default())),
        }
    }

    pub fn config(&self) -> &ServerConfig {
        &self.config
    }

    pub fn shutdown_token(&self) -> CancellationToken {
        self.shutdown.clone()
    }

    pub fn room_count(&self) -> usize {
        self.inner.read().expect("registry lock").rooms.len()
    }

    pub fn list_public_rooms(&self) -> Vec<PublicRoomSummary> {
        let guard = self.inner.read().expect("registry lock");
        let mut list: Vec<PublicRoomSummary> = guard.public_rooms.values().cloned().collect();
        list.sort_by(|a, b| a.code.cmp(&b.code));
        list
    }

    pub fn get_room(&self, code: &str) -> Option<RoomHandle> {
        let guard = self.inner.read().expect("registry lock");
        guard.rooms.get(code).map(|e| e.handle.clone())
    }

    /// Creates a new room actor, enforcing global and per-IP caps.
    #[allow(clippy::too_many_arguments)]
    pub fn create_room(
        &self,
        creator_ip: IpAddr,
        host_name: String,
        rules: HouseRules,
        seat_count: usize,
        fill_bots: bool,
        is_public: bool,
        host_tx: mpsc::Sender<ServerMsg>,
        conn_id: u64,
    ) -> Result<(RoomHandle, String), (String, String)> {
        if !(2..=6).contains(&seat_count) {
            return Err((
                "invalid_seat_count".to_string(),
                "Seat count must be between 2 and 6.".to_string(),
            ));
        }

        let seat_token = generate_seat_token();
        let (code, room_tx, room_rx) = {
            let mut guard = self.inner.write().expect("registry lock");
            if guard.rooms.len() >= self.config.max_rooms {
                return Err((
                    "server_full".to_string(),
                    "Server room capacity reached. Try again shortly.".to_string(),
                ));
            }
            let ip_count = guard.ip_counts.get(&creator_ip).copied().unwrap_or(0);
            if ip_count >= self.config.max_rooms_per_ip {
                return Err((
                    "ip_room_limit".to_string(),
                    "Too many active rooms created from this IP.".to_string(),
                ));
            }

            let mut candidate = generate_room_code();
            let mut attempts = 0;
            while guard.rooms.contains_key(&candidate) && attempts < 32 {
                candidate = generate_room_code();
                attempts += 1;
            }
            if guard.rooms.contains_key(&candidate) {
                return Err((
                    "code_exhausted".to_string(),
                    "Could not allocate unique room code.".to_string(),
                ));
            }

            let (tx, rx) = mpsc::channel(128);
            let handle = RoomHandle {
                code: candidate.clone(),
                tx: tx.clone(),
            };
            guard
                .rooms
                .insert(candidate.clone(), RoomEntry { handle, creator_ip });
            *guard.ip_counts.entry(creator_ip).or_insert(0) += 1;

            if is_public {
                guard.public_rooms.insert(
                    candidate.clone(),
                    PublicRoomSummary {
                        code: candidate.clone(),
                        host_name: host_name.clone(),
                        human_count: 1,
                        max_seats: seat_count,
                        rules: rules.clone(),
                        fill_bots,
                    },
                );
            }

            (candidate, tx, rx)
        };

        let init = RoomInit {
            code: code.clone(),
            host_name,
            host_token: seat_token.clone(),
            host_tx,
            host_conn_id: conn_id,
            rules,
            max_seats: seat_count,
            fill_bots,
            is_public,
        };

        spawn_room_actor(
            init,
            room_rx,
            self.clone(),
            self.config.clone(),
            self.shutdown.clone(),
        );

        Ok((RoomHandle { code, tx: room_tx }, seat_token))
    }

    /// Updates or removes a room's entry in the public lobby directory.
    pub fn update_public_listing(
        &self,
        code: &str,
        phase: RoomPhase,
        is_public: bool,
        summary: Option<PublicRoomSummary>,
    ) {
        let mut guard = self.inner.write().expect("registry lock");
        if is_public && phase == RoomPhase::Waiting {
            if let Some(s) = summary {
                if s.human_count < s.max_seats {
                    guard.public_rooms.insert(code.to_string(), s);
                    return;
                }
            }
        }
        guard.public_rooms.remove(code);
    }

    /// Removes a terminated room actor and decrements the creator IP counter.
    pub fn unregister_room(&self, code: &str) {
        let mut guard = self.inner.write().expect("registry lock");
        guard.public_rooms.remove(code);
        if let Some(removed) = guard.rooms.remove(code) {
            if let Some(count) = guard.ip_counts.get_mut(&removed.creator_ip) {
                *count = count.saturating_sub(1);
                if *count == 0 {
                    guard.ip_counts.remove(&removed.creator_ip);
                }
            }
        }
    }
}

/// Generates an unambiguous 6-character uppercase room code using CSPRNG.
pub fn generate_room_code() -> String {
    let mut rng = rand::rng();
    (0..6)
        .map(|_| {
            let idx = rng.random_range(0..CODE_ALPHABET.len());
            CODE_ALPHABET[idx] as char
        })
        .collect()
}

/// Generates a 256-bit CSPRNG hex reconnect token.
pub fn generate_seat_token() -> String {
    let mut bytes = [0u8; 32];
    rand::rng().fill(&mut bytes);
    let mut out = String::with_capacity(64);
    for b in bytes {
        out.push_str(&format!("{b:02x}"));
    }
    out
}

/// Generates a fresh 64-bit CSPRNG match seed.
pub fn generate_match_seed() -> u64 {
    let mut seed = 0u64;
    while seed == 0 {
        seed = rand::rng().random::<u64>();
    }
    seed
}

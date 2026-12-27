//! Single-actor room task owning authoritative `GameState`, presence, timers, and fog-of-war fanout.

use crate::config::ServerConfig;
use crate::protocol::{
    ClientGameAction, PublicRoomSummary, RoomPhase, RoomSeatView, RoomView, SeatPresence, ServerMsg,
};
use crate::registry::{generate_match_seed, generate_seat_token, RoomRegistry};
use rustyhead_core::{BotProfile, GamePhase, GameState, HouseRules, MatchConfig, SeatConfig};
use std::sync::Arc;
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use tokio::sync::{mpsc, oneshot};
use tokio::time::Instant;
use tokio_util::sync::CancellationToken;

/// Initial parameters passed when spawning a new room actor.
pub struct RoomInit {
    pub code: String,
    pub host_name: String,
    pub host_token: String,
    pub host_tx: mpsc::Sender<ServerMsg>,
    pub host_conn_id: u64,
    pub rules: HouseRules,
    pub max_seats: usize,
    pub fill_bots: bool,
    pub is_public: bool,
}

/// Result returned to the WebSocket task on successful Join or Reconnect.
#[derive(Debug, Clone)]
pub struct SeatBinding {
    pub room_code: String,
    pub seat_id: usize,
    pub seat_token: String,
}

/// Commands serialized into a single room actor mailbox (seat identity always resolved via `conn_id`).
pub enum RoomCmd {
    Join {
        nickname: String,
        tx: mpsc::Sender<ServerMsg>,
        conn_id: u64,
        reply: oneshot::Sender<Result<SeatBinding, (String, String)>>,
    },
    Reconnect {
        seat_token: String,
        tx: mpsc::Sender<ServerMsg>,
        conn_id: u64,
        reply: oneshot::Sender<Result<SeatBinding, (String, String)>>,
    },
    Configure {
        conn_id: u64,
        rules: HouseRules,
        seat_count: usize,
        fill_bots: bool,
        is_public: bool,
    },
    SetReady {
        conn_id: u64,
        ready: bool,
    },
    StartMatch {
        conn_id: u64,
    },
    GameAction {
        conn_id: u64,
        action: ClientGameAction,
        expected_seq: Option<u64>,
    },
    VoteRematch {
        conn_id: u64,
    },
    ReturnToRoom {
        conn_id: u64,
    },
    Leave {
        conn_id: u64,
    },
    Disconnect {
        conn_id: u64,
    },
}

struct SeatSlot {
    seat_id: usize,
    name: String,
    is_human: bool,
    bot_profile: Option<BotProfile>,
    seat_token: Option<String>,
    ready: bool,
    rematch_voted: bool,
    presence: SeatPresence,
    tx: Option<mpsc::Sender<ServerMsg>>,
    conn_id: Option<u64>,
    disconnect_grace_until: Option<Instant>,
}

struct RoomActor {
    code: String,
    phase: RoomPhase,
    host_seat_id: usize,
    max_seats: usize,
    fill_bots: bool,
    is_public: bool,
    rules: HouseRules,
    seats: Vec<SeatSlot>,
    game: Option<GameState>,
    rev: u64,
    bot_step_at: Option<Instant>,
    swap_deadline: Option<Instant>,
    turn_deadline: Option<Instant>,
    last_activity: Instant,
    empty_since: Option<Instant>,
    registry: RoomRegistry,
    config: Arc<ServerConfig>,
}

/// Spawns a dedicated Tokio task for one game room.
pub fn spawn_room_actor(
    init: RoomInit,
    rx: mpsc::Receiver<RoomCmd>,
    registry: RoomRegistry,
    config: Arc<ServerConfig>,
    shutdown: CancellationToken,
) {
    tokio::spawn(async move {
        let mut actor = RoomActor::new(init, registry, config);
        actor.run(rx, shutdown).await;
    });
}

impl RoomActor {
    fn new(init: RoomInit, registry: RoomRegistry, config: Arc<ServerConfig>) -> Self {
        let now = Instant::now();
        let host = SeatSlot {
            seat_id: 0,
            name: init.host_name,
            is_human: true,
            bot_profile: None,
            seat_token: Some(init.host_token.clone()),
            ready: true,
            rematch_voted: false,
            presence: SeatPresence::Connected,
            tx: Some(init.host_tx),
            conn_id: Some(init.host_conn_id),
            disconnect_grace_until: None,
        };

        let mut actor = Self {
            code: init.code,
            phase: RoomPhase::Waiting,
            host_seat_id: 0,
            max_seats: init.max_seats.clamp(2, 6),
            fill_bots: init.fill_bots,
            is_public: init.is_public,
            rules: init.rules,
            seats: vec![host],
            game: None,
            rev: 1,
            bot_step_at: None,
            swap_deadline: None,
            turn_deadline: None,
            last_activity: now,
            empty_since: None,
            registry,
            config,
        };

        actor.send_room_state_to(0, Some(init.host_token));
        actor.sync_public_listing();
        actor
    }

    async fn run(&mut self, mut rx: mpsc::Receiver<RoomCmd>, shutdown: CancellationToken) {
        loop {
            let next_wake = self.earliest_deadline();
            let sleep = tokio::time::sleep_until(next_wake);
            tokio::pin!(sleep);

            tokio::select! {
                _ = shutdown.cancelled() => {
                    self.broadcast_error("server_shutdown", "Server is shutting down for maintenance.");
                    break;
                }
                maybe_cmd = rx.recv() => {
                    match maybe_cmd {
                        Some(cmd) => {
                            if !self.handle_cmd(cmd) {
                                break;
                            }
                        }
                        None => break,
                    }
                }
                () = &mut sleep => {
                    if !self.handle_timers() {
                        break;
                    }
                }
            }
        }

        self.registry.unregister_room(&self.code);
    }

    fn earliest_deadline(&self) -> Instant {
        let mut soonest = self.last_activity + self.config.idle_room_ttl;
        if let Some(empty_at) = self.empty_since {
            soonest = soonest.min(empty_at + self.config.empty_room_ttl);
        }
        if let Some(bot_at) = self.bot_step_at {
            soonest = soonest.min(bot_at);
        }
        if let Some(swap_at) = self.swap_deadline {
            soonest = soonest.min(swap_at);
        }
        if let Some(turn_at) = self.turn_deadline {
            soonest = soonest.min(turn_at);
        }
        for s in &self.seats {
            if let Some(grace_at) = s.disconnect_grace_until {
                soonest = soonest.min(grace_at);
            }
        }
        soonest
    }

    fn handle_timers(&mut self) -> bool {
        let now = Instant::now();

        // 1. Idle / Empty eviction
        if let Some(empty_at) = self.empty_since {
            if now >= empty_at + self.config.empty_room_ttl {
                return false;
            }
        }
        if now >= self.last_activity + self.config.idle_room_ttl {
            self.broadcast_error("room_expired", "Room closed due to inactivity.");
            return false;
        }

        // 2. Disconnected human grace expiry -> temporary bot takeover
        let mut presence_changed = false;
        for seat in &mut self.seats {
            if seat.presence == SeatPresence::Reconnecting {
                if let Some(until) = seat.disconnect_grace_until {
                    if now >= until {
                        seat.disconnect_grace_until = None;
                        seat.presence = SeatPresence::BotTakeover;
                        presence_changed = true;
                    }
                }
            }
        }
        if presence_changed {
            self.rev += 1;
            self.refresh_match_timers();
            self.broadcast_state_or_snapshot();
        }

        // 3. SwapSetup timeout -> auto-lock unready seats
        if let Some(swap_at) = self.swap_deadline {
            if now >= swap_at {
                self.swap_deadline = None;
                if let Some(game) = &mut self.game {
                    if game.phase == GamePhase::SwapSetup && game.confirm_all_unready().is_ok() {
                        self.last_activity = now;
                        self.rev += 1;
                        self.refresh_match_timers();
                        self.broadcast_game_snapshots();
                    }
                }
            }
        }

        // 4. Bot step (bot seat OR BotTakeover disconnected human)
        if let Some(bot_at) = self.bot_step_at {
            if now >= bot_at {
                self.bot_step_at = None;
                if let Some(game) = &mut self.game {
                    if game.phase == GamePhase::Playing {
                        let pid = game.current_player_id;
                        let is_bot_controlled = self.seats.get(pid).is_some_and(|s| {
                            !s.is_human || s.presence == SeatPresence::BotTakeover
                        });
                        if is_bot_controlled && game.step_bot_for(pid).is_ok() {
                            self.last_activity = now;
                            self.rev += 1;
                            self.after_game_transition();
                        }
                    }
                }
            }
        }

        // 5. Connected human turn timeout -> fallback AI play so AFK never freezes table
        if let Some(turn_at) = self.turn_deadline {
            if now >= turn_at {
                self.turn_deadline = None;
                if let Some(game) = &mut self.game {
                    if game.phase == GamePhase::Playing {
                        let pid = game.current_player_id;
                        if game.step_bot_for(pid).is_ok() {
                            self.last_activity = now;
                            self.rev += 1;
                            self.after_game_transition();
                        }
                    }
                }
            }
        }

        true
    }

    fn seat_id_for_conn(&self, conn_id: u64) -> Option<usize> {
        self.seats
            .iter()
            .position(|s| s.is_human && s.conn_id == Some(conn_id))
    }

    fn handle_cmd(&mut self, cmd: RoomCmd) -> bool {
        self.last_activity = Instant::now();
        match cmd {
            RoomCmd::Join {
                nickname,
                tx,
                conn_id,
                reply,
            } => {
                if self.phase != RoomPhase::Waiting {
                    let _ = reply.send(Err((
                        "match_in_progress".to_string(),
                        "This table is already in progress.".to_string(),
                    )));
                    return true;
                }
                let human_count = self.seats.iter().filter(|s| s.is_human).count();
                if human_count >= self.max_seats {
                    let _ = reply.send(Err((
                        "room_full".to_string(),
                        "This table is full.".to_string(),
                    )));
                    return true;
                }

                let seat_id = self.seats.len();
                let token = generate_seat_token();
                self.seats.push(SeatSlot {
                    seat_id,
                    name: nickname,
                    is_human: true,
                    bot_profile: None,
                    seat_token: Some(token.clone()),
                    ready: false,
                    rematch_voted: false,
                    presence: SeatPresence::Connected,
                    tx: Some(tx),
                    conn_id: Some(conn_id),
                    disconnect_grace_until: None,
                });
                self.empty_since = None;
                self.rev += 1;
                let _ = reply.send(Ok(SeatBinding {
                    room_code: self.code.clone(),
                    seat_id,
                    seat_token: token.clone(),
                }));
                self.send_room_state_to(seat_id, Some(token));
                self.broadcast_room_state_except(Some(seat_id));
                self.sync_public_listing();
            }

            RoomCmd::Reconnect {
                seat_token,
                tx,
                conn_id,
                reply,
            } => {
                let matched_idx = self.seats.iter().position(|s| {
                    s.is_human
                        && s.seat_token
                            .as_deref()
                            .is_some_and(|tok| constant_time_eq(tok, &seat_token))
                });
                let Some(seat_id) = matched_idx else {
                    let _ = reply.send(Err((
                        "invalid_token".to_string(),
                        "Reconnect token expired or invalid.".to_string(),
                    )));
                    return true;
                };

                {
                    let seat = &mut self.seats[seat_id];
                    seat.tx = Some(tx);
                    seat.conn_id = Some(conn_id);
                    seat.presence = SeatPresence::Connected;
                    seat.disconnect_grace_until = None;
                }
                self.empty_since = None;
                self.rev += 1;

                let _ = reply.send(Ok(SeatBinding {
                    room_code: self.code.clone(),
                    seat_id,
                    seat_token: seat_token.clone(),
                }));

                self.send_room_state_to(seat_id, Some(seat_token));
                self.refresh_match_timers();
                if self.game.is_some() {
                    self.broadcast_game_snapshots();
                } else {
                    self.broadcast_room_state_except(Some(seat_id));
                }
            }

            RoomCmd::Configure {
                conn_id,
                rules,
                seat_count,
                fill_bots,
                is_public,
            } => {
                let Some(seat_id) = self.seat_id_for_conn(conn_id) else {
                    return true;
                };
                if seat_id != self.host_seat_id {
                    self.send_error_to(
                        seat_id,
                        "not_host",
                        "Only the table host can change settings.",
                    );
                    return true;
                }
                if self.phase != RoomPhase::Waiting {
                    self.send_error_to(
                        seat_id,
                        "wrong_phase",
                        "Settings can only be edited in the waiting room.",
                    );
                    return true;
                }
                let human_count = self.seats.iter().filter(|s| s.is_human).count();
                let clamped = seat_count.clamp(human_count.max(2), 6);
                self.rules = rules;
                self.max_seats = clamped;
                self.fill_bots = fill_bots;
                self.is_public = is_public;
                self.rev += 1;
                self.broadcast_room_state_except(None);
                self.sync_public_listing();
            }

            RoomCmd::SetReady { conn_id, ready } => {
                if self.phase != RoomPhase::Waiting {
                    return true;
                }
                let Some(seat_id) = self.seat_id_for_conn(conn_id) else {
                    return true;
                };
                if let Some(seat) = self.seats.get_mut(seat_id) {
                    if seat.is_human {
                        seat.ready = if seat_id == self.host_seat_id {
                            true
                        } else {
                            ready
                        };
                        self.rev += 1;
                        self.broadcast_room_state_except(None);
                    }
                }
            }

            RoomCmd::StartMatch { conn_id } => {
                let Some(seat_id) = self.seat_id_for_conn(conn_id) else {
                    return true;
                };
                if seat_id != self.host_seat_id {
                    self.send_error_to(seat_id, "not_host", "Only the host can start the match.");
                    return true;
                }
                if self.phase != RoomPhase::Waiting {
                    self.send_error_to(seat_id, "wrong_phase", "Match has already started.");
                    return true;
                }
                self.start_new_match(seat_id);
            }

            RoomCmd::GameAction {
                conn_id,
                action,
                expected_seq,
            } => {
                let Some(seat_id) = self.seat_id_for_conn(conn_id) else {
                    return true;
                };
                if self.phase != RoomPhase::Playing {
                    self.send_error_to(seat_id, "wrong_phase", "Match is not active.");
                    return true;
                }
                if let Some(exp) = expected_seq {
                    if exp != self.rev {
                        self.send_error_to(
                            seat_id,
                            "stale_action",
                            "Table state changed before your action arrived.",
                        );
                        return true;
                    }
                }

                let bound_action = action.bind_seat(seat_id);
                let result = if let Some(game) = &mut self.game {
                    game.apply_action(bound_action)
                } else {
                    return true;
                };

                match result {
                    Ok(_) => {
                        self.rev += 1;
                        self.after_game_transition();
                    }
                    Err(err) => {
                        self.send_error_to(seat_id, "invalid_action", &err.to_string());
                    }
                }
            }

            RoomCmd::VoteRematch { conn_id } => {
                let Some(seat_id) = self.seat_id_for_conn(conn_id) else {
                    return true;
                };
                if self.phase != RoomPhase::Finished {
                    return true;
                }
                if let Some(seat) = self.seats.get_mut(seat_id) {
                    if seat.is_human {
                        seat.rematch_voted = true;
                    }
                }
                let needed = self.connected_human_count().max(1);
                let voted = self
                    .seats
                    .iter()
                    .filter(|s| {
                        s.is_human && s.presence == SeatPresence::Connected && s.rematch_voted
                    })
                    .count();
                self.rev += 1;

                if voted >= needed {
                    self.start_rematch();
                } else {
                    self.broadcast_game_snapshots();
                }
            }

            RoomCmd::ReturnToRoom { conn_id } => {
                let Some(seat_id) = self.seat_id_for_conn(conn_id) else {
                    return true;
                };
                if seat_id != self.host_seat_id {
                    self.send_error_to(
                        seat_id,
                        "not_host",
                        "Only the host can return the table to waiting.",
                    );
                    return true;
                }
                if self.phase != RoomPhase::Finished {
                    return true;
                }
                self.return_to_waiting_room();
            }

            RoomCmd::Leave { conn_id } => {
                let Some(seat_id) = self.seat_id_for_conn(conn_id) else {
                    return true;
                };
                return self.handle_leave_or_disconnect(seat_id, conn_id, true);
            }

            RoomCmd::Disconnect { conn_id } => {
                let Some(seat_id) = self.seat_id_for_conn(conn_id) else {
                    return true;
                };
                return self.handle_leave_or_disconnect(seat_id, conn_id, false);
            }
        }
        true
    }

    fn start_new_match(&mut self, requester_seat_id: usize) {
        // Ensure all connected non-host humans are ready
        let unready = self.seats.iter().any(|s| {
            s.is_human
                && s.seat_id != self.host_seat_id
                && s.presence == SeatPresence::Connected
                && !s.ready
        });
        if unready {
            self.send_error_to(
                requester_seat_id,
                "players_not_ready",
                "All seated players must mark Ready before dealing.",
            );
            return;
        }

        // Drop any previously added bots from an earlier round before building fresh seat roster
        self.seats.retain(|s| s.is_human);
        for (idx, seat) in self.seats.iter_mut().enumerate() {
            seat.seat_id = idx;
            seat.rematch_voted = false;
        }
        self.ensure_valid_host();

        let human_count = self.seats.len();
        if self.fill_bots {
            let mut bot_idx = 0usize;
            while self.seats.len() < self.max_seats {
                let profile = BotProfile::ROSTER[bot_idx % BotProfile::ROSTER.len()];
                bot_idx += 1;
                let id = self.seats.len();
                self.seats.push(SeatSlot {
                    seat_id: id,
                    name: profile.default_name().to_string(),
                    is_human: false,
                    bot_profile: Some(profile),
                    seat_token: None,
                    ready: true,
                    rematch_voted: false,
                    presence: SeatPresence::Bot,
                    tx: None,
                    conn_id: None,
                    disconnect_grace_until: None,
                });
            }
        } else if human_count < 2 {
            self.send_error_to(
                requester_seat_id,
                "need_more_players",
                "At least 2 players (or Fill with Bots enabled) are required to deal.",
            );
            return;
        }

        self.deal_fresh_game();
    }

    fn start_rematch(&mut self) {
        for seat in &mut self.seats {
            seat.rematch_voted = false;
        }
        self.deal_fresh_game();
    }

    fn deal_fresh_game(&mut self) {
        let seat_configs: Vec<SeatConfig> = self
            .seats
            .iter()
            .map(|s| SeatConfig {
                name: s.name.clone(),
                is_human: s.is_human,
                bot_profile: s.bot_profile,
            })
            .collect();

        let cfg = MatchConfig {
            seed: generate_match_seed(),
            rules: self.rules.clone(),
            seats: seat_configs,
        };

        match GameState::new(cfg) {
            Ok(state) => {
                self.game = Some(state);
                self.phase = RoomPhase::Playing;
                self.rev += 1;
                self.refresh_match_timers();
                self.sync_public_listing();
                // Send RoomState first so clients update seat mapping cleanly, then personalized snapshots
                self.broadcast_room_state_except(None);
                self.broadcast_game_snapshots();
            }
            Err(err) => {
                self.broadcast_error("deal_failed", &err.to_string());
            }
        }
    }

    fn return_to_waiting_room(&mut self) {
        self.game = None;
        self.phase = RoomPhase::Waiting;
        self.bot_step_at = None;
        self.swap_deadline = None;
        self.turn_deadline = None;

        // Keep connected/reconnecting humans, remove bots
        self.seats
            .retain(|s| s.is_human && s.presence == SeatPresence::Connected);
        for (idx, seat) in self.seats.iter_mut().enumerate() {
            seat.seat_id = idx;
            seat.rematch_voted = false;
            seat.ready = idx == 0;
        }
        self.host_seat_id = 0;
        self.rev += 1;
        self.broadcast_room_state_except(None);
        self.sync_public_listing();
    }

    fn handle_leave_or_disconnect(
        &mut self,
        seat_id: usize,
        conn_id: u64,
        explicit_leave: bool,
    ) -> bool {
        let Some(seat) = self.seats.get_mut(seat_id) else {
            return true;
        };
        // Ignore stale disconnect events from an older replaced socket!
        if seat.conn_id != Some(conn_id) {
            return true;
        }
        seat.tx = None;
        seat.conn_id = None;

        if self.phase == RoomPhase::Waiting {
            // In waiting room, remove the leaving/disconnected human cleanly and compact seat IDs.
            self.seats.remove(seat_id);
            for (idx, s) in self.seats.iter_mut().enumerate() {
                s.seat_id = idx;
            }
            if self.seats.is_empty() {
                return false;
            }
            self.ensure_valid_host();
            self.rev += 1;
            self.broadcast_room_state_except(None);
            self.sync_public_listing();
            return true;
        }

        // During Playing or Finished: preserve seat for reconnect or immediately hand over on explicit leave
        if explicit_leave {
            seat.presence = SeatPresence::BotTakeover;
            seat.disconnect_grace_until = None;
        } else {
            seat.presence = SeatPresence::Reconnecting;
            seat.disconnect_grace_until = Some(Instant::now() + self.config.disconnect_grace);
        }

        self.ensure_valid_host();
        if self.connected_human_count() == 0 {
            self.empty_since = Some(Instant::now());
        }
        self.rev += 1;
        self.refresh_match_timers();
        self.broadcast_state_or_snapshot();
        true
    }

    fn ensure_valid_host(&mut self) {
        let host_ok = self
            .seats
            .get(self.host_seat_id)
            .is_some_and(|s| s.is_human && s.presence == SeatPresence::Connected);
        if host_ok {
            if let Some(h) = self.seats.get_mut(self.host_seat_id) {
                h.ready = true;
            }
            return;
        }
        if let Some(next_host) = self
            .seats
            .iter()
            .position(|s| s.is_human && s.presence == SeatPresence::Connected)
        {
            self.host_seat_id = next_host;
            self.seats[next_host].ready = true;
        }
    }

    fn after_game_transition(&mut self) {
        if let Some(game) = &self.game {
            if game.phase == GamePhase::Finished {
                self.phase = RoomPhase::Finished;
                self.bot_step_at = None;
                self.swap_deadline = None;
                self.turn_deadline = None;
            }
        }
        self.refresh_match_timers();
        self.broadcast_game_snapshots();
    }

    fn refresh_match_timers(&mut self) {
        let now = Instant::now();
        let Some(game) = &self.game else {
            self.bot_step_at = None;
            self.swap_deadline = None;
            self.turn_deadline = None;
            return;
        };

        match game.phase {
            GamePhase::SwapSetup => {
                self.bot_step_at = None;
                self.turn_deadline = None;
                if self.swap_deadline.is_none() {
                    self.swap_deadline = Some(now + self.config.swap_timeout);
                }
            }
            GamePhase::Playing => {
                self.swap_deadline = None;
                let pid = game.current_player_id;
                let seat_presence = self.seats.get(pid).map(|s| s.presence);
                let is_bot_driven = matches!(
                    seat_presence,
                    Some(SeatPresence::Bot | SeatPresence::BotTakeover)
                );
                if is_bot_driven {
                    self.turn_deadline = None;
                    let delay = if game.rules.strict_mode {
                        self.config.bot_step_strict
                    } else {
                        self.config.bot_step_normal
                    };
                    self.bot_step_at = Some(now + delay);
                } else {
                    self.bot_step_at = None;
                    self.turn_deadline = Some(now + self.config.turn_timeout);
                }
            }
            GamePhase::Finished => {
                self.bot_step_at = None;
                self.swap_deadline = None;
                self.turn_deadline = None;
            }
        }
    }

    fn connected_human_count(&self) -> usize {
        self.seats
            .iter()
            .filter(|s| s.is_human && s.presence == SeatPresence::Connected)
            .count()
    }

    fn build_room_view(&self) -> RoomView {
        let mut seats_view: Vec<RoomSeatView> = self
            .seats
            .iter()
            .map(|s| RoomSeatView {
                seat_id: s.seat_id,
                name: s.name.clone(),
                is_human: s.is_human,
                is_host: s.seat_id == self.host_seat_id,
                ready: s.ready,
                presence: s.presence,
                bot_profile: s.bot_profile,
                rematch_voted: s.rematch_voted,
            })
            .collect();

        if self.phase == RoomPhase::Waiting {
            let mut bot_preview_idx = 0usize;
            while seats_view.len() < self.max_seats {
                let id = seats_view.len();
                if self.fill_bots {
                    let profile = BotProfile::ROSTER[bot_preview_idx % BotProfile::ROSTER.len()];
                    bot_preview_idx += 1;
                    seats_view.push(RoomSeatView {
                        seat_id: id,
                        name: profile.default_name().to_string(),
                        is_human: false,
                        is_host: false,
                        ready: true,
                        presence: SeatPresence::Bot,
                        bot_profile: Some(profile),
                        rematch_voted: false,
                    });
                } else {
                    seats_view.push(RoomSeatView {
                        seat_id: id,
                        name: String::new(),
                        is_human: false,
                        is_host: false,
                        ready: false,
                        presence: SeatPresence::Open,
                        bot_profile: None,
                        rematch_voted: false,
                    });
                }
            }
        }

        let rematch_needed = self.connected_human_count().max(1);
        let rematch_votes = self
            .seats
            .iter()
            .filter(|s| s.is_human && s.presence == SeatPresence::Connected && s.rematch_voted)
            .count();

        RoomView {
            code: self.code.clone(),
            phase: self.phase,
            host_seat_id: self.host_seat_id,
            max_seats: self.max_seats,
            fill_bots: self.fill_bots,
            is_public: self.is_public,
            rules: self.rules.clone(),
            seats: seats_view,
            rev: self.rev,
            rematch_votes,
            rematch_needed,
        }
    }

    fn current_deadline_epoch_ms(&self) -> Option<u64> {
        let target = self.turn_deadline.or(self.swap_deadline)?;
        let rem = target.saturating_duration_since(Instant::now());
        let epoch_now = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap_or(Duration::ZERO);
        Some((epoch_now + rem).as_millis() as u64)
    }

    fn send_to_seat(&mut self, seat_id: usize, msg: ServerMsg) {
        let Some(seat) = self.seats.get_mut(seat_id) else {
            return;
        };
        let Some(tx) = &seat.tx else {
            return;
        };
        if tx.try_send(msg).is_err() {
            // Evict unresponsive/slow socket without ever blocking the room actor.
            seat.tx = None;
            seat.conn_id = None;
            if self.phase != RoomPhase::Waiting {
                seat.presence = SeatPresence::Reconnecting;
                seat.disconnect_grace_until = Some(Instant::now() + self.config.disconnect_grace);
            }
        }
    }

    fn send_room_state_to(&mut self, seat_id: usize, seat_token: Option<String>) {
        let room = self.build_room_view();
        self.send_to_seat(
            seat_id,
            ServerMsg::RoomState {
                room,
                you_seat_id: seat_id,
                seat_token,
            },
        );
    }

    fn broadcast_room_state_except(&mut self, skip_seat: Option<usize>) {
        let room = self.build_room_view();
        let ids: Vec<usize> = self
            .seats
            .iter()
            .filter(|s| s.is_human && s.tx.is_some() && Some(s.seat_id) != skip_seat)
            .map(|s| s.seat_id)
            .collect();
        for sid in ids {
            self.send_to_seat(
                sid,
                ServerMsg::RoomState {
                    room: room.clone(),
                    you_seat_id: sid,
                    seat_token: None,
                },
            );
        }
    }

    fn broadcast_game_snapshots(&mut self) {
        let Some(game) = self.game.clone() else {
            return;
        };
        let room = self.build_room_view();
        let deadline_ms = self.current_deadline_epoch_ms();
        let ids: Vec<usize> = self
            .seats
            .iter()
            .filter(|s| s.is_human && s.tx.is_some())
            .map(|s| s.seat_id)
            .collect();

        for sid in ids {
            let personalized = game.snapshot_for(Some(sid), true, true);
            self.send_to_seat(
                sid,
                ServerMsg::GameSnapshot {
                    rev: self.rev,
                    snapshot: Box::new(personalized),
                    room: room.clone(),
                    turn_deadline_ms: deadline_ms,
                },
            );
        }
    }

    fn broadcast_state_or_snapshot(&mut self) {
        if self.game.is_some() {
            self.broadcast_game_snapshots();
        } else {
            self.broadcast_room_state_except(None);
        }
    }

    fn send_error_to(&mut self, seat_id: usize, code: &str, message: &str) {
        self.send_to_seat(
            seat_id,
            ServerMsg::Error {
                code: code.to_string(),
                message: message.to_string(),
            },
        );
    }

    fn broadcast_error(&mut self, code: &str, message: &str) {
        let ids: Vec<usize> = self
            .seats
            .iter()
            .filter(|s| s.is_human && s.tx.is_some())
            .map(|s| s.seat_id)
            .collect();
        for sid in ids {
            self.send_error_to(sid, code, message);
        }
    }

    fn sync_public_listing(&self) {
        let human_count = self.seats.iter().filter(|s| s.is_human).count();
        let host_name = self
            .seats
            .get(self.host_seat_id)
            .map(|s| s.name.clone())
            .unwrap_or_else(|| "Host".to_string());
        let summary = PublicRoomSummary {
            code: self.code.clone(),
            host_name,
            human_count,
            max_seats: self.max_seats,
            rules: self.rules.clone(),
            fill_bots: self.fill_bots,
        };
        self.registry
            .update_public_listing(&self.code, self.phase, self.is_public, Some(summary));
    }
}

/// Constant-time string comparison for reconnect token verification.
fn constant_time_eq(a: &str, b: &str) -> bool {
    let ab = a.as_bytes();
    let bb = b.as_bytes();
    if ab.len() != bb.len() {
        return false;
    }
    let mut diff = 0u8;
    for (&x, &y) in ab.iter().zip(bb.iter()) {
        diff |= x ^ y;
    }
    diff == 0
}

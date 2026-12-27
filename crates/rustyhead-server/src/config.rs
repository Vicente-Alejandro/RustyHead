//! Runtime configuration and resource limits for `rustyhead-server`.

use std::time::Duration;

/// Tunable limits and timings for the authoritative multiplayer server.
#[derive(Debug, Clone)]
pub struct ServerConfig {
    /// Allowed browser `Origin` headers for WebSocket upgrades & CORS.
    /// Empty vector permits localhost/dev origins freely.
    pub allowed_origins: Vec<String>,
    /// Hard cap on simultaneous live rooms in memory.
    pub max_rooms: usize,
    /// Hard cap on simultaneous rooms created per client IP.
    pub max_rooms_per_ip: usize,
    /// Maximum allowed incoming WebSocket frame size in bytes (DoS protection).
    pub max_ws_frame_bytes: usize,
    /// Sustained messages per second permitted per WebSocket connection.
    pub max_msgs_per_sec: u32,
    /// Burst token capacity per WebSocket connection.
    pub msg_burst_capacity: u32,
    /// State-blind pacing delay before bot turns in Normal mode.
    pub bot_step_normal: Duration,
    /// State-blind pacing delay before bot turns in Strict mode (gives humans a fair ¡Falta! window).
    pub bot_step_strict: Duration,
    /// Grace period before a disconnected human seat receives temporary bot takeover.
    pub disconnect_grace: Duration,
    /// Maximum duration of the simultaneous `SwapSetup` phase before auto-locking unready seats.
    pub swap_timeout: Duration,
    /// Maximum duration for a single human turn before automatic fallback play.
    pub turn_timeout: Duration,
    /// Evict an empty room after this duration with zero connected humans.
    pub empty_room_ttl: Duration,
    /// Evict an inactive room after this duration with zero activity.
    pub idle_room_ttl: Duration,
}

impl Default for ServerConfig {
    fn default() -> Self {
        Self {
            allowed_origins: Vec::new(),
            max_rooms: 500,
            max_rooms_per_ip: 5,
            max_ws_frame_bytes: 4096,
            max_msgs_per_sec: 20,
            msg_burst_capacity: 40,
            bot_step_normal: Duration::from_millis(850),
            bot_step_strict: Duration::from_millis(1350),
            disconnect_grace: Duration::from_secs(15),
            swap_timeout: Duration::from_secs(35),
            turn_timeout: Duration::from_secs(35),
            empty_room_ttl: Duration::from_secs(90),
            idle_room_ttl: Duration::from_secs(600),
        }
    }
}

impl ServerConfig {
    /// Loads server configuration overrides from environment variables.
    pub fn from_env() -> Self {
        let mut cfg = Self::default();
        if let Ok(raw) = std::env::var("ALLOWED_ORIGINS") {
            cfg.allowed_origins = raw
                .split(',')
                .map(str::trim)
                .filter(|s| !s.is_empty())
                .map(ToOwned::to_owned)
                .collect();
        }
        if let Ok(val) = std::env::var("MAX_ROOMS") {
            if let Ok(parsed) = val.parse::<usize>() {
                cfg.max_rooms = parsed.clamp(1, 5000);
            }
        }
        cfg
    }

    /// Returns true if the given `Origin` header is permitted.
    pub fn is_origin_allowed(&self, origin: Option<&str>) -> bool {
        if self.allowed_origins.is_empty() {
            return true;
        }
        match origin {
            Some(o) => self.allowed_origins.iter().any(|allowed| allowed == o),
            None => false,
        }
    }
}

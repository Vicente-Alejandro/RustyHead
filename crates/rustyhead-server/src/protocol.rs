//! Tagged JSON WebSocket wire protocol shared between `rustyhead-server` and `apps/web`.

use rustyhead_core::{BotProfile, GameAction, GameSnapshot, HouseRules};
use serde::{Deserialize, Serialize};

/// Player action transmitted by a client (deliberately omits `player_id` to prevent spoofing).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum ClientGameAction {
    SwapCard {
        hand_card_id: u16,
        face_up_card_id: u16,
    },
    ConfirmSetup,
    PlayCards {
        card_ids: Vec<u16>,
    },
    PlayFaceDown {
        slot_index: usize,
    },
    PickUpPile,
    CallFault,
}

impl ClientGameAction {
    /// Binds this client action to an authenticated `seat_id` owned by the server session.
    pub fn bind_seat(self, seat_id: usize) -> GameAction {
        match self {
            ClientGameAction::SwapCard {
                hand_card_id,
                face_up_card_id,
            } => GameAction::SwapCard {
                player_id: seat_id,
                hand_card_id,
                face_up_card_id,
            },
            ClientGameAction::ConfirmSetup => GameAction::ConfirmSetup { player_id: seat_id },
            ClientGameAction::PlayCards { card_ids } => GameAction::PlayCards {
                player_id: seat_id,
                card_ids,
            },
            ClientGameAction::PlayFaceDown { slot_index } => GameAction::PlayFaceDown {
                player_id: seat_id,
                slot_index,
            },
            ClientGameAction::PickUpPile => GameAction::PickUpPile { player_id: seat_id },
            ClientGameAction::CallFault => GameAction::CallFault {
                caller_player_id: seat_id,
            },
        }
    }
}

/// Client-to-server WebSocket command envelope.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum ClientMsg {
    CreateRoom {
        nickname: String,
        rules: HouseRules,
        seat_count: usize,
        #[serde(default = "default_true")]
        fill_bots: bool,
        #[serde(default)]
        is_public: bool,
    },
    JoinRoom {
        code: String,
        nickname: String,
    },
    Reconnect {
        code: String,
        seat_token: String,
    },
    ConfigureRoom {
        rules: HouseRules,
        seat_count: usize,
        fill_bots: bool,
        is_public: bool,
    },
    SetReady {
        ready: bool,
    },
    StartMatch,
    GameAction {
        action: ClientGameAction,
        #[serde(default)]
        expected_seq: Option<u64>,
    },
    VoteRematch,
    ReturnToRoom,
    LeaveRoom,
    ListPublicRooms,
    Ping {
        t: u64,
    },
}

fn default_true() -> bool {
    true
}

/// Room lifecycle phase visible to clients.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum RoomPhase {
    Waiting,
    Playing,
    Finished,
}

/// Live connection/takeover status of a seated player.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum SeatPresence {
    Connected,
    Reconnecting,
    BotTakeover,
    Bot,
    Open,
}

/// Public seat state rendered in the waiting room and in-match opponent nameplates.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct RoomSeatView {
    pub seat_id: usize,
    pub name: String,
    pub is_human: bool,
    pub is_host: bool,
    pub ready: bool,
    pub presence: SeatPresence,
    pub bot_profile: Option<BotProfile>,
    pub rematch_voted: bool,
}

/// Public room state broadcast to every seated client.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct RoomView {
    pub code: String,
    pub phase: RoomPhase,
    pub host_seat_id: usize,
    pub max_seats: usize,
    pub fill_bots: bool,
    pub is_public: bool,
    pub rules: HouseRules,
    pub seats: Vec<RoomSeatView>,
    pub rev: u64,
    pub rematch_votes: usize,
    pub rematch_needed: usize,
}

/// Compact summary shown in the collapsible Public Tables lobby drawer.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct PublicRoomSummary {
    pub code: String,
    pub host_name: String,
    pub human_count: usize,
    pub max_seats: usize,
    pub rules: HouseRules,
    pub fill_bots: bool,
}

/// Server-to-client WebSocket event envelope.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum ServerMsg {
    RoomState {
        room: RoomView,
        you_seat_id: usize,
        #[serde(skip_serializing_if = "Option::is_none")]
        seat_token: Option<String>,
    },
    GameSnapshot {
        rev: u64,
        snapshot: Box<GameSnapshot>,
        room: RoomView,
        #[serde(skip_serializing_if = "Option::is_none")]
        turn_deadline_ms: Option<u64>,
    },
    PublicRooms {
        rooms: Vec<PublicRoomSummary>,
    },
    Error {
        code: String,
        message: String,
    },
    Pong {
        t: u64,
    },
}

/// Strips control/bidi-override characters, trims whitespace, and bounds nicknames to 1..=18 chars.
pub fn sanitize_nickname(raw: &str) -> Option<String> {
    let cleaned: String = raw
        .chars()
        .filter(|&c| {
            !c.is_control()
                && !matches!(
                    c,
                    '\u{202A}'..='\u{202E}' | '\u{2066}'..='\u{2069}' | '\u{200E}' | '\u{200F}'
                )
        })
        .collect();
    let trimmed = cleaned.trim();
    if trimmed.is_empty() {
        return None;
    }
    let bounded: String = trimmed.chars().take(18).collect();
    let final_str = bounded.trim().to_string();
    if final_str.is_empty() {
        None
    } else {
        Some(final_str)
    }
}

/// Normalizes a user-entered room invite code (uppercase ASCII alphanumeric only).
pub fn normalize_room_code(raw: &str) -> String {
    raw.chars()
        .filter(|c| c.is_ascii_alphanumeric())
        .map(|c| c.to_ascii_uppercase())
        .take(8)
        .collect()
}

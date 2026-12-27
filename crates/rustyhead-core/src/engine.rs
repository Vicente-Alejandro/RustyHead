//! Authoritative deterministic state machine for Chilean Carecaca (Shithead / Palace).

use crate::bot::{choose_bot_action, optimize_bot_face_up, BotProfile};
use crate::card::{build_deck, Card, Rank};
use crate::rng::DeterministicRng;
use crate::rules::{CardPower, HouseRules};
use serde::{Deserialize, Serialize};
use thiserror::Error;

/// Maximum turns permitted during automated simulation safeguard.
const MAX_SIMULATION_STEPS: usize = 2500;

/// Direction of turn rotation around the table.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum TurnDirection {
    Clockwise,
    CounterClockwise,
}

impl TurnDirection {
    /// Returns the opposite rotation direction.
    pub const fn reversed(self) -> Self {
        match self {
            TurnDirection::Clockwise => TurnDirection::CounterClockwise,
            TurnDirection::CounterClockwise => TurnDirection::Clockwise,
        }
    }
}

/// High-level lifecycle phase of a RustyHead match.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum GamePhase {
    /// Players swap cards between hand and face-up reserve before Turn 1.
    SwapSetup,
    /// Main turn-based shedding loop.
    Playing,
    /// Only one (or zero) players remain with cards; match results are final.
    Finished,
}

/// Active card zone a player must play from on their turn.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ActiveZone {
    Hand,
    FaceUp,
    FaceDown,
    Escaped,
}

/// Constraint governing which ranks are legal on the current discard pile.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ConstraintMode {
    /// Empty pile or stack of pure Glass 3s: any card can be played.
    Any,
    /// Standard rule: play equal to or higher than `effective_rank` (or always-playable specials).
    AtLeast,
    /// Active 7 trap: play equal to or lower than 7 (or always-playable specials).
    AtMostSeven,
}

/// Seat definition passed when creating a new match.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct SeatConfig {
    pub name: String,
    pub is_human: bool,
    pub bot_profile: Option<BotProfile>,
}

/// Complete configuration for initializing a match.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct MatchConfig {
    pub seed: u64,
    pub rules: HouseRules,
    pub seats: Vec<SeatConfig>,
}

/// Internal player state holding all three card tiers.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct PlayerState {
    pub id: usize,
    pub name: String,
    pub is_human: bool,
    pub bot_profile: Option<BotProfile>,
    pub hand: Vec<Card>,
    pub face_up: Vec<Card>,
    /// Three fixed physical face-down slots so removing slot 1 preserves positions of slots 0 & 2.
    pub face_down: [Option<Card>; 3],
    pub finish_rank: Option<usize>,
    pub swap_ready: bool,
}

/// Per-seat statistics tracked independently so multiplayer projections remain accurate per viewer.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct PlayerMatchStats {
    pub burns: u32,
    pub four_of_a_kind_burns: u32,
    pub joker_dumps: u32,
    pub max_joker_dump_size: u32,
    pub blind_flips_won: u32,
    pub blind_flips_failed: u32,
    pub combos_played: u32,
    pub pickups: u32,
    pub faults_called_valid: u32,
    pub faults_called_false: u32,
    pub faults_caught: u32,
    pub bluffs_passed: u32,
}

/// Per-match statistics tracked cleanly by the engine for XP, achievements, and analytics.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct MatchStats {
    pub total_turns: u32,
    pub piles_burned_total: u32,
    pub human_burns: u32,
    pub human_four_of_a_kind_burns: u32,
    pub human_joker_dumps: u32,
    pub human_max_joker_dump_size: u32,
    pub human_blind_flips_won: u32,
    pub human_blind_flips_failed: u32,
    pub human_combos_played: u32,
    pub human_pickups: u32,
    #[serde(default)]
    pub human_faults_called_valid: u32,
    #[serde(default)]
    pub human_faults_called_false: u32,
    #[serde(default)]
    pub human_faults_caught: u32,
    #[serde(default)]
    pub human_bluffs_passed: u32,
}

/// Authoritative hidden fault chain tracked in `strict_mode` (never serialized to UI snapshots).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct PendingFault {
    pub offender_id: usize,
    pub played_rank: Rank,
    pub anchor_mode: ConstraintMode,
    pub anchor_rank: Option<Rank>,
    pub prior_direction: TurnDirection,
}

/// Exhaustive set of commands accepted by the game engine.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum GameAction {
    /// Swaps one hand card with one face-up card during `GamePhase::SwapSetup`.
    SwapCard {
        player_id: usize,
        hand_card_id: u16,
        face_up_card_id: u16,
    },
    /// Confirms the human player is ready and transitions `SwapSetup` -> `Playing`.
    ConfirmSetup { player_id: usize },
    /// Plays 1..=N cards of the exact same rank from the active zone (`Hand` or `FaceUp`).
    PlayCards {
        player_id: usize,
        card_ids: Vec<u16>,
    },
    /// Blindly flips and attempts to play a card from one of the 3 face-down slots (`0..3`).
    PlayFaceDown { player_id: usize, slot_index: usize },
    /// Voluntarily or forcibly picks up the entire discard pile into hand.
    PickUpPile { player_id: usize },
    /// Challenges the most recent play on the pile in `strict_mode` ("¡Falta!").
    CallFault { caller_player_id: usize },
}

/// Structured domain events emitted by state transitions for UI animations, SFX, and turn feed.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum GameEvent {
    MatchStarted {
        seed: u64,
        player_count: usize,
        deck_count: u8,
    },
    SwapPerformed {
        player_id: usize,
        hand_card: Card,
        face_up_card: Card,
    },
    SetupLocked {
        starting_player_id: usize,
    },
    CardsPlayed {
        player_id: usize,
        cards: Vec<Card>,
        from_zone: ActiveZone,
        power: Option<CardPower>,
    },
    PileBurned {
        player_id: usize,
        burned_cards: usize,
        reason: BurnReason,
    },
    SevenTrapSet {
        player_id: usize,
    },
    PlayerSkipped {
        by_player_id: usize,
        skipped_player_ids: Vec<usize>,
    },
    DirectionReversed {
        by_player_id: usize,
        new_direction: TurnDirection,
    },
    JokerDumped {
        by_player_id: usize,
        victim_player_id: usize,
        dumped_count: usize,
    },
    PilePickedUp {
        player_id: usize,
        picked_count: usize,
    },
    BlindFlipSucceeded {
        player_id: usize,
        slot_index: usize,
        card: Card,
    },
    BlindFlipFailed {
        player_id: usize,
        slot_index: usize,
        card: Card,
        picked_count: usize,
    },
    FaultCalled {
        caller_player_id: usize,
        offender_player_id: usize,
        penalized_player_id: usize,
        was_valid: bool,
        picked_count: usize,
        auto_audited: bool,
    },
    PlayerEscaped {
        player_id: usize,
        finish_rank: usize,
    },
    MatchFinished {
        loser_player_id: usize,
        finish_order: Vec<usize>,
    },
}

/// Why the discard pile was removed from play.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum BurnReason {
    TenCard,
    FourOfAKind,
}

/// Structured engine validation error.
#[derive(Debug, Error, PartialEq, Eq)]
pub enum EngineError {
    #[error("invalid player count: expected 2..=6, got {0}")]
    InvalidPlayerCount(usize),
    #[error("unknown player id: {0}")]
    UnknownPlayer(usize),
    #[error("action not allowed in phase {0:?}")]
    WrongPhase(GamePhase),
    #[error("it is not player {0}'s turn")]
    NotPlayersTurn(usize),
    #[error("must play at least one card")]
    EmptyCardSelection,
    #[error("all played cards in a single move must share the same rank")]
    MismatchedRanks,
    #[error("card id {0} not found in player's active zone")]
    CardNotInZone(u16),
    #[error("duplicate card id {0} in selection")]
    DuplicateCardId(u16),
    #[error("rank {0} is not legal on the current pile")]
    IllegalPlay(Rank),
    #[error("cannot play face-down card while active zone is {0:?}")]
    NotInFaceDownZone(ActiveZone),
    #[error("face-down slot {0} is empty or out of bounds")]
    InvalidFaceDownSlot(usize),
    #[error("cannot pick up an empty discard pile")]
    EmptyPilePickup,
    #[error("cannot pick up pile while playing blind face-down cards")]
    PickupDisallowedInFaceDown,
    #[error("player {0} has already locked pre-match setup")]
    SwapAlreadyLocked(usize),
    #[error("fault challenges are only allowed in strict mode")]
    StrictModeDisabled,
    #[error("there is no opponent play on the pile to challenge")]
    NothingToChallenge,
    #[error("simulation exceeded safety turn limit without finishing")]
    SimulationStepLimitExceeded,
}

/// Authoritative full match state.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GameState {
    pub seed: u64,
    pub rules: HouseRules,
    pub phase: GamePhase,
    pub direction: TurnDirection,
    pub current_player_id: usize,
    pub lower_or_equal_active: bool,
    pub draw_pile: Vec<Card>,
    pub play_pile: Vec<Card>,
    pub burned_pile: Vec<Card>,
    pub players: Vec<PlayerState>,
    pub finish_order: Vec<usize>,
    pub stats: MatchStats,
    /// Per-seat statistics projected per viewer in `snapshot_for`.
    #[serde(default)]
    pub player_stats: Vec<PlayerMatchStats>,
    pub rng: DeterministicRng,
    pub recent_events: Vec<GameEvent>,
    /// Player who made the most recent play currently resting on `play_pile`.
    #[serde(default)]
    pub last_play_actor: Option<usize>,
    /// Live uncalled fault chain in `strict_mode` (never leaked into `GameSnapshot`).
    #[serde(default)]
    pub pending_fault: Option<PendingFault>,
}

/// Public snapshot serialized across the WASM/JSON boundary to the frontend.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GameSnapshot {
    pub seed: u64,
    pub rules: HouseRules,
    pub phase: GamePhase,
    pub direction: TurnDirection,
    pub current_player_id: usize,
    pub human_player_id: Option<usize>,
    pub human_escaped: bool,
    pub pile_constraint: PileConstraint,
    pub play_pile_preview: Vec<Card>,
    pub players: Vec<PlayerView>,
    pub finish_order: Vec<usize>,
    pub loser_player_id: Option<usize>,
    pub legal_moves: LegalMovesSummary,
    pub stats: MatchStats,
    pub last_events: Vec<GameEvent>,
}

/// Diegetic pile telemetry rendered directly on the game table.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PileConstraint {
    pub mode: ConstraintMode,
    pub effective_rank: Option<Rank>,
    pub top_card: Option<Card>,
    pub pile_count: usize,
    pub burned_count: usize,
    pub draw_count: usize,
    pub consecutive_top_rank_count: u8,
}

/// Fog-of-war-safe public view of one seated player.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PlayerView {
    pub id: usize,
    pub name: String,
    pub is_human: bool,
    pub bot_profile: Option<BotProfile>,
    pub hand: Vec<Card>,
    pub hand_count: usize,
    pub face_up: Vec<Card>,
    pub face_down_slots: [bool; 3],
    pub face_down_count: usize,
    pub total_cards: usize,
    pub active_zone: ActiveZone,
    pub finish_rank: Option<usize>,
    pub swap_ready: bool,
}

/// Pre-computed legal move hints for the human player so the UI never duplicates rules.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct LegalMovesSummary {
    pub is_human_turn: bool,
    pub active_zone: Option<ActiveZone>,
    pub playable_card_ids: Vec<u16>,
    pub playable_face_down_slots: Vec<usize>,
    pub can_pick_up_pile: bool,
    pub must_pick_up: bool,
    /// True in `strict_mode` whenever the human may challenge the latest opponent play on the pile (never spoils legality).
    #[serde(default)]
    pub can_call_fault: bool,
}

impl GameState {
    /// Initializes a new match from `MatchConfig`, deals 9 cards per player, and prepares bots.
    pub fn new(config: MatchConfig) -> Result<Self, EngineError> {
        let player_count = config.seats.len();
        if !(2..=6).contains(&player_count) {
            return Err(EngineError::InvalidPlayerCount(player_count));
        }

        let deck_count = config.rules.effective_deck_count(player_count);
        let mut deck = build_deck(deck_count, config.rules.joker_enabled);
        let mut rng = DeterministicRng::new(config.seed);
        rng.shuffle(&mut deck);

        let mut players = Vec::with_capacity(player_count);
        for (id, seat) in config.seats.into_iter().enumerate() {
            let mut face_down = [None, None, None];
            for slot in &mut face_down {
                *slot = deck.pop();
            }

            let mut face_up = Vec::with_capacity(3);
            for _ in 0..3 {
                if let Some(card) = deck.pop() {
                    face_up.push(card);
                }
            }

            let mut hand = Vec::with_capacity(3);
            for _ in 0..3 {
                if let Some(card) = deck.pop() {
                    hand.push(card);
                }
            }

            let mut swap_ready = !seat.is_human || !config.rules.allow_pregame_swap;
            if !seat.is_human && config.rules.allow_pregame_swap {
                let profile = seat.bot_profile.unwrap_or(BotProfile::Shark);
                optimize_bot_face_up(&mut hand, &mut face_up, &config.rules, profile);
                swap_ready = true;
            }

            sort_cards(&mut hand);
            sort_cards(&mut face_up);

            players.push(PlayerState {
                id,
                name: seat.name,
                is_human: seat.is_human,
                bot_profile: seat.bot_profile,
                hand,
                face_up,
                face_down,
                finish_rank: None,
                swap_ready,
            });
        }

        let has_human = players.iter().any(|p| p.is_human);
        let phase = if config.rules.allow_pregame_swap && has_human {
            GamePhase::SwapSetup
        } else {
            GamePhase::Playing
        };

        let mut state = Self {
            seed: config.seed,
            rules: config.rules,
            phase,
            direction: TurnDirection::Clockwise,
            current_player_id: 0,
            lower_or_equal_active: false,
            draw_pile: deck,
            play_pile: Vec::new(),
            burned_pile: Vec::new(),
            players,
            finish_order: Vec::new(),
            stats: MatchStats::default(),
            player_stats: vec![PlayerMatchStats::default(); player_count],
            rng,
            recent_events: vec![GameEvent::MatchStarted {
                seed: config.seed,
                player_count,
                deck_count,
            }],
            last_play_actor: None,
            pending_fault: None,
        };

        if state.phase == GamePhase::Playing {
            state.current_player_id = state.determine_starting_player();
            state.recent_events.push(GameEvent::SetupLocked {
                starting_player_id: state.current_player_id,
            });
        }

        Ok(state)
    }

    /// Returns the human seat ID if one exists.
    pub fn human_player_id(&self) -> Option<usize> {
        self.players.iter().find(|p| p.is_human).map(|p| p.id)
    }

    /// Computes total remaining cards for `player_id` (0 if out of bounds).
    pub fn total_cards_of(&self, player_id: usize) -> usize {
        let Some(p) = self.players.get(player_id) else {
            return 0;
        };
        let down = p.face_down.iter().filter(|s| s.is_some()).count();
        p.hand.len() + p.face_up.len() + down
    }

    /// Computes the active zone from which `player_id` must play.
    pub fn active_zone_of(&self, player_id: usize) -> ActiveZone {
        let Some(p) = self.players.get(player_id) else {
            return ActiveZone::Escaped;
        };
        if p.finish_rank.is_some() {
            return ActiveZone::Escaped;
        }
        if !p.hand.is_empty() {
            ActiveZone::Hand
        } else if !p.face_up.is_empty() {
            ActiveZone::FaceUp
        } else if p.face_down.iter().any(|s| s.is_some()) {
            ActiveZone::FaceDown
        } else {
            ActiveZone::Escaped
        }
    }

    /// Returns the effective rank on top of the discard pile, looking through Glass 3s when enabled.
    pub fn effective_top_rank(&self) -> Option<Rank> {
        for card in self.play_pile.iter().rev() {
            if card.rank == Rank::Three && self.rules.three_is_glass {
                continue;
            }
            return Some(card.rank);
        }
        None
    }

    /// Counts how many consecutive cards at the top of `play_pile` share the exact same rank.
    pub fn consecutive_top_rank_count(&self) -> u8 {
        let Some(top) = self.play_pile.last() else {
            return 0;
        };
        let mut count: u8 = 0;
        for card in self.play_pile.iter().rev() {
            if card.rank == top.rank {
                count = count.saturating_add(1);
            } else {
                break;
            }
        }
        count
    }

    /// Evaluates whether `rank` is legally playable on the visible surface discard pile.
    pub fn is_rank_playable(&self, rank: Rank) -> bool {
        if self.rules.is_always_playable(rank) {
            return true;
        }

        let Some(effective_rank) = self.effective_top_rank() else {
            return true;
        };

        if self.lower_or_equal_active && self.rules.seven_forces_lower {
            return rank.value() <= Rank::Seven.value();
        }

        rank.value() >= effective_rank.value()
    }

    /// Evaluates whether `rank` satisfies the true authoritative constraint (anchoring past uncalled faults).
    pub fn is_rank_playable_against_true_constraint(&self, rank: Rank) -> bool {
        if self.rules.is_always_playable(rank) {
            return true;
        }
        if let Some(fault) = &self.pending_fault {
            return match fault.anchor_mode {
                ConstraintMode::Any => true,
                ConstraintMode::AtMostSeven => rank.value() <= Rank::Seven.value(),
                ConstraintMode::AtLeast => fault
                    .anchor_rank
                    .is_none_or(|anchor| rank.value() >= anchor.value()),
            };
        }
        self.is_rank_playable(rank)
    }

    /// Computes the current visible surface constraint `(mode, effective_rank)`.
    fn current_surface_constraint(&self) -> (ConstraintMode, Option<Rank>) {
        let effective_rank = self.effective_top_rank();
        let mode = if effective_rank.is_none() {
            ConstraintMode::Any
        } else if self.lower_or_equal_active && self.rules.seven_forces_lower {
            ConstraintMode::AtMostSeven
        } else {
            ConstraintMode::AtLeast
        };
        (mode, effective_rank)
    }

    /// Clears a live fault when forgiven/covered without being caught, crediting bluff stats.
    fn clear_forgiven_fault(&mut self) {
        if let Some(prev_fault) = self.pending_fault.take() {
            if let Some(ps) = self.player_stats.get_mut(prev_fault.offender_id) {
                ps.bluffs_passed += 1;
            }
            if self
                .players
                .get(prev_fault.offender_id)
                .is_some_and(|p| p.is_human)
            {
                self.stats.human_bluffs_passed += 1;
            }
        }
    }

    /// Returns active (non-escaped) player IDs in seat index order.
    pub fn active_player_ids(&self) -> Vec<usize> {
        self.players
            .iter()
            .filter(|p| p.finish_rank.is_none())
            .map(|p| p.id)
            .collect()
    }

    /// Advances `steps` active seats from `from_player_id` along `self.direction`.
    pub fn next_active_player_from(&self, from_player_id: usize, steps: usize) -> Option<usize> {
        let total = self.players.len();
        if from_player_id >= total {
            return None;
        }
        let active_count = self
            .players
            .iter()
            .filter(|p| p.finish_rank.is_none())
            .count();
        if active_count == 0 {
            return None;
        }

        let mut cursor = from_player_id;
        let mut remaining = ((steps.max(1) - 1) % active_count) + 1;
        let max_probes = total.saturating_mul(active_count).saturating_add(total);
        let mut guard = 0;

        while remaining > 0 && guard < max_probes {
            guard += 1;
            cursor = match self.direction {
                TurnDirection::Clockwise => (cursor + 1) % total,
                TurnDirection::CounterClockwise => (cursor + total - 1) % total,
            };
            if self.players[cursor].finish_rank.is_none() {
                remaining -= 1;
            }
        }

        if self.players[cursor].finish_rank.is_none() {
            Some(cursor)
        } else {
            None
        }
    }

    /// Determines who starts Turn 1 (lowest non-special hand card, breaking ties by seat id).
    fn determine_starting_player(&self) -> usize {
        let mut best_player = 0;
        let mut best_key = (u8::MAX, usize::MAX);

        for player in &self.players {
            let lowest_normal = player
                .hand
                .iter()
                .filter(|c| !self.rules.is_always_playable(c.rank))
                .map(|c| c.rank.value())
                .min()
                .unwrap_or(u8::MAX);
            let key = (lowest_normal, player.id);
            if key < best_key {
                best_key = key;
                best_player = player.id;
            }
        }

        best_player
    }

    /// Applies a single validated `GameAction`, updating state and returning emitted events.
    pub fn apply_action(&mut self, action: GameAction) -> Result<Vec<GameEvent>, EngineError> {
        let mut events = Vec::new();

        match action {
            GameAction::SwapCard {
                player_id,
                hand_card_id,
                face_up_card_id,
            } => {
                if self.phase != GamePhase::SwapSetup {
                    return Err(EngineError::WrongPhase(self.phase));
                }
                let player = self
                    .players
                    .get_mut(player_id)
                    .ok_or(EngineError::UnknownPlayer(player_id))?;
                if player.swap_ready {
                    return Err(EngineError::SwapAlreadyLocked(player_id));
                }

                let h_pos = player
                    .hand
                    .iter()
                    .position(|c| c.id == hand_card_id)
                    .ok_or(EngineError::CardNotInZone(hand_card_id))?;
                let fu_pos = player
                    .face_up
                    .iter()
                    .position(|c| c.id == face_up_card_id)
                    .ok_or(EngineError::CardNotInZone(face_up_card_id))?;

                let hand_card = player.hand[h_pos];
                let face_up_card = player.face_up[fu_pos];
                player.hand[h_pos] = face_up_card;
                player.face_up[fu_pos] = hand_card;

                sort_cards(&mut player.hand);
                sort_cards(&mut player.face_up);

                events.push(GameEvent::SwapPerformed {
                    player_id,
                    hand_card,
                    face_up_card,
                });
            }

            GameAction::ConfirmSetup { player_id } => {
                if self.phase != GamePhase::SwapSetup {
                    return Err(EngineError::WrongPhase(self.phase));
                }
                let player = self
                    .players
                    .get_mut(player_id)
                    .ok_or(EngineError::UnknownPlayer(player_id))?;
                player.swap_ready = true;

                if self.players.iter().all(|p| p.swap_ready) {
                    self.phase = GamePhase::Playing;
                    self.current_player_id = self.determine_starting_player();
                    events.push(GameEvent::SetupLocked {
                        starting_player_id: self.current_player_id,
                    });
                }
            }

            GameAction::PlayCards {
                player_id,
                card_ids,
            } => {
                self.validate_playing_turn(player_id)?;
                if card_ids.is_empty() {
                    return Err(EngineError::EmptyCardSelection);
                }

                // Detect duplicate IDs in selection.
                for (idx, id) in card_ids.iter().enumerate() {
                    if card_ids[idx + 1..].contains(id) {
                        return Err(EngineError::DuplicateCardId(*id));
                    }
                }

                let zone = self.active_zone_of(player_id);
                if !matches!(zone, ActiveZone::Hand | ActiveZone::FaceUp) {
                    return Err(EngineError::NotInFaceDownZone(zone));
                }

                // Locate and validate all chosen cards before mutating state.
                let selected_cards: Vec<Card> = {
                    let p = &self.players[player_id];
                    let source = match zone {
                        ActiveZone::Hand => &p.hand,
                        ActiveZone::FaceUp => &p.face_up,
                        _ => unreachable!(),
                    };
                    let mut found = Vec::with_capacity(card_ids.len());
                    for id in &card_ids {
                        let card = source
                            .iter()
                            .copied()
                            .find(|c| c.id == *id)
                            .ok_or(EngineError::CardNotInZone(*id))?;
                        found.push(card);
                    }
                    found
                };

                let rank = selected_cards[0].rank;
                if selected_cards.iter().any(|c| c.rank != rank) {
                    return Err(EngineError::MismatchedRanks);
                }

                let is_legal = self.is_rank_playable_against_true_constraint(rank);
                if !self.rules.strict_mode && !is_legal {
                    return Err(EngineError::IllegalPlay(rank));
                }

                // Capture pre-play surface anchor before mutating pile or hand.
                let (surface_mode, surface_rank) = self.current_surface_constraint();

                // Remove cards from the active zone.
                {
                    let p = &mut self.players[player_id];
                    let source = match zone {
                        ActiveZone::Hand => &mut p.hand,
                        ActiveZone::FaceUp => &mut p.face_up,
                        _ => unreachable!(),
                    };
                    source.retain(|c| !card_ids.contains(&c.id));
                }

                if selected_cards.len() >= 2 {
                    if let Some(ps) = self.player_stats.get_mut(player_id) {
                        ps.combos_played += 1;
                    }
                    if self.players[player_id].is_human {
                        self.stats.human_combos_played += 1;
                    }
                }

                if self.rules.strict_mode && !is_legal {
                    // Auto-audit illegal attempts to escape on 0 remaining cards (no cheating out of the match!).
                    let would_empty_all = self.total_cards_of(player_id) == 0
                        && (zone != ActiveZone::Hand || self.draw_pile.is_empty());

                    if would_empty_all {
                        self.stats.total_turns += 1;
                        let power = self.rules.power_of(rank);
                        events.push(GameEvent::CardsPlayed {
                            player_id,
                            cards: selected_cards.clone(),
                            from_zone: zone,
                            power,
                        });
                        if let Some(prev_fault) = self.pending_fault.take() {
                            self.direction = prev_fault.prior_direction;
                        }
                        self.play_pile.extend(selected_cards);
                        let picked_count = self.play_pile.len();
                        let mut picked = std::mem::take(&mut self.play_pile);
                        let player = &mut self.players[player_id];
                        player.hand.append(&mut picked);
                        sort_cards(&mut player.hand);
                        self.lower_or_equal_active = false;
                        self.last_play_actor = None;

                        if let Some(ps) = self.player_stats.get_mut(player_id) {
                            ps.faults_caught += 1;
                            ps.pickups += 1;
                        }
                        if player.is_human {
                            self.stats.human_faults_caught += 1;
                            self.stats.human_pickups += 1;
                        }

                        events.push(GameEvent::FaultCalled {
                            caller_player_id: player_id,
                            offender_player_id: player_id,
                            penalized_player_id: player_id,
                            was_valid: true,
                            picked_count,
                            auto_audited: true,
                        });

                        if let Some(next_id) = self.next_active_player_from(player_id, 1) {
                            self.current_player_id = next_id;
                        }
                    } else {
                        // Open new fault or transfer liability onto the latest offender ("come el último en equivocarse").
                        if let Some(mut existing) = self.pending_fault.take() {
                            if existing.offender_id != player_id {
                                if let Some(ps) = self.player_stats.get_mut(existing.offender_id) {
                                    ps.bluffs_passed += 1;
                                }
                                if self
                                    .players
                                    .get(existing.offender_id)
                                    .is_some_and(|p| p.is_human)
                                {
                                    self.stats.human_bluffs_passed += 1;
                                }
                            }
                            existing.offender_id = player_id;
                            existing.played_rank = rank;
                            self.pending_fault = Some(existing);
                        } else {
                            self.pending_fault = Some(PendingFault {
                                offender_id: player_id,
                                played_rank: rank,
                                anchor_mode: surface_mode,
                                anchor_rank: surface_rank,
                                prior_direction: self.direction,
                            });
                        }

                        self.resolve_played_cards(
                            player_id,
                            selected_cards,
                            zone,
                            false,
                            &mut events,
                        );
                    }
                } else {
                    if self.rules.strict_mode {
                        self.clear_forgiven_fault();
                    }
                    self.resolve_played_cards(player_id, selected_cards, zone, true, &mut events);
                }
            }

            GameAction::PlayFaceDown {
                player_id,
                slot_index,
            } => {
                self.validate_playing_turn(player_id)?;
                let zone = self.active_zone_of(player_id);
                if zone != ActiveZone::FaceDown {
                    return Err(EngineError::NotInFaceDownZone(zone));
                }
                if slot_index >= 3 {
                    return Err(EngineError::InvalidFaceDownSlot(slot_index));
                }
                let card = self.players[player_id].face_down[slot_index]
                    .take()
                    .ok_or(EngineError::InvalidFaceDownSlot(slot_index))?;

                if self.is_rank_playable_against_true_constraint(card.rank) {
                    if self.rules.strict_mode {
                        self.clear_forgiven_fault();
                    }
                    if let Some(ps) = self.player_stats.get_mut(player_id) {
                        ps.blind_flips_won += 1;
                    }
                    if self.players[player_id].is_human {
                        self.stats.human_blind_flips_won += 1;
                    }
                    events.push(GameEvent::BlindFlipSucceeded {
                        player_id,
                        slot_index,
                        card,
                    });
                    self.resolve_played_cards(
                        player_id,
                        vec![card],
                        ActiveZone::FaceDown,
                        true,
                        &mut events,
                    );
                } else {
                    self.stats.total_turns += 1;
                    self.pending_fault = None;
                    self.last_play_actor = None;
                    self.play_pile.push(card);
                    let picked_count = self.play_pile.len();
                    let mut picked = std::mem::take(&mut self.play_pile);
                    let player = &mut self.players[player_id];
                    player.hand.append(&mut picked);
                    sort_cards(&mut player.hand);
                    self.lower_or_equal_active = false;

                    if let Some(ps) = self.player_stats.get_mut(player_id) {
                        ps.blind_flips_failed += 1;
                        ps.pickups += 1;
                    }
                    if player.is_human {
                        self.stats.human_blind_flips_failed += 1;
                        self.stats.human_pickups += 1;
                    }

                    events.push(GameEvent::BlindFlipFailed {
                        player_id,
                        slot_index,
                        card,
                        picked_count,
                    });

                    if let Some(next_id) = self.next_active_player_from(player_id, 1) {
                        self.current_player_id = next_id;
                    }
                }
            }

            GameAction::PickUpPile { player_id } => {
                self.validate_playing_turn(player_id)?;
                if self.play_pile.is_empty() {
                    return Err(EngineError::EmptyPilePickup);
                }
                let zone = self.active_zone_of(player_id);
                if zone == ActiveZone::FaceDown {
                    return Err(EngineError::PickupDisallowedInFaceDown);
                }

                self.stats.total_turns += 1;
                if self.rules.strict_mode {
                    self.clear_forgiven_fault();
                }
                self.last_play_actor = None;
                let picked_count = self.play_pile.len();
                let mut picked = std::mem::take(&mut self.play_pile);
                let player = &mut self.players[player_id];
                player.hand.append(&mut picked);
                sort_cards(&mut player.hand);
                self.lower_or_equal_active = false;

                if let Some(ps) = self.player_stats.get_mut(player_id) {
                    ps.pickups += 1;
                }
                if player.is_human {
                    self.stats.human_pickups += 1;
                }

                events.push(GameEvent::PilePickedUp {
                    player_id,
                    picked_count,
                });

                if let Some(next_id) = self.next_active_player_from(player_id, 1) {
                    self.current_player_id = next_id;
                }
            }

            GameAction::CallFault { caller_player_id } => {
                if !self.rules.strict_mode {
                    return Err(EngineError::StrictModeDisabled);
                }
                if self.phase != GamePhase::Playing {
                    return Err(EngineError::WrongPhase(self.phase));
                }
                if caller_player_id >= self.players.len() {
                    return Err(EngineError::UnknownPlayer(caller_player_id));
                }
                if self.players[caller_player_id].finish_rank.is_some() {
                    return Err(EngineError::NothingToChallenge);
                }
                let Some(last_actor) = self.last_play_actor else {
                    return Err(EngineError::NothingToChallenge);
                };
                if self.play_pile.is_empty() || last_actor == caller_player_id {
                    return Err(EngineError::NothingToChallenge);
                }

                self.stats.total_turns += 1;
                let picked_count = self.play_pile.len();
                let mut picked = std::mem::take(&mut self.play_pile);
                self.lower_or_equal_active = false;
                self.last_play_actor = None;

                if let Some(fault) = self.pending_fault.take() {
                    // Valid catch: offender eats the entire pile and illegal direction reversals are undone.
                    let offender_id = fault.offender_id;
                    self.direction = fault.prior_direction;
                    let offender = &mut self.players[offender_id];
                    offender.hand.append(&mut picked);
                    sort_cards(&mut offender.hand);

                    if let Some(ps) = self.player_stats.get_mut(caller_player_id) {
                        ps.faults_called_valid += 1;
                    }
                    if let Some(ps) = self.player_stats.get_mut(offender_id) {
                        ps.faults_caught += 1;
                        ps.pickups += 1;
                    }
                    if self.players[caller_player_id].is_human {
                        self.stats.human_faults_called_valid += 1;
                    }
                    if self.players[offender_id].is_human {
                        self.stats.human_faults_caught += 1;
                        self.stats.human_pickups += 1;
                    }

                    events.push(GameEvent::FaultCalled {
                        caller_player_id,
                        offender_player_id: offender_id,
                        penalized_player_id: offender_id,
                        was_valid: true,
                        picked_count,
                        auto_audited: false,
                    });

                    if let Some(next_id) = self.next_active_player_from(offender_id, 1) {
                        self.current_player_id = next_id;
                    }
                } else {
                    // Mirror penalty: false alarm forces the caller to eat the discard pile!
                    let caller = &mut self.players[caller_player_id];
                    caller.hand.append(&mut picked);
                    sort_cards(&mut caller.hand);

                    if let Some(ps) = self.player_stats.get_mut(caller_player_id) {
                        ps.faults_called_false += 1;
                        ps.pickups += 1;
                    }
                    if caller.is_human {
                        self.stats.human_faults_called_false += 1;
                        self.stats.human_pickups += 1;
                    }

                    events.push(GameEvent::FaultCalled {
                        caller_player_id,
                        offender_player_id: last_actor,
                        penalized_player_id: caller_player_id,
                        was_valid: false,
                        picked_count,
                        auto_audited: false,
                    });

                    // If caller called falsely on their own turn, advance turn (identical to picking up pile).
                    if self.current_player_id == caller_player_id {
                        if let Some(next_id) = self.next_active_player_from(caller_player_id, 1) {
                            self.current_player_id = next_id;
                        }
                    }
                }
            }
        }

        self.recent_events = events.clone();
        Ok(events)
    }

    fn validate_playing_turn(&self, player_id: usize) -> Result<(), EngineError> {
        if self.phase != GamePhase::Playing {
            return Err(EngineError::WrongPhase(self.phase));
        }
        if player_id >= self.players.len() {
            return Err(EngineError::UnknownPlayer(player_id));
        }
        if self.current_player_id != player_id {
            return Err(EngineError::NotPlayersTurn(player_id));
        }
        Ok(())
    }

    /// Resolves card placement, refill, special effects, four-of-a-kind burn, escape, and turn advance.
    fn resolve_played_cards(
        &mut self,
        player_id: usize,
        cards: Vec<Card>,
        from_zone: ActiveZone,
        allow_four_of_a_kind_burn: bool,
        events: &mut Vec<GameEvent>,
    ) {
        self.stats.total_turns += 1;
        let rank = cards[0].rank;
        let count = cards.len();
        let power = self.rules.power_of(rank);
        let is_human = self.players[player_id].is_human;

        events.push(GameEvent::CardsPlayed {
            player_id,
            cards: cards.clone(),
            from_zone,
            power,
        });

        // Refill hand back to 3 cards when playing from Hand while draw pile lasts.
        if from_zone == ActiveZone::Hand {
            let player = &mut self.players[player_id];
            while player.hand.len() < 3 {
                if let Some(drawn) = self.draw_pile.pop() {
                    player.hand.push(drawn);
                } else {
                    break;
                }
            }
            sort_cards(&mut player.hand);
        }

        // Check if this player just shed their very last card.
        let player_escaped = self.check_and_mark_escape(player_id, events);

        // Handle Joker nuclear dump before touching play_pile with the Joker itself.
        let mut extra_turn = false;
        let mut advance_steps: usize = 1;

        if rank == Rank::Joker && self.rules.joker_enabled {
            let victim_id = self.next_active_player_from(player_id, 1);
            let existing_pile_count = self.play_pile.len();

            if let Some(vid) = victim_id {
                if existing_pile_count > 0 {
                    let mut dumped = std::mem::take(&mut self.play_pile);
                    let victim = &mut self.players[vid];
                    victim.hand.append(&mut dumped);
                    sort_cards(&mut victim.hand);

                    if let Some(ps) = self.player_stats.get_mut(player_id) {
                        ps.joker_dumps += 1;
                        ps.max_joker_dump_size =
                            ps.max_joker_dump_size.max(existing_pile_count as u32);
                    }
                    if is_human {
                        self.stats.human_joker_dumps += 1;
                        self.stats.human_max_joker_dump_size = self
                            .stats
                            .human_max_joker_dump_size
                            .max(existing_pile_count as u32);
                    }

                    events.push(GameEvent::JokerDumped {
                        by_player_id: player_id,
                        victim_player_id: vid,
                        dumped_count: existing_pile_count,
                    });
                    // Victim loses their turn because they received the dump.
                    advance_steps = 2;
                }
            }

            // Joker itself burns out of the game and resets constraints.
            self.burned_pile.extend(cards);
            self.lower_or_equal_active = false;
            self.last_play_actor = None;
            self.pending_fault = None;
        } else {
            // Place played cards onto the discard pile.
            self.play_pile.extend(cards);

            // Four-of-a-kind check takes precedence over normal effects (suppressed on illegal plays to preserve evidence).
            let is_four_of_a_kind = allow_four_of_a_kind_burn
                && self.rules.four_of_a_kind_burns
                && self.consecutive_top_rank_count() >= 4;

            if rank == Rank::Ten || is_four_of_a_kind {
                let reason = if rank == Rank::Ten {
                    BurnReason::TenCard
                } else {
                    BurnReason::FourOfAKind
                };
                let burned_cards = self.play_pile.len();
                self.burned_pile.append(&mut self.play_pile);
                self.lower_or_equal_active = false;
                self.last_play_actor = None;
                self.pending_fault = None;
                self.stats.piles_burned_total += 1;
                if let Some(ps) = self.player_stats.get_mut(player_id) {
                    ps.burns += 1;
                    if reason == BurnReason::FourOfAKind {
                        ps.four_of_a_kind_burns += 1;
                    }
                }
                if is_human {
                    self.stats.human_burns += 1;
                    if reason == BurnReason::FourOfAKind {
                        self.stats.human_four_of_a_kind_burns += 1;
                    }
                }
                events.push(GameEvent::PileBurned {
                    player_id,
                    burned_cards,
                    reason,
                });
                extra_turn = true;
            } else {
                match rank {
                    Rank::Two => {
                        self.lower_or_equal_active = false;
                    }
                    Rank::Three if self.rules.three_is_glass => {
                        // Glass card preserves existing `lower_or_equal_active` and effective top rank!
                    }
                    Rank::Seven if self.rules.seven_forces_lower => {
                        self.lower_or_equal_active = true;
                        events.push(GameEvent::SevenTrapSet { player_id });
                    }
                    Rank::Eight if self.rules.eight_skips => {
                        self.lower_or_equal_active = false;
                        let active_len = self.active_player_ids().len();
                        if active_len >= 2 {
                            let effective_skips = if !player_escaped && active_len == 2 {
                                1
                            } else {
                                count.min(active_len - 1)
                            };
                            let mut skipped = Vec::new();
                            for step in 1..=effective_skips {
                                if let Some(sid) = self.next_active_player_from(player_id, step) {
                                    if sid != player_id {
                                        skipped.push(sid);
                                    }
                                }
                            }
                            if !skipped.is_empty() {
                                events.push(GameEvent::PlayerSkipped {
                                    by_player_id: player_id,
                                    skipped_player_ids: skipped,
                                });
                            }
                            if !player_escaped && effective_skips >= active_len - 1 {
                                extra_turn = true;
                            } else {
                                advance_steps = 1 + effective_skips;
                            }
                        }
                    }
                    Rank::Jack if self.rules.jack_reverses => {
                        self.lower_or_equal_active = false;
                        if count % 2 == 1 {
                            self.direction = self.direction.reversed();
                            events.push(GameEvent::DirectionReversed {
                                by_player_id: player_id,
                                new_direction: self.direction,
                            });
                            // In a 2-player showdown (when player stays in game), Reverse acts like Skip -> extra turn.
                            if !player_escaped && self.active_player_ids().len() == 2 {
                                advance_steps = 2;
                            }
                        }
                    }
                    _ => {
                        // Any normal card clears an active 7 trap.
                        self.lower_or_equal_active = false;
                    }
                }
                self.last_play_actor = Some(player_id);
            }
        }

        // Check if match is over (<= 1 active players remain).
        if self.check_match_finished(events) {
            return;
        }

        // Advance turn pointer cleanly.
        if extra_turn && !player_escaped {
            self.current_player_id = player_id;
        } else if let Some(next_id) = self.next_active_player_from(player_id, advance_steps) {
            self.current_player_id = next_id;
        }
    }

    fn check_and_mark_escape(&mut self, player_id: usize, events: &mut Vec<GameEvent>) -> bool {
        if self.players[player_id].finish_rank.is_none() && self.total_cards_of(player_id) == 0 {
            let rank = self.finish_order.len() + 1;
            self.players[player_id].finish_rank = Some(rank);
            self.finish_order.push(player_id);
            events.push(GameEvent::PlayerEscaped {
                player_id,
                finish_rank: rank,
            });
            return true;
        }
        false
    }

    fn check_match_finished(&mut self, events: &mut Vec<GameEvent>) -> bool {
        let active = self.active_player_ids();
        if active.len() <= 1 {
            let loser_id = if let Some(&last_id) = active.first() {
                let rank = self.finish_order.len() + 1;
                self.players[last_id].finish_rank = Some(rank);
                self.finish_order.push(last_id);
                last_id
            } else {
                *self.finish_order.last().unwrap_or(&0)
            };

            self.phase = GamePhase::Finished;
            events.push(GameEvent::MatchFinished {
                loser_player_id: loser_id,
                finish_order: self.finish_order.clone(),
            });
            return true;
        }
        false
    }

    /// Executes a single AI bot turn if the current turn belongs to a bot.
    pub fn step_bot(&mut self) -> Result<Vec<GameEvent>, EngineError> {
        if self.phase != GamePhase::Playing {
            return Err(EngineError::WrongPhase(self.phase));
        }
        let pid = self.current_player_id;
        if self.players[pid].is_human {
            return Err(EngineError::NotPlayersTurn(pid));
        }
        let action = choose_bot_action(self, pid);
        self.apply_action(action)
    }

    /// Executes an AI-assisted move for `player_id` (used for bot seats or disconnected/AFK human takeover).
    pub fn step_bot_for(&mut self, player_id: usize) -> Result<Vec<GameEvent>, EngineError> {
        if self.phase != GamePhase::Playing {
            return Err(EngineError::WrongPhase(self.phase));
        }
        if player_id >= self.players.len() {
            return Err(EngineError::UnknownPlayer(player_id));
        }
        if self.current_player_id != player_id {
            return Err(EngineError::NotPlayersTurn(player_id));
        }
        let action = choose_bot_action(self, player_id);
        self.apply_action(action)
    }

    /// Auto-confirms every seat still unready during `SwapSetup` (e.g., on multiplayer swap timeout).
    pub fn confirm_all_unready(&mut self) -> Result<Vec<GameEvent>, EngineError> {
        if self.phase != GamePhase::SwapSetup {
            return Err(EngineError::WrongPhase(self.phase));
        }
        let unready_ids: Vec<usize> = self
            .players
            .iter()
            .filter(|p| !p.swap_ready)
            .map(|p| p.id)
            .collect();
        let mut all_events = Vec::new();
        for pid in unready_ids {
            all_events.extend(self.apply_action(GameAction::ConfirmSetup { player_id: pid })?);
        }
        Ok(all_events)
    }

    /// Instantaneously simulates remaining bot turns to completion (used after human escapes offline!).
    pub fn simulate_to_finish(&mut self) -> Result<Vec<GameEvent>, EngineError> {
        if self.phase == GamePhase::SwapSetup {
            self.confirm_all_unready()?;
        }

        let mut all_events = Vec::new();
        let mut steps = 0;

        while self.phase == GamePhase::Playing && steps < MAX_SIMULATION_STEPS {
            steps += 1;
            let pid = self.current_player_id;
            let action = choose_bot_action(self, pid);
            let step_events = self.apply_action(action)?;
            all_events.extend(step_events);
        }

        if self.phase != GamePhase::Finished {
            return Err(EngineError::SimulationStepLimitExceeded);
        }

        let tail_start = all_events.len().saturating_sub(24);
        self.recent_events = all_events[tail_start..].to_vec();
        Ok(self.recent_events.clone())
    }

    /// Produces a fog-of-war-safe public snapshot for offline single-human mode.
    pub fn snapshot(&self, mask_opponents: bool) -> GameSnapshot {
        self.snapshot_for(self.human_player_id(), mask_opponents, false)
    }

    /// Produces a strictly viewer-scoped fog-of-war snapshot safe for authoritative multiplayer fanout.
    ///
    /// When `mask_opponents` is true and the match is not finished:
    /// - Only `viewer_id`'s hand is populated; every other seat (including other humans) receives an empty hand.
    /// - Opponent `SwapPerformed` events are omitted from `last_events`.
    /// - `human_bluffs_passed` is scrubbed to `0` until `Finished` so `PendingFault` history never leaks.
    ///
    /// When `mask_seed` is true and the match is not finished:
    /// - `seed` is zeroed in both `GameSnapshot` and `GameEvent::MatchStarted` to prevent RNG deck reconstruction.
    pub fn snapshot_for(
        &self,
        viewer_id: Option<usize>,
        mask_opponents: bool,
        mask_seed: bool,
    ) -> GameSnapshot {
        let is_live_masked = mask_opponents && self.phase != GamePhase::Finished;
        let hide_seed = mask_seed && self.phase != GamePhase::Finished;

        let human_escaped = viewer_id
            .and_then(|id| self.players.get(id))
            .is_some_and(|p| p.finish_rank.is_some());

        let effective_rank = self.effective_top_rank();
        let mode = if effective_rank.is_none() {
            ConstraintMode::Any
        } else if self.lower_or_equal_active && self.rules.seven_forces_lower {
            ConstraintMode::AtMostSeven
        } else {
            ConstraintMode::AtLeast
        };

        let pile_constraint = PileConstraint {
            mode,
            effective_rank,
            top_card: self.play_pile.last().copied(),
            pile_count: self.play_pile.len(),
            burned_count: self.burned_pile.len(),
            draw_count: self.draw_pile.len(),
            consecutive_top_rank_count: self.consecutive_top_rank_count(),
        };

        let preview_start = self.play_pile.len().saturating_sub(5);
        let play_pile_preview = self.play_pile[preview_start..].to_vec();

        let players: Vec<PlayerView> = self
            .players
            .iter()
            .map(|p| {
                let face_down_slots = [
                    p.face_down[0].is_some(),
                    p.face_down[1].is_some(),
                    p.face_down[2].is_some(),
                ];
                let face_down_count = face_down_slots.iter().filter(|&&b| b).count();
                let show_hand = viewer_id == Some(p.id) || !is_live_masked;
                PlayerView {
                    id: p.id,
                    name: p.name.clone(),
                    is_human: p.is_human,
                    bot_profile: p.bot_profile,
                    hand: if show_hand {
                        p.hand.clone()
                    } else {
                        Vec::new()
                    },
                    hand_count: p.hand.len(),
                    face_up: p.face_up.clone(),
                    face_down_slots,
                    face_down_count,
                    total_cards: p.hand.len() + p.face_up.len() + face_down_count,
                    active_zone: self.active_zone_of(p.id),
                    finish_rank: p.finish_rank,
                    swap_ready: p.swap_ready,
                }
            })
            .collect();

        let legal_moves = self.compute_human_legal_moves(viewer_id);
        let loser_player_id = if self.phase == GamePhase::Finished {
            self.finish_order.last().copied()
        } else {
            None
        };

        let projected_stats = if let Some(ps) = viewer_id.and_then(|id| self.player_stats.get(id)) {
            MatchStats {
                total_turns: self.stats.total_turns,
                piles_burned_total: self.stats.piles_burned_total,
                human_burns: ps.burns,
                human_four_of_a_kind_burns: ps.four_of_a_kind_burns,
                human_joker_dumps: ps.joker_dumps,
                human_max_joker_dump_size: ps.max_joker_dump_size,
                human_blind_flips_won: ps.blind_flips_won,
                human_blind_flips_failed: ps.blind_flips_failed,
                human_combos_played: ps.combos_played,
                human_pickups: ps.pickups,
                human_faults_called_valid: ps.faults_called_valid,
                human_faults_called_false: ps.faults_called_false,
                human_faults_caught: ps.faults_caught,
                human_bluffs_passed: if is_live_masked { 0 } else { ps.bluffs_passed },
            }
        } else {
            let mut s = self.stats.clone();
            if is_live_masked {
                s.human_bluffs_passed = 0;
            }
            s
        };

        let last_events: Vec<GameEvent> = self
            .recent_events
            .iter()
            .filter_map(|ev| match ev {
                GameEvent::MatchStarted {
                    seed,
                    player_count,
                    deck_count,
                } => Some(GameEvent::MatchStarted {
                    seed: if hide_seed { 0 } else { *seed },
                    player_count: *player_count,
                    deck_count: *deck_count,
                }),
                GameEvent::SwapPerformed { player_id, .. }
                    if is_live_masked && viewer_id != Some(*player_id) =>
                {
                    None
                }
                other => Some(other.clone()),
            })
            .collect();

        GameSnapshot {
            seed: if hide_seed { 0 } else { self.seed },
            rules: self.rules.clone(),
            phase: self.phase,
            direction: self.direction,
            current_player_id: self.current_player_id,
            human_player_id: viewer_id,
            human_escaped,
            pile_constraint,
            play_pile_preview,
            players,
            finish_order: self.finish_order.clone(),
            loser_player_id,
            legal_moves,
            stats: projected_stats,
            last_events,
        }
    }

    fn compute_human_legal_moves(&self, human_id: Option<usize>) -> LegalMovesSummary {
        let Some(hid) = human_id else {
            return LegalMovesSummary::default();
        };

        let active_zone = self.active_zone_of(hid);
        let human_escaped = self.players[hid].finish_rank.is_some();
        let can_call_fault = self.rules.strict_mode
            && self.phase == GamePhase::Playing
            && !human_escaped
            && !self.play_pile.is_empty()
            && self.last_play_actor.is_some_and(|actor| actor != hid);

        if self.phase != GamePhase::Playing || self.current_player_id != hid {
            return LegalMovesSummary {
                is_human_turn: false,
                active_zone: Some(active_zone),
                can_call_fault,
                ..LegalMovesSummary::default()
            };
        }

        let p = &self.players[hid];
        match active_zone {
            ActiveZone::Hand => {
                let playable_card_ids: Vec<u16> = if self.rules.strict_mode {
                    p.hand.iter().map(|c| c.id).collect()
                } else {
                    p.hand
                        .iter()
                        .filter(|c| self.is_rank_playable(c.rank))
                        .map(|c| c.id)
                        .collect()
                };
                let can_pick_up_pile = !self.play_pile.is_empty();
                let must_pick_up =
                    !self.rules.strict_mode && playable_card_ids.is_empty() && can_pick_up_pile;
                LegalMovesSummary {
                    is_human_turn: true,
                    active_zone: Some(ActiveZone::Hand),
                    playable_card_ids,
                    playable_face_down_slots: Vec::new(),
                    can_pick_up_pile,
                    must_pick_up,
                    can_call_fault,
                }
            }
            ActiveZone::FaceUp => {
                let playable_card_ids: Vec<u16> = if self.rules.strict_mode {
                    p.face_up.iter().map(|c| c.id).collect()
                } else {
                    p.face_up
                        .iter()
                        .filter(|c| self.is_rank_playable(c.rank))
                        .map(|c| c.id)
                        .collect()
                };
                let can_pick_up_pile = !self.play_pile.is_empty();
                let must_pick_up =
                    !self.rules.strict_mode && playable_card_ids.is_empty() && can_pick_up_pile;
                LegalMovesSummary {
                    is_human_turn: true,
                    active_zone: Some(ActiveZone::FaceUp),
                    playable_card_ids,
                    playable_face_down_slots: Vec::new(),
                    can_pick_up_pile,
                    must_pick_up,
                    can_call_fault,
                }
            }
            ActiveZone::FaceDown => {
                let playable_face_down_slots: Vec<usize> = p
                    .face_down
                    .iter()
                    .enumerate()
                    .filter_map(|(i, slot)| slot.map(|_| i))
                    .collect();
                LegalMovesSummary {
                    is_human_turn: true,
                    active_zone: Some(ActiveZone::FaceDown),
                    playable_card_ids: Vec::new(),
                    playable_face_down_slots,
                    can_pick_up_pile: false,
                    must_pick_up: false,
                    can_call_fault,
                }
            }
            ActiveZone::Escaped => LegalMovesSummary {
                is_human_turn: false,
                active_zone: Some(ActiveZone::Escaped),
                can_call_fault: false,
                ..LegalMovesSummary::default()
            },
        }
    }
}

/// Keeps a player's cards sorted neatly by rank ascending, then suit/id.
fn sort_cards(cards: &mut [Card]) {
    cards.sort_by_key(|c| (c.rank.value(), c.id));
}

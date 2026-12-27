//! Rule presets and configurable house rules for Chilean Carecaca and Shithead variants.

use crate::card::Rank;
use serde::{Deserialize, Serialize};

/// Pre-configured ruleset templates selectable in the match lobby.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum RulePreset {
    /// Authentic Chilean Carecaca: 2 Reset, 7 Lower-or-Equal, 8 Skip, 10 Burn, J Reverse, Joker Nuclear Dump.
    ChileanClassic,
    /// International Shithead / Palace: 2 Reset, 3 Glass (transparent), 7 Lower-or-Equal, 10 Burn, no Jokers.
    InternationalPalace,
    /// High-volatility Chaos table: every power card active including Glass 3, 8 Skip, J Reverse, and Jokers.
    ChaosSobremesa,
}

/// Explicit house rules governing card powers and deck configuration.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct HouseRules {
    pub preset: RulePreset,
    /// When enabled, 3 is transparent ("Glass") and inherits the effective rank beneath it.
    pub three_is_glass: bool,
    /// When enabled, 7 forces the next non-reset play to be <= 7.
    pub seven_forces_lower: bool,
    /// When enabled, each 8 played skips one upcoming active player.
    pub eight_skips: bool,
    /// When enabled, Jack reverses turn direction (acts as extra turn in 2-player).
    pub jack_reverses: bool,
    /// When enabled, Jokers are included and dump the discard pile onto the next player.
    pub joker_enabled: bool,
    /// When enabled, four consecutive cards of the same rank burn the pile and grant an extra turn.
    pub four_of_a_kind_burns: bool,
    /// When enabled, players may swap cards between hand and face-up row before turn 1.
    pub allow_pregame_swap: bool,
    /// Number of 52-card decks (`0` auto-scales: 1 deck for 2–4 players, 2 decks for 5–6 players).
    pub deck_count: u8,
    /// Competitive zero-aid mode: illegal plays are permitted and remain live until challenged (`CallFault`) or covered.
    #[serde(default)]
    pub strict_mode: bool,
}

impl Default for HouseRules {
    fn default() -> Self {
        Self::from_preset(RulePreset::ChileanClassic)
    }
}

impl HouseRules {
    /// Creates a `HouseRules` configuration from a named preset.
    pub fn from_preset(preset: RulePreset) -> Self {
        match preset {
            RulePreset::ChileanClassic => Self {
                preset,
                three_is_glass: false,
                seven_forces_lower: true,
                eight_skips: true,
                jack_reverses: true,
                joker_enabled: true,
                four_of_a_kind_burns: true,
                allow_pregame_swap: true,
                deck_count: 0,
                strict_mode: false,
            },
            RulePreset::InternationalPalace => Self {
                preset,
                three_is_glass: true,
                seven_forces_lower: true,
                eight_skips: false,
                jack_reverses: false,
                joker_enabled: false,
                four_of_a_kind_burns: true,
                allow_pregame_swap: true,
                deck_count: 0,
                strict_mode: false,
            },
            RulePreset::ChaosSobremesa => Self {
                preset,
                three_is_glass: true,
                seven_forces_lower: true,
                eight_skips: true,
                jack_reverses: true,
                joker_enabled: true,
                four_of_a_kind_burns: true,
                allow_pregame_swap: true,
                deck_count: 0,
                strict_mode: false,
            },
        }
    }

    /// Resolves effective deck count for a given number of seated players,
    /// guaranteeing enough cards to deal 9 cards to every seat.
    pub fn effective_deck_count(&self, player_count: usize) -> u8 {
        let cards_per_deck = if self.joker_enabled { 54 } else { 52 };
        let min_decks: u8 = if player_count * 9 > cards_per_deck {
            2
        } else {
            1
        };
        if self.deck_count > 0 {
            return self.deck_count.clamp(min_decks, 2);
        }
        if player_count >= 5 {
            2
        } else {
            min_decks
        }
    }

    /// Returns whether `rank` can be played regardless of the current pile top or `<= 7` constraint.
    pub fn is_always_playable(&self, rank: Rank) -> bool {
        matches!(rank, Rank::Two | Rank::Ten)
            || (rank == Rank::Three && self.three_is_glass)
            || (rank == Rank::Joker && self.joker_enabled)
    }

    /// Returns the semantic power tag of a rank under these house rules, if any.
    pub fn power_of(&self, rank: Rank) -> Option<CardPower> {
        match rank {
            Rank::Two => Some(CardPower::Reset),
            Rank::Three if self.three_is_glass => Some(CardPower::Glass),
            Rank::Seven if self.seven_forces_lower => Some(CardPower::LowerTrap),
            Rank::Eight if self.eight_skips => Some(CardPower::Skip),
            Rank::Ten => Some(CardPower::Burn),
            Rank::Jack if self.jack_reverses => Some(CardPower::Reverse),
            Rank::Joker if self.joker_enabled => Some(CardPower::JokerDump),
            _ => None,
        }
    }
}

/// Active special ability carried by a card under the current ruleset.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum CardPower {
    Reset,
    Glass,
    LowerTrap,
    Skip,
    Burn,
    Reverse,
    JokerDump,
}

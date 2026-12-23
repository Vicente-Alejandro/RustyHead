//! Deterministic card types, ranks, suits, and deck generation for RustyHead.

use serde::{Deserialize, Serialize};
use std::fmt;

/// Standard four French playing card suits.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Suit {
    Spades,
    Hearts,
    Diamonds,
    Clubs,
}

impl Suit {
    /// Returns all four standard suits in deterministic order.
    pub const ALL: [Suit; 4] = [Suit::Spades, Suit::Hearts, Suit::Diamonds, Suit::Clubs];
}

/// Playing card rank ordered by standard Carecaca comparison strength.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Rank {
    Two = 2,
    Three = 3,
    Four = 4,
    Five = 5,
    Six = 6,
    Seven = 7,
    Eight = 8,
    Nine = 9,
    Ten = 10,
    Jack = 11,
    Queen = 12,
    King = 13,
    Ace = 14,
    Joker = 15,
}

impl Rank {
    /// All standard non-Joker ranks in ascending order.
    pub const STANDARD: [Rank; 13] = [
        Rank::Two,
        Rank::Three,
        Rank::Four,
        Rank::Five,
        Rank::Six,
        Rank::Seven,
        Rank::Eight,
        Rank::Nine,
        Rank::Ten,
        Rank::Jack,
        Rank::Queen,
        Rank::King,
        Rank::Ace,
    ];

    /// Numeric comparison value (2..=14 for standard cards, 15 for Joker).
    pub const fn value(self) -> u8 {
        self as u8
    }

    /// Short display label used in logs and compact UI badges.
    pub const fn label(self) -> &'static str {
        match self {
            Rank::Two => "2",
            Rank::Three => "3",
            Rank::Four => "4",
            Rank::Five => "5",
            Rank::Six => "6",
            Rank::Seven => "7",
            Rank::Eight => "8",
            Rank::Nine => "9",
            Rank::Ten => "10",
            Rank::Jack => "J",
            Rank::Queen => "Q",
            Rank::King => "K",
            Rank::Ace => "A",
            Rank::Joker => "JOKER",
        }
    }
}

impl fmt::Display for Rank {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(self.label())
    }
}

/// A unique playing card instance within a match.
///
/// Each card carries a match-unique `id` so multi-deck games (5–6 players)
/// can disambiguate duplicate rank/suit pairs cleanly during selection and animation.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub struct Card {
    pub id: u16,
    pub rank: Rank,
    pub suit: Option<Suit>,
    /// Distinguishes deck index (0 or 1) in multi-deck games.
    pub deck_index: u8,
}

impl Card {
    /// Constructs a standard suited playing card.
    pub const fn standard(id: u16, rank: Rank, suit: Suit, deck_index: u8) -> Self {
        Self {
            id,
            rank,
            suit: Some(suit),
            deck_index,
        }
    }

    /// Constructs a Joker card (no suit).
    pub const fn joker(id: u16, deck_index: u8) -> Self {
        Self {
            id,
            rank: Rank::Joker,
            suit: None,
            deck_index,
        }
    }
}

/// Builds an unshuffled deck of `deck_count` standard 52-card decks,
/// optionally including 2 Jokers per deck.
pub fn build_deck(deck_count: u8, include_jokers: bool) -> Vec<Card> {
    let decks = deck_count.max(1);
    let mut cards = Vec::with_capacity(usize::from(decks) * if include_jokers { 54 } else { 52 });
    let mut next_id: u16 = 1;

    for deck_idx in 0..decks {
        for suit in Suit::ALL {
            for rank in Rank::STANDARD {
                cards.push(Card::standard(next_id, rank, suit, deck_idx));
                next_id += 1;
            }
        }
        if include_jokers {
            for _ in 0..2 {
                cards.push(Card::joker(next_id, deck_idx));
                next_id += 1;
            }
        }
    }

    cards
}

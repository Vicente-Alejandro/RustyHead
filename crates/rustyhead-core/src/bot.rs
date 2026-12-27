//! AI bot archetypes and tactical decision heuristics for RustyHead.

use crate::card::{Card, Rank};
use crate::engine::{ActiveZone, ConstraintMode, GameAction, GameState};
use crate::rules::HouseRules;
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

/// Five distinct AI bot personalities with unique playstyles and risk appetites.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum BotProfile {
    /// Calculates efficient low-card shedding, hoards 2s/10s/Jokers for endgame defense.
    Shark,
    /// Loves special cards, multi-card slams, 7-traps, and early Jokers to destabilize the table.
    Chaos,
    /// Conservative hoarder; avoids burning early and stacks strong cards in the face-up row.
    Turtle,
    /// Aggressive tempo player; slams highest combos and pressures opponents with rapid turn flow.
    Gambler,
    /// Optimal tabletop tactician: tracks pile size, opponent card counts, and 4-of-a-kind burn setups.
    Grandmaster,
}

impl BotProfile {
    /// Default ordered roster of bot archetypes for filling 1..5 AI seats.
    pub const ROSTER: [BotProfile; 5] = [
        BotProfile::Shark,
        BotProfile::Chaos,
        BotProfile::Turtle,
        BotProfile::Gambler,
        BotProfile::Grandmaster,
    ];

    /// Default character display name for each archetype.
    pub const fn default_name(self) -> &'static str {
        match self {
            BotProfile::Shark => "Mateo 'El Tiburón'",
            BotProfile::Chaos => "Cami 'La Chispa'",
            BotProfile::Turtle => "Don Héctor",
            BotProfile::Gambler => "Nico 'All-In'",
            BotProfile::Grandmaster => "Sofía 'La Maestra'",
        }
    }
}

/// Evaluates how valuable a card is to keep in the face-up reserve row during pre-game swap.
pub fn face_up_strength(card: Card, rules: &HouseRules, profile: BotProfile) -> i32 {
    let base = match card.rank {
        Rank::Ten => 120,
        Rank::Joker if rules.joker_enabled => 115,
        Rank::Two => 105,
        Rank::Three if rules.three_is_glass => 92,
        Rank::Ace => 84,
        Rank::King => 74,
        Rank::Queen => 66,
        Rank::Jack => {
            if rules.jack_reverses {
                68
            } else {
                58
            }
        }
        Rank::Eight if rules.eight_skips => 64,
        Rank::Seven if rules.seven_forces_lower => 62,
        Rank::Nine => 48,
        Rank::Six => 36,
        Rank::Five => 30,
        Rank::Four => 24,
        Rank::Three => 18,
        _ => 40,
    };

    match profile {
        BotProfile::Chaos if card.rank == Rank::Seven || card.rank == Rank::Joker => base + 25,
        BotProfile::Turtle if card.rank == Rank::Ten || card.rank == Rank::Two => base + 20,
        BotProfile::Gambler if card.rank == Rank::Ace || card.rank == Rank::King => base + 15,
        _ => base,
    }
}

/// Optimizes a bot's initial hand vs face-up arrangement in place during pre-game setup.
pub fn optimize_bot_face_up(
    hand: &mut Vec<Card>,
    face_up: &mut Vec<Card>,
    rules: &HouseRules,
    profile: BotProfile,
) {
    let mut combined = Vec::with_capacity(hand.len() + face_up.len());
    combined.append(hand);
    combined.append(face_up);

    // Sort ascending by reserve strength so the strongest 3 go into face_up.
    combined.sort_by_key(|c| (face_up_strength(*c, rules, profile), c.rank.value(), c.id));

    let split_idx = combined.len().saturating_sub(3);
    let best_face_up = combined.split_off(split_idx);
    *hand = combined;
    *face_up = best_face_up;
}

/// Deterministic SplitMix64 percentage roll in `0..100` for pure bot decision variance.
fn det_roll_pct(seed: u64, turns: u32, salt: u64) -> u8 {
    let mut z = seed
        .wrapping_add((turns as u64).wrapping_mul(0x9E37_79B9_7F4A_7C15))
        .wrapping_add(salt.wrapping_mul(0xBF58_476D_1CE4_E5B9));
    z = (z ^ (z >> 30)).wrapping_mul(0xBF58_476D_1CE4_E5B9);
    z = (z ^ (z >> 27)).wrapping_mul(0x94D0_49BB_1331_11EB);
    z ^= z >> 31;
    (z % 100) as u8
}

/// Selects the next deterministic action for the active AI bot.
pub fn choose_bot_action(state: &GameState, player_id: usize) -> GameAction {
    let player = &state.players[player_id];
    let profile = player.bot_profile.unwrap_or(BotProfile::Shark);
    let zone = state.active_zone_of(player_id);

    // Strict Mode: calibrated single-roll vigilance check when an uncalled opponent fault rests on the pile.
    if state.rules.strict_mode && zone != ActiveZone::Escaped && !state.play_pile.is_empty() {
        if let Some(fault) = &state.pending_fault {
            if fault.offender_id != player_id
                && state
                    .last_play_actor
                    .is_some_and(|actor| actor != player_id)
            {
                let catch_pct: u8 = if state.stats.total_turns >= 100 {
                    100
                } else {
                    let base: i32 = match fault.anchor_mode {
                        ConstraintMode::AtMostSeven => 46,
                        ConstraintMode::AtLeast => {
                            let gap = fault
                                .anchor_rank
                                .map(|a| a.value().saturating_sub(fault.played_rank.value()))
                                .unwrap_or(2);
                            if gap >= 4 {
                                72
                            } else {
                                54
                            }
                        }
                        ConstraintMode::Any => 45,
                    };
                    let profile_mod: i32 = match profile {
                        BotProfile::Grandmaster => 14,
                        BotProfile::Shark => 6,
                        BotProfile::Turtle => 2,
                        BotProfile::Gambler => -10,
                        BotProfile::Chaos => -14,
                    };
                    let watching_bots = state
                        .players
                        .iter()
                        .filter(|p| {
                            !p.is_human && p.finish_rank.is_none() && p.id != fault.offender_id
                        })
                        .count();
                    let crowd_bonus = ((watching_bots.saturating_sub(1) as i32) * 4).min(12);
                    (base + profile_mod + crowd_bonus).clamp(25, 85) as u8
                };

                let roll = det_roll_pct(
                    state.seed,
                    state.stats.total_turns,
                    (player_id as u64) * 31 + 17,
                );
                if roll < catch_pct {
                    return GameAction::CallFault {
                        caller_player_id: player_id,
                    };
                }
            }
        }
    }

    match zone {
        ActiveZone::Escaped => GameAction::PickUpPile { player_id },
        ActiveZone::FaceDown => {
            // Pick the first remaining occupied blind slot (deterministic by slot index).
            let slot = player
                .face_down
                .iter()
                .enumerate()
                .find_map(|(idx, slot)| slot.map(|_| idx))
                .unwrap_or(0);
            GameAction::PlayFaceDown {
                player_id,
                slot_index: slot,
            }
        }
        ActiveZone::Hand | ActiveZone::FaceUp => {
            let source = match zone {
                ActiveZone::Hand => &player.hand,
                ActiveZone::FaceUp => &player.face_up,
                _ => unreachable!(),
            };

            let mut groups: BTreeMap<Rank, Vec<u16>> = BTreeMap::new();
            for card in source {
                if state.is_rank_playable(card.rank) {
                    groups.entry(card.rank).or_default().push(card.id);
                }
            }

            if groups.is_empty() {
                // Strict Mode: trapped bots occasionally slip an illegal card onto the pile
                // (decays to 0% after turn 100 or <= 2 cards so matches always converge cleanly).
                if state.rules.strict_mode
                    && !state.play_pile.is_empty()
                    && state.stats.total_turns < 100
                    && state.total_cards_of(player_id) > 2
                    && !source.is_empty()
                {
                    let slip_pct: u8 = match profile {
                        BotProfile::Chaos => 13,
                        BotProfile::Gambler => 12,
                        BotProfile::Shark => 8,
                        BotProfile::Turtle => 6,
                        BotProfile::Grandmaster => 4,
                    };
                    let roll = det_roll_pct(
                        state.seed,
                        state.stats.total_turns,
                        (player_id as u64) * 53 + 91,
                    );
                    if roll < slip_pct {
                        // Pick the highest plausible card to try sneaking onto the pile.
                        if let Some(bluff_card) =
                            source.iter().max_by_key(|c| (c.rank.value(), c.id))
                        {
                            return GameAction::PlayCards {
                                player_id,
                                card_ids: vec![bluff_card.id],
                            };
                        }
                    }
                }
                return GameAction::PickUpPile { player_id };
            }

            let pile_len = state.play_pile.len();
            let top_same_count = state.consecutive_top_rank_count();
            let top_rank = state.play_pile.last().map(|c| c.rank);
            let next_opponent_cards = state
                .next_active_player_from(player_id, 1)
                .map(|nid| state.total_cards_of(nid))
                .unwrap_or(9);

            let mut best_rank: Option<Rank> = None;
            let mut best_score = i32::MIN;
            let mut best_cards: Vec<u16> = Vec::new();

            let active_count = state.active_player_ids().len();

            let lowest_playable_normal = groups
                .keys()
                .copied()
                .filter(|r| !state.rules.is_always_playable(*r))
                .map(|r| r.value())
                .min()
                .unwrap_or(u8::MAX);

            for (rank, ids) in &groups {
                let is_non_stacking_power =
                    *rank == Rank::Ten || (*rank == Rank::Joker && state.rules.joker_enabled);
                let completes_four = !is_non_stacking_power
                    && state.rules.four_of_a_kind_burns
                    && (ids.len() >= 4
                        || (top_rank == Some(*rank)
                            && usize::from(top_same_count) + ids.len() >= 4));

                let candidate_cards = select_cards_to_play(
                    *rank,
                    ids,
                    completes_four,
                    ids.len() == source.len(),
                    active_count,
                    &state.rules,
                    profile,
                );
                let played_count = candidate_cards.len();

                let mut score = score_candidate_play(
                    *rank,
                    played_count,
                    completes_four,
                    pile_len,
                    next_opponent_cards,
                    source.len(),
                    active_count,
                    top_rank == Some(*rank),
                    rank.value() == lowest_playable_normal,
                    &state.rules,
                    profile,
                );

                // Huge bonus for emptying the current zone outright.
                if played_count == source.len() {
                    score += 500;
                }

                // Deterministic variation in extended rallies so two bots never lock into a symmetric cycle.
                if state.stats.total_turns > 120 {
                    let spread: u64 = if state.stats.total_turns > 250 {
                        120
                    } else {
                        40
                    };
                    let mix = (state.stats.total_turns as u64).wrapping_mul(0x9E37_79B9_7F4A_7C15)
                        ^ ((player_id as u64).wrapping_mul(0xBF58_476D))
                        ^ (u64::from(rank.value()).wrapping_mul(0x94D0_49BB));
                    score += ((mix >> 17) % spread) as i32;
                }

                if score > best_score {
                    best_score = score;
                    best_rank = Some(*rank);
                    best_cards = candidate_cards;
                }
            }

            if best_rank.is_some() && !best_cards.is_empty() {
                GameAction::PlayCards {
                    player_id,
                    card_ids: best_cards,
                }
            } else {
                GameAction::PickUpPile { player_id }
            }
        }
    }
}

fn select_cards_to_play(
    rank: Rank,
    available_ids: &[u16],
    completes_four: bool,
    empties_zone: bool,
    active_count: usize,
    rules: &HouseRules,
    profile: BotProfile,
) -> Vec<u16> {
    if completes_four || empties_zone || available_ids.len() == 1 {
        return available_ids.to_vec();
    }

    // Never waste multiple 10s, 2s, Jokers, Glass 3s, or Aces on a single turn when one dominates the pile.
    let is_single_use_power = matches!(rank, Rank::Two | Rank::Ten | Rank::Ace)
        || (rank == Rank::Joker && rules.joker_enabled)
        || (rank == Rank::Three && rules.three_is_glass);

    if is_single_use_power {
        return vec![available_ids[0]];
    }

    // For Jacks (reverse): in 2-player, playing an even count cancels the extra turn.
    if rank == Rank::Jack && rules.jack_reverses && available_ids.len().is_multiple_of(2) {
        if active_count == 2 {
            return vec![available_ids[0]];
        }
        return match profile {
            BotProfile::Gambler | BotProfile::Chaos => available_ids.to_vec(),
            _ => vec![available_ids[0]],
        };
    }

    // Normal cards and 8s (multi-skip): dump all duplicates at once to shed faster!
    available_ids.to_vec()
}

#[allow(clippy::too_many_arguments)]
fn score_candidate_play(
    rank: Rank,
    count: usize,
    completes_four: bool,
    pile_len: usize,
    next_opponent_cards: usize,
    own_zone_len: usize,
    active_count: usize,
    matches_pile_top: bool,
    is_lowest_normal: bool,
    rules: &HouseRules,
    profile: BotProfile,
) -> i32 {
    if completes_four {
        // Four-of-a-kind burn grants an extra turn and deletes the pile: almost always best.
        return 450 + (pile_len as i32 * 4);
    }

    let is_always = rules.is_always_playable(rank);
    let count_bonus = (count as i32 - 1) * 34;

    // Non-special cards: shed low-to-high so Aces/Kings act as finishers instead of ping-pong gifts.
    if !is_always {
        let mut score = 165 - i32::from(rank.value()) * 7 + count_bonus;

        // Matching the top rank builds toward a 4-of-a-kind burn.
        if matches_pile_top && rules.four_of_a_kind_burns {
            score += 24;
        }

        // Avoid leading with Aces on an empty pile while still holding lower cards.
        if rank == Rank::Ace && pile_len == 0 && own_zone_len > count {
            score -= 45;
        }

        // In a 2-player showdown, Skip (8) and Reverse (odd J) grant a free extra turn —
        // but only prioritize them once lower cards are cleared so we don't strand low cards!
        let grants_duel_extra_turn = active_count == 2
            && is_lowest_normal
            && ((rank == Rank::Eight && rules.eight_skips)
                || (rank == Rank::Jack && rules.jack_reverses));
        if grants_duel_extra_turn {
            score += 65;
        }

        if rank == Rank::Seven && rules.seven_forces_lower {
            score += match profile {
                BotProfile::Chaos => 40,
                BotProfile::Grandmaster if next_opponent_cards <= 4 => 35,
                BotProfile::Turtle => -15,
                _ => 10,
            };
        } else if rank == Rank::Eight && rules.eight_skips {
            score += match profile {
                BotProfile::Chaos | BotProfile::Gambler => 25,
                BotProfile::Grandmaster if next_opponent_cards <= 3 => 40,
                _ => 8,
            };
        } else if rank == Rank::Jack && rules.jack_reverses {
            score += match profile {
                BotProfile::Chaos => 22,
                BotProfile::Grandmaster if next_opponent_cards <= 2 => 30,
                _ => 4,
            };
        } else if profile == BotProfile::Gambler && pile_len > 0 {
            score += i32::from(rank.value()) * 2 + count_bonus;
        }

        return score;
    }

    // Special always-playable cards (2, Glass 3, 10, Joker): conserve unless pile is threatening
    // or opponent is about to escape. Avoid wasting them on an empty pile unless emptying the zone.
    if pile_len == 0 && own_zone_len > count {
        return -35;
    }

    match rank {
        Rank::Three if rules.three_is_glass => match profile {
            BotProfile::Chaos => 45,
            _ => 25,
        },
        Rank::Two => match profile {
            BotProfile::Turtle => 10,
            BotProfile::Chaos => 35,
            _ => 20,
        },
        Rank::Ten => {
            let pile_pressure = (pile_len as i32) * 8;
            match profile {
                BotProfile::Grandmaster => 15 + pile_pressure,
                BotProfile::Shark => 10 + pile_pressure,
                BotProfile::Chaos => 45 + pile_pressure,
                BotProfile::Turtle => 5 + pile_pressure,
                BotProfile::Gambler => 30 + pile_pressure,
            }
        }
        Rank::Joker => {
            if pile_len == 0 {
                return -40; // Avoid wasting a Joker on an empty pile.
            }
            let victim_threat = if next_opponent_cards <= 3 { 70 } else { 0 };
            let pile_value = (pile_len as i32) * 10;
            match profile {
                BotProfile::Chaos => 65 + pile_value + victim_threat,
                BotProfile::Grandmaster => 20 + pile_value + victim_threat,
                BotProfile::Shark => 15 + pile_value + victim_threat,
                BotProfile::Gambler => 50 + pile_value,
                BotProfile::Turtle => 5 + pile_value + victim_threat / 2,
            }
        }
        _ => 10,
    }
}

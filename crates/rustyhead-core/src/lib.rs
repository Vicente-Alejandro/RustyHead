//! `rustyhead-core`: Deterministic Chilean Carecaca (Shithead / Palace) game engine and bot AI.

pub mod bot;
pub mod card;
pub mod engine;
pub mod rng;
pub mod rules;

pub use bot::BotProfile;
pub use card::{Card, Rank, Suit};
pub use engine::{
    ActiveZone, BurnReason, ConstraintMode, EngineError, GameAction, GameEvent, GamePhase,
    GameSnapshot, GameState, LegalMovesSummary, MatchConfig, MatchStats, PileConstraint,
    PlayerMatchStats, PlayerView, SeatConfig, TurnDirection,
};
pub use rules::{CardPower, HouseRules, RulePreset};

#[cfg(test)]
mod tests {
    use super::*;

    fn sample_seats(count: usize, with_human: bool) -> Vec<SeatConfig> {
        let mut seats = Vec::with_capacity(count);
        for i in 0..count {
            if i == 0 && with_human {
                seats.push(SeatConfig {
                    name: "You".to_string(),
                    is_human: true,
                    bot_profile: None,
                });
            } else {
                let profile = BotProfile::ROSTER[(i) % BotProfile::ROSTER.len()];
                seats.push(SeatConfig {
                    name: profile.default_name().to_string(),
                    is_human: false,
                    bot_profile: Some(profile),
                });
            }
        }
        seats
    }

    #[test]
    fn deals_9_cards_per_player_and_auto_scales_two_decks_for_six_players() {
        let cfg = MatchConfig {
            seed: 42,
            rules: HouseRules::from_preset(RulePreset::ChileanClassic),
            seats: sample_seats(6, true),
        };
        let state = GameState::new(cfg).expect("match initializes");
        assert_eq!(state.players.len(), 6);
        for p in &state.players {
            assert_eq!(p.hand.len(), 3);
            assert_eq!(p.face_up.len(), 3);
            assert_eq!(p.face_down.iter().filter(|c| c.is_some()).count(), 3);
        }
        // 2 decks * 54 cards = 108; 6 * 9 = 54 dealt => 54 left in draw pile!
        assert_eq!(state.draw_pile.len(), 54);
        assert_eq!(state.phase, GamePhase::SwapSetup);
    }

    #[test]
    fn swap_phase_exchanges_cards_and_locks_into_playing() {
        let cfg = MatchConfig {
            seed: 7,
            rules: HouseRules::from_preset(RulePreset::ChileanClassic),
            seats: sample_seats(3, true),
        };
        let mut state = GameState::new(cfg).unwrap();
        let h_card = state.players[0].hand[0];
        let fu_card = state.players[0].face_up[0];

        let events = state
            .apply_action(GameAction::SwapCard {
                player_id: 0,
                hand_card_id: h_card.id,
                face_up_card_id: fu_card.id,
            })
            .unwrap();
        assert!(matches!(events[0], GameEvent::SwapPerformed { .. }));
        assert!(state.players[0].hand.iter().any(|c| c.id == fu_card.id));
        assert!(state.players[0].face_up.iter().any(|c| c.id == h_card.id));

        state
            .apply_action(GameAction::ConfirmSetup { player_id: 0 })
            .unwrap();
        assert_eq!(state.phase, GamePhase::Playing);
    }

    #[test]
    fn seven_trap_restricts_next_card_and_glass_three_preserves_it() {
        let mut rules = HouseRules::from_preset(RulePreset::ChaosSobremesa);
        rules.allow_pregame_swap = false;
        let cfg = MatchConfig {
            seed: 100,
            rules,
            seats: sample_seats(2, true),
        };
        let mut state = GameState::new(cfg).unwrap();
        state.current_player_id = 0;
        state.play_pile.clear();

        let seven = Card::standard(901, Rank::Seven, Suit::Hearts, 0);
        let glass_three = Card::standard(902, Rank::Three, Suit::Spades, 0);
        let nine = Card::standard(903, Rank::Nine, Suit::Clubs, 0);
        let five = Card::standard(904, Rank::Five, Suit::Diamonds, 0);

        state.players[0].hand = vec![seven, nine];
        state.players[1].hand = vec![glass_three, five];

        state
            .apply_action(GameAction::PlayCards {
                player_id: 0,
                card_ids: vec![901],
            })
            .unwrap();
        assert!(state.lower_or_equal_active);
        assert!(!state.is_rank_playable(Rank::Nine));
        assert!(state.is_rank_playable(Rank::Five));
        assert!(state.is_rank_playable(Rank::Three)); // Glass 3 always playable!
        assert!(state.is_rank_playable(Rank::Ten)); // 10 Burn always playable!

        // Player 1 plays Glass 3 -> trap MUST persist!
        state
            .apply_action(GameAction::PlayCards {
                player_id: 1,
                card_ids: vec![902],
            })
            .unwrap();
        assert!(state.lower_or_equal_active);
        assert_eq!(state.effective_top_rank(), Some(Rank::Seven));
        assert!(!state.is_rank_playable(Rank::Nine));
    }

    #[test]
    fn ten_and_four_of_a_kind_burn_pile_and_grant_extra_turn() {
        let mut rules = HouseRules::from_preset(RulePreset::ChileanClassic);
        rules.allow_pregame_swap = false;
        let cfg = MatchConfig {
            seed: 55,
            rules,
            seats: sample_seats(3, true),
        };
        let mut state = GameState::new(cfg).unwrap();
        state.current_player_id = 0;
        state.draw_pile.clear();

        // Place three 6s on pile; player 0 plays fourth 6 -> 4-of-a-kind burn!
        state.play_pile = vec![
            Card::standard(801, Rank::Six, Suit::Spades, 0),
            Card::standard(802, Rank::Six, Suit::Hearts, 0),
            Card::standard(803, Rank::Six, Suit::Diamonds, 0),
        ];
        state.players[0].hand = vec![
            Card::standard(804, Rank::Six, Suit::Clubs, 0),
            Card::standard(805, Rank::Ten, Suit::Spades, 0),
            Card::standard(806, Rank::Four, Suit::Hearts, 0),
        ];

        let events = state
            .apply_action(GameAction::PlayCards {
                player_id: 0,
                card_ids: vec![804],
            })
            .unwrap();
        assert!(state.play_pile.is_empty());
        assert_eq!(state.current_player_id, 0); // Extra turn!
        assert!(events.iter().any(|e| matches!(
            e,
            GameEvent::PileBurned {
                reason: BurnReason::FourOfAKind,
                ..
            }
        )));
    }

    #[test]
    fn joker_dumps_pile_onto_next_player_and_burns_itself() {
        let mut rules = HouseRules::from_preset(RulePreset::ChileanClassic);
        rules.allow_pregame_swap = false;
        let cfg = MatchConfig {
            seed: 88,
            rules,
            seats: sample_seats(3, true),
        };
        let mut state = GameState::new(cfg).unwrap();
        state.current_player_id = 0;
        state.draw_pile.clear();
        state.play_pile = vec![
            Card::standard(701, Rank::King, Suit::Spades, 0),
            Card::standard(702, Rank::Ace, Suit::Hearts, 0),
        ];
        state.players[0].hand = vec![
            Card::joker(703, 0),
            Card::standard(704, Rank::Four, Suit::Clubs, 0),
        ];
        let p1_initial = state.players[1].hand.len();

        let events = state
            .apply_action(GameAction::PlayCards {
                player_id: 0,
                card_ids: vec![703],
            })
            .unwrap();

        assert!(state.play_pile.is_empty());
        assert_eq!(state.players[1].hand.len(), p1_initial + 2);
        assert_eq!(state.current_player_id, 2); // Victim (player 1) was skipped!
        assert!(events.iter().any(|e| matches!(
            e,
            GameEvent::JokerDumped {
                dumped_count: 2,
                ..
            }
        )));
    }

    #[test]
    fn escaping_on_eight_properly_skips_next_player_in_three_player_match() {
        let mut rules = HouseRules::from_preset(RulePreset::ChileanClassic);
        rules.allow_pregame_swap = false;
        let cfg = MatchConfig {
            seed: 201,
            rules,
            seats: sample_seats(3, true),
        };
        let mut state = GameState::new(cfg).unwrap();
        state.current_player_id = 0;
        state.draw_pile.clear();
        state.play_pile.clear();
        state.players[0].hand = vec![Card::standard(910, Rank::Eight, Suit::Spades, 0)];
        state.players[0].face_up.clear();
        state.players[0].face_down = [None, None, None];

        let events = state
            .apply_action(GameAction::PlayCards {
                player_id: 0,
                card_ids: vec![910],
            })
            .unwrap();
        assert_eq!(state.players[0].finish_rank, Some(1));
        assert!(events.iter().any(|e| matches!(
            e,
            GameEvent::PlayerSkipped { skipped_player_ids, .. } if skipped_player_ids == &vec![1]
        )));
        assert_eq!(state.current_player_id, 2);
    }

    #[test]
    fn escaping_on_jack_reverses_without_false_skip_in_three_player_match() {
        let mut rules = HouseRules::from_preset(RulePreset::ChileanClassic);
        rules.allow_pregame_swap = false;
        let cfg = MatchConfig {
            seed: 202,
            rules,
            seats: sample_seats(3, true),
        };
        let mut state = GameState::new(cfg).unwrap();
        state.current_player_id = 0;
        state.draw_pile.clear();
        state.play_pile.clear();
        state.players[0].hand = vec![Card::standard(920, Rank::Jack, Suit::Hearts, 0)];
        state.players[0].face_up.clear();
        state.players[0].face_down = [None, None, None];

        state
            .apply_action(GameAction::PlayCards {
                player_id: 0,
                card_ids: vec![920],
            })
            .unwrap();
        assert_eq!(state.direction, TurnDirection::CounterClockwise);
        assert_eq!(state.current_player_id, 2);
    }

    #[test]
    fn blind_face_down_flip_handles_success_and_failure_pickups() {
        let mut rules = HouseRules::from_preset(RulePreset::ChileanClassic);
        rules.allow_pregame_swap = false;
        let cfg = MatchConfig {
            seed: 203,
            rules,
            seats: sample_seats(2, true),
        };
        let mut state = GameState::new(cfg).unwrap();
        state.current_player_id = 0;
        state.draw_pile.clear();
        state.play_pile = vec![Card::standard(930, Rank::King, Suit::Spades, 0)];
        state.players[0].hand.clear();
        state.players[0].face_up.clear();
        state.players[0].face_down = [
            Some(Card::standard(931, Rank::Four, Suit::Clubs, 0)),
            Some(Card::standard(932, Rank::Ace, Suit::Hearts, 0)),
            None,
        ];

        let fail_events = state
            .apply_action(GameAction::PlayFaceDown {
                player_id: 0,
                slot_index: 0,
            })
            .unwrap();
        assert!(fail_events.iter().any(|e| matches!(
            e,
            GameEvent::BlindFlipFailed {
                picked_count: 2,
                ..
            }
        )));
        assert_eq!(state.players[0].hand.len(), 2);
        assert_eq!(state.stats.human_blind_flips_failed, 1);

        state.current_player_id = 0;
        state.players[0].hand.clear();
        state.play_pile = vec![Card::standard(933, Rank::King, Suit::Diamonds, 0)];
        let win_events = state
            .apply_action(GameAction::PlayFaceDown {
                player_id: 0,
                slot_index: 1,
            })
            .unwrap();
        assert!(win_events
            .iter()
            .any(|e| matches!(e, GameEvent::BlindFlipSucceeded { .. })));
        assert_eq!(state.stats.human_blind_flips_won, 1);
        assert_eq!(state.phase, GamePhase::Finished);
    }

    #[test]
    fn enforces_minimum_two_decks_for_six_players_without_jokers_and_locks_bot_swaps() {
        let mut rules = HouseRules::from_preset(RulePreset::InternationalPalace);
        rules.deck_count = 1;
        let cfg = MatchConfig {
            seed: 204,
            rules,
            seats: sample_seats(6, true),
        };
        let mut state = GameState::new(cfg).unwrap();
        for p in &state.players {
            assert_eq!(p.hand.len(), 3);
            assert_eq!(p.face_up.len(), 3);
            assert_eq!(p.face_down.iter().filter(|s| s.is_some()).count(), 3);
        }

        let bot_h = state.players[1].hand[0].id;
        let bot_fu = state.players[1].face_up[0].id;
        let err = state
            .apply_action(GameAction::SwapCard {
                player_id: 1,
                hand_card_id: bot_h,
                face_up_card_id: bot_fu,
            })
            .unwrap_err();
        assert_eq!(err, EngineError::SwapAlreadyLocked(1));
    }

    #[test]
    fn fuzz_600_bot_matches_complete_cleanly_across_all_player_counts_and_presets() {
        let presets = [
            RulePreset::ChileanClassic,
            RulePreset::InternationalPalace,
            RulePreset::ChaosSobremesa,
        ];

        let mut total_matches = 0;
        for preset in presets {
            for player_count in 2..=6 {
                for iteration in 0..40u64 {
                    let seed = 10_000 + (player_count as u64) * 1000 + iteration;
                    let cfg = MatchConfig {
                        seed,
                        rules: HouseRules::from_preset(preset),
                        seats: sample_seats(player_count, false),
                    };
                    let mut state = GameState::new(cfg).expect("match starts");
                    state.simulate_to_finish().expect("simulation succeeds");

                    assert_eq!(
                        state.phase,
                        GamePhase::Finished,
                        "match stalled for preset={preset:?} players={player_count} seed={seed}"
                    );
                    assert_eq!(state.finish_order.len(), player_count);

                    // Conservation of cards check: draw + play + burned + all players == total deck size.
                    let expected_deck = usize::from(state.rules.effective_deck_count(player_count))
                        * if state.rules.joker_enabled { 54 } else { 52 };
                    let remaining_in_players: usize =
                        (0..player_count).map(|id| state.total_cards_of(id)).sum();
                    let accounted = state.draw_pile.len()
                        + state.play_pile.len()
                        + state.burned_pile.len()
                        + remaining_in_players;
                    assert_eq!(
                        accounted, expected_deck,
                        "card conservation violated for seed={seed}"
                    );

                    total_matches += 1;
                }
            }
        }
        assert_eq!(total_matches, 600);
    }

    #[test]
    fn strict_mode_allows_illegal_play_transfers_liability_and_handles_false_calls() {
        let mut rules = HouseRules::from_preset(RulePreset::ChileanClassic);
        rules.allow_pregame_swap = false;
        rules.strict_mode = true;
        let cfg = MatchConfig {
            seed: 401,
            rules,
            seats: sample_seats(3, true),
        };
        let mut state = GameState::new(cfg).unwrap();
        state.current_player_id = 0;
        state.draw_pile.clear();
        state.play_pile = vec![Card::standard(600, Rank::Nine, Suit::Clubs, 0)];
        state.players[0].hand = vec![
            Card::standard(601, Rank::Five, Suit::Spades, 0),
            Card::standard(602, Rank::King, Suit::Hearts, 0),
        ];
        state.players[1].hand = vec![
            Card::standard(603, Rank::Six, Suit::Diamonds, 0),
            Card::standard(604, Rank::Queen, Suit::Clubs, 0),
        ];
        state.players[2].hand = vec![Card::standard(605, Rank::Four, Suit::Hearts, 0)];

        // Human plays illegal 5♠ on 9♣ -> lands on pile, pending fault opens with offender=0, anchor=9.
        state
            .apply_action(GameAction::PlayCards {
                player_id: 0,
                card_ids: vec![601],
            })
            .unwrap();
        assert_eq!(state.play_pile.len(), 2);
        assert_eq!(state.pending_fault.as_ref().map(|f| f.offender_id), Some(0));

        // Player 1 plays 6♦ on top of 5♠ (still < 9!) -> liability transfers to player 1!
        state
            .apply_action(GameAction::PlayCards {
                player_id: 1,
                card_ids: vec![603],
            })
            .unwrap();
        assert_eq!(state.pending_fault.as_ref().map(|f| f.offender_id), Some(1));
        assert_eq!(state.stats.human_bluffs_passed, 1);

        // Human calls ¡Falta! -> player 1 (last offender!) eats all 3 cards, NOT player 0!
        let p1_before = state.players[1].hand.len();
        let events = state
            .apply_action(GameAction::CallFault {
                caller_player_id: 0,
            })
            .unwrap();
        assert!(events.iter().any(|e| matches!(
            e,
            GameEvent::FaultCalled {
                caller_player_id: 0,
                penalized_player_id: 1,
                was_valid: true,
                picked_count: 3,
                auto_audited: false,
                ..
            }
        )));
        assert!(state.play_pile.is_empty());
        assert!(state.pending_fault.is_none());
        assert_eq!(state.players[1].hand.len(), p1_before + 3);
        assert_eq!(state.stats.human_faults_called_valid, 1);

        // Now player 2 plays LEGAL 4♥ on empty pile; human makes a FALSE call -> human eats the pile!
        state.current_player_id = 2;
        state
            .apply_action(GameAction::PlayCards {
                player_id: 2,
                card_ids: vec![605],
            })
            .unwrap();
        let h_before = state.players[0].hand.len();
        let false_events = state
            .apply_action(GameAction::CallFault {
                caller_player_id: 0,
            })
            .unwrap();
        assert!(false_events.iter().any(|e| matches!(
            e,
            GameEvent::FaultCalled {
                caller_player_id: 0,
                penalized_player_id: 0,
                was_valid: false,
                picked_count: 1,
                auto_audited: false,
                ..
            }
        )));
        assert_eq!(state.players[0].hand.len(), h_before + 1);
        assert_eq!(state.stats.human_faults_called_false, 1);
    }

    #[test]
    fn strict_mode_auto_audits_illegal_last_card_and_clears_fault_on_legal_cover() {
        let mut rules = HouseRules::from_preset(RulePreset::ChileanClassic);
        rules.allow_pregame_swap = false;
        rules.strict_mode = true;
        let cfg = MatchConfig {
            seed: 402,
            rules,
            seats: sample_seats(2, true),
        };
        let mut state = GameState::new(cfg).unwrap();
        state.current_player_id = 0;
        state.draw_pile.clear();
        state.play_pile = vec![Card::standard(650, Rank::King, Suit::Diamonds, 0)];
        state.players[0].hand = vec![Card::standard(651, Rank::Four, Suit::Spades, 0)];
        state.players[0].face_up.clear();
        state.players[0].face_down = [None, None, None];

        // Trying to escape with illegal 4♠ on K♦ -> auto-audited, human eats pile and does NOT escape!
        let events = state
            .apply_action(GameAction::PlayCards {
                player_id: 0,
                card_ids: vec![651],
            })
            .unwrap();
        assert_eq!(state.players[0].finish_rank, None);
        assert_eq!(state.players[0].hand.len(), 2);
        assert_eq!(state.phase, GamePhase::Playing);
        assert!(events.iter().any(|e| matches!(
            e,
            GameEvent::FaultCalled {
                penalized_player_id: 0,
                was_valid: true,
                auto_audited: true,
                ..
            }
        )));

        // Legal cover clears prior pending fault ("pasó colada").
        state.current_player_id = 0;
        state.play_pile = vec![Card::standard(660, Rank::Nine, Suit::Spades, 0)];
        state.players[0].hand = vec![
            Card::standard(661, Rank::Five, Suit::Clubs, 0),
            Card::standard(662, Rank::Ace, Suit::Hearts, 0),
        ];
        state.players[1].hand = vec![
            Card::standard(663, Rank::Queen, Suit::Diamonds, 0),
            Card::standard(664, Rank::Seven, Suit::Clubs, 0),
        ];
        state
            .apply_action(GameAction::PlayCards {
                player_id: 0,
                card_ids: vec![661],
            })
            .unwrap();
        assert!(state.pending_fault.is_some());
        state
            .apply_action(GameAction::PlayCards {
                player_id: 1,
                card_ids: vec![663],
            })
            .unwrap();
        assert!(state.pending_fault.is_none());
        assert_eq!(state.stats.human_bluffs_passed, 1);
    }

    #[test]
    fn fuzz_300_strict_mode_matches_maintain_all_invariants() {
        let presets = [
            RulePreset::ChileanClassic,
            RulePreset::InternationalPalace,
            RulePreset::ChaosSobremesa,
        ];

        let mut total_matches = 0;
        for preset in presets {
            for player_count in 2..=6 {
                for iteration in 0..20u64 {
                    let seed = 90_000 + (player_count as u64) * 1000 + iteration;
                    let mut rules = HouseRules::from_preset(preset);
                    rules.strict_mode = true;
                    let cfg = MatchConfig {
                        seed,
                        rules,
                        seats: sample_seats(player_count, false),
                    };
                    let mut state = GameState::new(cfg).expect("strict match starts");
                    state
                        .simulate_to_finish()
                        .expect("strict simulation completes");

                    assert_eq!(state.phase, GamePhase::Finished);
                    assert_eq!(state.finish_order.len(), player_count);

                    let expected_deck = usize::from(state.rules.effective_deck_count(player_count))
                        * if state.rules.joker_enabled { 54 } else { 52 };
                    let remaining: usize =
                        (0..player_count).map(|id| state.total_cards_of(id)).sum();
                    assert_eq!(
                        state.draw_pile.len()
                            + state.play_pile.len()
                            + state.burned_pile.len()
                            + remaining,
                        expected_deck,
                        "card conservation violated in strict mode seed={seed}"
                    );
                    if state.play_pile.is_empty() {
                        assert!(state.pending_fault.is_none());
                        assert!(!state.lower_or_equal_active);
                    }
                    total_matches += 1;
                }
            }
        }
        assert_eq!(total_matches, 300);
    }

    #[test]
    fn multiplayer_snapshot_for_enforces_fog_of_war_masks_seed_and_isolates_player_stats() {
        let mut rules = HouseRules::from_preset(RulePreset::ChileanClassic);
        rules.strict_mode = true;
        let cfg = MatchConfig {
            seed: 99_991,
            rules,
            seats: vec![
                SeatConfig {
                    name: "Alice".to_string(),
                    is_human: true,
                    bot_profile: None,
                },
                SeatConfig {
                    name: "Bob".to_string(),
                    is_human: true,
                    bot_profile: None,
                },
            ],
        };
        let mut state = GameState::new(cfg).unwrap();

        // Both human viewers see ONLY their own hand and zeroed seed during live play.
        let s0 = state.snapshot_for(Some(0), true, true);
        let s1 = state.snapshot_for(Some(1), true, true);
        assert_eq!(s0.seed, 0);
        assert_eq!(s1.seed, 0);
        assert!(matches!(
            s0.last_events.first(),
            Some(GameEvent::MatchStarted { seed: 0, .. })
        ));
        assert_eq!(s0.players[0].hand.len(), 3);
        assert!(s0.players[1].hand.is_empty());
        assert_eq!(s0.players[1].hand_count, 3);
        assert!(s1.players[0].hand.is_empty());
        assert_eq!(s1.players[1].hand.len(), 3);

        // Alice swaps -> Bob's snapshot omits Alice's SwapPerformed event!
        let h_id = state.players[0].hand[0].id;
        let fu_id = state.players[0].face_up[0].id;
        state
            .apply_action(GameAction::SwapCard {
                player_id: 0,
                hand_card_id: h_id,
                face_up_card_id: fu_id,
            })
            .unwrap();
        assert!(state
            .snapshot_for(Some(0), true, true)
            .last_events
            .iter()
            .any(|e| matches!(e, GameEvent::SwapPerformed { player_id: 0, .. })));
        assert!(!state
            .snapshot_for(Some(1), true, true)
            .last_events
            .iter()
            .any(|e| matches!(e, GameEvent::SwapPerformed { .. })));

        // confirm_all_unready transitions both seats into Playing.
        state.confirm_all_unready().unwrap();
        assert_eq!(state.phase, GamePhase::Playing);

        // Alice bluffs an illegal 4 on King, Bob covers legally with Ace -> Alice's bluff is masked live!
        state.current_player_id = 0;
        state.draw_pile.clear();
        state.play_pile = vec![Card::standard(880, Rank::King, Suit::Hearts, 0)];
        state.players[0].hand = vec![
            Card::standard(881, Rank::Four, Suit::Clubs, 0),
            Card::standard(882, Rank::Ten, Suit::Spades, 0),
        ];
        state.players[1].hand = vec![
            Card::standard(883, Rank::Ace, Suit::Spades, 0),
            Card::standard(884, Rank::Seven, Suit::Diamonds, 0),
        ];
        state
            .apply_action(GameAction::PlayCards {
                player_id: 0,
                card_ids: vec![881],
            })
            .unwrap();
        state
            .apply_action(GameAction::PlayCards {
                player_id: 1,
                card_ids: vec![883],
            })
            .unwrap();
        assert_eq!(state.player_stats[0].bluffs_passed, 1);
        assert_eq!(state.player_stats[1].bluffs_passed, 0);
        // Masked while live (zero PendingFault timing/stat oracle!)
        assert_eq!(
            state
                .snapshot_for(Some(0), true, true)
                .stats
                .human_bluffs_passed,
            0
        );

        // step_bot_for can step a disconnected human seat without mutating is_human.
        let acting = state.current_player_id;
        state.step_bot_for(acting).unwrap();
        assert!(state.players[acting].is_human);

        // Once finished, seed and per-player bluffs are revealed accurately per viewer.
        state.phase = GamePhase::Finished;
        let f0 = state.snapshot_for(Some(0), true, true);
        let f1 = state.snapshot_for(Some(1), true, true);
        assert_eq!(f0.seed, 99_991);
        assert_eq!(f0.stats.human_bluffs_passed, 1);
        assert_eq!(f1.stats.human_bluffs_passed, 0);
    }
}

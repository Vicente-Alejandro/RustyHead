import { describe, expect, it } from "vitest";
import {
  computeLevelInfo,
  createDefaultProfile,
  settleCompletedMatch,
} from "@/lib/progression";
import { buildPresetRules, type GameSnapshot } from "@/types/game";

function makeFinishedSnapshot(overrides?: Partial<GameSnapshot>): GameSnapshot {
  return {
    seed: 123456,
    rules: buildPresetRules("chilean_classic"),
    phase: "finished",
    direction: "clockwise",
    current_player_id: 0,
    human_player_id: 0,
    human_escaped: true,
    pile_constraint: {
      mode: "any",
      effective_rank: null,
      top_card: null,
      pile_count: 0,
      burned_count: 16,
      draw_count: 0,
      consecutive_top_rank_count: 0,
    },
    play_pile_preview: [],
    players: [
      {
        id: 0,
        name: "You",
        is_human: true,
        bot_profile: null,
        hand: [],
        hand_count: 0,
        face_up: [],
        face_down_slots: [false, false, false],
        face_down_count: 0,
        total_cards: 0,
        active_zone: "escaped",
        finish_rank: 1,
        swap_ready: true,
      },
      {
        id: 1,
        name: "Mateo",
        is_human: false,
        bot_profile: "shark",
        hand: [],
        hand_count: 0,
        face_up: [],
        face_down_slots: [false, false, false],
        face_down_count: 0,
        total_cards: 0,
        active_zone: "escaped",
        finish_rank: 2,
        swap_ready: true,
      },
      {
        id: 2,
        name: "Cami",
        is_human: false,
        bot_profile: "chaos",
        hand: [{ id: 9, rank: "four", suit: "hearts", deck_index: 0 }],
        hand_count: 1,
        face_up: [],
        face_down_slots: [false, false, false],
        face_down_count: 0,
        total_cards: 1,
        active_zone: "hand",
        finish_rank: 3,
        swap_ready: true,
      },
    ],
    finish_order: [0, 1, 2],
    loser_player_id: 2,
    legal_moves: {
      is_human_turn: false,
      active_zone: "escaped",
      playable_card_ids: [],
      playable_face_down_slots: [],
      can_pick_up_pile: false,
      must_pick_up: false,
      can_call_fault: false,
    },
    stats: {
      total_turns: 42,
      piles_burned_total: 4,
      human_burns: 3,
      human_four_of_a_kind_burns: 1,
      human_joker_dumps: 1,
      human_max_joker_dump_size: 7,
      human_blind_flips_won: 3,
      human_blind_flips_failed: 0,
      human_combos_played: 3,
      human_pickups: 0,
      human_faults_called_valid: 0,
      human_faults_called_false: 0,
      human_faults_caught: 0,
      human_bluffs_passed: 0,
    },
    last_events: [],
    ...overrides,
  };
}

describe("progression system", () => {
  it("computes progressive level tiers accurately", () => {
    expect(computeLevelInfo(0).level).toBe(1);
    expect(computeLevelInfo(200).level).toBe(2);
    expect(computeLevelInfo(485).level).toBe(3);
  });

  it("awards XP, chips, streak, and unlocks earned badges on a dominant win", () => {
    const base = createDefaultProfile();
    const settlement = settleCompletedMatch(base, makeFinishedSnapshot());

    expect(settlement.wasCarecaca).toBe(false);
    expect(settlement.humanRank).toBe(1);
    expect(settlement.xpGained).toBeGreaterThan(400);
    expect(settlement.chipsGained).toBeGreaterThan(200);
    expect(settlement.updatedProfile.currentStreak).toBe(1);
    expect(settlement.updatedProfile.firstPlaceWins).toBe(1);

    const unlockedIds = settlement.newlyUnlockedAchievements.map((a) => a.id);
    expect(unlockedIds).toContain("first_escape");
    expect(unlockedIds).toContain("table_champion");
    expect(unlockedIds).toContain("pyromaniac");
    expect(unlockedIds).toContain("quad_slam");
    expect(unlockedIds).toContain("jester_wrath");
    expect(unlockedIds).toContain("blind_faith");
    expect(unlockedIds).toContain("untouchable");
  });

  it("resets streak when human finishes as Carecaca", () => {
    const base = { ...createDefaultProfile(), currentStreak: 4, bestStreak: 4 };
    const lossSnapshot = makeFinishedSnapshot({
      loser_player_id: 0,
      finish_order: [1, 2, 0],
      players: makeFinishedSnapshot().players.map((p) =>
        p.id === 0 ? { ...p, finish_rank: 3 } : p,
      ),
    });
    const settlement = settleCompletedMatch(base, lossSnapshot);
    expect(settlement.wasCarecaca).toBe(true);
    expect(settlement.updatedProfile.currentStreak).toBe(0);
    expect(settlement.updatedProfile.bestStreak).toBe(4);
    expect(settlement.updatedProfile.carecacaLosses).toBe(1);
  });

  it("applies +25% strict mode rewards and unlocks Hawk Eye and Poker Face badges", () => {
    const base = createDefaultProfile();
    const normal = settleCompletedMatch(base, makeFinishedSnapshot());
    const strictSnap = makeFinishedSnapshot({
      rules: { ...buildPresetRules("chilean_classic"), strict_mode: true },
      stats: {
        ...makeFinishedSnapshot().stats,
        human_faults_called_valid: 1,
        human_bluffs_passed: 1,
      },
    });
    const strict = settleCompletedMatch(base, strictSnap);
    const unlockedIds = strict.newlyUnlockedAchievements.map((a) => a.id);

    expect(unlockedIds).toContain("hawk_eye");
    expect(unlockedIds).toContain("poker_face");
    expect(strict.xpGained).toBeGreaterThan(normal.xpGained);
    expect(strict.chipsGained).toBeGreaterThan(normal.chipsGained);
  });
});

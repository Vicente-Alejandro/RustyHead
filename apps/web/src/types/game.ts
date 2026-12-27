import { z } from "zod";

export const SuitSchema = z.enum(["spades", "hearts", "diamonds", "clubs"]);
export type Suit = z.infer<typeof SuitSchema>;

export const RankSchema = z.enum([
  "two",
  "three",
  "four",
  "five",
  "six",
  "seven",
  "eight",
  "nine",
  "ten",
  "jack",
  "queen",
  "king",
  "ace",
  "joker",
]);
export type Rank = z.infer<typeof RankSchema>;

export const CardPowerSchema = z.enum([
  "reset",
  "glass",
  "lower_trap",
  "skip",
  "burn",
  "reverse",
  "joker_dump",
]);
export type CardPower = z.infer<typeof CardPowerSchema>;

export const CardSchema = z.object({
  id: z.number().int().nonnegative(),
  rank: RankSchema,
  suit: SuitSchema.nullable(),
  deck_index: z.number().int().nonnegative(),
});
export type Card = z.infer<typeof CardSchema>;

export const RulePresetSchema = z.enum([
  "chilean_classic",
  "international_palace",
  "chaos_sobremesa",
]);
export type RulePreset = z.infer<typeof RulePresetSchema>;

export const HouseRulesSchema = z.object({
  preset: RulePresetSchema,
  three_is_glass: z.boolean(),
  seven_forces_lower: z.boolean(),
  eight_skips: z.boolean(),
  jack_reverses: z.boolean(),
  joker_enabled: z.boolean(),
  four_of_a_kind_burns: z.boolean(),
  allow_pregame_swap: z.boolean(),
  deck_count: z.number().int().min(0).max(2),
  strict_mode: z.boolean().default(false),
});
export type HouseRules = z.infer<typeof HouseRulesSchema>;

export const BotProfileSchema = z.enum([
  "shark",
  "chaos",
  "turtle",
  "gambler",
  "grandmaster",
]);
export type BotProfile = z.infer<typeof BotProfileSchema>;

export const SeatConfigSchema = z.object({
  name: z.string().min(1).max(32),
  is_human: z.boolean(),
  bot_profile: BotProfileSchema.nullable(),
});
export type SeatConfig = z.infer<typeof SeatConfigSchema>;

export const MatchConfigSchema = z.object({
  seed: z.number().int().nonnegative(),
  rules: HouseRulesSchema,
  seats: z.array(SeatConfigSchema).min(2).max(6),
});
export type MatchConfig = z.infer<typeof MatchConfigSchema>;

export const TurnDirectionSchema = z.enum(["clockwise", "counter_clockwise"]);
export type TurnDirection = z.infer<typeof TurnDirectionSchema>;

export const GamePhaseSchema = z.enum(["swap_setup", "playing", "finished"]);
export type GamePhase = z.infer<typeof GamePhaseSchema>;

export const ActiveZoneSchema = z.enum(["hand", "face_up", "face_down", "escaped"]);
export type ActiveZone = z.infer<typeof ActiveZoneSchema>;

export const ConstraintModeSchema = z.enum(["any", "at_least", "at_most_seven"]);
export type ConstraintMode = z.infer<typeof ConstraintModeSchema>;

export const BurnReasonSchema = z.enum(["ten_card", "four_of_a_kind"]);
export type BurnReason = z.infer<typeof BurnReasonSchema>;

export const PileConstraintSchema = z.object({
  mode: ConstraintModeSchema,
  effective_rank: RankSchema.nullable(),
  top_card: CardSchema.nullable(),
  pile_count: z.number().int().nonnegative(),
  burned_count: z.number().int().nonnegative(),
  draw_count: z.number().int().nonnegative(),
  consecutive_top_rank_count: z.number().int().nonnegative(),
});
export type PileConstraint = z.infer<typeof PileConstraintSchema>;

export const PlayerViewSchema = z.object({
  id: z.number().int().nonnegative(),
  name: z.string(),
  is_human: z.boolean(),
  bot_profile: BotProfileSchema.nullable(),
  hand: z.array(CardSchema),
  hand_count: z.number().int().nonnegative(),
  face_up: z.array(CardSchema),
  face_down_slots: z.tuple([z.boolean(), z.boolean(), z.boolean()]),
  face_down_count: z.number().int().min(0).max(3),
  total_cards: z.number().int().nonnegative(),
  active_zone: ActiveZoneSchema,
  finish_rank: z.number().int().positive().nullable(),
  swap_ready: z.boolean(),
});
export type PlayerView = z.infer<typeof PlayerViewSchema>;

export const LegalMovesSummarySchema = z.object({
  is_human_turn: z.boolean(),
  active_zone: ActiveZoneSchema.nullable(),
  playable_card_ids: z.array(z.number().int().nonnegative()),
  playable_face_down_slots: z.array(z.number().int().min(0).max(2)),
  can_pick_up_pile: z.boolean(),
  must_pick_up: z.boolean(),
  can_call_fault: z.boolean().default(false),
});
export type LegalMovesSummary = z.infer<typeof LegalMovesSummarySchema>;

export const MatchStatsSchema = z.object({
  total_turns: z.number().int().nonnegative(),
  piles_burned_total: z.number().int().nonnegative(),
  human_burns: z.number().int().nonnegative(),
  human_four_of_a_kind_burns: z.number().int().nonnegative(),
  human_joker_dumps: z.number().int().nonnegative(),
  human_max_joker_dump_size: z.number().int().nonnegative(),
  human_blind_flips_won: z.number().int().nonnegative(),
  human_blind_flips_failed: z.number().int().nonnegative(),
  human_combos_played: z.number().int().nonnegative(),
  human_pickups: z.number().int().nonnegative(),
  human_faults_called_valid: z.number().int().nonnegative().default(0),
  human_faults_called_false: z.number().int().nonnegative().default(0),
  human_faults_caught: z.number().int().nonnegative().default(0),
  human_bluffs_passed: z.number().int().nonnegative().default(0),
});
export type MatchStats = z.infer<typeof MatchStatsSchema>;

export const GameEventSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("match_started"),
    seed: z.number().int(),
    player_count: z.number().int(),
    deck_count: z.number().int(),
  }),
  z.object({
    type: z.literal("swap_performed"),
    player_id: z.number().int(),
    hand_card: CardSchema,
    face_up_card: CardSchema,
  }),
  z.object({
    type: z.literal("setup_locked"),
    starting_player_id: z.number().int(),
  }),
  z.object({
    type: z.literal("cards_played"),
    player_id: z.number().int(),
    cards: z.array(CardSchema),
    from_zone: ActiveZoneSchema,
    power: CardPowerSchema.nullable(),
  }),
  z.object({
    type: z.literal("pile_burned"),
    player_id: z.number().int(),
    burned_cards: z.number().int(),
    reason: BurnReasonSchema,
  }),
  z.object({
    type: z.literal("seven_trap_set"),
    player_id: z.number().int(),
  }),
  z.object({
    type: z.literal("player_skipped"),
    by_player_id: z.number().int(),
    skipped_player_ids: z.array(z.number().int()),
  }),
  z.object({
    type: z.literal("direction_reversed"),
    by_player_id: z.number().int(),
    new_direction: TurnDirectionSchema,
  }),
  z.object({
    type: z.literal("joker_dumped"),
    by_player_id: z.number().int(),
    victim_player_id: z.number().int(),
    dumped_count: z.number().int(),
  }),
  z.object({
    type: z.literal("pile_picked_up"),
    player_id: z.number().int(),
    picked_count: z.number().int(),
  }),
  z.object({
    type: z.literal("blind_flip_succeeded"),
    player_id: z.number().int(),
    slot_index: z.number().int(),
    card: CardSchema,
  }),
  z.object({
    type: z.literal("blind_flip_failed"),
    player_id: z.number().int(),
    slot_index: z.number().int(),
    card: CardSchema,
    picked_count: z.number().int(),
  }),
  z.object({
    type: z.literal("fault_called"),
    caller_player_id: z.number().int(),
    offender_player_id: z.number().int(),
    penalized_player_id: z.number().int(),
    was_valid: z.boolean(),
    picked_count: z.number().int(),
    auto_audited: z.boolean(),
  }),
  z.object({
    type: z.literal("player_escaped"),
    player_id: z.number().int(),
    finish_rank: z.number().int(),
  }),
  z.object({
    type: z.literal("match_finished"),
    loser_player_id: z.number().int(),
    finish_order: z.array(z.number().int()),
  }),
]);
export type GameEvent = z.infer<typeof GameEventSchema>;

export const GameSnapshotSchema = z.object({
  seed: z.number().int(),
  rules: HouseRulesSchema,
  phase: GamePhaseSchema,
  direction: TurnDirectionSchema,
  current_player_id: z.number().int(),
  human_player_id: z.number().int().nullable(),
  human_escaped: z.boolean(),
  pile_constraint: PileConstraintSchema,
  play_pile_preview: z.array(CardSchema),
  players: z.array(PlayerViewSchema),
  finish_order: z.array(z.number().int()),
  loser_player_id: z.number().int().nullable(),
  legal_moves: LegalMovesSummarySchema,
  stats: MatchStatsSchema,
  last_events: z.array(GameEventSchema),
});
export type GameSnapshot = z.infer<typeof GameSnapshotSchema>;

/** Discriminated union of all engine actions dispatched to Rust/WASM. */
export type GameAction =
  | {
      type: "swap_card";
      player_id: number;
      hand_card_id: number;
      face_up_card_id: number;
    }
  | {
      type: "confirm_setup";
      player_id: number;
    }
  | {
      type: "play_cards";
      player_id: number;
      card_ids: number[];
    }
  | {
      type: "play_face_down";
      player_id: number;
      slot_index: number;
    }
  | {
      type: "pick_up_pile";
      player_id: number;
    }
  | {
      type: "call_fault";
      caller_player_id: number;
    };

/** Strict discriminated union for async WASM engine initialization state. */
export type EngineBootState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "ready"; version: string }
  | { status: "error"; message: string };

export const RANK_DISPLAY: Record<Rank, string> = {
  two: "2",
  three: "3",
  four: "4",
  five: "5",
  six: "6",
  seven: "7",
  eight: "8",
  nine: "9",
  ten: "10",
  jack: "J",
  queen: "Q",
  king: "K",
  ace: "A",
  joker: "JOKER",
};

export function buildPresetRules(preset: RulePreset): HouseRules {
  switch (preset) {
    case "chilean_classic":
      return {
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
      };
    case "international_palace":
      return {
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
      };
    case "chaos_sobremesa":
      return {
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
      };
  }
}

export function getCardPower(rank: Rank, rules: HouseRules): CardPower | null {
  switch (rank) {
    case "two":
      return "reset";
    case "three":
      return rules.three_is_glass ? "glass" : null;
    case "seven":
      return rules.seven_forces_lower ? "lower_trap" : null;
    case "eight":
      return rules.eight_skips ? "skip" : null;
    case "ten":
      return "burn";
    case "jack":
      return rules.jack_reverses ? "reverse" : null;
    case "joker":
      return rules.joker_enabled ? "joker_dump" : null;
    default:
      return null;
  }
}

export const BOT_ROSTER: Array<{
  profile: BotProfile;
  name: string;
  titleEn: string;
  titleEs: string;
  styleEn: string;
  styleEs: string;
  monogram: string;
}> = [
  {
    profile: "shark",
    name: "Mateo 'El Tiburón'",
    titleEn: "The Shark",
    titleEs: "El Tiburón",
    styleEn: "Hoards 2s and 10s, sheds low cards with surgical precision.",
    styleEs: "Guarda 2 y 10 para el final y suelta bajas con precisión quirúrgica.",
    monogram: "MT",
  },
  {
    profile: "chaos",
    name: "Cami 'La Chispa'",
    titleEn: "Chaos Agent",
    titleEs: "La Chispa",
    styleEn: "Slams 7-traps, reverses, and early Jokers to rattle the table.",
    styleEs: "Lanza 7, cambios de sentido y Jokers tempranos para desarmar la mesa.",
    monogram: "CC",
  },
  {
    profile: "turtle",
    name: "Don Héctor",
    titleEn: "The Veteran",
    titleEs: "El Veterano",
    styleEn: "Fortifies his face-up reserve and plays patient defense.",
    styleEs: "Blinda sus cartas boca arriba y juega defensa paciente.",
    monogram: "DH",
  },
  {
    profile: "gambler",
    name: "Nico 'All-In'",
    titleEn: "The Gambler",
    titleEs: "El Jugador",
    styleEn: "Pushes high combos early to force panicked pickups.",
    styleEs: "Empuja combos altos temprano para forzar recogidas.",
    monogram: "NA",
  },
  {
    profile: "grandmaster",
    name: "Sofía 'La Maestra'",
    titleEn: "Grandmaster",
    titleEs: "La Maestra",
    styleEn: "Tracks pile size, 4-of-a-kind burns, and endgame threats.",
    styleEs: "Cuenta la pila, prepara quemas de 4 y frena escapes rivales.",
    monogram: "SM",
  },
];

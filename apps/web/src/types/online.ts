import { z } from "zod";
import {
  BotProfileSchema,
  GameSnapshotSchema,
  HouseRulesSchema,
  type HouseRules,
} from "@/types/game";

export const RoomPhaseSchema = z.enum(["waiting", "playing", "finished"]);
export type RoomPhase = z.infer<typeof RoomPhaseSchema>;

export const SeatPresenceSchema = z.enum([
  "connected",
  "reconnecting",
  "bot_takeover",
  "bot",
  "open",
]);
export type SeatPresence = z.infer<typeof SeatPresenceSchema>;

export const RoomSeatViewSchema = z.object({
  seat_id: z.number().int().nonnegative(),
  name: z.string(),
  is_human: z.boolean(),
  is_host: z.boolean(),
  ready: z.boolean(),
  presence: SeatPresenceSchema,
  bot_profile: BotProfileSchema.nullable(),
  rematch_voted: z.boolean(),
});
export type RoomSeatView = z.infer<typeof RoomSeatViewSchema>;

export const RoomViewSchema = z.object({
  code: z.string(),
  phase: RoomPhaseSchema,
  host_seat_id: z.number().int().nonnegative(),
  max_seats: z.number().int().min(2).max(6),
  fill_bots: z.boolean(),
  is_public: z.boolean(),
  rules: HouseRulesSchema,
  seats: z.array(RoomSeatViewSchema),
  rev: z.number().int().nonnegative(),
  rematch_votes: z.number().int().nonnegative(),
  rematch_needed: z.number().int().positive(),
});
export type RoomView = z.infer<typeof RoomViewSchema>;

export const PublicRoomSummarySchema = z.object({
  code: z.string(),
  host_name: z.string(),
  human_count: z.number().int().nonnegative(),
  max_seats: z.number().int().min(2).max(6),
  rules: HouseRulesSchema,
  fill_bots: z.boolean(),
});
export type PublicRoomSummary = z.infer<typeof PublicRoomSummarySchema>;

export const ServerMsgSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("room_state"),
    room: RoomViewSchema,
    you_seat_id: z.number().int().nonnegative(),
    seat_token: z.string().optional(),
  }),
  z.object({
    type: z.literal("game_snapshot"),
    rev: z.number().int().nonnegative(),
    snapshot: GameSnapshotSchema,
    room: RoomViewSchema,
    turn_deadline_ms: z.number().int().nonnegative().optional(),
  }),
  z.object({
    type: z.literal("public_rooms"),
    rooms: z.array(PublicRoomSummarySchema),
  }),
  z.object({
    type: z.literal("error"),
    code: z.string(),
    message: z.string(),
  }),
  z.object({
    type: z.literal("pong"),
    t: z.number().int().nonnegative(),
  }),
]);
export type ServerMsg = z.infer<typeof ServerMsgSchema>;

/** Client-to-server gameplay action (omits player_id; server binds seat from session). */
export type ClientGameAction =
  | { type: "swap_card"; hand_card_id: number; face_up_card_id: number }
  | { type: "confirm_setup" }
  | { type: "play_cards"; card_ids: number[] }
  | { type: "play_face_down"; slot_index: number }
  | { type: "pick_up_pile" }
  | { type: "call_fault" };

export type ClientMsg =
  | {
      type: "create_room";
      nickname: string;
      rules: HouseRules;
      seat_count: number;
      fill_bots: boolean;
      is_public: boolean;
    }
  | { type: "join_room"; code: string; nickname: string }
  | { type: "reconnect"; code: string; seat_token: string }
  | {
      type: "configure_room";
      rules: HouseRules;
      seat_count: number;
      fill_bots: boolean;
      is_public: boolean;
    }
  | { type: "set_ready"; ready: boolean }
  | { type: "start_match" }
  | { type: "game_action"; action: ClientGameAction; expected_seq?: number }
  | { type: "vote_rematch" }
  | { type: "return_to_room" }
  | { type: "leave_room" }
  | { type: "list_public_rooms" }
  | { type: "ping"; t: number };

export interface StoredRoomSession {
  code: string;
  seatToken: string;
}

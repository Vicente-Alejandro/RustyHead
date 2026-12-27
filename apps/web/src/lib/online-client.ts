"use client";

import { type GameAction, type GameSnapshot, type HouseRules } from "@/types/game";
import {
  type ClientGameAction,
  type ClientMsg,
  type PublicRoomSummary,
  type RoomView,
  ServerMsgSchema,
  type StoredRoomSession,
} from "@/types/online";

const ONLINE_SESSION_KEY = "rustyhead.online.session.v1";

export type OnlineConnectionStatus =
  | "idle"
  | "connecting"
  | "connected"
  | "reconnecting"
  | "unavailable";

export interface OnlineClientState {
  status: OnlineConnectionStatus;
  room: RoomView | null;
  youSeatId: number | null;
  snapshot: GameSnapshot | null;
  rev: number;
  turnDeadlineMs: number | null;
  publicRooms: PublicRoomSummary[];
  lastError: { code: string; message: string } | null;
  latencyMs: number | null;
}

type StateListener = (state: OnlineClientState) => void;

export function resolveMultiplayerWsUrl(): string | null {
  const configured = process.env.NEXT_PUBLIC_MULTIPLAYER_WS_URL?.trim();
  if (configured) return configured;
  if (typeof window === "undefined") return null;
  const host = window.location.hostname;
  if (host === "localhost" || host === "127.0.0.1") {
    const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
    return `${proto}//${host}:8080/ws`;
  }
  return null;
}

export function loadStoredRoomSession(): StoredRoomSession | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(ONLINE_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredRoomSession>;
    if (typeof parsed.code === "string" && typeof parsed.seatToken === "string") {
      return { code: parsed.code, seatToken: parsed.seatToken };
    }
  } catch {
    // Ignore storage parse errors
  }
  return null;
}

export function saveStoredRoomSession(session: StoredRoomSession | null): void {
  if (typeof window === "undefined") return;
  try {
    if (session) {
      window.sessionStorage.setItem(ONLINE_SESSION_KEY, JSON.stringify(session));
    } else {
      window.sessionStorage.removeItem(ONLINE_SESSION_KEY);
    }
  } catch {
    // Ignore storage quota errors
  }
}

export function toClientGameAction(action: GameAction): ClientGameAction {
  switch (action.type) {
    case "swap_card":
      return {
        type: "swap_card",
        hand_card_id: action.hand_card_id,
        face_up_card_id: action.face_up_card_id,
      };
    case "confirm_setup":
      return { type: "confirm_setup" };
    case "play_cards":
      return { type: "play_cards", card_ids: action.card_ids };
    case "play_face_down":
      return { type: "play_face_down", slot_index: action.slot_index };
    case "pick_up_pile":
      return { type: "pick_up_pile" };
    case "call_fault":
      return { type: "call_fault" };
  }
}

const RECONNECT_BACKOFF_MS = [600, 1200, 2200, 3500, 5000];

/**
 * Stateful WebSocket client for RustyHead authoritative multiplayer rooms.
 * Validates every incoming frame through `ServerMsgSchema`, persists seat tokens
 * in `sessionStorage` for seamless refresh recovery, and degrades gracefully offline.
 */
export class OnlineRoomClient {
  private ws: WebSocket | null = null;
  private listeners = new Set<StateListener>();
  private queuedMsgs: ClientMsg[] = [];
  private pingTimer: number | null = null;
  private reconnectTimer: number | null = null;
  private reconnectAttempts = 0;
  private intentionalClose = false;
  private seatToken: string | null = null;
  private roomCode: string | null = null;

  private state: OnlineClientState = {
    status: "idle",
    room: null,
    youSeatId: null,
    snapshot: null,
    rev: 0,
    turnDeadlineMs: null,
    publicRooms: [],
    lastError: null,
    latencyMs: null,
  };

  getState(): OnlineClientState {
    return this.state;
  }

  subscribe(listener: StateListener): () => void {
    this.listeners.add(listener);
    listener(this.state);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private updateState(partial: Partial<OnlineClientState>): void {
    this.state = { ...this.state, ...partial };
    this.listeners.forEach((cb) => cb(this.state));
  }

  private ensureSocket(): boolean {
    const url = resolveMultiplayerWsUrl();
    if (!url) {
      this.updateState({ status: "unavailable" });
      return false;
    }

    if (
      this.ws &&
      (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)
    ) {
      return true;
    }

    this.intentionalClose = false;
    this.updateState({
      status: this.roomCode && this.seatToken ? "reconnecting" : "connecting",
    });

    try {
      const ws = new WebSocket(url);
      this.ws = ws;

      ws.onopen = () => {
        if (this.ws !== ws) return;
        this.reconnectAttempts = 0;
        this.updateState({ status: "connected", lastError: null });
        this.startHeartbeat();

        // Automatically reclaim seated room on reconnect before flushing queued actions.
        if (this.roomCode && this.seatToken && this.queuedMsgs.every((m) => m.type !== "reconnect")) {
          this.sendRaw({
            type: "reconnect",
            code: this.roomCode,
            seat_token: this.seatToken,
          });
        }
        const pending = this.queuedMsgs.splice(0);
        for (const msg of pending) {
          this.sendRaw(msg);
        }
      };

      ws.onmessage = (event) => {
        if (this.ws !== ws || typeof event.data !== "string") return;
        try {
          const parsed = ServerMsgSchema.parse(JSON.parse(event.data));
          this.handleServerMsg(parsed);
        } catch {
          // Ignore malformed frame safely
        }
      };

      ws.onerror = () => {
        if (this.ws !== ws) return;
        if (!this.roomCode) {
          this.updateState({ status: "unavailable" });
        }
      };

      ws.onclose = () => {
        if (this.ws !== ws) return;
        this.stopHeartbeat();
        this.ws = null;
        if (this.intentionalClose) {
          this.updateState({ status: "idle" });
          return;
        }
        if (this.roomCode && this.seatToken) {
          this.scheduleReconnect();
        } else {
          this.updateState({ status: "unavailable" });
        }
      };

      return true;
    } catch {
      this.updateState({ status: "unavailable" });
      return false;
    }
  }

  private scheduleReconnect(): void {
    if (this.reconnectTimer !== null) return;
    if (this.reconnectAttempts >= RECONNECT_BACKOFF_MS.length) {
      this.updateState({ status: "unavailable" });
      return;
    }
    const delay = RECONNECT_BACKOFF_MS[this.reconnectAttempts] ?? 4000;
    this.reconnectAttempts += 1;
    this.updateState({ status: "reconnecting" });
    this.reconnectTimer = window.setTimeout(() => {
      this.reconnectTimer = null;
      this.ensureSocket();
    }, delay);
  }

  private startHeartbeat(): void {
    this.stopHeartbeat();
    this.pingTimer = window.setInterval(() => {
      if (this.ws?.readyState === WebSocket.OPEN) {
        this.sendRaw({ type: "ping", t: Date.now() });
      }
    }, 20_000);
  }

  private stopHeartbeat(): void {
    if (this.pingTimer !== null) {
      window.clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }

  private sendRaw(msg: ClientMsg): void {
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(msg));
    }
  }

  private send(msg: ClientMsg): void {
    if (!this.ensureSocket()) return;
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.sendRaw(msg);
    } else {
      this.queuedMsgs.push(msg);
    }
  }

  private handleServerMsg(msg: ReturnType<typeof ServerMsgSchema.parse>): void {
    switch (msg.type) {
      case "pong": {
        const rtt = Math.max(1, Date.now() - msg.t);
        this.updateState({ latencyMs: rtt });
        break;
      }
      case "public_rooms": {
        this.updateState({ publicRooms: msg.rooms });
        break;
      }
      case "room_state": {
        this.roomCode = msg.room.code;
        if (msg.seat_token) {
          this.seatToken = msg.seat_token;
          saveStoredRoomSession({ code: msg.room.code, seatToken: msg.seat_token });
        }
        this.updateState({
          room: msg.room,
          youSeatId: msg.you_seat_id,
          rev: msg.room.rev,
          snapshot: msg.room.phase === "waiting" ? null : this.state.snapshot,
          turnDeadlineMs: msg.room.phase === "waiting" ? null : this.state.turnDeadlineMs,
          lastError: null,
        });
        break;
      }
      case "game_snapshot": {
        this.roomCode = msg.room.code;
        this.updateState({
          room: msg.room,
          rev: msg.rev,
          snapshot: msg.snapshot,
          youSeatId: msg.snapshot.human_player_id ?? this.state.youSeatId,
          turnDeadlineMs: msg.turn_deadline_ms ?? null,
          lastError: null,
        });
        break;
      }
      case "error": {
        if (msg.code === "invalid_token" || msg.code === "room_not_found") {
          this.roomCode = null;
          this.seatToken = null;
          saveStoredRoomSession(null);
        }
        // Benign stale_action rejections on rapid Strict Mode plays shouldn't alarm as fatal errors.
        this.updateState({
          lastError: { code: msg.code, message: msg.message },
        });
        break;
      }
    }
  }

  connectAndListPublicRooms(): void {
    this.send({ type: "list_public_rooms" });
  }

  createRoom(params: {
    nickname: string;
    rules: HouseRules;
    seatCount: number;
    fillBots: boolean;
    isPublic: boolean;
  }): void {
    this.roomCode = null;
    this.seatToken = null;
    saveStoredRoomSession(null);
    this.send({
      type: "create_room",
      nickname: params.nickname,
      rules: params.rules,
      seat_count: params.seatCount,
      fill_bots: params.fillBots,
      is_public: params.isPublic,
    });
  }

  joinRoom(code: string, nickname: string): void {
    this.roomCode = null;
    this.seatToken = null;
    saveStoredRoomSession(null);
    this.send({
      type: "join_room",
      code: code.trim().toUpperCase(),
      nickname,
    });
  }

  reconnect(code: string, seatToken: string): void {
    this.roomCode = code.trim().toUpperCase();
    this.seatToken = seatToken;
    this.send({
      type: "reconnect",
      code: this.roomCode,
      seat_token: seatToken,
    });
  }

  configureRoom(params: {
    rules: HouseRules;
    seatCount: number;
    fillBots: boolean;
    isPublic: boolean;
  }): void {
    this.send({
      type: "configure_room",
      rules: params.rules,
      seat_count: params.seatCount,
      fill_bots: params.fillBots,
      is_public: params.isPublic,
    });
  }

  setReady(ready: boolean): void {
    this.send({ type: "set_ready", ready });
  }

  startMatch(): void {
    this.send({ type: "start_match" });
  }

  sendGameAction(action: GameAction, expectedSeq?: number): void {
    this.send({
      type: "game_action",
      action: toClientGameAction(action),
      expected_seq: expectedSeq,
    });
  }

  voteRematch(): void {
    this.send({ type: "vote_rematch" });
  }

  returnToRoom(): void {
    this.send({ type: "return_to_room" });
  }

  leaveRoom(): void {
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.sendRaw({ type: "leave_room" });
    }
    this.roomCode = null;
    this.seatToken = null;
    saveStoredRoomSession(null);
    this.updateState({
      room: null,
      youSeatId: null,
      snapshot: null,
      rev: 0,
      turnDeadlineMs: null,
      lastError: null,
    });
  }

  clearError(): void {
    this.updateState({ lastError: null });
  }

  dispose(): void {
    this.intentionalClose = true;
    this.stopHeartbeat();
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.queuedMsgs = [];
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
    this.listeners.clear();
  }
}

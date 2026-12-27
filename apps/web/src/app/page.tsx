"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { LobbyView } from "@/components/LobbyView";
import { OnlineRoomView } from "@/components/OnlineRoomView";
import {
  loadStoredRoomSession,
  type OnlineClientState,
  OnlineRoomClient,
} from "@/lib/online-client";
import { type HouseRules, type MatchConfig } from "@/types/game";

const GameTable = dynamic(
  () => import("@/components/GameTable").then((m) => m.GameTable),
  {
    ssr: false,
    loading: () => (
      <div className="poker-room-floor flex flex-1 items-center justify-center p-12 text-sm text-[#cbbda3]">
        Dealing table...
      </div>
    ),
  },
);

const INITIAL_ONLINE_STATE: OnlineClientState = {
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

export default function HomePage() {
  const [activeMatch, setActiveMatch] = useState<MatchConfig | null>(null);
  const [onlineState, setOnlineState] = useState<OnlineClientState>(INITIAL_ONLINE_STATE);
  const [initialTab, setInitialTab] = useState<"solo" | "online">("solo");
  const [initialJoinCode, setInitialJoinCode] = useState<string>("");

  const clientRef = useRef<OnlineRoomClient | null>(null);

  useEffect(() => {
    const client = new OnlineRoomClient();
    clientRef.current = client;
    const unsub = client.subscribe((next) => setOnlineState(next));

    // Check URL ?room=CODE invite deep-link and/or saved sessionStorage reconnect token
    const params = new URLSearchParams(window.location.search);
    const urlCode = (params.get("room") ?? "")
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, "");
    const stored = loadStoredRoomSession();

    if (stored && (!urlCode || stored.code === urlCode)) {
      client.reconnect(stored.code, stored.seatToken);
    } else if (urlCode) {
      setInitialJoinCode(urlCode);
      setInitialTab("online");
      client.connectAndListPublicRooms();
    }

    return () => {
      unsub();
      client.dispose();
      clientRef.current = null;
    };
  }, []);

  const clearRoomQueryParam = useCallback(() => {
    if (typeof window === "undefined") return;
    const url = new URL(window.location.href);
    if (url.searchParams.has("room")) {
      url.searchParams.delete("room");
      window.history.replaceState({}, "", url.pathname + url.search);
    }
  }, []);

  const handleLeaveOnlineRoom = useCallback(() => {
    clientRef.current?.leaveRoom();
    clearRoomQueryParam();
  }, [clearRoomQueryParam]);

  const handleRematchOffline = () => {
    if (!activeMatch) return;
    setActiveMatch({
      ...activeMatch,
      seed: Math.floor(100_000 + Math.random() * 899_999),
    });
  };

  // 1. Offline Solo WASM Table
  if (activeMatch) {
    return (
      <GameTable
        config={activeMatch}
        onBackToLobby={() => setActiveMatch(null)}
        onRematch={handleRematchOffline}
      />
    );
  }

  // 2. Online Live Match Table (Playing or Finished)
  if (
    onlineState.room &&
    onlineState.snapshot &&
    onlineState.room.phase !== "waiting" &&
    clientRef.current
  ) {
    return (
      <GameTable
        online={{
          client: clientRef.current,
          state: onlineState,
          onLeaveRoom: handleLeaveOnlineRoom,
        }}
        onBackToLobby={handleLeaveOnlineRoom}
        onRematch={() => clientRef.current?.voteRematch()}
      />
    );
  }

  // 3. Online Waiting Room
  if (onlineState.room && onlineState.room.phase === "waiting" && clientRef.current) {
    return (
      <OnlineRoomView
        onlineState={onlineState}
        onConfigure={(p) => clientRef.current?.configureRoom(p)}
        onSetReady={(ready) => clientRef.current?.setReady(ready)}
        onStartMatch={() => clientRef.current?.startMatch()}
        onLeaveRoom={handleLeaveOnlineRoom}
      />
    );
  }

  // 4. Unified Club Lobby (Solo vs Bots | Online Table)
  return (
    <LobbyView
      onStartMatch={(cfg) => setActiveMatch(cfg)}
      onlineState={onlineState}
      initialTab={initialTab}
      initialJoinCode={initialJoinCode}
      onOpenOnlineTab={() => clientRef.current?.connectAndListPublicRooms()}
      onHostOnlineRoom={(p: {
        nickname: string;
        rules: HouseRules;
        seatCount: number;
        fillBots: boolean;
        isPublic: boolean;
      }) => clientRef.current?.createRoom(p)}
      onJoinOnlineRoom={(code, nickname) => clientRef.current?.joinRoom(code, nickname)}
      onRefreshPublicRooms={() => clientRef.current?.connectAndListPublicRooms()}
    />
  );
}

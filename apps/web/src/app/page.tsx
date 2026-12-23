"use client";

import { useState } from "react";
import dynamic from "next/dynamic";
import { LobbyView } from "@/components/LobbyView";
import { type MatchConfig } from "@/types/game";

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

export default function HomePage() {
  const [activeMatch, setActiveMatch] = useState<MatchConfig | null>(null);

  const handleRematch = () => {
    if (!activeMatch) return;
    setActiveMatch({
      ...activeMatch,
      seed: Math.floor(100_000 + Math.random() * 899_999),
    });
  };

  if (activeMatch) {
    return (
      <GameTable
        config={activeMatch}
        onBackToLobby={() => setActiveMatch(null)}
        onRematch={handleRematch}
      />
    );
  }

  return <LobbyView onStartMatch={(cfg) => setActiveMatch(cfg)} />;
}

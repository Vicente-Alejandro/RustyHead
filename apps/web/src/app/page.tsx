"use client";

import { useEffect, useState } from "react";
import { GameTable } from "@/components/GameTable";
import { LobbyView } from "@/components/LobbyView";
import { loadRustyHeadWasm } from "@/lib/wasm-engine";
import { type MatchConfig } from "@/types/game";

export default function HomePage() {
  const [activeMatch, setActiveMatch] = useState<MatchConfig | null>(null);
  const [engineVersion, setEngineVersion] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    loadRustyHeadWasm()
      .then((mod) => {
        if (active) setEngineVersion(mod.engine_version());
      })
      .catch(() => {
        // Error surfaces cleanly if a match is launched.
      });
    return () => {
      active = false;
    };
  }, []);

  const handleRematch = () => {
    if (!activeMatch) return;
    setActiveMatch({
      ...activeMatch,
      seed: Math.floor(100000 + Math.random() * 899999),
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

  return (
    <LobbyView
      engineVersion={engineVersion}
      onStartMatch={(cfg) => setActiveMatch(cfg)}
    />
  );
}

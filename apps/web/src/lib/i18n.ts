import { type CardPower, type Rank, RANK_DISPLAY } from "@/types/game";

export type Locale = "en" | "es";

export const POWER_BADGES: Record<
  CardPower,
  {
    shortEn: string;
    shortEs: string;
    descEn: string;
    descEs: string;
    bg: string;
    fg: string;
  }
> = {
  reset: {
    shortEn: "RESET",
    shortEs: "RESET",
    descEn: "Play on anything. Resets the pile back to 2.",
    descEs: "Juega sobre cualquier carta. Resetea la pila a 2.",
    bg: "#0f766e",
    fg: "#f0fdfa",
  },
  glass: {
    shortEn: "GLASS",
    shortEs: "VIDRIO",
    descEn: "Transparent card. Copies the active card underneath.",
    descEs: "Carta transparente. Copia la carta activa debajo.",
    bg: "#334155",
    fg: "#f8fafc",
  },
  lower_trap: {
    shortEn: "≤ 7",
    shortEs: "≤ 7",
    descEn: "Next non-special card must be 7 or lower.",
    descEs: "La siguiente carta normal debe ser 7 o menor.",
    bg: "#9a3412",
    fg: "#fff7ed",
  },
  skip: {
    shortEn: "SKIP",
    shortEs: "SALTA",
    descEn: "Skips the next player (chain multiple 8s!).",
    descEs: "Bloquea al siguiente jugador (encadena varios 8).",
    bg: "#3730a3",
    fg: "#eef2ff",
  },
  burn: {
    shortEn: "BURN",
    shortEs: "QUEMA",
    descEn: "Play on anything. Burns the entire pile and grants another turn.",
    descEs: "Juega sobre cualquiera. Quema la pila y repites turno.",
    bg: "#b91c1c",
    fg: "#fef2f2",
  },
  reverse: {
    shortEn: "REV",
    shortEs: "GIRO",
    descEn: "Reverses table direction (extra turn in 1v1).",
    descEs: "Invierte el sentido de la mesa (turno extra en 1v1).",
    bg: "#166534",
    fg: "#f0fdf4",
  },
  joker_dump: {
    shortEn: "DUMP",
    shortEs: "PASA",
    descEn: "Dumps the entire discard pile onto the next player and burns itself.",
    descEs: "Le pasa toda la pila al siguiente jugador y se quema.",
    bg: "#18181b",
    fg: "#fbbf24",
  },
};

export interface Dictionary {
  nav: {
    play: string;
    stats: string;
    customize: string;
    rules: string;
  };
  lobby: {
    title: string;
    subtitle: string;
    quickPlay: string;
    customTable: string;
    players: string;
    preset: string;
    presets: {
      chilean_classic: { label: string; blurb: string };
      international_palace: { label: string; blurb: string };
      chaos_sobremesa: { label: string; blurb: string };
    };
    houseRules: string;
    dealMatch: string;
    seedLabel: string;
    randomSeed: string;
    botSpeed: string;
    speeds: { relaxed: string; crisp: string; turbo: string };
    deckInfoOne: string;
    deckInfoTwo: string;
  };
  table: {
    swapHeadline: string;
    swapHint: string;
    lockSetup: string;
    skipSwap: string;
    yourTurn: string;
    botThinking: string;
    playSelected: (count: number) => string;
    selectLegalHint: string;
    pickUpPile: (count: number) => string;
    mustPickUpHint: string;
    blindZoneHint: string;
    escapedBannerTitle: (rank: number) => string;
    escapedBannerSub: string;
    instantFinish: string;
    watch4x: string;
    drawDeck: string;
    discardPile: string;
    burnedVoid: string;
    constraintAny: string;
    constraintAtLeast: (rank: Rank) => string;
    constraintAtMostSeven: string;
    fourKindThreat: (count: number, rank: Rank) => string;
    zoneHand: string;
    zoneFaceUp: string;
    zoneFaceDown: string;
    zoneEscaped: string;
    you: string;
    newMatch: string;
    backToLobby: string;
    rematch: string;
    soundOn: string;
    soundOff: string;
    rustEngineTag: string;
    directionCw: string;
    directionCcw: string;
  };
  results: {
    crownedLoser: string;
    escapedVictory: string;
    firstPlaceTitle: string;
    survivedTitle: (rank: number, total: number) => string;
    carecacaTitle: string;
    xpEarned: string;
    chipsEarned: string;
    levelLabel: (lvl: number, title: string) => string;
    standings: string;
    loserTag: string;
    winnerTag: string;
    burnsStat: string;
    combosStat: string;
    blindStat: string;
    turnsStat: string;
    achievementsUnlocked: string;
    contractsCompleted: string;
  };
}

export const DICTIONARIES: Record<Locale, Dictionary> = {
  en: {
    nav: {
      play: "Table",
      stats: "Career",
      customize: "Workshop",
      rules: "Field Guide",
    },
    lobby: {
      title: "RustyHead",
      subtitle:
        "Chilean Carecaca & Shithead powered by a deterministic Rust WebAssembly engine. Clear your hand, survive your face-up reserve, flip three blind cards, and never be the last one holding.",
      quickPlay: "Deal Quick 3-Player Table",
      customTable: "Configure Table",
      players: "Seated Players",
      preset: "Ruleset Preset",
      presets: {
        chilean_classic: {
          label: "Chilean Carecaca",
          blurb: "2 Reset, 7 ≤7 Trap, 8 Skip, 10 Burn, J Reverse, Joker Nuclear Dump.",
        },
        international_palace: {
          label: "International Palace",
          blurb: "2 Reset, 3 Glass (transparent), 7 ≤7 Trap, 10 Burn, 4-of-a-kind Burn.",
        },
        chaos_sobremesa: {
          label: "Chaos Sobremesa",
          blurb: "Every special card active at once, including Glass 3 and Jokers.",
        },
      },
      houseRules: "Fine-tune House Rules",
      dealMatch: "Deal Cards",
      seedLabel: "Match Seed",
      randomSeed: "New Seed",
      botSpeed: "Bot Tempo",
      speeds: { relaxed: "Relaxed", crisp: "Crisp", turbo: "Turbo" },
      deckInfoOne: "1 deck (52–54 cards)",
      deckInfoTwo: "2 decks auto-scaled (104–108 cards for 5–6 seats)",
    },
    table: {
      swapHeadline: "Pre-Match Swap",
      swapHint:
        "Click a hand card and a face-up card to swap them. Stack 10s, 2s, Jokers, and Aces on your face-up row.",
      lockSetup: "Lock Reserve & Deal Turn 1",
      skipSwap: "Keep & Start",
      yourTurn: "Your Turn",
      botThinking: "Playing...",
      playSelected: (n) => (n > 1 ? `Slam ${n} Cards` : "Play Card"),
      selectLegalHint: "Select 1 or more matching legal cards",
      pickUpPile: (n) => `Take Pile (${n})`,
      mustPickUpHint: "No legal plays — pick up the pile",
      blindZoneHint: "Blind phase: flip one of your face-down cards",
      escapedBannerTitle: (rank) =>
        rank === 1 ? "1st Place — You Escaped the Table!" : `Finished #${rank} — You're Safe!`,
      escapedBannerSub: "The remaining bots are still fighting to avoid becoming the RustyHead.",
      instantFinish: "Instant Finish (Simulate Bots)",
      watch4x: "Watch 4× Speed",
      drawDeck: "Deck",
      discardPile: "Pile",
      burnedVoid: "Burned",
      constraintAny: "Play any card",
      constraintAtLeast: (rank) => `Play ${RANK_DISPLAY[rank]} or higher`,
      constraintAtMostSeven: "7 TRAP: Play 7 or lower",
      fourKindThreat: (count, rank) =>
        `${count}/4 ${RANK_DISPLAY[rank]}s stacked — ${4 - count} more BURNS!`,
      zoneHand: "Hand",
      zoneFaceUp: "Face-Up",
      zoneFaceDown: "Blind",
      zoneEscaped: "Safe",
      you: "You",
      newMatch: "New Table",
      backToLobby: "Lobby",
      rematch: "Play Again",
      soundOn: "Sound On",
      soundOff: "Muted",
      rustEngineTag: "Rust WASM",
      directionCw: "Clockwise",
      directionCcw: "Counter-CW",
    },
    results: {
      crownedLoser: "Crowned RustyHead",
      escapedVictory: "Clean Escape",
      firstPlaceTitle: "Table Champion",
      survivedTitle: (rank, total) => `Escaped #${rank} of ${total}`,
      carecacaTitle: "You Are the RustyHead",
      xpEarned: "XP Earned",
      chipsEarned: "Brass Chips",
      levelLabel: (lvl, title) => `Lv. ${lvl} · ${title}`,
      standings: "Final Table Standings",
      loserTag: "RUSTYHEAD",
      winnerTag: "1ST",
      burnsStat: "Piles Burned",
      combosStat: "Multi-Combos",
      blindStat: "Blind Flips",
      turnsStat: "Total Turns",
      achievementsUnlocked: "Badges Unlocked",
      contractsCompleted: "Contracts Cleared",
    },
  },
  es: {
    nav: {
      play: "Mesa",
      stats: "Carrera",
      customize: "Taller",
      rules: "Reglas",
    },
    lobby: {
      title: "RustyHead",
      subtitle:
        "Carecaca chileno impulsado por un motor determinista en Rust WebAssembly. Vacía tu mano, sobrevive tus cartas boca arriba, voltea las 3 a ciegas y evita quedar al final.",
      quickPlay: "Partida Rápida (3 Jugadores)",
      customTable: "Configurar Mesa",
      players: "Jugadores en Mesa",
      preset: "Modo de Reglas",
      presets: {
        chilean_classic: {
          label: "Carecaca Chileno",
          blurb: "2 Resetea, 7 ≤7, 8 Salta, 10 Quema, J Cambia Sentido, Joker Pasa el Pozo.",
        },
        international_palace: {
          label: "Palace Internacional",
          blurb: "2 Resetea, 3 Vidrio (transparente), 7 ≤7, 10 Quema, 4 iguales queman.",
        },
        chaos_sobremesa: {
          label: "Sobremesa Caótica",
          blurb: "Todas las cartas especiales activas a la vez, incluyendo 3 Vidrio y Jokers.",
        },
      },
      houseRules: "Ajustar Reglas de Casa",
      dealMatch: "Repartir Cartas",
      seedLabel: "Semilla",
      randomSeed: "Nueva Semilla",
      botSpeed: "Ritmo de Bots",
      speeds: { relaxed: "Relajado", crisp: "Ágil", turbo: "Turbo" },
      deckInfoOne: "1 mazo (52–54 cartas)",
      deckInfoTwo: "2 mazos automáticos (104–108 cartas para 5–6 jugadores)",
    },
    table: {
      swapHeadline: "Cambio Inicial",
      swapHint:
        "Toca una carta de tu mano y una boca arriba para intercambiarlas. Deja 10, 2, Jokers y Ases boca arriba.",
      lockSetup: "Confirmar Mesa y Empezar",
      skipSwap: "Dejar Así y Jugar",
      yourTurn: "Tu Turno",
      botThinking: "Jugando...",
      playSelected: (n) => (n > 1 ? `Lanzar ${n} Cartas` : "Jugar Carta"),
      selectLegalHint: "Selecciona 1 o más cartas legales del mismo valor",
      pickUpPile: (n) => `Comer Pozo (${n})`,
      mustPickUpHint: "Sin jugadas legales — debes comer el pozo",
      blindZoneHint: "Fase a ciegas: voltea una de tus cartas boca abajo",
      escapedBannerTitle: (rank) =>
        rank === 1 ? "¡1° Lugar — Saliste Invicto!" : `Saliste #${rank} — ¡Te Salvaste!`,
      escapedBannerSub: "Los bots siguen peleando para no quedar como el Carecaca.",
      instantFinish: "Terminar al Instante (Simular Bots)",
      watch4x: "Ver a 4×",
      drawDeck: "Mazo",
      discardPile: "Pozo",
      burnedVoid: "Quemadas",
      constraintAny: "Juega cualquier carta",
      constraintAtLeast: (rank) => `Juega ${RANK_DISPLAY[rank]} o mayor`,
      constraintAtMostSeven: "TRAMPA 7: Juega 7 o menor",
      fourKindThreat: (count, rank) =>
        `${count}/4 cartas de ${RANK_DISPLAY[rank]} — ¡${4 - count} más QUEMAN!`,
      zoneHand: "Mano",
      zoneFaceUp: "Boca Arriba",
      zoneFaceDown: "A Ciegas",
      zoneEscaped: "A Salvo",
      you: "Tú",
      newMatch: "Nueva Mesa",
      backToLobby: "Lobby",
      rematch: "Revancha",
      soundOn: "Sonido",
      soundOff: "Silencio",
      rustEngineTag: "Rust WASM",
      directionCw: "Horario",
      directionCcw: "Antihorario",
    },
    results: {
      crownedLoser: "Coronado Carecaca",
      escapedVictory: "Escape Limpio",
      firstPlaceTitle: "Rey de la Mesa",
      survivedTitle: (rank, total) => `Salvado #${rank} de ${total}`,
      carecacaTitle: "Quedaste como Carecaca",
      xpEarned: "XP Ganada",
      chipsEarned: "Fichas de Bronce",
      levelLabel: (lvl, title) => `Nv. ${lvl} · ${title}`,
      standings: "Posiciones Finales",
      loserTag: "CARECACA",
      winnerTag: "1°",
      burnsStat: "Pozos Quemados",
      combosStat: "Combos",
      blindStat: "A Ciegas",
      turnsStat: "Turnos",
      achievementsUnlocked: "Insignias Nuevas",
      contractsCompleted: "Contratos Completados",
    },
  },
};

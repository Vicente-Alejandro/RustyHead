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
    tagline: string;
    players: string;
    decks: string;
    deckAuto: string;
    deckOne: string;
    deckTwo: string;
    deckSixNoJokersNote: string;
    deckSixOneDeckNote: string;
    preset: string;
    presets: {
      chilean_classic: { label: string; blurb: string };
      international_palace: { label: string; blurb: string };
      chaos_sobremesa: { label: string; blurb: string };
    };
    tableOptions: string;
    houseRules: string;
    dealMatch: string;
    dealStrictMatch: string;
    modeNormal: string;
    modeStrict: string;
    strictBonusBadge: string;
    strictBrief: string;
    normalBrief: string;
    seedLabel: string;
    randomSeed: string;
    botSpeed: string;
    speeds: { relaxed: string; crisp: string; turbo: string };
    tabSolo: string;
    tabOnline: string;
    nicknameLabel: string;
    hostRoomCta: string;
    joinCodePlaceholder: string;
    joinRoomCta: string;
    publicTables: string;
    noPublicTables: string;
    onlineUnavailable: string;
    refreshRooms: string;
  };
  online: {
    waitingTitle: string;
    publicWaitingTitle: string;
    roomCode: string;
    copyInvite: string;
    copiedInvite: string;
    fillWithBots: string;
    publicTable: string;
    privateTable: string;
    readyLabel: string;
    notReadyLabel: string;
    markReady: string;
    unmarkReady: string;
    hostBadge: string;
    botBadge: string;
    openSeat: string;
    reconnectingBanner: string;
    botTakeoverBadge: string;
    leaveRoom: string;
    returnToRoom: string;
    rematchVoteLabel: (votes: number, needed: number) => string;
    waitingSwapPeers: string;
  };
  table: {
    swapHeadline: string;
    swapHint: string;
    lockSetup: string;
    yourTurn: string;
    botThinking: string;
    playSelected: (count: number) => string;
    pickUpPile: (count: number) => string;
    callFault: string;
    strictBadge: string;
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
    backToLobby: string;
    rematch: string;
    soundOn: string;
    soundOff: string;
    directionCw: string;
    directionCcw: string;
  };
  results: {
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
      rules: "Rules",
    },
    lobby: {
      title: "RustyHead",
      tagline:
        "Clear your hand, survive your face-up reserve, flip three blind cards, and never be the last one holding.",
      players: "Seats",
      decks: "Decks",
      deckAuto: "Auto",
      deckOne: "1 Deck",
      deckTwo: "2 Decks",
      deckSixNoJokersNote: "6P without Jokers requires 2 decks.",
      deckSixOneDeckNote: "6P with 1 deck deals all 54 cards (0 draw pile).",
      preset: "Ruleset",
      presets: {
        chilean_classic: {
          label: "Classic Carecaca",
          blurb: "2 Reset · 7 ≤7 · 8 Skip · 10 Burn · J Reverse · Joker Dump",
        },
        international_palace: {
          label: "International Palace",
          blurb: "2 Reset · 3 Glass · 7 ≤7 · 10 Burn · 4-of-a-Kind Burn",
        },
        chaos_sobremesa: {
          label: "Chaos Sobremesa",
          blurb: "Every special card active, including Glass 3 and Jokers",
        },
      },
      tableOptions: "Table Options",
      houseRules: "House Rules",
      dealMatch: "Deal Table",
      dealStrictMatch: "Deal Strict",
      modeNormal: "Normal",
      modeStrict: "Strict",
      strictBonusBadge: "+25% XP · Chips",
      strictBrief: "No hints · Illegal plays stay live · Call Fault! to bust",
      normalBrief: "Standard visual hints and legal-move protection",
      seedLabel: "Match Seed",
      randomSeed: "New Seed",
      botSpeed: "Bot Tempo",
      speeds: { relaxed: "Relaxed", crisp: "Crisp", turbo: "Turbo" },
      tabSolo: "Solo vs Bots",
      tabOnline: "Online Table",
      nicknameLabel: "Nickname",
      hostRoomCta: "Host Private Table",
      joinCodePlaceholder: "CODE",
      joinRoomCta: "Join",
      publicTables: "Public Tables",
      noPublicTables: "No open public tables right now — host one above.",
      onlineUnavailable: "Online tables are currently offline — Solo vs Bots is ready immediately.",
      refreshRooms: "Refresh",
    },
    online: {
      waitingTitle: "Private Table Lobby",
      publicWaitingTitle: "Public Table Lobby",
      roomCode: "Table Code",
      copyInvite: "Copy Invite Link",
      copiedInvite: "Invite Copied",
      fillWithBots: "Fill empty seats with Bots",
      publicTable: "Public",
      privateTable: "Private",
      readyLabel: "Ready",
      notReadyLabel: "Waiting",
      markReady: "Mark Ready",
      unmarkReady: "Not Ready",
      hostBadge: "Host",
      botBadge: "Bot",
      openSeat: "Open Seat",
      reconnectingBanner: "Reconnecting to table...",
      botTakeoverBadge: "Bot Sub",
      leaveRoom: "Leave Table",
      returnToRoom: "Back to Room",
      rematchVoteLabel: (v, n) => `Rematch (${v}/${n})`,
      waitingSwapPeers: "Waiting for other players to lock setup...",
    },
    table: {
      swapHeadline: "Pre-Match Swap",
      swapHint: "Swap hand cards with your face-up reserve before Turn 1.",
      lockSetup: "Lock & Deal",
      yourTurn: "Your Turn",
      botThinking: "Playing...",
      playSelected: (n) => (n > 1 ? `Slam ${n}` : "Play"),
      pickUpPile: (n) => `Take (${n})`,
      callFault: "Call Fault!",
      strictBadge: "STRICT",
      blindZoneHint: "Flip a blind card",
      escapedBannerTitle: (rank) =>
        rank === 1 ? "1st Place — Clean Escape!" : `Finished #${rank} — You're Safe!`,
      escapedBannerSub: "The remaining players are still battling to avoid last place.",
      instantFinish: "Instant Finish",
      watch4x: "Watch 4×",
      drawDeck: "Deck",
      discardPile: "Pile",
      burnedVoid: "Burned",
      constraintAny: "Any",
      constraintAtLeast: (rank) => `≥ ${RANK_DISPLAY[rank]}`,
      constraintAtMostSeven: "≤ 7",
      fourKindThreat: (count, rank) => `${count}/4 ${RANK_DISPLAY[rank]}s`,
      zoneHand: "Hand",
      zoneFaceUp: "Face-Up",
      zoneFaceDown: "Blind",
      zoneEscaped: "Safe",
      you: "You",
      backToLobby: "Lobby",
      rematch: "Play Again",
      soundOn: "Sound On",
      soundOff: "Muted",
      directionCw: "Clockwise",
      directionCcw: "Counter-CW",
    },
    results: {
      firstPlaceTitle: "Table Champion",
      survivedTitle: (rank, total) => `Escaped #${rank} of ${total}`,
      carecacaTitle: "You Are the RustyHead",
      xpEarned: "XP Earned",
      chipsEarned: "Brass Chips",
      levelLabel: (lvl, title) => `Lv. ${lvl} · ${title}`,
      standings: "Final Standings",
      loserTag: "RUSTYHEAD",
      winnerTag: "1ST",
      burnsStat: "Burns",
      combosStat: "Combos",
      blindStat: "Blind Flips",
      turnsStat: "Turns",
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
      tagline:
        "Vacía tu mano, defiende tus cartas boca arriba, voltea las 3 a ciegas y evita quedar al final.",
      players: "Mesa",
      decks: "Mazos",
      deckAuto: "Auto",
      deckOne: "1 Mazo",
      deckTwo: "2 Mazos",
      deckSixNoJokersNote: "6 jugadores sin Jokers requieren 2 mazos.",
      deckSixOneDeckNote: "6 jugadores con 1 mazo reparten las 54 cartas (sin mazo de robo).",
      preset: "Modo",
      presets: {
        chilean_classic: {
          label: "Carecaca Clásico",
          blurb: "2 Reset · 7 ≤7 · 8 Salta · 10 Quema · J Giro · Joker Pasa",
        },
        international_palace: {
          label: "Palace Internacional",
          blurb: "2 Reset · 3 Vidrio · 7 ≤7 · 10 Quema · 4 iguales queman",
        },
        chaos_sobremesa: {
          label: "Sobremesa Caótica",
          blurb: "Todas las cartas especiales activas, incluyendo 3 Vidrio y Jokers",
        },
      },
      tableOptions: "Opciones de Mesa",
      houseRules: "Reglas de Casa",
      dealMatch: "Repartir Mesa",
      dealStrictMatch: "Repartir Estricto",
      modeNormal: "Normal",
      modeStrict: "Estricto",
      strictBonusBadge: "+25% XP · Fichas",
      strictBrief: "Sin pistas · Se permiten errores · Grita ¡Falta! para castigar",
      normalBrief: "Indicadores de jugada legal y ayudas estándar",
      seedLabel: "Semilla",
      randomSeed: "Nueva Semilla",
      botSpeed: "Ritmo de Bots",
      speeds: { relaxed: "Relajado", crisp: "Ágil", turbo: "Turbo" },
      tabSolo: "Solo vs Bots",
      tabOnline: "Mesa Online",
      nicknameLabel: "Apodo",
      hostRoomCta: "Crear Mesa Privada",
      joinCodePlaceholder: "CÓDIGO",
      joinRoomCta: "Entrar",
      publicTables: "Mesas Públicas",
      noPublicTables: "No hay mesas públicas abiertas — crea una arriba.",
      onlineUnavailable: "Las mesas online no están disponibles ahora — Solo vs Bots funciona al instante.",
      refreshRooms: "Actualizar",
    },
    online: {
      waitingTitle: "Sala Privada",
      publicWaitingTitle: "Mesa Pública",
      roomCode: "Código",
      copyInvite: "Copiar Link",
      copiedInvite: "Link Copiado",
      fillWithBots: "Rellenar cupos con Bots",
      publicTable: "Pública",
      privateTable: "Privada",
      readyLabel: "Listo",
      notReadyLabel: "Esperando",
      markReady: "Estoy Listo",
      unmarkReady: "Cancelar Listo",
      hostBadge: "Host",
      botBadge: "Bot",
      openSeat: "Asiento Libre",
      reconnectingBanner: "Reconectando a la mesa...",
      botTakeoverBadge: "Bot Suplente",
      leaveRoom: "Salir de Mesa",
      returnToRoom: "Volver a Sala",
      rematchVoteLabel: (v, n) => `Revancha (${v}/${n})`,
      waitingSwapPeers: "Esperando a que los demás bloqueen su cambio...",
    },
    table: {
      swapHeadline: "Cambio Inicial",
      swapHint: "Intercambia cartas entre tu mano y tu fila boca arriba.",
      lockSetup: "Listo, Empezar",
      yourTurn: "Tu Turno",
      botThinking: "Jugando...",
      playSelected: (n) => (n > 1 ? `Lanzar ${n}` : "Jugar"),
      pickUpPile: (n) => `Comer (${n})`,
      callFault: "¡Falta!",
      strictBadge: "ESTRICTO",
      blindZoneHint: "Voltea una boca abajo",
      escapedBannerTitle: (rank) =>
        rank === 1 ? "¡1° Lugar — Saliste Invicto!" : `Saliste #${rank} — ¡Te Salvaste!`,
      escapedBannerSub: "Los demás jugadores siguen peleando para no quedar Carecaca.",
      instantFinish: "Terminar Ya",
      watch4x: "Ver 4×",
      drawDeck: "Mazo",
      discardPile: "Pozo",
      burnedVoid: "Quemadas",
      constraintAny: "Libre",
      constraintAtLeast: (rank) => `≥ ${RANK_DISPLAY[rank]}`,
      constraintAtMostSeven: "≤ 7",
      fourKindThreat: (count, rank) => `${count}/4 de ${RANK_DISPLAY[rank]}`,
      zoneHand: "Mano",
      zoneFaceUp: "Boca Arriba",
      zoneFaceDown: "A Ciegas",
      zoneEscaped: "A Salvo",
      you: "Tú",
      backToLobby: "Lobby",
      rematch: "Revancha",
      soundOn: "Sonido",
      soundOff: "Silencio",
      directionCw: "Horario",
      directionCcw: "Antihorario",
    },
    results: {
      firstPlaceTitle: "Rey de la Mesa",
      survivedTitle: (rank, total) => `Salvado #${rank} de ${total}`,
      carecacaTitle: "Quedaste como Carecaca",
      xpEarned: "XP Ganada",
      chipsEarned: "Fichas de Bronce",
      levelLabel: (lvl, title) => `Nv. ${lvl} · ${title}`,
      standings: "Posiciones Finales",
      loserTag: "CARECACA",
      winnerTag: "1°",
      burnsStat: "Quemas",
      combosStat: "Combos",
      blindStat: "A Ciegas",
      turnsStat: "Turnos",
      achievementsUnlocked: "Insignias Nuevas",
      contractsCompleted: "Contratos Completados",
    },
  },
};

import { z } from "zod";
import { type GameSnapshot } from "@/types/game";

export const FeltThemeIdSchema = z.enum([
  "emerald_club",
  "mahogany_saloon",
  "valparaiso_slate",
  "terracotta_cantina",
]);
export type FeltThemeId = z.infer<typeof FeltThemeIdSchema>;

export const CardBackIdSchema = z.enum([
  "brass_filigree",
  "valparaiso_tiles",
  "copper_gearworks",
  "obsidian_diamond",
]);
export type CardBackId = z.infer<typeof CardBackIdSchema>;

export const TableEmblemIdSchema = z.enum([
  "crown_rust",
  "compass_rose",
  "flame_ten",
  "jester_mask",
]);
export type TableEmblemId = z.infer<typeof TableEmblemIdSchema>;

export interface FeltDefinition {
  id: FeltThemeId;
  nameEn: string;
  nameEs: string;
  descEn: string;
  descEs: string;
  cost: number;
  centerColor: string;
  edgeColor: string;
  railColor: string;
  accentColor: string;
}

export interface CardBackDefinition {
  id: CardBackId;
  nameEn: string;
  nameEs: string;
  descEn: string;
  descEs: string;
  cost: number;
  primaryColor: string;
  accentColor: string;
}

export interface EmblemDefinition {
  id: TableEmblemId;
  nameEn: string;
  nameEs: string;
  cost: number;
}

export interface AchievementDefinition {
  id: string;
  nameEn: string;
  nameEs: string;
  descEn: string;
  descEs: string;
  xpReward: number;
  chipReward: number;
}

export const FELT_CATALOG: FeltDefinition[] = [
  {
    id: "emerald_club",
    nameEn: "Emerald Club Baize",
    nameEs: "Paño Verde Club",
    descEn: "Classic heritage baize with brushed antique brass inlay.",
    descEs: "Paño verde tradicional con filetes de bronce antiguo.",
    cost: 0,
    centerColor: "#173c2e",
    edgeColor: "#0a1b14",
    railColor: "#1a130e",
    accentColor: "#d4a857",
  },
  {
    id: "mahogany_saloon",
    nameEn: "Mahogany Saloon",
    nameEs: "Salón Caoba",
    descEn: "Deep burgundy felt framed in roasted walnut and burnished copper.",
    descEs: "Paño burdeo profundo con bordes de nogal y cobre quemado.",
    cost: 0,
    centerColor: "#3e1a1c",
    edgeColor: "#18090a",
    railColor: "#170e0b",
    accentColor: "#df8b4d",
  },
  {
    id: "valparaiso_slate",
    nameEn: "Valparaíso Harbor Slate",
    nameEs: "Pizarra Valparaíso",
    descEn: "Coastal maritime blue-slate felt trimmed in weathered gold.",
    descEs: "Paño azul marino porteño con detalles en oro envejecido.",
    cost: 160,
    centerColor: "#172d3c",
    edgeColor: "#0a151e",
    railColor: "#12151a",
    accentColor: "#dbb566",
  },
  {
    id: "terracotta_cantina",
    nameEn: "Terracotta Cantina",
    nameEs: "Cantina Terracota",
    descEn: "Warm clay-roasted table felt built for late-night sobremesa.",
    descEs: "Paño terracota cálido hecho para largas sobremesas.",
    cost: 280,
    centerColor: "#4a2718",
    edgeColor: "#1d0f09",
    railColor: "#150d09",
    accentColor: "#e6ab51",
  },
];

export const CARD_BACK_CATALOG: CardBackDefinition[] = [
  {
    id: "brass_filigree",
    nameEn: "Brass Filigree",
    nameEs: "Filigrana de Bronce",
    descEn: "Hand-engraved brass compass geometry on deep espresso stock.",
    descEs: "Geometría grabada en bronce sobre fondo espresso.",
    cost: 0,
    primaryColor: "#1f1712",
    accentColor: "#d4a857",
  },
  {
    id: "valparaiso_tiles",
    nameEn: "Valparaíso Azulejo",
    nameEs: "Azulejo Porteño",
    descEn: "Geometric harbor ceramics in deep indigo and warm cream.",
    descEs: "Cerámica geométrica porteña en índigo y crema cálido.",
    cost: 0,
    primaryColor: "#162a3d",
    accentColor: "#e5d5b3",
  },
  {
    id: "copper_gearworks",
    nameEn: "RustyHead Gearworks",
    nameEs: "Engranajes RustyHead",
    descEn: "Hand-turned copper clockwork medallions on dark iron stock.",
    descEs: "Medallones de relojería en cobre sobre hierro oscuro.",
    cost: 180,
    primaryColor: "#24140e",
    accentColor: "#e06d32",
  },
  {
    id: "obsidian_diamond",
    nameEn: "Obsidian Guild",
    nameEs: "Gremio Obsidiana",
    descEn: "Minimal crimson-and-gold diamond lattice for high rollers.",
    descEs: "Retícula de diamantes carmesí y oro para maestros.",
    cost: 320,
    primaryColor: "#141417",
    accentColor: "#dc2626",
  },
];

export const EMBLEM_CATALOG: EmblemDefinition[] = [
  { id: "crown_rust", nameEn: "Copper Crown", nameEs: "Corona de Cobre", cost: 0 },
  { id: "compass_rose", nameEn: "Harbor Compass", nameEs: "Brújula Porteña", cost: 120 },
  { id: "flame_ten", nameEn: "Pyro Ten", nameEs: "Diez en Llamas", cost: 220 },
  { id: "jester_mask", nameEn: "Jester Crest", nameEs: "Emblema Joker", cost: 340 },
];

export const ACHIEVEMENTS_CATALOG: AchievementDefinition[] = [
  {
    id: "first_escape",
    nameEn: "First Escape",
    nameEs: "Primer Escape",
    descEn: "Finish a match without being crowned RustyHead.",
    descEs: "Termina una partida sin quedar como Carecaca.",
    xpReward: 75,
    chipReward: 40,
  },
  {
    id: "table_champion",
    nameEn: "First Out",
    nameEs: "Primero en Salir",
    descEn: "Finish 1st place in any match.",
    descEs: "Termina en 1° lugar en cualquier partida.",
    xpReward: 100,
    chipReward: 60,
  },
  {
    id: "six_seat_king",
    nameEn: "Sobremesa Sovereign",
    nameEs: "Rey de la Sobremesa",
    descEn: "Win 1st place in a full 6-player room.",
    descEs: "Gana el 1° lugar en una mesa completa de 6 jugadores.",
    xpReward: 220,
    chipReward: 140,
  },
  {
    id: "pyromaniac",
    nameEn: "Pyromaniac",
    nameEs: "Pirómano",
    descEn: "Burn 3 or more piles in a single match.",
    descEs: "Quema 3 o más pozos en una sola partida.",
    xpReward: 140,
    chipReward: 80,
  },
  {
    id: "quad_slam",
    nameEn: "Four-of-a-Kind Burn",
    nameEs: "Quema de Cuatro",
    descEn: "Trigger a pile burn via 4 consecutive cards of the same rank.",
    descEs: "Quema el pozo completando 4 cartas consecutivas del mismo valor.",
    xpReward: 160,
    chipReward: 95,
  },
  {
    id: "jester_wrath",
    nameEn: "Jester's Nuclear Dump",
    nameEs: "Bomba del Joker",
    descEn: "Use a Joker to dump 6 or more cards onto an opponent.",
    descEs: "Usa un Joker para pasarle 6 o más cartas a un rival.",
    xpReward: 150,
    chipReward: 90,
  },
  {
    id: "blind_faith",
    nameEn: "Blind Faith",
    nameEs: "Fe a Ciegas",
    descEn: "Clear all 3 blind face-down cards without failing a single flip.",
    descEs: "Voltea tus 3 cartas boca abajo sin fallar ni una sola.",
    xpReward: 180,
    chipReward: 110,
  },
  {
    id: "combo_artist",
    nameEn: "Combo Slammer",
    nameEs: "Maestro de Combos",
    descEn: "Play 3 or more multi-card combos in a single match.",
    descEs: "Juega 3 o más combos múltiples en una sola partida.",
    xpReward: 120,
    chipReward: 70,
  },
  {
    id: "untouchable",
    nameEn: "Clean Hands",
    nameEs: "Manos Limpias",
    descEn: "Escape a match without picking up the pile once.",
    descEs: "Escapa de una partida sin comer el pozo ni una vez.",
    xpReward: 200,
    chipReward: 125,
  },
  {
    id: "streak_three",
    nameEn: "Hot Streak",
    nameEs: "Racha Encendida",
    descEn: "Avoid Carecaca for 3 consecutive matches.",
    descEs: "Evita quedar Carecaca durante 3 partidas seguidas.",
    xpReward: 150,
    chipReward: 90,
  },
  {
    id: "streak_five",
    nameEn: "Unbreakable",
    nameEs: "Intocable",
    descEn: "Reach an escape streak of 5 matches in a row.",
    descEs: "Alcanza una racha de 5 escapes consecutivos.",
    xpReward: 260,
    chipReward: 160,
  },
  {
    id: "veteran_ten",
    nameEn: "Club Regular",
    nameEs: "Habitual del Club",
    descEn: "Complete 10 full matches.",
    descEs: "Completa 10 partidas.",
    xpReward: 200,
    chipReward: 120,
  },
  {
    id: "hawk_eye",
    nameEn: "Hawk Eye",
    nameEs: "Ojo de Halcón",
    descEn: "Catch an opponent's illegal play with Call Fault in Strict Mode.",
    descEs: "Pilla la jugada ilegal de un rival con ¡Falta! en Modo Estricto.",
    xpReward: 160,
    chipReward: 100,
  },
  {
    id: "poker_face",
    nameEn: "Poker Face",
    nameEs: "Cara de Palo",
    descEn: "Slip an illegal card past the table in Strict Mode without getting caught.",
    descEs: "Cuela una carta ilegal en Modo Estricto sin que nadie te pille.",
    xpReward: 140,
    chipReward: 90,
  },
];

export const MatchHistoryEntrySchema = z.object({
  id: z.string(),
  timestamp: z.number(),
  preset: z.enum(["chilean_classic", "international_palace", "chaos_sobremesa"]),
  playerCount: z.number().int(),
  humanRank: z.number().int(),
  wasCarecaca: z.boolean(),
  burns: z.number().int(),
  combos: z.number().int(),
  turns: z.number().int(),
  xpGained: z.number().int(),
  chipsGained: z.number().int(),
  seed: z.number().int(),
});
export type MatchHistoryEntry = z.infer<typeof MatchHistoryEntrySchema>;

export const ContractStateSchema = z.object({
  id: z.string(),
  kind: z.enum(["burn_piles", "escape_matches", "play_combos", "blind_flips"]),
  target: z.number().int().positive(),
  progress: z.number().int().nonnegative(),
  xpReward: z.number().int().positive(),
  chipReward: z.number().int().positive(),
  completed: z.boolean(),
});
export type ContractState = z.infer<typeof ContractStateSchema>;

export const PlayerProfileSchema = z.object({
  version: z.literal(1),
  playerName: z.string().min(1).max(24),
  xp: z.number().int().nonnegative(),
  chips: z.number().int().nonnegative(),
  matchesPlayed: z.number().int().nonnegative(),
  firstPlaceWins: z.number().int().nonnegative(),
  escapes: z.number().int().nonnegative(),
  carecacaLosses: z.number().int().nonnegative(),
  currentStreak: z.number().int().nonnegative(),
  bestStreak: z.number().int().nonnegative(),
  totalBurns: z.number().int().nonnegative(),
  totalCombos: z.number().int().nonnegative(),
  totalJokerDumps: z.number().int().nonnegative(),
  largestJokerDump: z.number().int().nonnegative(),
  blindFlipsWon: z.number().int().nonnegative(),
  blindFlipsFailed: z.number().int().nonnegative(),
  unlockedFelts: z.array(FeltThemeIdSchema),
  unlockedCardBacks: z.array(CardBackIdSchema),
  unlockedEmblems: z.array(TableEmblemIdSchema),
  equippedFelt: FeltThemeIdSchema,
  equippedCardBack: CardBackIdSchema,
  equippedEmblem: TableEmblemIdSchema,
  unlockedAchievements: z.array(z.string()),
  contracts: z.array(ContractStateSchema),
  history: z.array(MatchHistoryEntrySchema),
});
export type PlayerProfile = z.infer<typeof PlayerProfileSchema>;

export function createDefaultContracts(): ContractState[] {
  return [
    {
      id: "contract_escapes",
      kind: "escape_matches",
      target: 2,
      progress: 0,
      xpReward: 110,
      chipReward: 70,
      completed: false,
    },
    {
      id: "contract_burns",
      kind: "burn_piles",
      target: 3,
      progress: 0,
      xpReward: 120,
      chipReward: 80,
      completed: false,
    },
    {
      id: "contract_combos",
      kind: "play_combos",
      target: 4,
      progress: 0,
      xpReward: 100,
      chipReward: 65,
      completed: false,
    },
  ];
}

export function createDefaultProfile(): PlayerProfile {
  return {
    version: 1,
    playerName: "Player",
    xp: 0,
    chips: 80,
    matchesPlayed: 0,
    firstPlaceWins: 0,
    escapes: 0,
    carecacaLosses: 0,
    currentStreak: 0,
    bestStreak: 0,
    totalBurns: 0,
    totalCombos: 0,
    totalJokerDumps: 0,
    largestJokerDump: 0,
    blindFlipsWon: 0,
    blindFlipsFailed: 0,
    unlockedFelts: ["emerald_club", "mahogany_saloon"],
    unlockedCardBacks: ["brass_filigree", "valparaiso_tiles"],
    unlockedEmblems: ["crown_rust"],
    equippedFelt: "emerald_club",
    equippedCardBack: "brass_filigree",
    equippedEmblem: "crown_rust",
    unlockedAchievements: [],
    contracts: createDefaultContracts(),
    history: [],
  };
}

export interface LevelInfo {
  level: number;
  titleEn: string;
  titleEs: string;
  xpIntoLevel: number;
  xpForNextLevel: number;
  progressPct: number;
}

const RANK_TITLES: Array<{ minLevel: number; en: string; es: string }> = [
  { minLevel: 1, en: "Table Rookie", es: "Novato de Mesa" },
  { minLevel: 3, en: "Cantina Regular", es: "Habitual de Cantina" },
  { minLevel: 5, en: "Card Shark", es: "Tiburón de Naipes" },
  { minLevel: 8, en: "Burn Artist", es: "Artista del Fuego" },
  { minLevel: 12, en: "Sobremesa Legend", es: "Leyenda de Sobremesa" },
  { minLevel: 18, en: "RustyHead Grandmaster", es: "Gran Maestro RustyHead" },
];

export function computeLevelInfo(xp: number): LevelInfo {
  let level = 1;
  let remaining = Math.max(0, xp);
  let needed = 200;

  while (remaining >= needed) {
    remaining -= needed;
    level += 1;
    needed = 200 + (level - 1) * 85;
  }

  let title = RANK_TITLES[0]!;
  for (const tier of RANK_TITLES) {
    if (level >= tier.minLevel) {
      title = tier;
    }
  }

  return {
    level,
    titleEn: title.en,
    titleEs: title.es,
    xpIntoLevel: remaining,
    xpForNextLevel: needed,
    progressPct: Math.min(100, Math.round((remaining / needed) * 100)),
  };
}

export interface MatchSettlement {
  updatedProfile: PlayerProfile;
  xpGained: number;
  chipsGained: number;
  humanRank: number;
  wasCarecaca: boolean;
  newlyUnlockedAchievements: AchievementDefinition[];
  completedContracts: ContractState[];
}

export function settleCompletedMatch(
  profile: PlayerProfile,
  snapshot: GameSnapshot,
  now = Date.now(),
): MatchSettlement {
  if (snapshot.phase !== "finished") {
    throw new Error("Cannot settle match before GamePhase::Finished.");
  }
  const humanId = snapshot.human_player_id;
  if (humanId === null) {
    throw new Error("Cannot settle career stats for a bot-only match.");
  }
  const humanPlayer = snapshot.players.find((p) => p.id === humanId);
  const totalPlayers = snapshot.players.length;
  const humanRank = humanPlayer?.finish_rank ?? totalPlayers;
  const wasCarecaca = snapshot.loser_player_id === humanId;

  let xpGained = wasCarecaca ? 45 : 95;
  let chipsGained = wasCarecaca ? 15 : 40;

  if (humanRank === 1) {
    xpGained += 55 + totalPlayers * 10;
    chipsGained += 30 + totalPlayers * 8;
  } else if (!wasCarecaca) {
    xpGained += Math.max(10, (totalPlayers - humanRank) * 12);
    chipsGained += Math.max(5, (totalPlayers - humanRank) * 6);
  }

  // Performance bonuses
  xpGained += snapshot.stats.human_burns * 20;
  xpGained += snapshot.stats.human_combos_played * 12;
  xpGained += snapshot.stats.human_blind_flips_won * 18;
  xpGained += snapshot.stats.human_faults_called_valid * 25;
  chipsGained += snapshot.stats.human_burns * 10;
  chipsGained += snapshot.stats.human_four_of_a_kind_burns * 25;
  chipsGained += snapshot.stats.human_joker_dumps * 12;
  chipsGained += snapshot.stats.human_faults_called_valid * 15;

  // Competitive +25% bonus for Strict Mode
  if (snapshot.rules.strict_mode) {
    xpGained = Math.round(xpGained * 1.25);
    chipsGained = Math.round(chipsGained * 1.25);
  }

  const nextStreak = wasCarecaca ? 0 : profile.currentStreak + 1;
  const nextBestStreak = Math.max(profile.bestStreak, nextStreak);
  const nextMatchesPlayed = profile.matchesPlayed + 1;

  // Update session contracts
  const completedContracts: ContractState[] = [];
  const nextContracts = profile.contracts.map((c) => {
    if (c.completed) return c;
    let delta = 0;
    if (c.kind === "escape_matches" && !wasCarecaca) delta = 1;
    if (c.kind === "burn_piles") delta = snapshot.stats.human_burns;
    if (c.kind === "play_combos") delta = snapshot.stats.human_combos_played;
    if (c.kind === "blind_flips") delta = snapshot.stats.human_blind_flips_won;

    const progress = Math.min(c.target, c.progress + delta);
    const completed = progress >= c.target;
    const updated = { ...c, progress, completed };
    if (completed && !c.completed) {
      completedContracts.push(updated);
      xpGained += c.xpReward;
      chipsGained += c.chipReward;
    }
    return updated;
  });

  // Check newly earned achievements
  const already = new Set(profile.unlockedAchievements);
  const newlyUnlocked: AchievementDefinition[] = [];
  const tryUnlock = (id: string, condition: boolean) => {
    if (condition && !already.has(id)) {
      const def = ACHIEVEMENTS_CATALOG.find((a) => a.id === id);
      if (def) {
        already.add(id);
        newlyUnlocked.push(def);
        xpGained += def.xpReward;
        chipsGained += def.chipReward;
      }
    }
  };

  tryUnlock("first_escape", !wasCarecaca);
  tryUnlock("table_champion", humanRank === 1);
  tryUnlock("six_seat_king", humanRank === 1 && totalPlayers === 6);
  tryUnlock("pyromaniac", snapshot.stats.human_burns >= 3);
  tryUnlock("quad_slam", snapshot.stats.human_four_of_a_kind_burns >= 1);
  tryUnlock("jester_wrath", snapshot.stats.human_max_joker_dump_size >= 6);
  tryUnlock(
    "blind_faith",
    !wasCarecaca &&
      snapshot.stats.human_blind_flips_won >= 3 &&
      snapshot.stats.human_blind_flips_failed === 0,
  );
  tryUnlock("combo_artist", snapshot.stats.human_combos_played >= 3);
  tryUnlock("untouchable", !wasCarecaca && snapshot.stats.human_pickups === 0);
  tryUnlock("streak_three", nextStreak >= 3);
  tryUnlock("streak_five", nextStreak >= 5);
  tryUnlock("veteran_ten", nextMatchesPlayed >= 10);
  tryUnlock("hawk_eye", snapshot.stats.human_faults_called_valid >= 1);
  tryUnlock("poker_face", snapshot.stats.human_bluffs_passed >= 1);

  const uniqueSuffix =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10);

  const entry: MatchHistoryEntry = {
    id: `${now}-${snapshot.seed}-${uniqueSuffix}`,
    timestamp: now,
    preset: snapshot.rules.preset,
    playerCount: totalPlayers,
    humanRank,
    wasCarecaca,
    burns: snapshot.stats.human_burns,
    combos: snapshot.stats.human_combos_played,
    turns: snapshot.stats.total_turns,
    xpGained,
    chipsGained,
    seed: snapshot.seed,
  };

  const updatedProfile: PlayerProfile = {
    ...profile,
    xp: profile.xp + xpGained,
    chips: profile.chips + chipsGained,
    matchesPlayed: nextMatchesPlayed,
    firstPlaceWins: profile.firstPlaceWins + (humanRank === 1 ? 1 : 0),
    escapes: profile.escapes + (wasCarecaca ? 0 : 1),
    carecacaLosses: profile.carecacaLosses + (wasCarecaca ? 1 : 0),
    currentStreak: nextStreak,
    bestStreak: nextBestStreak,
    totalBurns: profile.totalBurns + snapshot.stats.human_burns,
    totalCombos: profile.totalCombos + snapshot.stats.human_combos_played,
    totalJokerDumps: profile.totalJokerDumps + snapshot.stats.human_joker_dumps,
    largestJokerDump: Math.max(
      profile.largestJokerDump,
      snapshot.stats.human_max_joker_dump_size,
    ),
    blindFlipsWon: profile.blindFlipsWon + snapshot.stats.human_blind_flips_won,
    blindFlipsFailed: profile.blindFlipsFailed + snapshot.stats.human_blind_flips_failed,
    unlockedAchievements: Array.from(already),
    contracts: nextContracts,
    history: [entry, ...profile.history].slice(0, 20),
  };

  return {
    updatedProfile,
    xpGained,
    chipsGained,
    humanRank,
    wasCarecaca,
    newlyUnlockedAchievements: newlyUnlocked,
    completedContracts,
  };
}

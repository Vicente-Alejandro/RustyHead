"use client";

import { useEffect, useState } from "react";
import {
  ChevronDown,
  ChevronUp,
  Dices,
  Flame,
  Globe,
  Layers,
  LogIn,
  Play,
  RefreshCw,
  SlidersHorizontal,
  Users,
  WifiOff,
} from "lucide-react";
import { PlayingCard } from "@/components/PlayingCard";
import { audioEngine } from "@/lib/audio";
import { DICTIONARIES } from "@/lib/i18n";
import { type OnlineClientState } from "@/lib/online-client";
import { FELT_CATALOG } from "@/lib/progression";
import { type BotTempo, useProfileStore } from "@/store/useProfileStore";
import {
  BOT_ROSTER,
  buildPresetRules,
  type Card,
  type HouseRules,
  type MatchConfig,
  type RulePreset,
  type SeatConfig,
} from "@/types/game";

interface LobbyViewProps {
  onStartMatch: (config: MatchConfig) => void;
  onlineState?: OnlineClientState;
  initialTab?: "solo" | "online";
  initialJoinCode?: string;
  onOpenOnlineTab?: () => void;
  onHostOnlineRoom?: (params: {
    nickname: string;
    rules: HouseRules;
    seatCount: number;
    fillBots: boolean;
    isPublic: boolean;
  }) => void;
  onJoinOnlineRoom?: (code: string, nickname: string) => void;
  onRefreshPublicRooms?: () => void;
}

/** 5-card iconic classic fan showcasing press-finished CC0 Ace of Spades, Courts, Multi-Pip 7, and Joker. */
const CENTERPIECE_FAN: Array<{ card: Card; rotate: number; lift: number }> = [
  { card: { id: 901, rank: "seven", suit: "clubs", deck_index: 0 }, rotate: -14, lift: 14 },
  { card: { id: 902, rank: "queen", suit: "diamonds", deck_index: 0 }, rotate: -7, lift: 4 },
  { card: { id: 903, rank: "ace", suit: "spades", deck_index: 0 }, rotate: 0, lift: 0 },
  { card: { id: 904, rank: "king", suit: "hearts", deck_index: 0 }, rotate: 7, lift: 4 },
  { card: { id: 905, rank: "joker", suit: null, deck_index: 0 }, rotate: 14, lift: 14 },
];

const MAX_SEED = 99_999_999;

function randomMatchSeed(): number {
  return Math.floor(100_000 + Math.random() * 899_999);
}

function resolveSeedInput(raw: string): number {
  const parsed = Number.parseInt(raw.trim(), 10);
  if (!Number.isFinite(parsed) || parsed < 1) return randomMatchSeed();
  return Math.min(MAX_SEED, parsed);
}

export function LobbyView({
  onStartMatch,
  onlineState,
  initialTab = "solo",
  initialJoinCode = "",
  onOpenOnlineTab,
  onHostOnlineRoom,
  onJoinOnlineRoom,
  onRefreshPublicRooms,
}: LobbyViewProps) {
  const locale = useProfileStore((s) => s.locale);
  const profile = useProfileStore((s) => s.profile);
  const botTempo = useProfileStore((s) => s.botTempo);
  const setBotTempo = useProfileStore((s) => s.setBotTempo);
  const setPlayerName = useProfileStore((s) => s.setPlayerName);

  const dict = DICTIONARIES[locale];
  const equippedFelt =
    FELT_CATALOG.find((f) => f.id === profile.equippedFelt) ?? FELT_CATALOG[0]!;

  const [lobbyTab, setLobbyTab] = useState<"solo" | "online">(initialTab);
  const [nicknameDraft, setNicknameDraft] = useState<string>(
    profile.playerName || "Player",
  );
  const [joinCode, setJoinCode] = useState<string>(initialJoinCode);
  const [showPublicRooms, setShowPublicRooms] = useState<boolean>(false);
  const [playerCount, setPlayerCount] = useState<number>(3);
  const [preset, setPreset] = useState<RulePreset>("chilean_classic");
  const [rules, setRules] = useState<HouseRules>(() =>
    buildPresetRules("chilean_classic"),
  );
  const [strictMode, setStrictMode] = useState<boolean>(false);
  const [deckChoice, setDeckChoice] = useState<0 | 1 | 2>(0);
  const [showOptions, setShowOptions] = useState(false);
  // Empty by default -> generates a fresh random seed on deal without causing a double render on mount.
  const [seedDraft, setSeedDraft] = useState<string>("");

  useEffect(() => {
    audioEngine.setIntensity("lobby");
  }, []);

  useEffect(() => {
    if (initialTab === "online") {
      setLobbyTab("online");
    }
  }, [initialTab]);

  useEffect(() => {
    if (initialJoinCode) {
      setJoinCode(initialJoinCode);
      setLobbyTab("online");
    }
  }, [initialJoinCode]);

  const resolvedNickname = nicknameDraft.trim() || profile.playerName || "Player";

  const handleSwitchTab = (next: "solo" | "online") => {
    audioEngine.play("ui_tab");
    setLobbyTab(next);
    if (next === "online") {
      onOpenOnlineTab?.();
    }
  };

  const handleHostOnline = () => {
    audioEngine.play("ui_click");
    setPlayerName(resolvedNickname);
    onHostOnlineRoom?.({
      nickname: resolvedNickname,
      rules: {
        ...rules,
        deck_count: effectiveDeckChoice,
        strict_mode: strictMode,
      },
      seatCount: playerCount,
      fillBots: true,
      isPublic: false,
    });
  };

  const handleJoinOnline = (codeOverride?: string) => {
    const clean = (codeOverride ?? joinCode).trim().toUpperCase();
    if (!clean) return;
    audioEngine.play("ui_click");
    setPlayerName(resolvedNickname);
    onJoinOnlineRoom?.(clean, resolvedNickname);
  };

  // 6 players without Jokers (52 cards) requires 2 decks (54 needed to deal 9 each).
  const oneDeckDisabled = playerCount === 6 && !rules.joker_enabled;
  const effectiveDeckChoice: 0 | 1 | 2 =
    oneDeckDisabled && deckChoice === 1 ? 2 : deckChoice;
  const resolvedDecks =
    effectiveDeckChoice === 0
      ? playerCount >= 5
        ? 2
        : 1
      : effectiveDeckChoice;

  const handlePresetSelect = (nextPreset: RulePreset) => {
    audioEngine.play("ui_click");
    setPreset(nextPreset);
    setRules(buildPresetRules(nextPreset));
  };

  const toggleRule = (key: keyof HouseRules) => {
    audioEngine.play("ui_toggle");
    setRules((prev) => ({
      ...prev,
      [key]: !prev[key],
    }));
  };

  const launchMatch = () => {
    audioEngine.setIntensity("normal", { strict: strictMode });
    audioEngine.play(strictMode ? "strict_deal" : "deal_riffle");
    const seats: SeatConfig[] = [
      {
        name: profile.playerName || dict.table.you,
        is_human: true,
        bot_profile: null,
      },
    ];
    for (let i = 0; i < playerCount - 1; i++) {
      const bot = BOT_ROSTER[i % BOT_ROSTER.length]!;
      seats.push({
        name: bot.name,
        is_human: false,
        bot_profile: bot.profile,
      });
    }
    onStartMatch({
      seed: resolveSeedInput(seedDraft),
      rules: {
        ...rules,
        deck_count: effectiveDeckChoice,
        strict_mode: strictMode,
      },
      seats,
    });
  };

  const presetBaseline = buildPresetRules(preset);
  const isCustomRules = (
    [
      "three_is_glass",
      "seven_forces_lower",
      "eight_skips",
      "jack_reverses",
      "joker_enabled",
      "four_of_a_kind_burns",
      "allow_pregame_swap",
    ] as const
  ).some((k) => rules[k] !== presetBaseline[k]);

  const activeBots = BOT_ROSTER.slice(0, playerCount - 1);
  const presetLabel = dict.lobby.presets[preset].label;
  const deckBadgeText =
    resolvedDecks === 1
      ? locale === "es"
        ? "1 Mazo"
        : "1 Deck"
      : locale === "es"
        ? "2 Mazos"
        : "2 Decks";

  return (
    <div className="poker-room-floor flex flex-1 flex-col items-center justify-center px-3 py-5 sm:px-6 lg:py-8">
      <div className="poker-table-rail mx-auto w-full max-w-[1160px]">
        <div className="poker-table-bezel">
          <div
            className="poker-table-felt flex flex-col items-center justify-center px-4 py-7 sm:px-10 sm:py-10 lg:px-14 lg:py-12"
            style={
              {
                "--felt-center": equippedFelt.centerColor,
                "--felt-edge": equippedFelt.edgeColor,
              } as React.CSSProperties
            }
          >
            <div className="relative z-10 flex w-full max-w-4xl flex-col items-center">
              {/* Seated rival arc resting directly on the upper baize */}
              <div
                aria-label="Seated opponents"
                className="flex flex-wrap items-center justify-center gap-2"
              >
                {activeBots.map((bot) => (
                  <div
                    key={bot.profile}
                    title={locale === "es" ? bot.styleEs : bot.styleEn}
                    className="inline-flex items-center gap-2 rounded-full border border-[rgba(212,168,87,0.32)] bg-[#140e0a]/85 px-3 py-1 text-xs text-[#ece3d2] shadow-md backdrop-blur-xs"
                  >
                    <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[#2a1d14] font-mono-tabular text-[10px] font-bold text-[#e2bd72]">
                      {bot.monogram}
                    </span>
                    <span className="font-medium">{bot.name}</span>
                  </div>
                ))}
              </div>

              {/* Focal Centerpiece: Wordmark + 1-line flavor */}
              <div className="mt-5 text-center">
                <h1 className="font-display text-5xl font-extrabold tracking-tight text-[#f6f0e2] drop-shadow-[0_4px_14px_rgba(0,0,0,0.65)] sm:text-6xl">
                  {dict.lobby.title}
                </h1>
                <p className="mx-auto mt-2 max-w-xl text-sm leading-relaxed text-[#e6dbc5] sm:text-base">
                  {dict.lobby.tagline}
                </p>
              </div>

              {/* Authentic 5-Card Classic Fan resting directly on the wool baize */}
              <div
                aria-hidden="true"
                className="mt-7 mb-9 flex items-end justify-center -space-x-6 sm:-space-x-4"
              >
                {CENTERPIECE_FAN.map(({ card, rotate, lift }, idx) => (
                  <div
                    key={card.id}
                    style={{
                      transform: `translateY(${lift}px) rotate(${rotate}deg)`,
                      zIndex: idx === 2 ? 20 : 10 + Math.min(idx, 4 - idx),
                    }}
                  >
                    <PlayingCard card={card} size="md" locale={locale} />
                  </div>
                ))}
              </div>

              {/* Walnut Dealer's Rail: unified single-surface table setup + Solo/Online switch */}
              <section
                aria-label="Table setup rail"
                className="w-full rounded-2xl border border-[#d4a857]/38 bg-[#150f0b]/94 p-4 shadow-[0_20px_44px_-12px_rgba(0,0,0,0.8)] backdrop-blur-xs sm:p-5"
              >
                {/* Mode Pill: Solo vs Bots | Online Table */}
                {onHostOnlineRoom ? (
                  <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-[rgba(212,168,87,0.14)] pb-3">
                    <div
                      role="tablist"
                      aria-label={locale === "es" ? "Modalidad de mesa" : "Table mode"}
                      className="inline-flex rounded-xl border border-[rgba(212,168,87,0.24)] bg-[#110c09] p-0.5"
                    >
                      <button
                        type="button"
                        role="tab"
                        aria-selected={lobbyTab === "solo"}
                        onClick={() => handleSwitchTab("solo")}
                        className={`min-h-[34px] rounded-lg px-3.5 text-xs font-bold transition-colors ${
                          lobbyTab === "solo"
                            ? "bg-[#2e2115] text-[#f6f0e2] ring-1 ring-[#e2bd72]/70"
                            : "text-[#cbbda3] hover:text-[#f6f0e2]"
                        }`}
                      >
                        {dict.lobby.tabSolo}
                      </button>
                      <button
                        type="button"
                        role="tab"
                        aria-selected={lobbyTab === "online"}
                        onClick={() => handleSwitchTab("online")}
                        className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-lg px-3.5 text-xs font-bold transition-colors ${
                          lobbyTab === "online"
                            ? "bg-[#2e2115] text-[#f6f0e2] ring-1 ring-[#e2bd72]/70"
                            : "text-[#cbbda3] hover:text-[#f6f0e2]"
                        }`}
                      >
                        <Globe className="h-3.5 w-3.5 text-[#d4a857]" aria-hidden="true" />
                        {dict.lobby.tabOnline}
                      </button>
                    </div>

                    {lobbyTab === "online" && onlineState?.status === "connected" ? (
                      <span className="font-mono-tabular text-[11px] font-semibold text-[#86efac]">
                        {locale === "es" ? "Servidor en línea" : "Online ready"}
                      </span>
                    ) : null}
                  </div>
                ) : null}

                {lobbyTab === "online" && onHostOnlineRoom ? (
                  <div>
                    {onlineState?.status === "unavailable" ? (
                      <div className="mb-3.5 flex items-center gap-2 rounded-xl border border-[#fbbf24]/40 bg-[#2a1d0b]/90 px-3.5 py-2.5 text-xs font-medium text-[#fde68a]">
                        <WifiOff className="h-4 w-4 shrink-0 text-[#fbbf24]" aria-hidden="true" />
                        <span>{dict.lobby.onlineUnavailable}</span>
                      </div>
                    ) : null}

                    {onlineState?.lastError ? (
                      <div className="mb-3.5 rounded-xl border border-[#dc4a24]/55 bg-[#2b110c]/95 px-3.5 py-2 text-xs text-[#fecaca]">
                        {onlineState.lastError.message}
                      </div>
                    ) : null}

                    <div className="grid gap-3 lg:grid-cols-12 lg:items-end">
                      {/* Nickname */}
                      <div className="lg:col-span-3">
                        <label
                          htmlFor="online-nickname-input"
                          className="block text-xs font-semibold tracking-wide text-[#cbbda3] uppercase"
                        >
                          {dict.lobby.nicknameLabel}
                        </label>
                        <input
                          id="online-nickname-input"
                          type="text"
                          maxLength={18}
                          value={nicknameDraft}
                          onChange={(e) => setNicknameDraft(e.target.value)}
                          placeholder={dict.table.you}
                          className="mt-1.5 min-h-[44px] w-full rounded-xl border border-[rgba(212,168,87,0.24)] bg-[#120d0a] px-3 text-sm font-medium text-[#f6f0e2] placeholder:text-[#7c6e59]"
                        />
                      </div>

                      {/* Primary Host Private Table CTA */}
                      <div className="lg:col-span-4">
                        <button
                          type="button"
                          onClick={handleHostOnline}
                          className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-[#a94712] px-4 py-2.5 text-sm font-bold text-[#fffbf4] shadow-lg transition-colors hover:bg-[#bd5217]"
                        >
                          <Users className="h-4 w-4" aria-hidden="true" />
                          <span>{dict.lobby.hostRoomCta}</span>
                        </button>
                      </div>

                      {/* 6-char Join Code + Join button */}
                      <div className="lg:col-span-5">
                        <label
                          htmlFor="online-join-code"
                          className="block text-xs font-semibold tracking-wide text-[#cbbda3] uppercase"
                        >
                          {dict.online.roomCode}
                        </label>
                        <div className="mt-1.5 flex items-center gap-2">
                          <input
                            id="online-join-code"
                            type="text"
                            maxLength={8}
                            value={joinCode}
                            onChange={(e) =>
                              setJoinCode(
                                e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""),
                              )
                            }
                            placeholder={dict.lobby.joinCodePlaceholder}
                            className="font-mono-tabular min-h-[44px] w-full rounded-xl border border-[rgba(212,168,87,0.24)] bg-[#120d0a] px-3 text-sm font-bold tracking-[0.18em] text-[#f6f0e2] uppercase placeholder:text-[#7c6e59]"
                          />
                          <button
                            type="button"
                            disabled={joinCode.trim().length < 4}
                            onClick={() => handleJoinOnline()}
                            className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-xl border border-[#e2bd72]/60 bg-[#2a1e13] px-4 text-xs font-bold text-[#f6f0e2] transition-colors hover:bg-[#382717] disabled:cursor-not-allowed disabled:opacity-40"
                          >
                            <LogIn className="h-3.5 w-3.5 text-[#e2bd72]" aria-hidden="true" />
                            {dict.lobby.joinRoomCta}
                          </button>
                        </div>
                      </div>
                    </div>

                    {/* Collapsible Public Tables Drawer */}
                    <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[rgba(212,168,87,0.15)] pt-3">
                      <button
                        type="button"
                        onClick={() => {
                          audioEngine.play("ui_click");
                          const next = !showPublicRooms;
                          setShowPublicRooms(next);
                          if (next) onRefreshPublicRooms?.();
                        }}
                        aria-expanded={showPublicRooms}
                        className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-[rgba(212,168,87,0.24)] bg-[#1d1510] px-3 text-xs font-semibold text-[#e2bd72] transition-colors hover:border-[#d4a857]/60"
                      >
                        <Globe className="h-3.5 w-3.5" aria-hidden="true" />
                        {dict.lobby.publicTables}
                        {onlineState && onlineState.publicRooms.length > 0 ? (
                          <span className="rounded-full bg-[#2e2115] px-1.5 font-mono-tabular text-[10px]">
                            {onlineState.publicRooms.length}
                          </span>
                        ) : null}
                        {showPublicRooms ? (
                          <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                        ) : (
                          <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                      </button>

                      {showPublicRooms ? (
                        <button
                          type="button"
                          onClick={() => {
                            audioEngine.play("ui_click");
                            onRefreshPublicRooms?.();
                          }}
                          className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-[rgba(212,168,87,0.2)] bg-[#19120d] px-2.5 text-xs text-[#cbbda3] hover:text-[#f6f0e2]"
                        >
                          <RefreshCw className="h-3 w-3" aria-hidden="true" />
                          {dict.lobby.refreshRooms}
                        </button>
                      ) : null}
                    </div>

                    {showPublicRooms ? (
                      <div className="mt-3 space-y-2">
                        {!onlineState || onlineState.publicRooms.length === 0 ? (
                          <p className="rounded-xl border border-[rgba(212,168,87,0.14)] bg-[#120d0a] px-4 py-3 text-center text-xs text-[#cbbda3]">
                            {dict.lobby.noPublicTables}
                          </p>
                        ) : (
                          onlineState.publicRooms.map((r) => (
                            <div
                              key={r.code}
                              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[rgba(212,168,87,0.2)] bg-[#120d0a] px-3.5 py-2.5 text-xs"
                            >
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-mono-tabular font-bold tracking-wider text-[#e2bd72]">
                                  {r.code}
                                </span>
                                <span className="font-semibold text-[#f6f0e2]">
                                  {r.host_name}
                                </span>
                                <span className="text-[#cbbda3]">
                                  · {dict.lobby.presets[r.rules.preset].label}
                                </span>
                                {r.rules.strict_mode ? (
                                  <span className="rounded bg-[#3b1408] px-1.5 py-0.5 font-mono-tabular text-[10px] font-bold text-[#fed7aa]">
                                    {dict.table.strictBadge}
                                  </span>
                                ) : null}
                              </div>
                              <div className="flex items-center gap-2.5">
                                <span className="font-mono-tabular text-[#cbbda3]">
                                  {r.human_count}/{r.max_seats}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => handleJoinOnline(r.code)}
                                  className="min-h-[32px] rounded-lg bg-[#a94712] px-3 font-bold text-[#fffbf4] hover:bg-[#bd5217]"
                                >
                                  {dict.lobby.joinRoomCta}
                                </button>
                              </div>
                            </div>
                          ))
                        )}
                      </div>
                    ) : null}
                  </div>
                ) : (
                  <>
                <div className="grid gap-4 lg:grid-cols-12 lg:items-end">
                  {/* Players (2P–6P) */}
                  <fieldset className="border-0 p-0 lg:col-span-3">
                    <legend className="flex items-center gap-1.5 text-xs font-semibold tracking-wide text-[#cbbda3] uppercase">
                      <Users className="h-3.5 w-3.5 text-[#d4a857]" aria-hidden="true" />
                      {dict.lobby.players}
                    </legend>
                    <div className="mt-2 grid grid-cols-5 gap-1">
                      {[2, 3, 4, 5, 6].map((n) => (
                        <button
                          key={n}
                          type="button"
                          onClick={() => {
                            audioEngine.play("ui_click");
                            setPlayerCount(n);
                          }}
                          aria-pressed={playerCount === n}
                          className={`min-h-[42px] rounded-lg border font-mono-tabular text-xs font-bold transition-colors ${
                            playerCount === n
                              ? "border-[#e2bd72] bg-[#2e2115] text-[#f6f0e2]"
                              : "border-[rgba(212,168,87,0.18)] bg-[#1d1611] text-[#cbbda3] hover:border-[#d4a857]/45 hover:text-[#f6f0e2]"
                          }`}
                        >
                          {n}P
                        </button>
                      ))}
                    </div>
                  </fieldset>

                  {/* Ruleset Preset */}
                  <fieldset className="border-0 p-0 lg:col-span-4">
                    <div className="flex items-center justify-between">
                      <legend className="text-xs font-semibold tracking-wide text-[#cbbda3] uppercase">
                        {dict.lobby.preset}
                      </legend>
                      {isCustomRules ? (
                        <span className="rounded bg-[#2e2115] px-1.5 py-0.5 text-[10px] font-semibold text-[#e2bd72]">
                          {locale === "es" ? "Personalizado" : "Custom"}
                        </span>
                      ) : null}
                    </div>
                    <div className="mt-2 grid grid-cols-3 gap-1">
                      {(
                        [
                          "chilean_classic",
                          "international_palace",
                          "chaos_sobremesa",
                        ] as RulePreset[]
                      ).map((p) => {
                        const active = preset === p;
                        const shortLabel =
                          p === "chilean_classic"
                            ? locale === "es"
                              ? "Clásico"
                              : "Classic"
                            : p === "international_palace"
                              ? "Palace"
                              : locale === "es"
                                ? "Caos"
                                : "Chaos";
                        return (
                          <button
                            key={p}
                            type="button"
                            onClick={() => handlePresetSelect(p)}
                            aria-pressed={active}
                            title={dict.lobby.presets[p].blurb}
                            className={`min-h-[42px] rounded-lg border px-2 text-xs font-bold transition-colors ${
                              active
                                ? "border-[#e2bd72] bg-[#2e2115] text-[#f6f0e2]"
                                : "border-[rgba(212,168,87,0.18)] bg-[#1d1611] text-[#cbbda3] hover:border-[#d4a857]/45 hover:text-[#f6f0e2]"
                            }`}
                          >
                            {shortLabel}
                          </button>
                        );
                      })}
                    </div>
                  </fieldset>

                  {/* Deck Count Selector (Auto / 1 / 2) */}
                  <fieldset className="border-0 p-0 lg:col-span-2">
                    <legend className="flex items-center gap-1.5 text-xs font-semibold tracking-wide text-[#cbbda3] uppercase">
                      <Layers className="h-3.5 w-3.5 text-[#d4a857]" aria-hidden="true" />
                      {dict.lobby.decks}
                    </legend>
                    <div className="mt-2 grid grid-cols-3 gap-1">
                      {(
                        [
                          [0, dict.lobby.deckAuto],
                          [1, "1"],
                          [2, "2"],
                        ] as const
                      ).map(([val, label]) => {
                        const isDisabled = val === 1 && oneDeckDisabled;
                        const active = effectiveDeckChoice === val;
                        return (
                          <button
                            key={val}
                            type="button"
                            disabled={isDisabled}
                            onClick={() => {
                              audioEngine.play("ui_click");
                              setDeckChoice(val);
                            }}
                            aria-pressed={active}
                            className={`min-h-[42px] rounded-lg border text-xs font-bold transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
                              active
                                ? "border-[#e2bd72] bg-[#2e2115] text-[#f6f0e2]"
                                : "border-[rgba(212,168,87,0.18)] bg-[#1d1611] text-[#cbbda3] hover:border-[#d4a857]/45 hover:text-[#f6f0e2]"
                            }`}
                          >
                            {label}
                          </button>
                        );
                      })}
                    </div>
                  </fieldset>

                  {/* Single unmistakable primary Deal CTA */}
                  <div className="lg:col-span-3">
                    <button
                      type="button"
                      onClick={launchMatch}
                      className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-[#a94712] px-5 py-2.5 text-sm font-bold text-[#fffbf4] shadow-lg transition-colors hover:bg-[#bd5217]"
                    >
                      <Play className="h-4 w-4 fill-current" aria-hidden="true" />
                      <span>
                        {strictMode ? dict.lobby.dealStrictMatch : dict.lobby.dealMatch} ·{" "}
                        {playerCount}P
                      </span>
                    </button>
                  </div>
                </div>

                {/* Compact Normal | Strict Competitive Mode Strip */}
                <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2.5 border-t border-[rgba(212,168,87,0.14)] pt-3">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <div
                      role="group"
                      aria-label={locale === "es" ? "Nivel de ayudas" : "Assistance mode"}
                      className="inline-flex rounded-lg border border-[rgba(212,168,87,0.22)] bg-[#110c09] p-0.5"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          audioEngine.play("ui_toggle");
                          setStrictMode(false);
                        }}
                        aria-pressed={!strictMode}
                        className={`min-h-[32px] rounded-md px-3 text-xs font-bold transition-colors ${
                          !strictMode
                            ? "bg-[#2e2115] text-[#f6f0e2] ring-1 ring-[#e2bd72]/70"
                            : "text-[#cbbda3] hover:text-[#f6f0e2]"
                        }`}
                      >
                        {dict.lobby.modeNormal}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          audioEngine.play("ui_toggle");
                          setStrictMode(true);
                        }}
                        aria-pressed={strictMode}
                        className={`inline-flex min-h-[32px] items-center gap-1 rounded-md px-3 text-xs font-bold transition-colors ${
                          strictMode
                            ? "bg-[#431508] text-[#ffedd5] ring-1 ring-[#fb923c]/80"
                            : "text-[#cbbda3] hover:text-[#f6f0e2]"
                        }`}
                      >
                        <Flame className="h-3 w-3 text-[#fb923c]" aria-hidden="true" />
                        {dict.lobby.modeStrict}
                      </button>
                    </div>

                    {strictMode ? (
                      <span className="rounded-full border border-[#fb923c]/55 bg-[#321208] px-2.5 py-0.5 font-mono-tabular text-[11px] font-bold text-[#fed7aa]">
                        {dict.lobby.strictBonusBadge}
                      </span>
                    ) : null}
                  </div>

                  <p className="text-xs text-[#cbbda3]">
                    {strictMode ? dict.lobby.strictBrief : dict.lobby.normalBrief}
                  </p>
                </div>

                {/* Active preset summary line + Table Options drawer toggle */}
                <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2 border-t border-[rgba(212,168,87,0.15)] pt-3 text-xs">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[#cbbda3]">
                    <span className="font-semibold text-[#f6f0e2]">{presetLabel}</span>
                    <span className="text-[#d4a857]/50">·</span>
                    <span>{dict.lobby.presets[preset].blurb}</span>
                    <span className="text-[#d4a857]/50">·</span>
                    <span className="font-mono-tabular text-[#e2bd72]">
                      {deckBadgeText}
                    </span>
                    {oneDeckDisabled ? (
                      <span className="text-[#fbbf24]">
                        ({dict.lobby.deckSixNoJokersNote})
                      </span>
                    ) : playerCount === 6 && effectiveDeckChoice === 1 ? (
                      <span className="text-[#fbbf24]">
                        ({dict.lobby.deckSixOneDeckNote})
                      </span>
                    ) : null}
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      audioEngine.play("ui_click");
                      setShowOptions((v) => !v);
                    }}
                    aria-expanded={showOptions}
                    className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-[rgba(212,168,87,0.24)] bg-[#1d1510] px-3 text-xs font-semibold text-[#e2bd72] transition-colors hover:border-[#d4a857]/60"
                  >
                    <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                    {dict.lobby.tableOptions}
                    {showOptions ? (
                      <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                    ) : (
                      <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                  </button>
                </div>

                {/* Progressive Disclosure Drawer: Bot Tempo, House Rules, Match Seed */}
                {showOptions ? (
                  <div className="mt-4 grid gap-4 border-t border-[rgba(212,168,87,0.15)] pt-4 md:grid-cols-12">
                    <div className="md:col-span-7">
                      <p className="text-xs font-semibold tracking-wide text-[#cbbda3] uppercase">
                        {dict.lobby.houseRules}
                      </p>
                      <div className="mt-2 grid gap-1.5 rounded-xl border border-[rgba(212,168,87,0.16)] bg-[#120d0a] p-3 sm:grid-cols-2">
                        {(
                          [
                            ["three_is_glass", "3 = Glass (Transparent)", "3 = Vidrio (Transparente)"],
                            ["seven_forces_lower", "7 = Lower-or-Equal Trap", "7 = Trampa ≤ 7"],
                            ["eight_skips", "8 = Skip Next Player", "8 = Salta Siguiente"],
                            ["jack_reverses", "J = Reverse Direction", "J = Cambia Sentido"],
                            ["joker_enabled", "Jokers = Nuclear Dump", "Jokers = Pasa el Pozo"],
                            ["four_of_a_kind_burns", "4-of-a-Kind Burns Pile", "4 Iguales Queman Pozo"],
                            ["allow_pregame_swap", "Pre-Match Swap Phase", "Cambio Inicial Boca Arriba"],
                          ] as const
                        ).map(([key, labelEn, labelEs]) => (
                          <label
                            key={key}
                            className="flex cursor-pointer items-center justify-between rounded-lg px-2 py-1.5 text-xs text-[#dfd3bc] hover:bg-[#1d1611]"
                          >
                            <span>{locale === "es" ? labelEs : labelEn}</span>
                            <input
                              type="checkbox"
                              checked={Boolean(rules[key])}
                              onChange={() => toggleRule(key)}
                              className="h-4 w-4 accent-[#a94712]"
                            />
                          </label>
                        ))}
                      </div>
                    </div>

                    <div className="flex flex-col justify-between gap-4 md:col-span-5">
                      <fieldset className="border-0 p-0">
                        <legend className="text-xs font-semibold tracking-wide text-[#cbbda3] uppercase">
                          {dict.lobby.botSpeed}
                        </legend>
                        <div className="mt-2 grid grid-cols-3 gap-1.5">
                          {(["relaxed", "crisp", "turbo"] as BotTempo[]).map((tempo) => (
                            <button
                              key={tempo}
                              type="button"
                              onClick={() => setBotTempo(tempo)}
                              aria-pressed={botTempo === tempo}
                              className={`min-h-[40px] rounded-lg border text-xs font-semibold transition-colors ${
                                botTempo === tempo
                                  ? "border-[#e2bd72] bg-[#2e2115] text-[#f6f0e2]"
                                  : "border-[rgba(212,168,87,0.18)] bg-[#1d1611] text-[#cbbda3] hover:text-[#f6f0e2]"
                              }`}
                            >
                              {dict.lobby.speeds[tempo]}
                            </button>
                          ))}
                        </div>
                      </fieldset>

                      <div>
                        <label
                          htmlFor="match-seed-input"
                          className="block text-xs font-semibold tracking-wide text-[#cbbda3] uppercase"
                        >
                          {dict.lobby.seedLabel}
                        </label>
                        <div className="mt-2 flex items-center gap-1.5">
                          <input
                            id="match-seed-input"
                            type="text"
                            inputMode="numeric"
                            pattern="[0-9]*"
                            maxLength={8}
                            value={seedDraft}
                            placeholder={locale === "es" ? "Aleatoria" : "Random"}
                            onChange={(e) => {
                              const digits = e.target.value.replace(/\D/g, "").slice(0, 8);
                              setSeedDraft(digits);
                            }}
                            className="font-mono-tabular min-h-[40px] w-full rounded-lg border border-[rgba(212,168,87,0.22)] bg-[#120d0a] px-3 text-sm text-[#f6f0e2] placeholder:text-[#7c6e59]"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              audioEngine.play("ui_click");
                              setSeedDraft(String(randomMatchSeed()));
                            }}
                            className="flex min-h-[40px] min-w-[40px] shrink-0 items-center justify-center rounded-lg border border-[rgba(212,168,87,0.24)] bg-[#1d1611] text-[#e2bd72] hover:border-[#d4a857]/60"
                            aria-label={dict.lobby.randomSeed}
                            title={dict.lobby.randomSeed}
                          >
                            <Dices className="h-4 w-4" aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                ) : null}
                  </>
                )}
              </section>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

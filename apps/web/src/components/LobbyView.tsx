"use client";

import { useEffect, useState } from "react";
import {
  ChevronDown,
  ChevronUp,
  Cpu,
  Dices,
  Play,
  SlidersHorizontal,
  Users,
} from "lucide-react";
import { PlayingCard } from "@/components/PlayingCard";
import { DICTIONARIES } from "@/lib/i18n";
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
  engineVersion: string | null;
  onStartMatch: (config: MatchConfig) => void;
}

const SHOWCASE_CARDS: Card[] = [
  { id: 1, rank: "two", suit: "spades", deck_index: 0 },
  { id: 2, rank: "seven", suit: "hearts", deck_index: 0 },
  { id: 3, rank: "ten", suit: "diamonds", deck_index: 0 },
  { id: 4, rank: "joker", suit: null, deck_index: 0 },
];

const MAX_SEED = 99_999_999;

function randomMatchSeed(): number {
  return Math.floor(100_000 + Math.random() * 899_999);
}

function clampSeed(raw: string, fallback: number): number {
  const parsed = Number.parseInt(raw.trim(), 10);
  if (!Number.isFinite(parsed) || parsed < 1) return fallback;
  return Math.min(MAX_SEED, parsed);
}

export function LobbyView({ engineVersion, onStartMatch }: LobbyViewProps) {
  const locale = useProfileStore((s) => s.locale);
  const profile = useProfileStore((s) => s.profile);
  const botTempo = useProfileStore((s) => s.botTempo);
  const setBotTempo = useProfileStore((s) => s.setBotTempo);

  const dict = DICTIONARIES[locale];
  const equippedFelt =
    FELT_CATALOG.find((f) => f.id === profile.equippedFelt) ?? FELT_CATALOG[0]!;

  const [playerCount, setPlayerCount] = useState<number>(3);
  const [preset, setPreset] = useState<RulePreset>("chilean_classic");
  const [rules, setRules] = useState<HouseRules>(() =>
    buildPresetRules("chilean_classic"),
  );
  const [showAdvanced, setShowAdvanced] = useState(false);

  // Deterministic SSR initial seed to guarantee zero hydration mismatch, then randomized on client mount.
  const [seed, setSeed] = useState<number>(424242);
  const [seedDraft, setSeedDraft] = useState<string>("424242");

  useEffect(() => {
    const fresh = randomMatchSeed();
    setSeed(fresh);
    setSeedDraft(String(fresh));
  }, []);

  const handlePresetSelect = (nextPreset: RulePreset) => {
    setPreset(nextPreset);
    setRules(buildPresetRules(nextPreset));
  };

  const launchMatch = (count: number, matchRules: HouseRules, matchSeed: number) => {
    const seats: SeatConfig[] = [
      {
        name: profile.playerName || dict.table.you,
        is_human: true,
        bot_profile: null,
      },
    ];
    for (let i = 0; i < count - 1; i++) {
      const bot = BOT_ROSTER[i % BOT_ROSTER.length]!;
      seats.push({
        name: bot.name,
        is_human: false,
        bot_profile: bot.profile,
      });
    }
    onStartMatch({
      seed: matchSeed,
      rules: matchRules,
      seats,
    });
  };

  const toggleRule = (key: keyof HouseRules) => {
    setRules((prev) => ({
      ...prev,
      [key]: !prev[key],
    }));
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

  return (
    <div
      className="table-felt-surface flex-1 px-4 py-8 sm:px-6 lg:py-12"
      style={
        {
          "--felt-center": equippedFelt.centerColor,
          "--felt-edge": equippedFelt.edgeColor,
        } as React.CSSProperties
      }
    >
      <div className="relative z-10 mx-auto grid max-w-6xl gap-8 lg:grid-cols-12 lg:items-start">
        {/* Left editorial hero & direct quick-deal */}
        <section className="flex flex-col justify-between lg:col-span-5">
          <div>
            <h1 className="font-display text-4xl font-extrabold tracking-tight text-[#f4efe4] sm:text-5xl">
              {dict.lobby.title}
            </h1>
            <p className="mt-3 max-w-prose text-base leading-relaxed text-[#dfd3bc]">
              {dict.lobby.subtitle}
            </p>

            {/* Primary 1-click entry */}
            <div className="mt-6 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() =>
                  launchMatch(3, buildPresetRules("chilean_classic"), randomMatchSeed())
                }
                className="flex min-h-[48px] items-center gap-2.5 rounded-xl bg-[#a94712] px-6 py-3 text-base font-semibold text-[#fffbf4] shadow-lg transition-colors hover:bg-[#bd5217]"
              >
                <Play className="h-5 w-5 fill-current" aria-hidden="true" />
                {dict.lobby.quickPlay}
              </button>
            </div>
          </div>

          {/* Physical card showcase resting directly on the baize felt */}
          <div className="mt-10 flex flex-col items-center">
            <div className="flex items-center justify-center gap-2 sm:gap-3">
              {SHOWCASE_CARDS.map((card, i) => (
                <div
                  key={card.id}
                  style={{
                    transform: `rotate(${(i - 1.5) * 3.5}deg) translateY(${Math.abs(i - 1.5) * 4}px)`,
                  }}
                >
                  <PlayingCard
                    card={card}
                    rules={rules}
                    locale={locale}
                    size="sm"
                  />
                </div>
              ))}
            </div>
            <p className="mt-5 max-w-sm text-center text-xs leading-relaxed text-[#dfd3bc]">
              {locale === "es"
                ? "Cada carta especial muestra su poder directo en la mesa: juega desde el turno 1 sin memorizar manuales."
                : "Every power card stamps its effect directly on the table — play Turn 1 without memorizing a manual."}
            </p>
            {engineVersion ? (
              <p className="mt-3 inline-flex items-center gap-1.5 font-mono-tabular text-[11px] text-[#cbbda3]">
                <Cpu className="h-3.5 w-3.5 text-[#d4a857]" aria-hidden="true" />
                <span>
                  {dict.table.rustEngineTag} v{engineVersion}
                </span>
              </p>
            ) : null}
          </div>
        </section>

        {/* Right custom table configurator */}
        <section className="rounded-2xl border border-[rgba(212,168,87,0.28)] bg-[#16110d]/95 p-5 shadow-2xl sm:p-6 lg:col-span-7">
          <div className="flex items-center justify-between border-b border-[rgba(212,168,87,0.18)] pb-3.5">
            <h2 className="font-display text-xl font-bold text-[#f4efe4]">
              {dict.lobby.customTable}
            </h2>
            <span className="font-mono-tabular text-xs text-[#cbbda3]">
              {playerCount >= 5 ? dict.lobby.deckInfoTwo : dict.lobby.deckInfoOne}
            </span>
          </div>

          {/* Seated player count (2–6) */}
          <fieldset className="mt-5 border-0 p-0">
            <div className="flex items-center justify-between">
              <legend className="flex items-center gap-1.5 text-sm font-semibold text-[#f4efe4]">
                <Users className="h-4 w-4 text-[#d4a857]" aria-hidden="true" />
                {dict.lobby.players}
              </legend>
              <span className="font-mono-tabular text-xs text-[#d4a857]">
                1 {dict.table.you} + {playerCount - 1}{" "}
                {playerCount - 1 === 1 ? "Bot" : "Bots"}
              </span>
            </div>
            <div className="mt-2 grid grid-cols-5 gap-2">
              {[2, 3, 4, 5, 6].map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => setPlayerCount(n)}
                  aria-pressed={playerCount === n}
                  className={`min-h-[44px] rounded-lg border font-mono-tabular text-sm font-bold transition-colors ${
                    playerCount === n
                      ? "border-[#d4a857] bg-[#2c2015] text-[#f4efe4]"
                      : "border-[rgba(212,168,87,0.2)] bg-[#1d1611] text-[#cbbda3] hover:border-[#d4a857]/45"
                  }`}
                >
                  {n}P
                </button>
              ))}
            </div>

            {/* Seated bot roster preview */}
            <div className="mt-3 flex flex-wrap gap-1.5">
              {activeBots.map((bot) => (
                <span
                  key={bot.profile}
                  className="inline-flex items-center gap-1.5 rounded-md border border-[rgba(212,168,87,0.18)] bg-[#1d1611] px-2.5 py-1 text-xs text-[#dfd3bc]"
                  title={locale === "es" ? bot.styleEs : bot.styleEn}
                >
                  <span className="font-mono-tabular text-[10px] font-bold text-[#d4a857]">
                    {bot.monogram}
                  </span>
                  <span>{bot.name}</span>
                </span>
              ))}
            </div>
          </fieldset>

          {/* Ruleset Presets */}
          <fieldset className="mt-5 border-0 p-0">
            <div className="flex items-center justify-between">
              <legend className="text-sm font-semibold text-[#f4efe4]">
                {dict.lobby.preset}
              </legend>
              {isCustomRules ? (
                <span className="rounded bg-[#2c2015] px-2 py-0.5 text-[11px] font-semibold text-[#d4a857]">
                  {locale === "es" ? "Personalizado" : "Custom Rules"}
                </span>
              ) : null}
            </div>
            <div className="mt-2 grid gap-2 sm:grid-cols-3">
              {(
                [
                  "chilean_classic",
                  "international_palace",
                  "chaos_sobremesa",
                ] as RulePreset[]
              ).map((p) => {
                const meta = dict.lobby.presets[p];
                const active = preset === p;
                return (
                  <button
                    key={p}
                    type="button"
                    onClick={() => handlePresetSelect(p)}
                    aria-pressed={active}
                    className={`flex flex-col rounded-xl border p-3 text-left transition-colors ${
                      active
                        ? "border-[#d4a857] bg-[#2a1f15]"
                        : "border-[rgba(212,168,87,0.18)] bg-[#1c1510] hover:border-[#d4a857]/45"
                    }`}
                  >
                    <span className="text-sm font-bold text-[#f4efe4]">
                      {meta.label}
                    </span>
                    <span className="mt-1 text-xs leading-snug text-[#cbbda3]">
                      {meta.blurb}
                    </span>
                  </button>
                );
              })}
            </div>
          </fieldset>

          {/* Bot Tempo + Seed */}
          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            <fieldset className="border-0 p-0">
              <legend className="text-sm font-semibold text-[#f4efe4]">
                {dict.lobby.botSpeed}
              </legend>
              <div className="mt-2 grid grid-cols-3 gap-1.5">
                {(["relaxed", "crisp", "turbo"] as BotTempo[]).map((tempo) => (
                  <button
                    key={tempo}
                    type="button"
                    onClick={() => setBotTempo(tempo)}
                    aria-pressed={botTempo === tempo}
                    className={`min-h-[42px] rounded-lg border text-xs font-semibold transition-colors ${
                      botTempo === tempo
                        ? "border-[#d4a857] bg-[#2c2015] text-[#f4efe4]"
                        : "border-[rgba(212,168,87,0.18)] bg-[#1d1611] text-[#cbbda3] hover:text-[#f4efe4]"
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
                className="block text-sm font-semibold text-[#f4efe4]"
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
                  onChange={(e) => {
                    const digits = e.target.value.replace(/\D/g, "").slice(0, 8);
                    setSeedDraft(digits);
                    if (digits.length > 0) {
                      setSeed(clampSeed(digits, seed));
                    }
                  }}
                  onBlur={() => {
                    const resolved = clampSeed(seedDraft, seed);
                    setSeed(resolved);
                    setSeedDraft(String(resolved));
                  }}
                  className="font-mono-tabular min-h-[42px] w-full rounded-lg border border-[rgba(212,168,87,0.22)] bg-[#120e0b] px-3 text-sm text-[#f4efe4]"
                />
                <button
                  type="button"
                  onClick={() => {
                    const next = randomMatchSeed();
                    setSeed(next);
                    setSeedDraft(String(next));
                  }}
                  className="flex min-h-[42px] min-w-[42px] shrink-0 items-center justify-center rounded-lg border border-[rgba(212,168,87,0.24)] bg-[#1d1611] text-[#d4a857] hover:border-[#d4a857]/60"
                  aria-label={dict.lobby.randomSeed}
                  title={dict.lobby.randomSeed}
                >
                  <Dices className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </div>
          </div>

          {/* Collapsible House Rule Toggles */}
          <div className="mt-4">
            <button
              type="button"
              onClick={() => setShowAdvanced((v) => !v)}
              className="flex min-h-[36px] items-center gap-1.5 text-xs font-semibold text-[#d4a857] hover:underline"
              aria-expanded={showAdvanced}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
              {dict.lobby.houseRules}
              {showAdvanced ? (
                <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
              )}
            </button>

            {showAdvanced ? (
              <div className="mt-3 grid gap-2 rounded-xl border border-[rgba(212,168,87,0.16)] bg-[#120e0b] p-3 sm:grid-cols-2">
                {(
                  [
                    ["three_is_glass", "3 = Glass (Transparent)", "3 = Vidrio (Transparente)"],
                    ["seven_forces_lower", "7 = Lower-or-Equal Trap", "7 = Trampa ≤ 7"],
                    ["eight_skips", "8 = Skip Next Player", "8 = Salta Siguiente"],
                    ["jack_reverses", "J = Reverse Direction", "J = Cambia Sentido"],
                    ["joker_enabled", "Jokers = Nuclear Dump", "Jokers = Pasa el Pozo"],
                    ["four_of_a_kind_burns", "4-of-a-Kind Burns Pile", "4 Iguales Queman Pozo"],
                    ["allow_pregame_swap", "Pre-Match Face-Up Swap", "Cambio Inicial Boca Arriba"],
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
            ) : null}
          </div>

          <button
            type="button"
            onClick={() => launchMatch(playerCount, rules, clampSeed(seedDraft, seed))}
            className="mt-6 flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl border border-[#d4a857] bg-[#2a1f15] px-5 py-3 text-sm font-bold text-[#f4efe4] shadow-md transition-colors hover:bg-[#3a2a1c]"
          >
            <Play className="h-4 w-4 fill-current text-[#d4a857]" aria-hidden="true" />
            {dict.lobby.dealMatch} ({playerCount}P)
          </button>
        </section>
      </div>
    </div>
  );
}

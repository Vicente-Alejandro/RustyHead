"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  Award,
  CheckCircle2,
  Coins,
  Flame,
  Lock,
  RefreshCw,
  RotateCcw,
  Spade,
  Trophy,
} from "lucide-react";
import {
  ACHIEVEMENTS_CATALOG,
  computeLevelInfo,
  type ContractState,
} from "@/lib/progression";
import { useProfileStore } from "@/store/useProfileStore";

function formatContractLabel(c: ContractState, locale: "en" | "es"): string {
  switch (c.kind) {
    case "escape_matches":
      return locale === "es"
        ? `Escapa sin quedar Carecaca en ${c.target} partidas`
        : `Escape without becoming RustyHead in ${c.target} matches`;
    case "burn_piles":
      return locale === "es"
        ? `Quema ${c.target} pozos con 10 o 4 iguales`
        : `Burn ${c.target} discard piles (10 or 4-of-a-kind)`;
    case "play_combos":
      return locale === "es"
        ? `Juega ${c.target} combos de cartas múltiples`
        : `Slam ${c.target} multi-card rank combos`;
    case "blind_flips":
      return locale === "es"
        ? `Sobrevive ${c.target} cartas boca abajo`
        : `Survive ${c.target} blind face-down flips`;
  }
}

export default function StatsPage() {
  const locale = useProfileStore((s) => s.locale);
  const profile = useProfileStore((s) => s.profile);
  const setPlayerName = useProfileStore((s) => s.setPlayerName);
  const refreshContracts = useProfileStore((s) => s.refreshContracts);
  const resetProgress = useProfileStore((s) => s.resetProgress);

  const [draftName, setDraftName] = useState(profile.playerName);
  const [confirmReset, setConfirmReset] = useState(false);

  useEffect(() => {
    setDraftName(profile.playerName);
  }, [profile.playerName]);

  const levelInfo = computeLevelInfo(profile.xp);
  const escapeRate =
    profile.matchesPlayed > 0
      ? Math.round((profile.escapes / profile.matchesPlayed) * 100)
      : 0;
  const totalBlind = profile.blindFlipsWon + profile.blindFlipsFailed;
  const blindRate =
    totalBlind > 0 ? Math.round((profile.blindFlipsWon / totalBlind) * 100) : 0;

  const unlockedSet = new Set(profile.unlockedAchievements);

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6">
      {/* Header & Player Profile Bar */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[rgba(212,168,87,0.2)] pb-6">
        <div>
          <h1 className="font-display text-3xl font-extrabold tracking-tight text-[#f4efe4] sm:text-4xl">
            {locale === "es" ? "Carrera y Estadísticas" : "Career & Ledger"}
          </h1>
          <p className="mt-1.5 text-sm text-[#cbbda3]">
            {locale === "es"
              ? `Nivel ${levelInfo.level} · ${levelInfo.titleEs} — Todo guardado localmente en tu navegador.`
              : `Level ${levelInfo.level} · ${levelInfo.titleEn} — Persisted locally in your browser.`}
          </p>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            setPlayerName(draftName);
          }}
          className="flex items-center gap-2"
        >
          <label htmlFor="player-name-input" className="sr-only">
            {locale === "es" ? "Nombre en mesa" : "Table display name"}
          </label>
          <input
            id="player-name-input"
            type="text"
            maxLength={24}
            value={draftName}
            onChange={(e) => setDraftName(e.target.value)}
            placeholder={profile.playerName}
            className="w-40 rounded-lg border border-[rgba(212,168,87,0.25)] bg-[#1b1511] px-3 py-1.5 text-sm text-[#f4efe4]"
          />
          <button
            type="submit"
            className="rounded-lg border border-[#d4a857]/45 bg-[#2a1f15] px-3 py-1.5 text-xs font-semibold text-[#f4efe4] hover:border-[#d4a857]"
          >
            {locale === "es" ? "Guardar" : "Save"}
          </button>
        </form>
      </div>

      {/* XP Bar + Chips Summary */}
      <section className="mt-6 rounded-2xl border border-[rgba(212,168,87,0.24)] bg-[#18120e] p-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex-1 min-w-[240px]">
            <div className="flex items-baseline justify-between">
              <span className="font-display text-xl font-bold text-[#f4efe4]">
                Lv. {levelInfo.level} —{" "}
                {locale === "es" ? levelInfo.titleEs : levelInfo.titleEn}
              </span>
              <span className="font-mono-tabular text-xs text-[#cbbda3]">
                {levelInfo.xpIntoLevel} / {levelInfo.xpForNextLevel} XP
              </span>
            </div>
            <div className="mt-2.5 h-2.5 w-full overflow-hidden rounded-full bg-[#120e0b]">
              <div
                className="h-full rounded-full bg-[#d4a857]"
                style={{ width: `${levelInfo.progressPct}%` }}
              />
            </div>
          </div>

          <div className="flex items-center gap-3 rounded-xl border border-[rgba(212,168,87,0.24)] bg-[#120e0b] px-4 py-3">
            <Coins className="h-5 w-5 text-[#d4a857]" aria-hidden="true" />
            <div>
              <p className="font-mono-tabular text-xl font-bold text-[#d4a857]">
                {profile.chips}
              </p>
              <p className="text-[11px] text-[#cbbda3]">
                {locale === "es" ? "Fichas de Bronce" : "Brass Chips"}
              </p>
            </div>
          </div>
        </div>

        {/* Clean tabular metric strip */}
        <dl className="mt-6 grid grid-cols-2 gap-x-6 gap-y-4 border-t border-[rgba(212,168,87,0.16)] pt-5 sm:grid-cols-4 lg:grid-cols-7">
          {[
            {
              label: locale === "es" ? "Partidas" : "Matches",
              value: String(profile.matchesPlayed),
            },
            {
              label: locale === "es" ? "Tasa Escape" : "Escape Rate",
              value: `${escapeRate}%`,
            },
            {
              label: locale === "es" ? "1° Lugares" : "1st Places",
              value: String(profile.firstPlaceWins),
            },
            {
              label: locale === "es" ? "Racha Actual" : "Streak",
              value: `${profile.currentStreak} (max ${profile.bestStreak})`,
            },
            {
              label: locale === "es" ? "Quemas" : "Piles Burned",
              value: String(profile.totalBurns),
            },
            {
              label: locale === "es" ? "A Ciegas" : "Blind Rate",
              value: `${blindRate}%`,
            },
            {
              label: locale === "es" ? "Mayor Joker" : "Max Joker",
              value: `${profile.largestJokerDump} ${locale === "es" ? "cartas" : "cards"}`,
            },
          ].map((stat) => (
            <div key={stat.label}>
              <dt className="text-xs text-[#cbbda3]">{stat.label}</dt>
              <dd className="mt-1 font-mono-tabular text-lg font-bold text-[#f4efe4]">
                {stat.value}
              </dd>
            </div>
          ))}
        </dl>
      </section>

      {/* Session Contracts */}
      <section className="mt-8">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-2xl font-bold text-[#f4efe4]">
            {locale === "es" ? "Contratos de Sesión" : "Session Contracts"}
          </h2>
          {profile.contracts.every((c) => c.completed) ? (
            <button
              type="button"
              onClick={refreshContracts}
              className="flex items-center gap-1.5 rounded-lg border border-[#d4a857]/45 bg-[#251b13] px-3 py-1.5 text-xs font-semibold text-[#f4efe4] hover:border-[#d4a857]"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              {locale === "es" ? "Nuevos Contratos" : "Refresh Contracts"}
            </button>
          ) : null}
        </div>

        <div className="mt-3 grid gap-3 md:grid-cols-3">
          {profile.contracts.map((c) => {
            const pct = Math.min(100, Math.round((c.progress / c.target) * 100));
            return (
              <div
                key={c.id}
                className={`flex flex-col justify-between rounded-xl border p-4 ${
                  c.completed
                    ? "border-[#4ade80]/40 bg-[#12241a]"
                    : "border-[rgba(212,168,87,0.2)] bg-[#18120e]"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <p className="text-sm font-semibold text-[#f4efe4]">
                    {formatContractLabel(c, locale)}
                  </p>
                  {c.completed ? (
                    <CheckCircle2
                      className="h-5 w-5 shrink-0 text-[#86efac]"
                      aria-hidden="true"
                    />
                  ) : (
                    <Flame
                      className="h-4 w-4 shrink-0 text-[#d4a857]"
                      aria-hidden="true"
                    />
                  )}
                </div>
                <div className="mt-3">
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#120e0b]">
                    <div
                      className={`h-full rounded-full ${
                        c.completed ? "bg-[#4ade80]" : "bg-[#a94712]"
                      }`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  <div className="mt-2 flex items-center justify-between font-mono-tabular text-xs text-[#cbbda3]">
                    <span>
                      {c.progress} / {c.target}
                    </span>
                    <span className="text-[#d4a857]">
                      +{c.xpReward} XP · +{c.chipReward}
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Achievements Grid */}
      <section className="mt-8">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-2xl font-bold text-[#f4efe4]">
            {locale === "es" ? "Insignias del Club" : "Club Badges"}
          </h2>
          <span className="font-mono-tabular text-xs text-[#d4a857]">
            {profile.unlockedAchievements.length} / {ACHIEVEMENTS_CATALOG.length}
          </span>
        </div>

        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {ACHIEVEMENTS_CATALOG.map((ach) => {
            const unlocked = unlockedSet.has(ach.id);
            return (
              <div
                key={ach.id}
                className={`flex items-start gap-3 rounded-xl border p-3.5 ${
                  unlocked
                    ? "border-[#d4a857]/55 bg-[#231911]"
                    : "border-[rgba(212,168,87,0.16)] bg-[#15100c]"
                }`}
              >
                <div
                  className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border ${
                    unlocked
                      ? "border-[#d4a857] bg-[#362414] text-[#d4a857]"
                      : "border-[rgba(212,168,87,0.2)] bg-[#120e0b] text-[#a9987d]"
                  }`}
                >
                  {unlocked ? (
                    <Award className="h-5 w-5" aria-hidden="true" />
                  ) : (
                    <Lock className="h-4 w-4" aria-hidden="true" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="truncate text-sm font-bold text-[#f4efe4]">
                      {locale === "es" ? ach.nameEs : ach.nameEn}
                    </h3>
                    <span className="font-mono-tabular shrink-0 text-[11px] text-[#d4a857]">
                      +{ach.chipReward}
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-[#cbbda3]">
                    {locale === "es" ? ach.descEs : ach.descEn}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Match History Ledger */}
      <section className="mt-8">
        <h2 className="font-display text-2xl font-bold text-[#f4efe4]">
          {locale === "es" ? "Historial de Partidas" : "Recent Table Ledger"}
        </h2>

        {profile.history.length === 0 ? (
          <div className="mt-3 flex flex-col items-center justify-center rounded-2xl border border-dashed border-[rgba(212,168,87,0.22)] bg-[#16110d] px-6 py-10 text-center">
            <Trophy className="h-8 w-8 text-[#d4a857]/60" aria-hidden="true" />
            <p className="mt-2 text-sm font-medium text-[#f4efe4]">
              {locale === "es"
                ? "Todavía no hay partidas registradas."
                : "No completed matches recorded yet."}
            </p>
            <Link
              href="/"
              className="mt-4 inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#a94712] px-4 py-2 text-xs font-bold text-[#fffbf4] hover:bg-[#bd5217]"
            >
              <Spade className="h-3.5 w-3.5" aria-hidden="true" />
              {locale === "es" ? "Jugar Primera Mesa" : "Deal First Table"}
            </Link>
          </div>
        ) : (
          <div className="mt-3 overflow-x-auto rounded-xl border border-[rgba(212,168,87,0.2)] bg-[#18120e]">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead className="border-b border-[rgba(212,168,87,0.18)] bg-[#130e0b] text-[#cbbda3]">
                <tr>
                  <th className="px-4 py-2.5 font-semibold">
                    {locale === "es" ? "Resultado" : "Outcome"}
                  </th>
                  <th className="px-4 py-2.5 font-semibold">
                    {locale === "es" ? "Mesa" : "Table"}
                  </th>
                  <th className="px-4 py-2.5 font-semibold">
                    {locale === "es" ? "Quemas" : "Burns"}
                  </th>
                  <th className="px-4 py-2.5 font-semibold">
                    {locale === "es" ? "Turnos" : "Turns"}
                  </th>
                  <th className="px-4 py-2.5 font-semibold">
                    {locale === "es" ? "Recompensa" : "Reward"}
                  </th>
                  <th className="px-4 py-2.5 font-semibold">Seed</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[rgba(212,168,87,0.12)]">
                {profile.history.map((m) => (
                  <tr key={m.id} className="hover:bg-[#201812]">
                    <td className="px-4 py-2.5 font-semibold">
                      {m.wasCarecaca ? (
                        <span className="text-[#fca5a5]">
                          {locale === "es" ? "Carecaca" : "RustyHead"} (#{m.humanRank})
                        </span>
                      ) : (
                        <span className="text-[#86efac]">
                          #{m.humanRank} / {m.playerCount}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-2.5 text-[#dfd3bc]">
                      {m.playerCount}P · {m.preset.replace("_", " ")}
                    </td>
                    <td className="px-4 py-2.5 font-mono-tabular text-[#f4efe4]">
                      {m.burns}
                    </td>
                    <td className="px-4 py-2.5 font-mono-tabular text-[#cbbda3]">
                      {m.turns}
                    </td>
                    <td className="px-4 py-2.5 font-mono-tabular text-[#d4a857]">
                      +{m.xpGained} XP · +{m.chipsGained}
                    </td>
                    <td className="px-4 py-2.5 font-mono-tabular text-[#9e8e74]">
                      #{m.seed}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Reset Local Save */}
      <div className="mt-10 flex justify-end border-t border-[rgba(212,168,87,0.14)] pt-4">
        {confirmReset ? (
          <div className="flex items-center gap-2">
            <span className="text-xs text-[#fca5a5]">
              {locale === "es"
                ? "¿Borrar todo el progreso local?"
                : "Erase all local progression?"}
            </span>
            <button
              type="button"
              onClick={() => {
                resetProgress();
                setConfirmReset(false);
              }}
              className="rounded-md bg-[#991b1b] px-3 py-1 text-xs font-bold text-white"
            >
              {locale === "es" ? "Confirmar" : "Confirm"}
            </button>
            <button
              type="button"
              onClick={() => setConfirmReset(false)}
              className="rounded-md border border-[rgba(212,168,87,0.25)] px-3 py-1 text-xs text-[#cbbda3]"
            >
              {locale === "es" ? "Cancelar" : "Cancel"}
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setConfirmReset(true)}
            className="flex items-center gap-1.5 text-xs text-[#9e8e74] hover:text-[#fca5a5]"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            {locale === "es" ? "Reiniciar perfil local" : "Reset local profile"}
          </button>
        )}
      </div>
    </div>
  );
}

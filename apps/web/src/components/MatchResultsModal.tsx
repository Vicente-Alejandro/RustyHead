"use client";

import Link from "next/link";
import {
  Award,
  Coins,
  Crown,
  Flame,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  SlidersHorizontal,
} from "lucide-react";
import { DICTIONARIES, type Locale } from "@/lib/i18n";
import {
  computeLevelInfo,
  type MatchSettlement,
} from "@/lib/progression";
import { type GameSnapshot } from "@/types/game";

interface MatchResultsModalProps {
  snapshot: GameSnapshot;
  settlement: MatchSettlement;
  locale: Locale;
  onRematch: () => void;
  onBackToLobby: () => void;
  rematchLabel?: string;
  rematchDisabled?: boolean;
  backLabel?: string;
  onReturnToRoom?: () => void;
}

export function MatchResultsModal({
  snapshot,
  settlement,
  locale,
  onRematch,
  onBackToLobby,
  rematchLabel,
  rematchDisabled,
  backLabel,
  onReturnToRoom,
}: MatchResultsModalProps) {
  const dict = DICTIONARIES[locale];
  const levelInfo = computeLevelInfo(settlement.updatedProfile.xp);
  const totalPlayers = snapshot.players.length;
  const isFirst = settlement.humanRank === 1;
  const isLoser = settlement.wasCarecaca;

  const headline = isLoser
    ? dict.results.carecacaTitle
    : isFirst
      ? dict.results.firstPlaceTitle
      : dict.results.survivedTitle(settlement.humanRank, totalPlayers);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="match-results-heading"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs"
    >
      <div className="modal-surface-enter max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-[#d4a857]/40 bg-[#18120e] p-5 shadow-2xl sm:p-6">
        {/* Outcome header */}
        <div className="flex items-start justify-between gap-4 border-b border-[rgba(212,168,87,0.18)] pb-4">
          <div className="flex items-center gap-3">
            <div
              className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border ${
                isLoser
                  ? "border-[#dc4a24]/60 bg-[#32150e] text-[#f97316]"
                  : "border-[#d4a857]/60 bg-[#2b2013] text-[#d4a857]"
              }`}
            >
              {isLoser ? (
                <ShieldAlert className="h-6 w-6" aria-hidden="true" />
              ) : (
                <Crown className="h-6 w-6" aria-hidden="true" />
              )}
            </div>
            <div>
              <h2
                id="match-results-heading"
                className="font-display text-2xl font-bold tracking-tight text-[#f4efe4]"
              >
                {headline}
              </h2>
              <p className="text-sm text-[#cbbda3]">
                {dict.results.levelLabel(
                  levelInfo.level,
                  locale === "es" ? levelInfo.titleEs : levelInfo.titleEn,
                )}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            {snapshot.rules.strict_mode ? (
              <span className="inline-flex items-center gap-1 rounded-md border border-[#fb923c]/55 bg-[#321208] px-2 py-1 font-mono-tabular text-[11px] font-bold text-[#fed7aa]">
                <Flame className="h-3 w-3 text-[#fb923c]" aria-hidden="true" />
                {dict.table.strictBadge} +25%
              </span>
            ) : null}
            <span className="rounded-md border border-[rgba(212,168,87,0.25)] bg-[#120e0b] px-2 py-1 font-mono-tabular text-xs text-[#cbbda3]">
              #{snapshot.seed}
            </span>
          </div>
        </div>

        {/* XP + Brass Chips reward strip */}
        <div className="mt-4 grid grid-cols-2 gap-3">
          <div className="rounded-xl border border-[rgba(212,168,87,0.2)] bg-[#221912] p-3">
            <div className="flex items-center justify-between text-xs text-[#cbbda3]">
              <span>{dict.results.xpEarned}</span>
              <Sparkles className="h-3.5 w-3.5 text-[#d4a857]" aria-hidden="true" />
            </div>
            <p className="mt-1 font-mono-tabular text-xl font-bold text-[#f4efe4]">
              +{settlement.xpGained} XP
            </p>
            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[#120e0b]">
              <div
                className="h-full w-full origin-left rounded-full bg-[#d4a857] transition-transform duration-300 ease-[cubic-bezier(0.23,1,0.32,1)]"
                style={{ transform: `scaleX(${Math.max(0.02, levelInfo.progressPct / 100)})` }}
              />
            </div>
            <p className="mt-1 font-mono-tabular text-[11px] text-[#cbbda3]">
              {levelInfo.xpIntoLevel} / {levelInfo.xpForNextLevel} XP
            </p>
          </div>

          <div className="rounded-xl border border-[rgba(212,168,87,0.2)] bg-[#221912] p-3">
            <div className="flex items-center justify-between text-xs text-[#cbbda3]">
              <span>{dict.results.chipsEarned}</span>
              <Coins className="h-3.5 w-3.5 text-[#d4a857]" aria-hidden="true" />
            </div>
            <p className="mt-1 font-mono-tabular text-xl font-bold text-[#d4a857]">
              +{settlement.chipsGained}
            </p>
            <p className="mt-2 text-xs text-[#cbbda3]">
              {locale === "es" ? "Saldo total:" : "Total bank:"}{" "}
              <span className="font-mono-tabular font-semibold text-[#f4efe4]">
                {settlement.updatedProfile.chips}
              </span>
            </p>
          </div>
        </div>

        {/* Standings table */}
        <div className="mt-4">
          <h3 className="mb-2 text-xs font-semibold tracking-wide text-[#cbbda3] uppercase">
            {dict.results.standings}
          </h3>
          <ol className="space-y-1.5">
            {snapshot.finish_order.map((pid, idx) => {
              const p = snapshot.players.find((pl) => pl.id === pid);
              if (!p) return null;
              const isSelf = pid === snapshot.human_player_id;
              const isLast = pid === snapshot.loser_player_id;
              return (
                <li
                  key={pid}
                  className={`flex items-center justify-between rounded-lg border px-3 py-2 text-sm ${
                    isSelf
                      ? "border-[#d4a857]/55 bg-[#2a1f16]"
                      : "border-[rgba(212,168,87,0.14)] bg-[#140f0c]"
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <span className="font-mono-tabular w-6 text-xs font-bold text-[#cbbda3]">
                      #{idx + 1}
                    </span>
                    <span className="font-medium text-[#f4efe4]">
                      {p.name}
                      {isSelf ? ` (${dict.table.you})` : ""}
                    </span>
                  </div>
                  {idx === 0 ? (
                    <span className="rounded bg-[#1f4d36] px-2 py-0.5 text-[11px] font-bold text-[#bbf7d0]">
                      {dict.results.winnerTag}
                    </span>
                  ) : isLast ? (
                    <span className="rounded bg-[#5c1d12] px-2 py-0.5 text-[11px] font-bold text-[#fecaca]">
                      {dict.results.loserTag}
                    </span>
                  ) : null}
                </li>
              );
            })}
          </ol>
        </div>

        {/* Compact match breakdown */}
        <div className="mt-4 grid grid-cols-4 gap-2 border-t border-[rgba(212,168,87,0.16)] pt-3 text-center">
          <div>
            <p className="font-mono-tabular text-base font-bold text-[#f4efe4]">
              {snapshot.stats.human_burns}
            </p>
            <p className="text-[11px] text-[#cbbda3]">{dict.results.burnsStat}</p>
          </div>
          <div>
            <p className="font-mono-tabular text-base font-bold text-[#f4efe4]">
              {snapshot.stats.human_combos_played}
            </p>
            <p className="text-[11px] text-[#cbbda3]">{dict.results.combosStat}</p>
          </div>
          <div>
            <p className="font-mono-tabular text-base font-bold text-[#f4efe4]">
              {snapshot.stats.human_blind_flips_won}/
              {snapshot.stats.human_blind_flips_won + snapshot.stats.human_blind_flips_failed}
            </p>
            <p className="text-[11px] text-[#cbbda3]">{dict.results.blindStat}</p>
          </div>
          <div>
            <p className="font-mono-tabular text-base font-bold text-[#f4efe4]">
              {snapshot.stats.total_turns}
            </p>
            <p className="text-[11px] text-[#cbbda3]">{dict.results.turnsStat}</p>
          </div>
        </div>

        {/* Optional Strict Mode breakdown pill strip */}
        {snapshot.rules.strict_mode ? (
          <div className="mt-3 flex flex-wrap items-center justify-center gap-3 rounded-lg border border-[#fb923c]/30 bg-[#1f120c] px-3 py-2 font-mono-tabular text-xs text-[#fed7aa]">
            <span>
              {locale === "es" ? "Faltas pilladas:" : "Faults caught:"}{" "}
              <strong>{snapshot.stats.human_faults_called_valid}</strong>
            </span>
            <span className="text-[#fb923c]/40">·</span>
            <span>
              {locale === "es" ? "Cartas coladas:" : "Bluffs passed:"}{" "}
              <strong>{snapshot.stats.human_bluffs_passed}</strong>
            </span>
            <span className="text-[#fb923c]/40">·</span>
            <span>
              {locale === "es" ? "Falsas alarmas:" : "False calls:"}{" "}
              <strong>{snapshot.stats.human_faults_called_false}</strong>
            </span>
          </div>
        ) : null}

        {/* Newly unlocked badges / contracts */}
        {settlement.newlyUnlockedAchievements.length > 0 ? (
          <div className="mt-4 rounded-xl border border-[#d4a857]/35 bg-[#241b12] p-3">
            <p className="flex items-center gap-1.5 text-xs font-semibold text-[#d4a857] uppercase">
              <Award className="h-4 w-4" aria-hidden="true" />
              {dict.results.achievementsUnlocked}
            </p>
            <ul className="mt-2 space-y-1">
              {settlement.newlyUnlockedAchievements.map((ach) => (
                <li key={ach.id} className="flex items-center justify-between text-xs">
                  <span className="font-medium text-[#f4efe4]">
                    {locale === "es" ? ach.nameEs : ach.nameEn}
                  </span>
                  <span className="font-mono-tabular text-[#d4a857]">
                    +{ach.xpReward} XP · +{ach.chipReward}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        {settlement.completedContracts.length > 0 ? (
          <div className="mt-3 rounded-xl border border-[#2f6f4e]/50 bg-[#13261c] p-3">
            <p className="flex items-center gap-1.5 text-xs font-semibold text-[#86efac] uppercase">
              <Flame className="h-4 w-4" aria-hidden="true" />
              {dict.results.contractsCompleted} ({settlement.completedContracts.length})
            </p>
          </div>
        ) : null}

        {/* Actions */}
        <div className="mt-5 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onBackToLobby}
              className="flex items-center gap-1.5 rounded-lg border border-[rgba(212,168,87,0.3)] bg-[#221a14] px-3.5 py-2 text-sm font-medium text-[#f4efe4] transition-colors hover:border-[#d4a857]/60"
            >
              <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
              {backLabel ?? dict.table.backToLobby}
            </button>
            {onReturnToRoom ? (
              <button
                type="button"
                onClick={onReturnToRoom}
                className="rounded-lg border border-[rgba(212,168,87,0.28)] bg-[#19130f] px-3 py-2 text-sm font-medium text-[#e2bd72] transition-colors hover:border-[#d4a857]"
              >
                {dict.online.returnToRoom}
              </button>
            ) : (
              <Link
                href="/customize"
                className="rounded-lg border border-[rgba(212,168,87,0.22)] bg-[#19130f] px-3 py-2 text-sm font-medium text-[#cbbda3] transition-colors hover:text-[#f4efe4]"
              >
                {dict.nav.customize}
              </Link>
            )}
          </div>

          <button
            type="button"
            disabled={rematchDisabled}
            onClick={onRematch}
            className="flex min-h-[42px] items-center gap-2 rounded-lg bg-[#a94712] px-5 py-2.5 text-sm font-semibold text-[#fffbf4] shadow-md transition-colors hover:bg-[#bd5217] disabled:cursor-not-allowed disabled:bg-[#3a2a1e] disabled:text-[#a9987d]"
          >
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
            {rematchLabel ?? dict.table.rematch}
          </button>
        </div>
      </div>
    </div>
  );
}

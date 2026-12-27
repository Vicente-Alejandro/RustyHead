"use client";

import React from "react";
import { Crown, EyeOff, Layers, ShieldCheck } from "lucide-react";
import { PlayingCard } from "@/components/PlayingCard";
import { DICTIONARIES, type Locale } from "@/lib/i18n";
import { type CardBackId } from "@/lib/progression";
import { BOT_ROSTER, type PlayerView } from "@/types/game";
import { type SeatPresence } from "@/types/online";

export interface FaultReaction {
  text: string;
  tone: "ember" | "gold" | "emerald";
}

interface OpponentSeatProps {
  player: PlayerView;
  isActiveTurn: boolean;
  isVictimPulse: boolean;
  faultReaction?: FaultReaction | null;
  presence?: SeatPresence;
  showSwapReady?: boolean;
  backId: CardBackId;
  locale: Locale;
}

function humanInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0]![0] ?? ""}${parts[1]![0] ?? ""}`.toUpperCase();
  }
  return name.trim().slice(0, 2).toUpperCase() || "PL";
}

/**
 * Diegetic casino opponent seat resting directly on the wool baize:
 * - Slim walnut-and-brass nameplate pill (no boxy dashboard wrapper)
 * - Mini fanned card-back hand stack scaling with opponent hand size
 * - Unobstructed 3-slot reserve rack directly on the felt with explicit Blind count
 */
export const OpponentSeat = React.memo(function OpponentSeat({
  player,
  isActiveTurn,
  isVictimPulse,
  faultReaction,
  presence,
  showSwapReady,
  backId,
  locale,
}: OpponentSeatProps) {
  const dict = DICTIONARIES[locale];
  const botMeta = BOT_ROSTER.find((b) => b.profile === player.bot_profile);
  const escaped = player.finish_rank !== null;
  const isBlindPhase = player.active_zone === "face_down";
  const isFaceUpPhase = player.active_zone === "face_up";

  const statusText = faultReaction
    ? faultReaction.text
    : showSwapReady
      ? player.swap_ready
        ? dict.online.readyLabel
        : dict.online.notReadyLabel
      : presence === "reconnecting"
        ? locale === "es"
          ? "Reconectando..."
          : "Reconnecting..."
        : presence === "bot_takeover"
          ? dict.online.botTakeoverBadge
          : escaped
            ? `#${player.finish_rank} ${dict.table.zoneEscaped}`
            : isActiveTurn
              ? isBlindPhase
                ? `${dict.table.zoneFaceDown} · ${dict.table.botThinking}`
                : dict.table.botThinking
              : isBlindPhase
                ? `${dict.table.zoneFaceDown} (${player.face_down_count})`
                : isFaceUpPhase
                  ? `${dict.table.zoneFaceUp} (${player.face_up.length})`
                  : dict.table.zoneHand;

  const avatarGlyph = player.is_human
    ? humanInitials(player.name)
    : (botMeta?.monogram ?? "AI");

  const nameplateToneClass = faultReaction
    ? faultReaction.tone === "ember"
      ? "border-[#dc4a24] bg-[#31130c]/95 ring-1 ring-[#dc4a24]/35"
      : faultReaction.tone === "gold"
        ? "border-[#fb923c] bg-[#2e170a]/95 ring-1 ring-[#fb923c]/35"
        : "border-[#4ade80]/65 bg-[#10261a]/95 ring-1 ring-[#4ade80]/30"
    : isVictimPulse
      ? "border-[#dc4a24] bg-[#31130c]/95"
      : isActiveTurn
        ? "border-[#e2bd72] bg-[#241a11]/95 ring-1 ring-[#e2bd72]/40"
        : escaped
          ? "border-[#4ade80]/45 bg-[#102418]/90"
          : isBlindPhase
            ? "border-[#d4a857]/60 bg-[#1e150e]/95"
            : "border-[rgba(212,168,87,0.28)] bg-[#140e0a]/88";

  const subtitleToneClass = faultReaction
    ? faultReaction.tone === "ember"
      ? "font-semibold text-[#fecaca]"
      : faultReaction.tone === "gold"
        ? "font-semibold text-[#fed7aa]"
        : "font-semibold text-[#86efac]"
    : isBlindPhase
      ? "text-[#e2bd72]"
      : isActiveTurn
        ? "text-[#f6f0e2]"
        : "text-[#cbbda3]";

  const visibleHandFanCount = Math.min(player.hand_count, 4);

  return (
    <div
      data-victim={isVictimPulse ? "true" : "false"}
      className="seat-recoil relative flex shrink-0 flex-col items-center gap-2"
    >
      {/* Slim walnut-brass nameplate pill */}
      <div
        className={`flex w-full max-w-[228px] items-center justify-between gap-1 rounded-full border px-2 py-1.5 shadow-[0_6px_16px_rgba(0,0,0,0.52)] backdrop-blur-xs transition-colors ${nameplateToneClass}`}
      >
        <div className="flex min-w-0 items-center gap-1.5">
          <div
            className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-[10px] font-bold ${
              isActiveTurn
                ? "border-[#e2bd72] bg-[#a94712] text-[#fffbf4]"
                : escaped
                  ? "border-[#4ade80]/55 bg-[#143322] text-[#86efac]"
                  : "border-[#d4a857]/40 bg-[#261c14] text-[#e2bd72]"
            }`}
          >
            {escaped ? (
              <Crown className="h-3 w-3" aria-hidden="true" />
            ) : (
              <span>{avatarGlyph}</span>
            )}
          </div>
          <div className="min-w-0 leading-tight">
            <p className="flex items-center gap-1 truncate text-[11px] font-semibold text-[#f4efe4]">
              {player.is_human && presence ? (
                <span
                  aria-hidden="true"
                  className={`inline-block h-1.5 w-1.5 shrink-0 rounded-full ${
                    presence === "connected"
                      ? "bg-[#4ade80]"
                      : presence === "reconnecting"
                        ? "bg-[#fbbf24]"
                        : "bg-[#fb923c]"
                  }`}
                />
              ) : null}
              <span className="truncate">{player.name}</span>
            </p>
            <p className={`truncate text-[10px] font-medium ${subtitleToneClass}`}>
              {statusText}
            </p>
          </div>
        </div>

        {/* Explicit Hand + Blind counts so endgame blind cards are always crystal clear */}
        <div className="flex shrink-0 items-center gap-1 pr-0.5">
          {escaped ? (
            <span className="flex items-center rounded-full border border-[#4ade80]/35 bg-[#143322] p-1 text-[#86efac]">
              <ShieldCheck className="h-3 w-3" aria-hidden="true" />
            </span>
          ) : (
            <>
              <span
                className={`flex items-center gap-0.5 rounded-full border px-1 py-0.5 font-mono-tabular text-[10px] font-semibold ${
                  player.active_zone === "hand"
                    ? "border-[rgba(212,168,87,0.34)] bg-[#120d09] text-[#f4efe4]"
                    : "border-[rgba(212,168,87,0.12)] bg-[#120d09]/65 text-[#9e8e74]"
                }`}
                title={`${player.hand_count} ${dict.table.zoneHand}`}
              >
                <Layers className="h-2.5 w-2.5 text-[#d4a857]" aria-hidden="true" />
                <span>{player.hand_count}</span>
              </span>

              <span
                className={`flex items-center gap-0.5 rounded-full border px-1 py-0.5 font-mono-tabular text-[10px] font-semibold ${
                  isBlindPhase
                    ? "border-[#e2bd72] bg-[#362413] text-[#fff8e7]"
                    : "border-[rgba(212,168,87,0.22)] bg-[#120d09] text-[#cbbda3]"
                }`}
                title={`${player.face_down_count} ${dict.table.zoneFaceDown}`}
                aria-label={`${player.face_down_count} ${dict.table.zoneFaceDown}`}
              >
                <EyeOff
                  className={`h-2.5 w-2.5 ${isBlindPhase ? "text-[#e2bd72]" : "text-[#a9987d]"}`}
                  aria-hidden="true"
                />
                <span>{player.face_down_count}</span>
              </span>
            </>
          )}
        </div>
      </div>

      {/* Cards resting directly on the wool baize: reserve 3-rack + fanned mini hand */}
      <div className="flex items-end justify-center gap-1.5 pt-1">
        {/* 3-slot reserve rack directly on the felt */}
        <div className="flex items-center justify-center gap-1.5">
          {[0, 1, 2].map((slotIdx) => {
            const hasDown = player.face_down_slots[slotIdx];
            const upCard = player.face_up[slotIdx];
            const blindActiveGlow = isBlindPhase && hasDown && !upCard;
            return (
              <div key={slotIdx} className="relative h-[64px] w-[46px]">
                {hasDown ? (
                  <PlayingCard
                    faceDown
                    backId={backId}
                    size="xs"
                    locale={locale}
                    className={`absolute bottom-0 left-0 ${
                      blindActiveGlow ? "ring-1 ring-[#e2bd72]" : ""
                    }`}
                  />
                ) : (
                  <div className="absolute bottom-0 left-0 h-[60px] w-[43px] rounded-[5px] border border-dashed border-[#e2bd72]/18 bg-black/15" />
                )}

                {upCard ? (
                  <div className="absolute -top-2 left-1 z-10">
                    <PlayingCard card={upCard} size="xs" locale={locale} />
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>

        {/* Mini fanned card-back hand silhouette (visible whenever bot holds hand cards) */}
        {!escaped && visibleHandFanCount > 0 ? (
          <div
            aria-hidden="true"
            className="relative mb-0.5 flex h-[40px] items-end -space-x-4 pl-0.5"
          >
            {Array.from({ length: visibleHandFanCount }).map((_, idx) => {
              const mid = (visibleHandFanCount - 1) / 2;
              const deg = (idx - mid) * 7;
              const drop = Math.abs(idx - mid) * 1.6;
              return (
                <div
                  key={idx}
                  style={{
                    transform: `translateY(${drop}px) rotate(${deg}deg)`,
                    zIndex: idx + 1,
                  }}
                >
                  <PlayingCard faceDown backId={backId} size="xxs" locale={locale} />
                </div>
              );
            })}
          </div>
        ) : null}
      </div>
    </div>
  );
});

"use client";

import { Crown, Layers, ShieldCheck } from "lucide-react";
import { PlayingCard } from "@/components/PlayingCard";
import { DICTIONARIES, type Locale } from "@/lib/i18n";
import { type CardBackId } from "@/lib/progression";
import { BOT_ROSTER, type HouseRules, type PlayerView } from "@/types/game";

interface OpponentSeatProps {
  player: PlayerView;
  isActiveTurn: boolean;
  isVictimPulse: boolean;
  rules: HouseRules;
  backId: CardBackId;
  locale: Locale;
}

export function OpponentSeat({
  player,
  isActiveTurn,
  isVictimPulse,
  rules,
  backId,
  locale,
}: OpponentSeatProps) {
  const dict = DICTIONARIES[locale];
  const botMeta = BOT_ROSTER.find((b) => b.profile === player.bot_profile);
  const escaped = player.finish_rank !== null;

  const zoneLabel =
    player.active_zone === "hand"
      ? dict.table.zoneHand
      : player.active_zone === "face_up"
        ? dict.table.zoneFaceUp
        : player.active_zone === "face_down"
          ? dict.table.zoneFaceDown
          : dict.table.zoneEscaped;

  return (
    <div
      className={`relative flex shrink-0 flex-col gap-2 rounded-xl border px-2.5 py-2 transition-colors ${
        isVictimPulse
          ? "border-[#dc4a24] bg-[#2e140e]/95 shadow-lg"
          : isActiveTurn
            ? "border-[#d4a857] bg-[#221911]/95 shadow-[0_10px_24px_-12px_rgba(212,168,87,0.45)]"
            : escaped
              ? "border-[#2f6f4e]/50 bg-[#12221a]/85"
              : "border-[rgba(212,168,87,0.2)] bg-[#17120d]/90"
      }`}
    >
      {/* Top identity row */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <div
            className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full border text-[11px] font-bold ${
              isActiveTurn
                ? "border-[#d4a857] bg-[#a94712] text-[#fffbf4]"
                : escaped
                  ? "border-[#4ade80]/50 bg-[#143322] text-[#86efac]"
                  : "border-[#d4a857]/35 bg-[#261c14] text-[#d4a857]"
            }`}
          >
            {escaped ? (
              <Crown className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <span>{botMeta?.monogram ?? "AI"}</span>
            )}
          </div>
          <div className="min-w-0">
            <p className="truncate text-xs font-semibold text-[#f4efe4]">
              {player.name}
            </p>
            <p className="truncate text-[10px] text-[#cbbda3]">
              {escaped
                ? `#${player.finish_rank} ${dict.table.zoneEscaped}`
                : isActiveTurn
                  ? dict.table.botThinking
                  : locale === "es"
                    ? (botMeta?.titleEs ?? zoneLabel)
                    : (botMeta?.titleEn ?? zoneLabel)}
            </p>
          </div>
        </div>

        {/* Compact hand count badge */}
        <div
          className="flex shrink-0 items-center gap-1 rounded-md border border-[rgba(212,168,87,0.22)] bg-[#120e0b] px-1.5 py-0.5 font-mono-tabular text-[11px] font-semibold text-[#f4efe4]"
          title={`${player.hand_count} ${dict.table.zoneHand}`}
        >
          {escaped ? (
            <ShieldCheck className="h-3.5 w-3.5 text-[#86efac]" aria-hidden="true" />
          ) : (
            <>
              <Layers className="h-3 w-3 text-[#d4a857]" aria-hidden="true" />
              <span>{player.hand_count}</span>
            </>
          )}
        </div>
      </div>

      {/* Compact 3-slot reserve display (mini face-up cards + brass blind-status pips) */}
      <div className="flex items-center justify-center gap-1.5">
        {[0, 1, 2].map((slotIdx) => {
          const hasDown = player.face_down_slots[slotIdx];
          const upCard = player.face_up[slotIdx];
          return (
            <div key={slotIdx} className="flex flex-col items-center gap-1">
              <div className="relative h-[60px] w-[44px]">
                {hasDown ? (
                  <PlayingCard
                    faceDown
                    backId={backId}
                    size="xs"
                    locale={locale}
                    className="absolute bottom-0 left-0"
                  />
                ) : (
                  <div className="h-[58px] w-[42px] rounded-md border border-dashed border-[#d4a857]/15 bg-black/15" />
                )}
                {upCard ? (
                  <div className="absolute -top-0.5 left-0.5">
                    <PlayingCard
                      card={upCard}
                      rules={rules}
                      size="xs"
                      locale={locale}
                    />
                  </div>
                ) : null}
              </div>
              <span
                aria-label={
                  hasDown
                    ? locale === "es"
                      ? "Carta oculta presente"
                      : "Blind card remaining"
                    : locale === "es"
                      ? "Espacio oculto vacío"
                      : "Blind slot empty"
                }
                className={`h-1.5 w-4 rounded-full ${
                  hasDown ? "bg-[#d4a857]/80" : "bg-[#d4a857]/15"
                }`}
              />
            </div>
          );
        })}
      </div>
    </div>
  );
}

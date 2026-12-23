"use client";

import React from "react";
import { twMerge } from "tailwind-merge";
import { audioEngine } from "@/lib/audio";
import { type Locale } from "@/lib/i18n";
import { type CardBackId } from "@/lib/progression";
import { type Card, type Rank, RANK_DISPLAY } from "@/types/game";

/** Resolves the press-finished CC0 WebP asset path for any playing card. */
export function getCardImagePath(card: Card): string {
  if (card.rank === "joker") {
    return card.id % 2 === 0 ? "/cards/joker_red.webp" : "/cards/joker_black.webp";
  }
  const suit = card.suit ?? "spades";
  return `/cards/${card.rank}_${suit}.webp`;
}

export function getCardBackImagePath(backId: CardBackId): string {
  return `/cards/backs/${backId}.webp`;
}

export function CardBackArt({
  backId,
  className = "h-full w-full",
}: {
  backId: CardBackId;
  className?: string;
}) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={getCardBackImagePath(backId)}
      alt=""
      aria-hidden="true"
      draggable={false}
      decoding="async"
      className={twMerge("h-full w-full object-cover select-none", className)}
    />
  );
}

export interface PlayingCardProps {
  card?: Card;
  faceDown?: boolean;
  backId?: CardBackId;
  locale?: Locale;
  size?: "xxs" | "xs" | "sm" | "table" | "md" | "lg";
  playable?: boolean;
  selected?: boolean;
  disabled?: boolean;
  onClick?: () => void;
  onDoubleClick?: () => void;
  className?: string;
  ariaLabel?: string;
}

const SIZE_CLASSES: Record<"xxs" | "xs" | "sm" | "table" | "md" | "lg", string> = {
  xxs: "h-[36px] w-[26px] rounded-[3px]",
  xs: "h-[64px] w-[46px] rounded-[5px]",
  sm: "h-[96px] w-[69px] sm:h-[108px] sm:w-[77px] rounded-[7px]",
  table: "h-[100px] w-[72px] sm:h-[144px] sm:w-[103px] rounded-[7px] sm:rounded-[9px]",
  md: "h-[122px] w-[87px] sm:h-[144px] sm:w-[103px] rounded-[9px]",
  lg: "h-[144px] w-[103px] sm:h-[168px] sm:w-[120px] rounded-[11px]",
};

export const PlayingCard = React.memo(function PlayingCard({
  card,
  faceDown = false,
  backId = "brass_filigree",
  locale = "en",
  size = "md",
  playable = false,
  selected = false,
  disabled = false,
  onClick,
  onDoubleClick,
  className = "",
  ariaLabel,
}: PlayingCardProps) {
  const sizeClass = SIZE_CLASSES[size];

  if (faceDown || !card) {
    const interactive = Boolean(onClick) && !disabled;
    const Tag = interactive ? "button" : "div";
    return (
      <Tag
        type={interactive ? "button" : undefined}
        onClick={interactive ? onClick : undefined}
        onMouseEnter={
          interactive && playable ? () => audioEngine.play("card_hover") : undefined
        }
        disabled={interactive ? disabled : undefined}
        data-playable={playable ? "true" : "false"}
        data-selected={selected ? "true" : "false"}
        aria-label={ariaLabel ?? (locale === "es" ? "Carta boca abajo" : "Face-down card")}
        className={twMerge(
          "playing-card-interactive relative shrink-0 overflow-hidden select-none shadow-[0_2px_4px_rgba(0,0,0,0.55),0_10px_20px_-6px_rgba(0,0,0,0.55)]",
          sizeClass,
          playable
            ? "cursor-pointer ring-2 ring-[#e2bd72]"
            : interactive
              ? "cursor-pointer"
              : "",
          className,
        )}
      >
        <CardBackArt backId={backId} />
      </Tag>
    );
  }

  const rankName = RANK_DISPLAY[card.rank as Rank];
  const computedLabel =
    ariaLabel ??
    `${rankName}${card.suit ? ` of ${card.suit}` : ""}${selected ? ", selected" : ""}${
      playable ? ", playable" : ""
    }`;

  const interactive = Boolean(onClick);
  const Tag = interactive ? "button" : "div";
  const isLockedLook = disabled && !selected;

  return (
    <Tag
      type={interactive ? "button" : undefined}
      onClick={interactive && !disabled ? onClick : undefined}
      onDoubleClick={interactive && !disabled ? onDoubleClick : undefined}
      onMouseEnter={
        interactive && playable && !disabled
          ? () => audioEngine.play("card_hover")
          : undefined
      }
      disabled={interactive ? disabled : undefined}
      data-playable={playable ? "true" : "false"}
      data-selected={selected ? "true" : "false"}
      data-card-id={card.id}
      aria-label={computedLabel}
      aria-pressed={interactive ? selected : undefined}
      className={twMerge(
        "playing-card-interactive relative shrink-0 overflow-hidden select-none",
        sizeClass,
        selected
          ? "ring-2 ring-[#e2bd72] shadow-[0_18px_30px_-6px_rgba(0,0,0,0.72)]"
          : isLockedLook
            ? "translate-y-1.5 brightness-[0.76] contrast-[0.94] shadow-[0_2px_4px_rgba(0,0,0,0.45)] cursor-not-allowed"
            : playable
              ? "shadow-[0_2px_4px_rgba(0,0,0,0.52),0_10px_22px_-6px_rgba(0,0,0,0.58)] cursor-pointer"
              : "shadow-[0_2px_4px_rgba(0,0,0,0.48),0_8px_16px_-6px_rgba(0,0,0,0.5)]",
        className,
      )}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={getCardImagePath(card)}
        alt={computedLabel}
        draggable={false}
        decoding="async"
        className="h-full w-full object-cover select-none"
      />
    </Tag>
  );
});

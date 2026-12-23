"use client";

import React from "react";
import { POWER_BADGES, type Locale } from "@/lib/i18n";
import { type CardBackId } from "@/lib/progression";
import {
  type Card,
  getCardPower,
  type HouseRules,
  RANK_DISPLAY,
  type Suit,
} from "@/types/game";

interface SuitGlyphProps {
  suit: Suit;
  className?: string;
}

export function SuitGlyph({ suit, className = "h-3.5 w-3.5" }: SuitGlyphProps) {
  switch (suit) {
    case "spades":
      return (
        <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden="true">
          <path d="M12 2C9.5 6.1 4 9.7 4 14.2C4 16.9 6.1 18.8 8.5 18.8C10 18.8 11.1 18 11.6 17.2L10.3 21.5H13.7L12.4 17.2C12.9 18 14 18.8 15.5 18.8C17.9 18.8 20 16.9 20 14.2C20 9.7 14.5 6.1 12 2Z" />
        </svg>
      );
    case "hearts":
      return (
        <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden="true">
          <path d="M12 21.2C11.7 21.2 11.4 21.1 11.1 20.9C6.1 17.3 3 13.7 3 9.4C3 6.2 5.4 3.8 8.4 3.8C10 3.8 11.3 4.6 12 5.8C12.7 4.6 14 3.8 15.6 3.8C18.6 3.8 21 6.2 21 9.4C21 13.7 17.9 17.3 12.9 20.9C12.6 21.1 12.3 21.2 12 21.2Z" />
        </svg>
      );
    case "diamonds":
      return (
        <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden="true">
          <path d="M12 2.2L20.2 12L12 21.8L3.8 12L12 2.2Z" />
        </svg>
      );
    case "clubs":
      return (
        <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden="true">
          <path d="M12 3.2C9.8 3.2 8 5 8 7.2C8 8.1 8.3 8.9 8.8 9.6C8.3 9.4 7.7 9.3 7.1 9.3C4.9 9.3 3.2 11 3.2 13.2C3.2 15.4 4.9 17.1 7.1 17.1C8.8 17.1 10.2 16 10.8 14.6L9.7 21H14.3L13.2 14.6C13.8 16 15.2 17.1 16.9 17.1C19.1 17.1 20.8 15.4 20.8 13.2C20.8 11 19.1 9.3 16.9 9.3C16.3 9.3 15.7 9.4 15.2 9.6C15.7 8.9 16 8.1 16 7.2C16 5 14.2 3.2 12 3.2Z" />
        </svg>
      );
  }
}

function JokerCrestSvg({ className }: { className: string }) {
  return (
    <svg viewBox="0 0 48 48" className={className} aria-hidden="true">
      <path
        d="M8 22C10 12 17 9 24 15C31 9 38 12 40 22L34 20L30 28L24 23L18 28L14 20L8 22Z"
        fill="#a94712"
        stroke="#18181b"
        strokeWidth="2.2"
        strokeLinejoin="round"
      />
      <circle cx="8" cy="22" r="3" fill="#d4a857" stroke="#18181b" strokeWidth="1.5" />
      <circle cx="24" cy="12" r="3" fill="#d4a857" stroke="#18181b" strokeWidth="1.5" />
      <circle cx="40" cy="22" r="3" fill="#d4a857" stroke="#18181b" strokeWidth="1.5" />
      <path
        d="M14 33C17.5 38 30.5 38 34 33"
        fill="none"
        stroke="#18181b"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function CardBackArt({
  backId,
  className = "h-full w-full",
}: {
  backId: CardBackId;
  className?: string;
}) {
  switch (backId) {
    case "brass_filigree":
      return (
        <svg viewBox="0 0 100 140" className={className} aria-hidden="true">
          <rect width="100" height="140" rx="8" fill="#1e1611" />
          <rect
            x="6"
            y="6"
            width="88"
            height="128"
            rx="5"
            fill="none"
            stroke="#d4a857"
            strokeWidth="1.5"
          />
          <rect
            x="11"
            y="11"
            width="78"
            height="118"
            rx="3"
            fill="none"
            stroke="#d4a857"
            strokeOpacity="0.45"
            strokeWidth="0.9"
            strokeDasharray="3 2"
          />
          <path
            d="M50 24L68 70L50 116L32 70Z"
            fill="#2b1e16"
            stroke="#d4a857"
            strokeWidth="1.3"
          />
          <path
            d="M50 38L60 70L50 102L40 70Z"
            fill="none"
            stroke="#c2571a"
            strokeWidth="1.1"
          />
          <circle cx="50" cy="70" r="6" fill="#d4a857" />
          <circle cx="50" cy="70" r="2.5" fill="#1e1611" />
          <circle cx="20" cy="20" r="2.2" fill="#d4a857" />
          <circle cx="80" cy="20" r="2.2" fill="#d4a857" />
          <circle cx="20" cy="120" r="2.2" fill="#d4a857" />
          <circle cx="80" cy="120" r="2.2" fill="#d4a857" />
        </svg>
      );
    case "valparaiso_tiles":
      return (
        <svg viewBox="0 0 100 140" className={className} aria-hidden="true">
          <rect width="100" height="140" rx="8" fill="#162a3d" />
          <rect
            x="6"
            y="6"
            width="88"
            height="128"
            rx="5"
            fill="none"
            stroke="#e5d5b3"
            strokeWidth="1.5"
          />
          <g stroke="#e5d5b3" strokeOpacity="0.4" strokeWidth="1" fill="none">
            <circle cx="50" cy="40" r="18" />
            <circle cx="50" cy="70" r="18" />
            <circle cx="50" cy="100" r="18" />
            <circle cx="25" cy="55" r="14" />
            <circle cx="75" cy="55" r="14" />
            <circle cx="25" cy="85" r="14" />
            <circle cx="75" cy="85" r="14" />
          </g>
          <path
            d="M50 52L62 70L50 88L38 70Z"
            fill="#d98245"
            stroke="#f7f2e7"
            strokeWidth="1.2"
          />
          <circle cx="50" cy="70" r="4" fill="#162a3d" />
        </svg>
      );
    case "copper_gearworks":
      return (
        <svg viewBox="0 0 100 140" className={className} aria-hidden="true">
          <rect width="100" height="140" rx="8" fill="#21130d" />
          <rect
            x="6"
            y="6"
            width="88"
            height="128"
            rx="5"
            fill="none"
            stroke="#e06d32"
            strokeWidth="1.5"
          />
          <g stroke="#e06d32" strokeWidth="1.6" fill="none">
            <circle cx="50" cy="70" r="22" strokeDasharray="5 3" />
            <circle cx="50" cy="70" r="14" />
            <circle cx="30" cy="36" r="11" strokeDasharray="4 3" strokeOpacity="0.7" />
            <circle cx="70" cy="104" r="11" strokeDasharray="4 3" strokeOpacity="0.7" />
          </g>
          <circle cx="50" cy="70" r="5" fill="#d4a857" />
          <path d="M16 124L84 16" stroke="#d4a857" strokeOpacity="0.2" strokeWidth="1" />
        </svg>
      );
    case "obsidian_diamond":
      return (
        <svg viewBox="0 0 100 140" className={className} aria-hidden="true">
          <rect width="100" height="140" rx="8" fill="#141417" />
          <rect
            x="6"
            y="6"
            width="88"
            height="128"
            rx="5"
            fill="none"
            stroke="#b91c1c"
            strokeWidth="1.5"
          />
          <path
            d="M15 70L50 18L85 70L50 122Z"
            fill="none"
            stroke="#d4a857"
            strokeWidth="1.2"
          />
          <path
            d="M27 70L50 36L73 70L50 104Z"
            fill="#b91c1c"
            fillOpacity="0.24"
            stroke="#dc2626"
            strokeWidth="1.2"
          />
          <path d="M50 56L59 70L50 84L41 70Z" fill="#d4a857" />
        </svg>
      );
  }
}

function CenterEmblem({ card }: { card: Card }) {
  if (card.rank === "joker") {
    return <JokerCrestSvg className="h-9 w-9 sm:h-11 sm:w-11" />;
  }

  const isCourt =
    card.rank === "jack" ||
    card.rank === "queen" ||
    card.rank === "king" ||
    card.rank === "ace";

  if (isCourt && card.suit) {
    return (
      <div className="relative flex flex-col items-center justify-center">
        {card.rank === "king" || card.rank === "queen" || card.rank === "jack" ? (
          <svg
            viewBox="0 0 40 20"
            className="mb-0.5 h-3.5 w-7 opacity-85"
            fill="currentColor"
            aria-hidden="true"
          >
            <path d="M3 17L6 5L14 11L20 3L26 11L34 5L37 17H3Z" />
          </svg>
        ) : null}
        <SuitGlyph
          suit={card.suit}
          className={
            card.rank === "ace" ? "h-9 w-9 sm:h-10 sm:w-10" : "h-6 w-6 sm:h-7 sm:w-7"
          }
        />
      </div>
    );
  }

  return card.suit ? (
    <SuitGlyph suit={card.suit} className="h-7 w-7 sm:h-8 sm:w-8" />
  ) : null;
}

export interface PlayingCardProps {
  card?: Card;
  faceDown?: boolean;
  backId?: CardBackId;
  rules?: HouseRules;
  locale?: Locale;
  size?: "xs" | "sm" | "md";
  playable?: boolean;
  selected?: boolean;
  disabled?: boolean;
  overlapped?: boolean;
  onClick?: () => void;
  onDoubleClick?: () => void;
  className?: string;
  ariaLabel?: string;
}

const SIZE_CLASSES: Record<"xs" | "sm" | "md", string> = {
  xs: "h-[58px] w-[42px] rounded-md",
  sm: "h-[88px] w-[62px] sm:h-[98px] sm:w-[70px] rounded-lg",
  md: "h-[112px] w-[78px] sm:h-[132px] sm:w-[92px] rounded-xl",
};

export const PlayingCard = React.memo(function PlayingCard({
  card,
  faceDown = false,
  backId = "brass_filigree",
  rules,
  locale = "en",
  size = "md",
  playable = false,
  selected = false,
  disabled = false,
  overlapped = false,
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
        disabled={interactive ? disabled : undefined}
        data-playable={playable ? "true" : "false"}
        data-selected={selected ? "true" : "false"}
        aria-label={ariaLabel ?? (locale === "es" ? "Carta boca abajo" : "Face-down card")}
        className={`playing-card-interactive relative shrink-0 overflow-hidden border border-[#d4a857]/45 shadow-md select-none ${sizeClass} ${
          playable
            ? "cursor-pointer ring-2 ring-[#d4a857]/85"
            : interactive
              ? "cursor-pointer"
              : ""
        } ${className}`}
      >
        <CardBackArt backId={backId} />
      </Tag>
    );
  }

  const isRed = card.suit === "hearts" || card.suit === "diamonds";
  const isJoker = card.rank === "joker";
  const inkColor = isJoker
    ? "text-[#18181b]"
    : isRed
      ? "text-[#b91c1c]"
      : "text-[#18181b]";

  const power = rules ? getCardPower(card.rank, rules) : null;
  const powerMeta = power ? POWER_BADGES[power] : null;
  const rankLabel = isJoker ? "JK" : RANK_DISPLAY[card.rank];

  const computedLabel =
    ariaLabel ??
    `${RANK_DISPLAY[card.rank]}${card.suit ? ` of ${card.suit}` : ""}${
      powerMeta ? ` (${locale === "es" ? powerMeta.shortEs : powerMeta.shortEn})` : ""
    }${selected ? ", selected" : ""}${playable ? ", playable" : ""}`;

  const interactive = Boolean(onClick);
  const Tag = interactive ? "button" : "div";
  const isLockedLook = disabled && !selected;

  return (
    <Tag
      type={interactive ? "button" : undefined}
      onClick={interactive && !disabled ? onClick : undefined}
      onDoubleClick={interactive && !disabled ? onDoubleClick : undefined}
      disabled={interactive ? disabled : undefined}
      data-playable={playable ? "true" : "false"}
      data-selected={selected ? "true" : "false"}
      data-card-id={card.id}
      aria-label={computedLabel}
      aria-pressed={interactive ? selected : undefined}
      className={`playing-card-interactive relative flex shrink-0 flex-col justify-between overflow-hidden border select-none ${sizeClass} ${inkColor} ${
        selected
          ? "border-[#d4a857] bg-[#f7f2e7] shadow-xl"
          : isLockedLook
            ? "translate-y-1.5 border-[#9e9381] bg-[#d4cab7] shadow-sm cursor-not-allowed"
            : playable
              ? "border-[#d8ccb4] bg-[#f7f2e7] shadow-[0_8px_18px_-6px_rgba(0,0,0,0.58)] cursor-pointer"
              : "border-[#c7bca7] bg-[#f7f2e7] shadow-md"
      } ${className}`}
    >
      {/* Subtle linen inner frame */}
      <span
        className="pointer-events-none absolute inset-[3px] rounded-[inherit] border border-[#18181b]/[0.08]"
        aria-hidden="true"
      />

      {/* Top-left corner index */}
      <div
        className={`relative z-10 flex flex-col items-center leading-none ${
          size === "xs"
            ? "px-1 pt-0.5 text-[10px]"
            : size === "sm"
              ? "px-1.5 pt-1 text-xs"
              : "px-2 pt-1.5 text-sm sm:text-base"
        } self-start font-display font-bold`}
      >
        <span>{rankLabel}</span>
        {card.suit ? (
          <SuitGlyph
            suit={card.suit}
            className={
              size === "xs"
                ? "mt-0.5 h-2.5 w-2.5"
                : size === "sm"
                  ? "mt-0.5 h-3 w-3"
                  : "mt-0.5 h-3.5 w-3.5"
            }
          />
        ) : null}
      </div>

      {/* Center pip, court art, or compact xs Joker crest */}
      {size !== "xs" ? (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <CenterEmblem card={card} />
        </div>
      ) : isJoker ? (
        <div className="pointer-events-none flex flex-col items-center justify-center pb-0.5">
          <JokerCrestSvg className="h-5 w-5" />
          <span className="mt-0.5 w-full bg-[#18181b] py-[1px] text-center text-[7px] font-bold tracking-wider text-[#fbbf24]">
            JOKER
          </span>
        </div>
      ) : card.suit ? (
        <div className="pointer-events-none flex items-center justify-center pb-1">
          <SuitGlyph suit={card.suit} className="h-4 w-4 opacity-90" />
        </div>
      ) : null}

      {/* Diegetic special-card power micro-badge (stays fully opaque for WCAG AA contrast!) */}
      {powerMeta && size !== "xs" ? (
        <div className="relative z-10 flex justify-center px-1 pb-1.5">
          <span
            style={{ backgroundColor: powerMeta.bg, color: powerMeta.fg }}
            className="rounded px-1.5 py-[2px] text-[9px] font-bold tracking-wider uppercase shadow-sm sm:text-[10px]"
          >
            {locale === "es" ? powerMeta.shortEs : powerMeta.shortEn}
          </span>
        </div>
      ) : size === "md" && !overlapped ? (
        <div className="relative z-10 flex rotate-180 flex-col items-center self-end px-2 pt-1.5 font-display text-sm leading-none font-bold sm:text-base">
          <span>{rankLabel}</span>
          {card.suit ? <SuitGlyph suit={card.suit} className="mt-0.5 h-3.5 w-3.5" /> : null}
        </div>
      ) : null}
    </Tag>
  );
});

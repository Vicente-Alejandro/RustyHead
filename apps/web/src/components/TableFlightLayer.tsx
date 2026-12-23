"use client";

import React, { useLayoutEffect, useRef } from "react";
import { getCardBackImagePath, getCardImagePath } from "@/components/PlayingCard";
import { type CardBackId } from "@/lib/progression";
import { type Card } from "@/types/game";

export interface AnchorPoint {
  x: number;
  y: number;
}

export type FlightEvent =
  | {
      id: number;
      kind: "sweep";
      cards: Card[];
      from: AnchorPoint;
      to: AnchorPoint;
      charred?: boolean;
      durationMs: number;
    }
  | {
      id: number;
      kind: "blind_flip";
      card: Card;
      from: AnchorPoint;
      center: AnchorPoint;
      bustTo: AnchorPoint | null;
      durationScale: number;
    }
  | {
      id: number;
      kind: "swap";
      handCard: Card;
      faceUpCard: Card;
      handAnchor: AnchorPoint;
      reserveAnchor: AnchorPoint;
    }
  | {
      id: number;
      kind: "reverse_arc";
      center: AnchorPoint;
      clockwise: boolean;
    };

interface TableFlightLayerProps {
  flights: FlightEvent[];
  backId: CardBackId;
  onFlightComplete: (id: number) => void;
}

const EASE_OUT = "cubic-bezier(0.23, 1, 0.32, 1)";
const EASE_IN_OUT = "cubic-bezier(0.77, 0, 0.175, 1)";
const CARD_W = 86;
const CARD_H = 120;

function SweepFlight({
  flight,
  onDone,
}: {
  flight: Extract<FlightEvent, { kind: "sweep" }>;
  onDone: () => void;
}) {
  const cardRefs = useRef<Array<HTMLDivElement | null>>([]);
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;

  useLayoutEffect(() => {
    const anims: Animation[] = [];
    const staggers = [0, 24, 44, 60];
    const count = Math.min(flight.cards.length, 4);

    for (let i = 0; i < count; i++) {
      const el = cardRefs.current[i];
      if (!el || typeof el.animate !== "function") continue;
      const mid = (count - 1) / 2;
      const fanDeg = (i - mid) * 7;
      const endDeg = flight.charred ? -8 - i * 3 : (i - mid) * 2;
      const dx = flight.to.x - flight.from.x;
      const dy = flight.to.y - flight.from.y;

      const anim = el.animate(
        [
          {
            transform: `translate3d(${flight.from.x - CARD_W / 2}px, ${flight.from.y - CARD_H / 2}px, 0) rotate(${fanDeg}deg) scale(0.98)`,
            opacity: 0.96,
            easing: EASE_OUT,
          },
          {
            transform: `translate3d(${flight.from.x + dx * 0.55 - CARD_W / 2}px, ${flight.from.y + dy * 0.55 - 12 - CARD_H / 2}px, 0) rotate(${fanDeg * 0.5}deg) scale(0.95)`,
            opacity: flight.charred ? 0.8 : 0.94,
            offset: 0.55,
            easing: EASE_OUT,
          },
          {
            transform: `translate3d(${flight.to.x - CARD_W / 2}px, ${flight.to.y - CARD_H / 2}px, 0) rotate(${endDeg}deg) scale(0.92)`,
            opacity: 0,
          },
        ],
        {
          duration: flight.durationMs,
          delay: staggers[i] ?? 60,
          easing: "linear",
          fill: "both",
        },
      );
      anims.push(anim);
    }

    const totalMs = flight.durationMs + (staggers[Math.max(0, count - 1)] ?? 0) + 25;
    const timer = window.setTimeout(() => onDoneRef.current(), totalMs);
    return () => {
      window.clearTimeout(timer);
      anims.forEach((a) => a.cancel());
    };
  }, [flight]);

  return (
    <>
      {flight.cards.slice(0, 4).map((card, idx) => (
        <div
          key={`${flight.id}-${card.id}`}
          ref={(el) => {
            cardRefs.current[idx] = el;
          }}
          style={{
            width: CARD_W,
            height: CARD_H,
            zIndex: 10 + idx,
            opacity: 0,
            transform: `translate3d(${flight.from.x - CARD_W / 2}px, ${flight.from.y - CARD_H / 2}px, 0)`,
          }}
          className={`absolute top-0 left-0 overflow-hidden rounded-[8px] shadow-[0_12px_24px_rgba(0,0,0,0.65)] will-change-transform ${
            flight.charred ? "brightness-[0.45] sepia-[0.55]" : ""
          }`}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={getCardImagePath(card)}
            alt=""
            draggable={false}
            className="h-full w-full object-cover"
          />
        </div>
      ))}
    </>
  );
}

function BlindFlipFlight({
  flight,
  backId,
  onDone,
}: {
  flight: Extract<FlightEvent, { kind: "blind_flip" }>;
  backId: CardBackId;
  onDone: () => void;
}) {
  const outerRef = useRef<HTMLDivElement | null>(null);
  const innerRef = useRef<HTMLDivElement | null>(null);
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;

  useLayoutEffect(() => {
    const outer = outerRef.current;
    const inner = innerRef.current;
    if (!outer || !inner || typeof outer.animate !== "function") {
      onDoneRef.current();
      return;
    }

    const s = flight.durationScale;
    const anims: Animation[] = [];

    if (!flight.bustTo) {
      // Blind-flip success: smooth 3D flip arc into discard well
      const dur = Math.round(250 * s);
      anims.push(
        outer.animate(
          [
            {
              transform: `translate3d(${flight.from.x - CARD_W / 2}px, ${flight.from.y - CARD_H / 2}px, 0) scale(0.92)`,
              opacity: 1,
              easing: EASE_OUT,
            },
            {
              transform: `translate3d(${(flight.from.x + flight.center.x) * 0.5 - CARD_W / 2}px, ${(flight.from.y + flight.center.y) * 0.5 - 24 - CARD_H / 2}px, 0) scale(1.08)`,
              opacity: 1,
              offset: 0.55,
              easing: EASE_OUT,
            },
            {
              transform: `translate3d(${flight.center.x - CARD_W / 2}px, ${flight.center.y - CARD_H / 2}px, 0) scale(1)`,
              opacity: 0.96,
            },
          ],
          { duration: dur, easing: "linear", fill: "both" },
        ),
      );
      anims.push(
        inner.animate(
          [
            { transform: "rotateY(180deg)", easing: EASE_IN_OUT },
            { transform: "rotateY(0deg)" },
          ],
          { duration: dur, easing: "linear", fill: "both" },
        ),
      );

      const timer = window.setTimeout(() => onDoneRef.current(), dur + 20);
      return () => {
        window.clearTimeout(timer);
        anims.forEach((a) => a.cancel());
      };
    }

    // Blind-flip BUST: linear timeline with per-segment easing!
    // 0..25% (~200ms) lift + flip face-up -> 25..70% (~360ms) hold face-up with buzz -> 70..100% (~240ms) sweep to hand
    const totalDur = Math.round(800 * s);
    const hoverX = flight.center.x - CARD_W / 2;
    const hoverY = flight.center.y - 20 - CARD_H / 2;

    anims.push(
      outer.animate(
        [
          {
            transform: `translate3d(${flight.from.x - CARD_W / 2}px, ${flight.from.y - CARD_H / 2}px, 0) scale(0.92)`,
            opacity: 1,
            offset: 0,
            easing: EASE_OUT,
          },
          {
            transform: `translate3d(${hoverX}px, ${hoverY}px, 0) scale(1.12)`,
            opacity: 1,
            offset: 0.25,
            easing: "linear",
          },
          {
            transform: `translate3d(${hoverX - 4}px, ${hoverY}px, 0) scale(1.12)`,
            opacity: 1,
            offset: 0.33,
            easing: "linear",
          },
          {
            transform: `translate3d(${hoverX + 4}px, ${hoverY}px, 0) scale(1.12)`,
            opacity: 1,
            offset: 0.41,
            easing: "linear",
          },
          {
            transform: `translate3d(${hoverX}px, ${hoverY}px, 0) scale(1.10)`,
            opacity: 1,
            offset: 0.70,
            easing: EASE_OUT,
          },
          {
            transform: `translate3d(${flight.bustTo.x - CARD_W / 2}px, ${flight.bustTo.y - CARD_H / 2}px, 0) scale(0.92)`,
            opacity: 0,
            offset: 1,
          },
        ],
        { duration: totalDur, easing: "linear", fill: "both" },
      ),
    );
    anims.push(
      inner.animate(
        [
          { transform: "rotateY(180deg)", offset: 0, easing: EASE_IN_OUT },
          { transform: "rotateY(0deg)", offset: 0.25, easing: "linear" },
          { transform: "rotateY(0deg)", offset: 1 },
        ],
        { duration: totalDur, easing: "linear", fill: "both" },
      ),
    );

    const timer = window.setTimeout(() => onDoneRef.current(), totalDur + 25);
    return () => {
      window.clearTimeout(timer);
      anims.forEach((a) => a.cancel());
    };
  }, [flight]);

  return (
    <div
      ref={outerRef}
      style={{
        width: CARD_W,
        height: CARD_H,
        zIndex: 35,
        opacity: 0,
        transform: `translate3d(${flight.from.x - CARD_W / 2}px, ${flight.from.y - CARD_H / 2}px, 0)`,
      }}
      className="card-flip-stage absolute top-0 left-0 will-change-transform"
    >
      <div
        ref={innerRef}
        style={{ transform: "rotateY(180deg)" }}
        className="card-flip-inner"
      >
        <div
          className={`card-flip-face shadow-[0_14px_30px_rgba(0,0,0,0.72)] ${
            flight.bustTo ? "ring-2 ring-[#f97316]" : "ring-2 ring-[#5eead4]"
          }`}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={getCardImagePath(flight.card)}
            alt=""
            draggable={false}
            className="h-full w-full object-cover"
          />
        </div>
        <div className="card-flip-face card-flip-back shadow-[0_14px_28px_rgba(0,0,0,0.65)]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={getCardBackImagePath(backId)}
            alt=""
            draggable={false}
            className="h-full w-full object-cover"
          />
        </div>
      </div>
    </div>
  );
}

function SwapFlight({
  flight,
  onDone,
}: {
  flight: Extract<FlightEvent, { kind: "swap" }>;
  onDone: () => void;
}) {
  const refA = useRef<HTMLDivElement | null>(null);
  const refB = useRef<HTMLDivElement | null>(null);
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;

  useLayoutEffect(() => {
    const elA = refA.current;
    const elB = refB.current;
    const anims: Animation[] = [];
    const dur = 190;

    if (elA && typeof elA.animate === "function") {
      const midX = (flight.handAnchor.x + flight.reserveAnchor.x) * 0.5;
      const midY = (flight.handAnchor.y + flight.reserveAnchor.y) * 0.5 - 18;
      anims.push(
        elA.animate(
          [
            {
              transform: `translate3d(${flight.handAnchor.x - CARD_W / 2}px, ${flight.handAnchor.y - CARD_H / 2}px, 0) scale(0.96)`,
              opacity: 0.95,
              easing: EASE_IN_OUT,
            },
            {
              transform: `translate3d(${midX - CARD_W / 2}px, ${midY - CARD_H / 2}px, 0) rotate(-4deg) scale(1.02)`,
              opacity: 0.98,
              offset: 0.5,
              easing: EASE_OUT,
            },
            {
              transform: `translate3d(${flight.reserveAnchor.x - CARD_W / 2}px, ${flight.reserveAnchor.y - CARD_H / 2}px, 0) scale(0.92)`,
              opacity: 0,
            },
          ],
          { duration: dur, easing: "linear", fill: "both" },
        ),
      );
    }

    if (elB && typeof elB.animate === "function") {
      const midX = (flight.handAnchor.x + flight.reserveAnchor.x) * 0.5;
      const midY = (flight.handAnchor.y + flight.reserveAnchor.y) * 0.5 + 16;
      anims.push(
        elB.animate(
          [
            {
              transform: `translate3d(${flight.reserveAnchor.x - CARD_W / 2}px, ${flight.reserveAnchor.y - CARD_H / 2}px, 0) scale(0.94)`,
              opacity: 0.95,
              easing: EASE_IN_OUT,
            },
            {
              transform: `translate3d(${midX - CARD_W / 2}px, ${midY - CARD_H / 2}px, 0) rotate(4deg) scale(1.0)`,
              opacity: 0.98,
              offset: 0.5,
              easing: EASE_OUT,
            },
            {
              transform: `translate3d(${flight.handAnchor.x - CARD_W / 2}px, ${flight.handAnchor.y - CARD_H / 2}px, 0) scale(0.94)`,
              opacity: 0,
            },
          ],
          { duration: dur, easing: "linear", fill: "both" },
        ),
      );
    }

    const timer = window.setTimeout(() => onDoneRef.current(), dur + 20);
    return () => {
      window.clearTimeout(timer);
      anims.forEach((a) => a.cancel());
    };
  }, [flight]);

  return (
    <>
      <div
        ref={refA}
        style={{
          width: CARD_W,
          height: CARD_H,
          zIndex: 25,
          opacity: 0,
          transform: `translate3d(${flight.handAnchor.x - CARD_W / 2}px, ${flight.handAnchor.y - CARD_H / 2}px, 0)`,
        }}
        className="absolute top-0 left-0 overflow-hidden rounded-[8px] shadow-xl will-change-transform"
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={getCardImagePath(flight.handCard)}
          alt=""
          draggable={false}
          className="h-full w-full object-cover"
        />
      </div>
      <div
        ref={refB}
        style={{
          width: CARD_W,
          height: CARD_H,
          zIndex: 24,
          opacity: 0,
          transform: `translate3d(${flight.reserveAnchor.x - CARD_W / 2}px, ${flight.reserveAnchor.y - CARD_H / 2}px, 0)`,
        }}
        className="absolute top-0 left-0 overflow-hidden rounded-[8px] shadow-xl will-change-transform"
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={getCardImagePath(flight.faceUpCard)}
          alt=""
          draggable={false}
          className="h-full w-full object-cover"
        />
      </div>
    </>
  );
}

function ReverseArcFlight({
  flight,
  onDone,
}: {
  flight: Extract<FlightEvent, { kind: "reverse_arc" }>;
  onDone: () => void;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || typeof el.animate !== "function") {
      onDoneRef.current();
      return;
    }
    const dir = flight.clockwise ? 1 : -1;
    const dur = 280;
    const anim = el.animate(
      [
        {
          transform: `translate3d(${flight.center.x - 84}px, ${flight.center.y - 84}px, 0) scale(0.92) rotate(0deg)`,
          opacity: 0,
          easing: EASE_OUT,
        },
        {
          transform: `translate3d(${flight.center.x - 84}px, ${flight.center.y - 84}px, 0) scale(1.0) rotate(${dir * 38}deg)`,
          opacity: 0.72,
          offset: 0.35,
          easing: EASE_OUT,
        },
        {
          transform: `translate3d(${flight.center.x - 84}px, ${flight.center.y - 84}px, 0) scale(1.06) rotate(${dir * 82}deg)`,
          opacity: 0,
        },
      ],
      { duration: dur, easing: "linear", fill: "both" },
    );

    const timer = window.setTimeout(() => onDoneRef.current(), dur + 20);
    return () => {
      window.clearTimeout(timer);
      anim.cancel();
    };
  }, [flight]);

  return (
    <div
      ref={ref}
      style={{
        width: 168,
        height: 168,
        zIndex: 20,
        opacity: 0,
        transform: `translate3d(${flight.center.x - 84}px, ${flight.center.y - 84}px, 0)`,
      }}
      className="absolute top-0 left-0 will-change-transform"
    >
      <svg viewBox="0 0 168 168" className="h-full w-full">
        <path
          d="M 24 84 A 60 60 0 0 1 134 50"
          fill="none"
          stroke="#e2bd72"
          strokeWidth="2.5"
          strokeLinecap="round"
        />
        <path
          d="M 144 84 A 60 60 0 0 1 34 118"
          fill="none"
          stroke="#e2bd72"
          strokeWidth="2.5"
          strokeLinecap="round"
        />
      </svg>
    </div>
  );
}

export const TableFlightLayer = React.memo(function TableFlightLayer({
  flights,
  backId,
  onFlightComplete,
}: TableFlightLayerProps) {
  if (flights.length === 0) return null;

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 z-30 overflow-hidden"
    >
      {flights.map((flight) => {
        if (flight.kind === "sweep") {
          return (
            <SweepFlight
              key={flight.id}
              flight={flight}
              onDone={() => onFlightComplete(flight.id)}
            />
          );
        }
        if (flight.kind === "blind_flip") {
          return (
            <BlindFlipFlight
              key={flight.id}
              flight={flight}
              backId={backId}
              onDone={() => onFlightComplete(flight.id)}
            />
          );
        }
        if (flight.kind === "swap") {
          return (
            <SwapFlight
              key={flight.id}
              flight={flight}
              onDone={() => onFlightComplete(flight.id)}
            />
          );
        }
        return (
          <ReverseArcFlight
            key={flight.id}
            flight={flight}
            onDone={() => onFlightComplete(flight.id)}
          />
        );
      })}
    </div>
  );
});

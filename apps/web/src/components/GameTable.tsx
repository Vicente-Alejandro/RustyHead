"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRightLeft,
  Check,
  FastForward,
  Flame,
  Hand,
  HelpCircle,
  RotateCcw,
  RotateCw,
  ShieldAlert,
  Sparkles,
  Wifi,
  X,
  Zap,
} from "lucide-react";
import { AnimatePresence, domAnimation, LazyMotion, m, MotionConfig } from "motion/react";
import { MatchResultsModal } from "@/components/MatchResultsModal";
import { type FaultReaction, OpponentSeat } from "@/components/OpponentSeat";
import { PlayingCard } from "@/components/PlayingCard";
import {
  type AnchorPoint,
  type FlightEvent,
  TableFlightLayer,
} from "@/components/TableFlightLayer";
import { audioEngine } from "@/lib/audio";
import { formatLatestEventFeed, resolveEventAudio } from "@/lib/event-format";
import { DICTIONARIES, POWER_BADGES } from "@/lib/i18n";
import {
  type OnlineClientState,
  type OnlineRoomClient,
} from "@/lib/online-client";
import { FELT_CATALOG, type MatchSettlement } from "@/lib/progression";
import { RustyHeadSession } from "@/lib/wasm-engine";
import { type BotTempo, useProfileStore } from "@/store/useProfileStore";
import {
  type Card,
  type CardPower,
  type GameAction,
  type GameEvent,
  type GameSnapshot,
  type MatchConfig,
  type PlayerView,
  RANK_DISPLAY,
} from "@/types/game";

export interface OnlineTableAdapter {
  client: OnlineRoomClient;
  state: OnlineClientState;
  onLeaveRoom: () => void;
}

interface GameTableProps {
  config?: MatchConfig;
  online?: OnlineTableAdapter;
  onBackToLobby: () => void;
  onRematch: () => void;
}

interface FeltCallout {
  id: number;
  label: string;
  tone: "ember" | "gold" | "teal";
  durationMs: number;
}

interface PlayFlightVector {
  dx: number;
  dy: number;
  playedIds: number[];
  blindCardId: number | null;
  durSec: number;
}

interface TableAnchorCache {
  discard: AnchorPoint;
  draw: AnchorPoint;
  burned: AnchorPoint;
  humanHand: AnchorPoint;
  humanReserve: AnchorPoint;
  humanBlinds: Array<AnchorPoint | null>;
  seats: Map<number, AnchorPoint>;
}

const TEMPO_MS: Record<BotTempo, number> = {
  relaxed: 640,
  crisp: 360,
  turbo: 190,
};

const STRICT_BOT_REACTION_MS: Record<BotTempo, number> = {
  relaxed: 1900,
  crisp: 1350,
  turbo: 850,
};

const STRICT_HUMAN_BEAT_MS: Record<BotTempo, number> = {
  relaxed: 1050,
  crisp: 900,
  turbo: 700,
};

const COMBO_STAGGER_SEC = [0, 0.034, 0.06, 0.08];
const EASE_OUT_TUPLE: [number, number, number, number] = [0.23, 1, 0.32, 1];
const EASE_OUT_CSS = "cubic-bezier(0.23, 1, 0.32, 1)";

const QUICK_RULES_POWERS: Array<{ rank: string; power: CardPower }> = [
  { rank: "2", power: "reset" },
  { rank: "3", power: "glass" },
  { rank: "7", power: "lower_trap" },
  { rank: "8", power: "skip" },
  { rank: "10", power: "burn" },
  { rank: "J", power: "reverse" },
  { rank: "JOKER", power: "joker_dump" },
];

const SUIT_GLYPH: Record<NonNullable<Card["suit"]>, string> = {
  spades: "♠",
  hearts: "♥",
  diamonds: "♦",
  clubs: "♣",
};

function formatCardCode(card: Card): string {
  const rank = RANK_DISPLAY[card.rank];
  return card.suit ? `${rank}${SUIT_GLYPH[card.suit]}` : rank;
}

/** High-signal felt callouts reserved strictly for pivotal table swings (zero frequent noise). */
function deriveImpactCallout(
  events: GameEvent[],
  locale: "en" | "es",
): Omit<FeltCallout, "id"> | null {
  for (const ev of events) {
    if (ev.type === "fault_called") {
      if (ev.auto_audited) {
        return {
          label: locale === "es" ? "¡FALTA AL SALIR!" : "ILLEGAL FINISH!",
          tone: "ember",
          durationMs: 950,
        };
      }
      if (ev.was_valid) {
        return {
          label: locale === "es" ? `¡PILLADO! +${ev.picked_count}` : `BUSTED! +${ev.picked_count}`,
          tone: "ember",
          durationMs: 950,
        };
      }
      return {
        label:
          locale === "es"
            ? `¡FALSA ALARMA! +${ev.picked_count}`
            : `FALSE CALL! +${ev.picked_count}`,
        tone: "gold",
        durationMs: 950,
      };
    }
    if (ev.type === "blind_flip_failed") {
      const code = formatCardCode(ev.card);
      return {
        label:
          locale === "es"
            ? `¡FALLÓ ${code}! (+${ev.picked_count})`
            : `BUST ${code} (+${ev.picked_count})`,
        tone: "ember",
        durationMs: 760,
      };
    }
    if (ev.type === "blind_flip_succeeded") {
      const code = formatCardCode(ev.card);
      return {
        label: locale === "es" ? `¡A CIEGAS ${code}!` : `BLIND ${code}!`,
        tone: "teal",
        durationMs: 760,
      };
    }
    if (ev.type === "pile_burned") {
      if (ev.reason === "four_of_a_kind") {
        return {
          label: locale === "es" ? "¡4 IGUALES!" : "4-OF-A-KIND!",
          tone: "ember",
          durationMs: 760,
        };
      }
      return {
        label: locale === "es" ? "¡QUEMA!" : "BURNED!",
        tone: "ember",
        durationMs: 760,
      };
    }
    if (ev.type === "joker_dumped") {
      return {
        label:
          locale === "es"
            ? `¡JOKER +${ev.dumped_count}!`
            : `JOKER +${ev.dumped_count}!`,
        tone: "ember",
        durationMs: 760,
      };
    }
    if (ev.type === "direction_reversed") {
      return {
        label: locale === "es" ? "¡GIRO!" : "REVERSED!",
        tone: "gold",
        durationMs: 760,
      };
    }
    if (ev.type === "player_skipped") {
      return {
        label: locale === "es" ? "¡SALTA!" : "SKIPPED!",
        tone: "gold",
        durationMs: 760,
      };
    }
  }
  return null;
}

/** Shared pure bot step delay — zero spoilers (identical for legal & illegal plays). */
function computeBotStepDelayMs(
  snapshot: GameSnapshot,
  botTempo: BotTempo,
  watchFast: boolean,
): number {
  const hasDramaticBeat = snapshot.last_events.some(
    (e) =>
      e.type === "blind_flip_failed" ||
      e.type === "joker_dumped" ||
      e.type === "fault_called",
  );
  const lastPlayWasHuman = snapshot.last_events.some(
    (e) => e.type === "cards_played" && e.player_id === snapshot.human_player_id,
  );
  const baseDelay = watchFast
    ? 95
    : snapshot.rules.strict_mode
      ? lastPlayWasHuman
        ? STRICT_HUMAN_BEAT_MS[botTempo]
        : STRICT_BOT_REACTION_MS[botTempo]
      : TEMPO_MS[botTempo];
  return !watchFast && hasDramaticBeat ? Math.max(baseDelay, 950) : baseDelay;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function GameTable({ config, online, onBackToLobby, onRematch }: GameTableProps) {
  const isOnline = Boolean(online);
  const locale = useProfileStore((s) => s.locale);
  const profile = useProfileStore((s) => s.profile);
  const botTempo = useProfileStore((s) => s.botTempo);
  const recordMatch = useProfileStore((s) => s.recordMatch);

  const dict = DICTIONARIES[locale];
  const equippedFelt =
    FELT_CATALOG.find((f) => f.id === profile.equippedFelt) ?? FELT_CATALOG[0]!;

  const sessionRef = useRef<RustyHeadSession | null>(null);
  const snapshotRef = useRef<GameSnapshot | null>(null);
  const prevOnlineRevRef = useRef<number>(-1);
  const prevOnlineSnapRef = useRef<GameSnapshot | null>(null);
  const settledMatchRef = useRef<boolean>(false);
  const prevWasHumanTurnRef = useRef<boolean>(false);
  const burnTimerRef = useRef<number | null>(null);
  const victimTimerRef = useRef<number | null>(null);
  const calloutTimerRef = useRef<number | null>(null);
  const faultReactionTimerRef = useRef<number | null>(null);
  const strictIntroTimerRef = useRef<number | null>(null);
  const strictIntroShownRef = useRef<boolean>(false);
  const calloutSeqRef = useRef<number>(0);
  const flightSeqRef = useRef<number>(0);

  // Cached DOM geometry refs (measured ONLY via ResizeObserver — zero per-turn reflows!)
  const feltRef = useRef<HTMLDivElement | null>(null);
  const opponentsScrollRef = useRef<HTMLElement | null>(null);
  const centerArenaRef = useRef<HTMLDivElement | null>(null);
  const discardWellRef = useRef<HTMLDivElement | null>(null);
  const drawWellRef = useRef<HTMLDivElement | null>(null);
  const burnedWellRef = useRef<HTMLDivElement | null>(null);
  const humanHandRef = useRef<HTMLDivElement | null>(null);
  const humanReserveRef = useRef<HTMLDivElement | null>(null);
  const humanBlindRefs = useRef<Array<HTMLDivElement | null>>([null, null, null]);
  const seatRefs = useRef<Map<number, HTMLDivElement>>(new Map());
  const directionIconRef = useRef<HTMLSpanElement | null>(null);
  const calloutElRef = useRef<HTMLDivElement | null>(null);
  const strictIntroElRef = useRef<HTMLDivElement | null>(null);
  const faultDrainRef = useRef<HTMLSpanElement | null>(null);
  const turnClockRef = useRef<HTMLSpanElement | null>(null);
  const recoilAnimRef = useRef<Animation | null>(null);
  const dirAnimRef = useRef<Animation | null>(null);
  const calloutAnimRef = useRef<Animation | null>(null);
  const strictIntroAnimRef = useRef<Animation | null>(null);
  const faultDrainAnimRef = useRef<Animation | null>(null);
  const turnClockAnimRef = useRef<Animation | null>(null);

  const anchorsRef = useRef<TableAnchorCache>({
    discard: { x: 400, y: 240 },
    draw: { x: 260, y: 240 },
    burned: { x: 540, y: 240 },
    humanHand: { x: 460, y: 420 },
    humanReserve: { x: 280, y: 420 },
    humanBlinds: [null, null, null],
    seats: new Map(),
  });

  const [snapshot, setSnapshot] = useState<GameSnapshot | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [botErrorTick, setBotErrorTick] = useState<number>(0);
  const [selectedCardIds, setSelectedCardIds] = useState<number[]>([]);
  const [swapHandCardId, setSwapHandCardId] = useState<number | null>(null);
  const [swapFaceUpCardId, setSwapFaceUpCardId] = useState<number | null>(null);
  const [burnPulse, setBurnPulse] = useState(false);
  const [victimPulseId, setVictimPulseId] = useState<number | null>(null);
  const [callout, setCallout] = useState<FeltCallout | null>(null);
  const [faultReactions, setFaultReactions] = useState<Record<number, FaultReaction>>({});
  const [showStrictIntro, setShowStrictIntro] = useState(false);
  const [flights, setFlights] = useState<FlightEvent[]>([]);
  const [playFlight, setPlayFlight] = useState<PlayFlightVector>({
    dx: 0,
    dy: 44,
    playedIds: [],
    blindCardId: null,
    durSec: 0.18,
  });
  const [watchFast, setWatchFast] = useState(false);
  const [showQuickRules, setShowQuickRules] = useState(false);
  const [settlement, setSettlement] = useState<MatchSettlement | null>(null);

  snapshotRef.current = snapshot;

  const measureAnchors = useCallback(() => {
    const felt = feltRef.current;
    if (!felt) return;
    const fRect = felt.getBoundingClientRect();
    if (fRect.width === 0 || fRect.height === 0) return;

    const centerOf = (el: HTMLElement | null, fallback: AnchorPoint): AnchorPoint => {
      if (!el) return fallback;
      const r = el.getBoundingClientRect();
      return {
        x: r.left - fRect.left + r.width * 0.5,
        y: r.top - fRect.top + r.height * 0.5,
      };
    };

    const nextSeats = new Map<number, AnchorPoint>();
    seatRefs.current.forEach((el, pid) => {
      nextSeats.set(pid, centerOf(el, { x: fRect.width * 0.5, y: 72 }));
    });

    anchorsRef.current = {
      discard: centerOf(discardWellRef.current, { x: fRect.width * 0.5, y: fRect.height * 0.48 }),
      draw: centerOf(drawWellRef.current, { x: fRect.width * 0.34, y: fRect.height * 0.48 }),
      burned: centerOf(burnedWellRef.current, { x: fRect.width * 0.66, y: fRect.height * 0.48 }),
      humanHand: centerOf(humanHandRef.current, { x: fRect.width * 0.6, y: fRect.height * 0.82 }),
      humanReserve: centerOf(humanReserveRef.current, { x: fRect.width * 0.34, y: fRect.height * 0.82 }),
      humanBlinds: [0, 1, 2].map((i) =>
        humanBlindRefs.current[i]
          ? centerOf(humanBlindRefs.current[i]!, { x: fRect.width * 0.34, y: fRect.height * 0.82 })
          : null,
      ),
      seats: nextSeats,
    };
  }, []);

  const hasSnapshot = snapshot !== null;
  const snapshotPhase = snapshot?.phase ?? null;
  const snapshotEscaped = snapshot?.human_escaped ?? false;
  const hasErrorBanner = Boolean(errorMessage);

  useLayoutEffect(() => {
    if (!hasSnapshot) return;
    measureAnchors();
    const felt = feltRef.current;
    if (!felt) return;

    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined") {
      observer = new ResizeObserver(() => measureAnchors());
      observer.observe(felt);
    }
    window.addEventListener("resize", measureAnchors, { passive: true });
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", measureAnchors);
    };
  }, [hasSnapshot, snapshotPhase, snapshotEscaped, hasErrorBanner, measureAnchors]);

  const removeFlight = useCallback((id: number) => {
    setFlights((prev) => prev.filter((f) => f.id !== id));
  }, []);

  // Interruptible WAAPI felt callout animation (useLayoutEffect + per-segment easing prevents flash/warp)
  useLayoutEffect(() => {
    const el = calloutElRef.current;
    if (!callout || !el || typeof el.animate !== "function") return;

    calloutAnimRef.current?.cancel();
    const reduced = prefersReducedMotion();
    calloutAnimRef.current = el.animate(
      reduced
        ? [
            { opacity: 0, offset: 0, easing: "ease" },
            { opacity: 1, offset: 0.2, easing: "linear" },
            { opacity: 1, offset: 0.78, easing: "ease" },
            { opacity: 0, offset: 1 },
          ]
        : [
            {
              opacity: 0,
              transform: "translate3d(-50%, -44%, 0) scale(0.94)",
              offset: 0,
              easing: EASE_OUT_CSS,
            },
            {
              opacity: 1,
              transform: "translate3d(-50%, -52%, 0) scale(1.03)",
              offset: 0.24,
              easing: "linear",
            },
            {
              opacity: 1,
              transform: "translate3d(-50%, -54%, 0) scale(1)",
              offset: 0.76,
              easing: EASE_OUT_CSS,
            },
            {
              opacity: 0,
              transform: "translate3d(-50%, -64%, 0) scale(0.96)",
              offset: 1,
            },
          ],
      { duration: callout.durationMs, easing: "linear", fill: "both" },
    );
  }, [callout]);

  // 1.4s non-blocking Turn-1 felt stamp when a Strict match enters live play (auto-cancels on action/callout)
  useLayoutEffect(() => {
    const el = strictIntroElRef.current;
    if (!showStrictIntro || callout || !el || typeof el.animate !== "function") return;

    strictIntroAnimRef.current?.cancel();
    const reduced = prefersReducedMotion();
    strictIntroAnimRef.current = el.animate(
      reduced
        ? [
            { opacity: 0, offset: 0, easing: "ease" },
            { opacity: 0.94, offset: 0.16, easing: "linear" },
            { opacity: 0.94, offset: 0.8, easing: "ease" },
            { opacity: 0, offset: 1 },
          ]
        : [
            {
              opacity: 0,
              transform: "translate3d(-50%, -44%, 0) scale(0.96)",
              offset: 0,
              easing: EASE_OUT_CSS,
            },
            {
              opacity: 0.95,
              transform: "translate3d(-50%, -50%, 0) scale(1)",
              offset: 0.18,
              easing: "linear",
            },
            {
              opacity: 0.95,
              transform: "translate3d(-50%, -50%, 0) scale(1)",
              offset: 0.8,
              easing: EASE_OUT_CSS,
            },
            {
              opacity: 0,
              transform: "translate3d(-50%, -56%, 0) scale(0.97)",
              offset: 1,
            },
          ],
      { duration: 1400, easing: "linear", fill: "both" },
    );
  }, [showStrictIntro, callout]);

  // Zero-spoiler 2px reaction-window hairline on the Call Fault! stud (GPU scaleX only, lockstep with bot scheduler)
  useLayoutEffect(() => {
    const el = faultDrainRef.current;
    faultDrainAnimRef.current?.cancel();
    faultDrainAnimRef.current = null;
    if (!el) return;

    if (
      !snapshot ||
      !snapshot.rules.strict_mode ||
      snapshot.phase !== "playing" ||
      !snapshot.legal_moves.can_call_fault ||
      watchFast
    ) {
      el.style.opacity = "0";
      el.style.transform = "scaleX(0)";
      return;
    }

    const currentPlayer = snapshot.players.find(
      (p) => p.id === snapshot.current_player_id,
    );
    const botCountdownPaused =
      isOnline ||
      showQuickRules ||
      !currentPlayer ||
      currentPlayer.is_human ||
      snapshot.human_escaped;

    if (botCountdownPaused || prefersReducedMotion() || typeof el.animate !== "function") {
      el.style.opacity = "0.9";
      el.style.transform = "scaleX(1)";
      return;
    }

    const delayMs = computeBotStepDelayMs(snapshot, botTempo, watchFast);
    el.style.opacity = "0.95";
    el.style.transform = "scaleX(1)";
    faultDrainAnimRef.current = el.animate(
      [
        { transform: "scaleX(1)", opacity: 0.95 },
        { transform: "scaleX(0)", opacity: 0.55 },
      ],
      { duration: delayMs, easing: "linear", fill: "forwards" },
    );
  }, [snapshot, botTempo, watchFast, showQuickRules, isOnline]);

  // Online server-driven turn/swap countdown hairline along the walnut armrest (GPU scaleX only)
  const onlineDeadlineMs = online?.state.turnDeadlineMs ?? null;
  useLayoutEffect(() => {
    const el = turnClockRef.current;
    turnClockAnimRef.current?.cancel();
    turnClockAnimRef.current = null;
    if (!el) return;

    const mySwapPending =
      snapshot?.phase === "swap_setup" &&
      snapshot.players.find((p) => p.id === snapshot.human_player_id)?.swap_ready === false;
    const activeForMe =
      isOnline &&
      onlineDeadlineMs !== null &&
      ((snapshot?.phase === "playing" && snapshot.legal_moves.is_human_turn) || mySwapPending);

    if (!activeForMe) {
      el.style.opacity = "0";
      el.style.transform = "scaleX(0)";
      return;
    }

    const remainingMs = Math.max(200, onlineDeadlineMs - Date.now());
    if (prefersReducedMotion() || typeof el.animate !== "function") {
      el.style.opacity = "0.85";
      el.style.transform = "scaleX(1)";
      return;
    }
    el.style.opacity = "0.9";
    el.style.transform = "scaleX(1)";
    turnClockAnimRef.current = el.animate(
      [
        { transform: "scaleX(1)", opacity: 0.9 },
        { transform: "scaleX(0)", opacity: 0.45 },
      ],
      { duration: remainingMs, easing: "linear", fill: "forwards" },
    );
  }, [isOnline, onlineDeadlineMs, snapshot]);

  useEffect(() => {
    return () => {
      if (burnTimerRef.current !== null) window.clearTimeout(burnTimerRef.current);
      if (victimTimerRef.current !== null) window.clearTimeout(victimTimerRef.current);
      if (calloutTimerRef.current !== null) window.clearTimeout(calloutTimerRef.current);
      if (faultReactionTimerRef.current !== null) {
        window.clearTimeout(faultReactionTimerRef.current);
      }
      if (strictIntroTimerRef.current !== null) {
        window.clearTimeout(strictIntroTimerRef.current);
      }
      recoilAnimRef.current?.cancel();
      dirAnimRef.current?.cancel();
      calloutAnimRef.current?.cancel();
      strictIntroAnimRef.current?.cancel();
      faultDrainAnimRef.current?.cancel();
      turnClockAnimRef.current?.cancel();
    };
  }, []);

  // Return music cleanly to the calm Lobby theme whenever leaving the table (including header nav).
  useEffect(() => {
    return () => {
      audioEngine.setIntensity("lobby");
    };
  }, []);

  const triggerMatRecoil = useCallback(() => {
    if (prefersReducedMotion()) return;
    const el = centerArenaRef.current;
    if (!el || typeof el.animate !== "function") return;
    recoilAnimRef.current?.cancel();
    recoilAnimRef.current = el.animate(
      [
        { transform: "translate3d(0, 0, 0)", easing: EASE_OUT_CSS },
        { transform: "translate3d(-3px, 2px, 0)", easing: "linear" },
        { transform: "translate3d(3px, -2px, 0)", easing: "linear" },
        { transform: "translate3d(-1.5px, 1px, 0)", easing: EASE_OUT_CSS },
        { transform: "translate3d(0, 0, 0)" },
      ],
      { duration: 180, easing: "linear" },
    );
  }, []);

  const triggerFeedbackForSnapshot = useCallback(
    (prev: GameSnapshot | null, next: GameSnapshot) => {
      const audio = resolveEventAudio(next.last_events, next.human_player_id);
      if (audio) {
        audioEngine.play(audio.cue, audio.intensity);
      }

      const reduced = prefersReducedMotion();
      const isTurbo = botTempo === "turbo";
      const anchors = anchorsRef.current;

      const seatOrigin = (pid: number, zone?: string): AnchorPoint => {
        if (pid === next.human_player_id) {
          return zone === "face_up" || zone === "face_down"
            ? anchors.humanReserve
            : anchors.humanHand;
        }
        return anchors.seats.get(pid) ?? { x: anchors.discard.x, y: 72 };
      };

      const blindWin = next.last_events.find((e) => e.type === "blind_flip_succeeded");
      const blindWinCardId =
        blindWin && blindWin.type === "blind_flip_succeeded" ? blindWin.card.id : null;

      // 1. True Seat-Origin Card Flight Vector (cards_played)
      const playEvent = next.last_events.find((e) => e.type === "cards_played");
      if (playEvent && playEvent.type === "cards_played") {
        const src = seatOrigin(playEvent.player_id, playEvent.from_zone);
        const dx = reduced ? 0 : clamp(src.x - anchors.discard.x, -340, 340);
        const dy = reduced ? 0 : clamp(src.y - anchors.discard.y, -240, 240);
        const dist = Math.hypot(dx, dy);
        const baseMs = clamp(dist * 0.34, 150, 225);
        const clampedMs = reduced
          ? 120
          : watchFast
            ? 65
            : isTurbo
              ? Math.min(baseMs, 115)
              : baseMs;

        setPlayFlight({
          dx,
          dy,
          playedIds: playEvent.cards.map((c) => c.id),
          blindCardId: !watchFast && !reduced ? blindWinCardId : null,
          durSec: clampedMs / 1000,
        });

        if (playEvent.cards.length >= 3 && !watchFast) {
          triggerMatRecoil();
        }
      }

      // 2. High-signal felt callout (strictly rare events)
      const nextCallout = deriveImpactCallout(next.last_events, locale);
      if (nextCallout && !watchFast) {
        if (strictIntroTimerRef.current !== null) {
          window.clearTimeout(strictIntroTimerRef.current);
          strictIntroTimerRef.current = null;
        }
        strictIntroAnimRef.current?.cancel();
        setShowStrictIntro(false);

        if (calloutTimerRef.current !== null) {
          window.clearTimeout(calloutTimerRef.current);
        }
        calloutSeqRef.current += 1;
        setCallout({ id: calloutSeqRef.current, ...nextCallout });
        calloutTimerRef.current = window.setTimeout(() => {
          setCallout(null);
          calloutTimerRef.current = null;
        }, nextCallout.durationMs + 20);
      }

      // Collect all flights for this turn in one batch so same-turn combos (e.g. blind 10 -> burn) never erase each other
      const allowFlights = !watchFast && !reduced;
      const sweepDur = isTurbo ? 135 : 230;
      const flipScale = isTurbo ? 0.65 : 1.0;
      const turnFlights: FlightEvent[] = [];
      let clearPriorTurns = false;

      // 3. Swap Cross-Slide (swap_performed)
      const swapEv = next.last_events.find((e) => e.type === "swap_performed");
      if (swapEv && swapEv.type === "swap_performed" && allowFlights) {
        flightSeqRef.current += 1;
        turnFlights.push({
          id: flightSeqRef.current,
          kind: "swap",
          handCard: swapEv.hand_card,
          faceUpCard: swapEv.face_up_card,
          handAnchor: anchors.humanHand,
          reserveAnchor: anchors.humanReserve,
        });
      }

      // 4. 3D Blind-Card Flip Reveal (blind_flip_succeeded / blind_flip_failed)
      if (blindWin && blindWin.type === "blind_flip_succeeded" && allowFlights) {
        const fromPt =
          blindWin.player_id === next.human_player_id
            ? (anchors.humanBlinds[blindWin.slot_index] ?? anchors.humanReserve)
            : seatOrigin(blindWin.player_id);
        flightSeqRef.current += 1;
        turnFlights.push({
          id: flightSeqRef.current,
          kind: "blind_flip",
          card: blindWin.card,
          from: fromPt,
          center: anchors.discard,
          bustTo: null,
          durationScale: flipScale,
        });
      }

      const blindFail = next.last_events.find((e) => e.type === "blind_flip_failed");
      if (blindFail && blindFail.type === "blind_flip_failed" && allowFlights) {
        clearPriorTurns = true;
        const isHuman = blindFail.player_id === next.human_player_id;
        const fromPt = isHuman
          ? (anchors.humanBlinds[blindFail.slot_index] ?? anchors.humanReserve)
          : seatOrigin(blindFail.player_id);
        const bustTo = seatOrigin(blindFail.player_id, "hand");
        flightSeqRef.current += 1;
        turnFlights.push({
          id: flightSeqRef.current,
          kind: "blind_flip",
          card: blindFail.card,
          from: fromPt,
          center: anchors.discard,
          bustTo,
          durationScale: flipScale,
        });
        const prevCards = prev?.play_pile_preview ?? [];
        if (prevCards.length > 0) {
          flightSeqRef.current += 1;
          turnFlights.push({
            id: flightSeqRef.current,
            kind: "sweep",
            cards: prevCards.slice(-4),
            from: anchors.discard,
            to: bustTo,
            durationMs: sweepDur,
          });
        }
      }

      // 5. Physical Burn Sweep + WAAPI Discard-Mat Recoil (pile_burned)
      const burned = next.last_events.some((e) => e.type === "pile_burned");
      if (burned) {
        clearPriorTurns = true;
        if (!watchFast) {
          if (burnTimerRef.current !== null) window.clearTimeout(burnTimerRef.current);
          setBurnPulse(true);
          burnTimerRef.current = window.setTimeout(() => {
            setBurnPulse(false);
            burnTimerRef.current = null;
          }, 300);
          triggerMatRecoil();
        }
        if (allowFlights) {
          const prevCards = prev?.play_pile_preview ?? [];
          const playedCards =
            playEvent && playEvent.type === "cards_played" ? playEvent.cards : [];
          const burnCards = [...prevCards.slice(-3), ...playedCards.slice(-1)].slice(-4);
          if (burnCards.length > 0) {
            flightSeqRef.current += 1;
            turnFlights.push({
              id: flightSeqRef.current,
              kind: "sweep",
              cards: burnCards,
              from: anchors.discard,
              to: anchors.burned,
              charred: true,
              durationMs: sweepDur,
            });
          }
        }
      }

      // 6. Pile Sweep into Hand / Seat on Fault Call, Pickup, or Joker Dump
      const faultEvent = next.last_events.find((e) => e.type === "fault_called");
      const dumpEvent = next.last_events.find((e) => e.type === "joker_dumped");
      if (faultEvent && faultEvent.type === "fault_called") {
        clearPriorTurns = true;
        if (!watchFast) {
          triggerMatRecoil();
          const reactions: Record<number, FaultReaction> = {};
          if (faultEvent.auto_audited) {
            if (faultEvent.penalized_player_id !== next.human_player_id) {
              reactions[faultEvent.penalized_player_id] = {
                text: locale === "es" ? "¡No se sale así!" : "Foul finish!",
                tone: "ember",
              };
            }
          } else if (faultEvent.was_valid) {
            if (faultEvent.offender_player_id !== next.human_player_id) {
              reactions[faultEvent.offender_player_id] = {
                text: locale === "es" ? "¡Me pillaron!" : "Caught!",
                tone: "ember",
              };
            }
            if (faultEvent.caller_player_id !== next.human_player_id) {
              reactions[faultEvent.caller_player_id] = {
                text: locale === "es" ? "¡Te vi!" : "Spotted!",
                tone: "gold",
              };
            }
          } else if (faultEvent.offender_player_id !== next.human_player_id) {
            reactions[faultEvent.offender_player_id] = {
              text: locale === "es" ? "¡Era legal!" : "Clean!",
              tone: "emerald",
            };
          }

          if (Object.keys(reactions).length > 0) {
            if (faultReactionTimerRef.current !== null) {
              window.clearTimeout(faultReactionTimerRef.current);
            }
            setFaultReactions(reactions);
            faultReactionTimerRef.current = window.setTimeout(() => {
              setFaultReactions({});
              faultReactionTimerRef.current = null;
            }, 1100);
          }
        }
        if (victimTimerRef.current !== null) window.clearTimeout(victimTimerRef.current);
        setVictimPulseId(faultEvent.penalized_player_id);
        victimTimerRef.current = window.setTimeout(() => {
          setVictimPulseId(null);
          victimTimerRef.current = null;
        }, 620);

        if (allowFlights) {
          const prevCards = prev?.play_pile_preview ?? [];
          const playedCards =
            playEvent && playEvent.type === "cards_played" ? playEvent.cards : [];
          const sweepCards = [...prevCards.slice(-3), ...playedCards.slice(-1)].slice(-4);
          if (sweepCards.length > 0) {
            flightSeqRef.current += 1;
            turnFlights.push({
              id: flightSeqRef.current,
              kind: "sweep",
              cards: sweepCards,
              from: anchors.discard,
              to: seatOrigin(faultEvent.penalized_player_id, "hand"),
              durationMs: sweepDur,
            });
          }
        }
      } else if (dumpEvent && dumpEvent.type === "joker_dumped") {
        clearPriorTurns = true;
        if (victimTimerRef.current !== null) window.clearTimeout(victimTimerRef.current);
        setVictimPulseId(dumpEvent.victim_player_id);
        victimTimerRef.current = window.setTimeout(() => {
          setVictimPulseId(null);
          victimTimerRef.current = null;
        }, 560);

        if (allowFlights && prev && prev.play_pile_preview.length > 0) {
          flightSeqRef.current += 1;
          turnFlights.push({
            id: flightSeqRef.current,
            kind: "sweep",
            cards: prev.play_pile_preview.slice(-4),
            from: anchors.discard,
            to: seatOrigin(dumpEvent.victim_player_id, "hand"),
            durationMs: sweepDur,
          });
        }
      } else {
        const pickEvent = next.last_events.find((e) => e.type === "pile_picked_up");
        if (pickEvent && pickEvent.type === "pile_picked_up" && !blindFail) {
          clearPriorTurns = true;
          if (allowFlights && prev && prev.play_pile_preview.length > 0) {
            flightSeqRef.current += 1;
            turnFlights.push({
              id: flightSeqRef.current,
              kind: "sweep",
              cards: prev.play_pile_preview.slice(-4),
              from: anchors.discard,
              to: seatOrigin(pickEvent.player_id, "hand"),
              durationMs: sweepDur,
            });
          }
        }
      }

      // 7. Direction Reversal Icon Spin + Subtle Transient Brass Arc
      const revEvent = next.last_events.find((e) => e.type === "direction_reversed");
      if (revEvent && revEvent.type === "direction_reversed" && allowFlights) {
        const iconEl = directionIconRef.current;
        if (iconEl && typeof iconEl.animate === "function") {
          dirAnimRef.current?.cancel();
          const dir = revEvent.new_direction === "clockwise" ? 1 : -1;
          dirAnimRef.current = iconEl.animate(
            [
              { transform: `rotate(${-dir * 180}deg)` },
              { transform: "rotate(0deg)" },
            ],
            { duration: 220, easing: EASE_OUT_CSS },
          );
        }
        flightSeqRef.current += 1;
        turnFlights.push({
          id: flightSeqRef.current,
          kind: "reverse_arc",
          center: anchors.discard,
          clockwise: revEvent.new_direction === "clockwise",
        });
      }

      if (turnFlights.length > 0) {
        const limit = isTurbo ? 2 : 4;
        setFlights((prevFlights) => {
          const base = clearPriorTurns ? [] : prevFlights;
          return [...base, ...turnFlights].slice(-Math.max(limit, turnFlights.length));
        });
      } else if (clearPriorTurns) {
        setFlights([]);
      }
    },
    [botTempo, locale, watchFast, triggerMatRecoil],
  );

  // Initialize offline WASM match session whenever config changes (skipped in online mode).
  useEffect(() => {
    if (isOnline || !config) return;
    let cancelled = false;
    settledMatchRef.current = false;
    prevWasHumanTurnRef.current = false;
    strictIntroShownRef.current = false;
    if (strictIntroTimerRef.current !== null) {
      window.clearTimeout(strictIntroTimerRef.current);
      strictIntroTimerRef.current = null;
    }
    if (faultReactionTimerRef.current !== null) {
      window.clearTimeout(faultReactionTimerRef.current);
      faultReactionTimerRef.current = null;
    }
    strictIntroAnimRef.current?.cancel();
    setSnapshot(null);
    setSettlement(null);
    setWatchFast(false);
    setSelectedCardIds([]);
    setSwapHandCardId(null);
    setSwapFaceUpCardId(null);
    setCallout(null);
    setFaultReactions({});
    setShowStrictIntro(false);
    setFlights([]);
    setErrorMessage(null);
    audioEngine.setIntensity("normal", { strict: config.rules.strict_mode });

    RustyHeadSession.create(config)
      .then(({ session, snapshot: initialSnapshot }) => {
        if (cancelled) {
          session.dispose();
          return;
        }
        sessionRef.current?.dispose();
        sessionRef.current = session;
        setSnapshot(initialSnapshot);
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setErrorMessage(
            err instanceof Error ? err.message : "Failed to initialize game table.",
          );
        }
      });

    return () => {
      cancelled = true;
      sessionRef.current?.dispose();
      sessionRef.current = null;
    };
  }, [config, isOnline]);

  // Synchronize incoming authoritative server snapshots in online mode.
  const onlineSnap = online?.state.snapshot ?? null;
  const onlineRev = online?.state.rev ?? 0;
  const onlineLastError = online?.state.lastError ?? null;

  useEffect(() => {
    if (!isOnline || !onlineSnap) return;
    if (onlineRev === prevOnlineRevRef.current && prevOnlineSnapRef.current !== null) {
      return;
    }
    const prev = prevOnlineSnapRef.current;
    // Detect fresh rematch start cleanly
    if (prev && prev.phase === "finished" && onlineSnap.phase !== "finished") {
      settledMatchRef.current = false;
      prevWasHumanTurnRef.current = false;
      strictIntroShownRef.current = false;
      setSettlement(null);
      setCallout(null);
      setFaultReactions({});
      setShowStrictIntro(false);
      setFlights([]);
    }
    prevOnlineRevRef.current = onlineRev;
    prevOnlineSnapRef.current = onlineSnap;
    setSelectedCardIds([]);
    setSwapHandCardId(null);
    setSwapFaceUpCardId(null);
    setErrorMessage(null);
    setSnapshot(onlineSnap);
    if (prev) {
      triggerFeedbackForSnapshot(prev, onlineSnap);
    } else {
      audioEngine.setIntensity("normal", { strict: onlineSnap.rules.strict_mode });
    }
  }, [isOnline, onlineSnap, onlineRev, triggerFeedbackForSnapshot]);

  useEffect(() => {
    if (!isOnline || !onlineLastError) return;
    if (onlineLastError.code === "stale_action") {
      return;
    }
    setErrorMessage(onlineLastError.message);
  }, [isOnline, onlineLastError]);

  // Switch between match groove & endgame intensity automatically.
  useEffect(() => {
    if (!snapshot) return;
    const anyBlind = snapshot.players.some(
      (p) => p.active_zone === "face_down" && p.finish_rank === null,
    );
    audioEngine.setIntensity(anyBlind ? "endgame" : "normal", {
      strict: snapshot.rules.strict_mode,
    });

    if (
      snapshot.rules.strict_mode &&
      snapshot.phase === "playing" &&
      snapshot.stats.total_turns === 0 &&
      !strictIntroShownRef.current
    ) {
      strictIntroShownRef.current = true;
      setShowStrictIntro(true);
      if (strictIntroTimerRef.current !== null) {
        window.clearTimeout(strictIntroTimerRef.current);
      }
      strictIntroTimerRef.current = window.setTimeout(() => {
        setShowStrictIntro(false);
        strictIntroTimerRef.current = null;
      }, 1420);
    }

    const nowHumanTurn =
      snapshot.phase === "playing" && snapshot.legal_moves.is_human_turn;
    if (nowHumanTurn && !prevWasHumanTurnRef.current) {
      audioEngine.play("turn_chime");
    }
    prevWasHumanTurnRef.current = nowHumanTurn;
  }, [snapshot]);

  // Settle XP, stats, achievements, and contracts once when a match finishes.
  useEffect(() => {
    if (snapshot?.phase === "finished" && !settledMatchRef.current) {
      settledMatchRef.current = true;
      const result = recordMatch(snapshot);
      setSettlement(result);
    }
  }, [snapshot, recordMatch]);

  const dispatchAction = useCallback(
    (action: GameAction) => {
      if (action.type !== "swap_card" && action.type !== "confirm_setup") {
        if (strictIntroTimerRef.current !== null) {
          window.clearTimeout(strictIntroTimerRef.current);
          strictIntroTimerRef.current = null;
        }
        strictIntroAnimRef.current?.cancel();
        setShowStrictIntro(false);
      }
      if (online) {
        setSelectedCardIds([]);
        setSwapHandCardId(null);
        setSwapFaceUpCardId(null);
        setErrorMessage(null);
        online.client.sendGameAction(action, online.state.rev);
        return;
      }
      const session = sessionRef.current;
      if (!session) return;
      try {
        const prev = snapshotRef.current;
        const next = session.applyAction(action);
        setSelectedCardIds([]);
        setSwapHandCardId(null);
        setSwapFaceUpCardId(null);
        setErrorMessage(null);
        setSnapshot(next);
        triggerFeedbackForSnapshot(prev, next);
      } catch (err: unknown) {
        setErrorMessage(err instanceof Error ? err.message : "Invalid action.");
      }
    },
    [online, triggerFeedbackForSnapshot],
  );

  const handleInstantFinish = useCallback(() => {
    audioEngine.play("ui_click");
    const session = sessionRef.current;
    if (!session) return;
    try {
      const prev = snapshotRef.current;
      setFlights([]);
      const next = session.simulateToFinish();
      setErrorMessage(null);
      setSnapshot(next);
      triggerFeedbackForSnapshot(prev, next);
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error ? err.message : "Simulation failed.");
    }
  }, [triggerFeedbackForSnapshot]);

  // Automated bot turn scheduler (offline WASM only — server paces bots authoritatively online).
  useEffect(() => {
    if (isOnline) return;
    if (!snapshot || snapshot.phase !== "playing" || showQuickRules) return;
    const currentPlayer = snapshot.players.find(
      (p) => p.id === snapshot.current_player_id,
    );
    if (!currentPlayer || currentPlayer.is_human) return;
    if (snapshot.human_escaped && !watchFast) return;

    const delay = computeBotStepDelayMs(snapshot, botTempo, watchFast);
    const timer = window.setTimeout(() => {
      const session = sessionRef.current;
      if (!session) return;
      try {
        const prev = snapshotRef.current;
        const next = session.stepBot();
        setErrorMessage(null);
        setSnapshot(next);
        triggerFeedbackForSnapshot(prev, next);
      } catch (err: unknown) {
        setErrorMessage(err instanceof Error ? err.message : "Bot turn error.");
      }
    }, delay);

    return () => window.clearTimeout(timer);
  }, [isOnline, snapshot, botTempo, watchFast, showQuickRules, botErrorTick, triggerFeedbackForSnapshot]);

  const humanPlayer = useMemo(() => {
    if (!snapshot) return null;
    if (snapshot.human_player_id !== null) {
      return snapshot.players.find((p) => p.id === snapshot.human_player_id) ?? null;
    }
    return snapshot.players.find((p) => p.is_human) ?? null;
  }, [snapshot]);

  const opponents = useMemo(() => {
    if (!snapshot) return [];
    const n = snapshot.players.length;
    const selfIdx = snapshot.players.findIndex((p) => p.id === snapshot.human_player_id);
    if (selfIdx === -1) {
      return snapshot.players.filter((p) => !p.is_human);
    }
    const ordered: PlayerView[] = [];
    for (let step = 1; step < n; step++) {
      ordered.push(snapshot.players[(selfIdx + step) % n]!);
    }
    return ordered;
  }, [snapshot]);

  const playableSet = useMemo(
    () => new Set(snapshot?.legal_moves.playable_card_ids ?? []),
    [snapshot],
  );

  const activeZoneCards: Card[] = useMemo(() => {
    if (!humanPlayer) return [];
    if (humanPlayer.active_zone === "hand") return humanPlayer.hand;
    if (humanPlayer.active_zone === "face_up") return humanPlayer.face_up;
    return [];
  }, [humanPlayer]);

  const handleCardClick = useCallback(
    (card: Card, zone: "hand" | "face_up") => {
      if (!snapshot || !humanPlayer) return;

      if (snapshot.phase === "swap_setup") {
        if (humanPlayer.swap_ready) return;
        if (zone === "hand") {
          if (swapFaceUpCardId !== null) {
            dispatchAction({
              type: "swap_card",
              player_id: humanPlayer.id,
              hand_card_id: card.id,
              face_up_card_id: swapFaceUpCardId,
            });
          } else {
            audioEngine.play("card_select");
            setSwapHandCardId((prev) => (prev === card.id ? null : card.id));
          }
        } else {
          if (swapHandCardId !== null) {
            dispatchAction({
              type: "swap_card",
              player_id: humanPlayer.id,
              hand_card_id: swapHandCardId,
              face_up_card_id: card.id,
            });
          } else {
            audioEngine.play("card_select");
            setSwapFaceUpCardId((prev) => (prev === card.id ? null : card.id));
          }
        }
        return;
      }

      if (
        snapshot.phase !== "playing" ||
        !snapshot.legal_moves.is_human_turn ||
        humanPlayer.active_zone !== zone ||
        !playableSet.has(card.id)
      ) {
        return;
      }

      audioEngine.play("card_select");
      setSelectedCardIds((prev) => {
        if (prev.includes(card.id)) {
          return prev.filter((id) => id !== card.id);
        }
        if (prev.length === 0) {
          return [card.id];
        }
        const firstCard = activeZoneCards.find((c) => c.id === prev[0]);
        if (firstCard && firstCard.rank === card.rank) {
          return [...prev, card.id];
        }
        return [card.id];
      });
    },
    [
      snapshot,
      humanPlayer,
      swapHandCardId,
      swapFaceUpCardId,
      playableSet,
      activeZoneCards,
      dispatchAction,
    ],
  );

  const handleCardDoubleClick = useCallback(
    (card: Card, zone: "hand" | "face_up") => {
      if (
        !snapshot ||
        !humanPlayer ||
        snapshot.phase !== "playing" ||
        !snapshot.legal_moves.is_human_turn ||
        humanPlayer.active_zone !== zone ||
        !playableSet.has(card.id)
      ) {
        return;
      }
      dispatchAction({
        type: "play_cards",
        player_id: humanPlayer.id,
        card_ids: [card.id],
      });
    },
    [snapshot, humanPlayer, playableSet, dispatchAction],
  );

  const handlePlaySelected = useCallback(() => {
    if (!snapshot || !humanPlayer || selectedCardIds.length === 0) return;
    dispatchAction({
      type: "play_cards",
      player_id: humanPlayer.id,
      card_ids: selectedCardIds,
    });
  }, [snapshot, humanPlayer, selectedCardIds, dispatchAction]);

  const handleSelectAllMatching = useCallback(() => {
    if (selectedCardIds.length === 0) return;
    const first = activeZoneCards.find((c) => c.id === selectedCardIds[0]);
    if (!first) return;
    const allIds = activeZoneCards
      .filter((c) => c.rank === first.rank && playableSet.has(c.id))
      .map((c) => c.id);
    audioEngine.play("card_select");
    setSelectedCardIds(allIds);
  }, [selectedCardIds, activeZoneCards, playableSet]);

  // Global keyboard shortcuts — zero animation overhead, cleanly yield to focused controls.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!snapshot || !humanPlayer) return;

      if (e.key === "Escape") {
        if (showQuickRules) {
          audioEngine.play("modal_close");
          setShowQuickRules(false);
          return;
        }
        setSelectedCardIds([]);
        setSwapHandCardId(null);
        setSwapFaceUpCardId(null);
        return;
      }

      if (showQuickRules) return;

      const isOnInteractiveControl =
        e.target instanceof HTMLElement &&
        Boolean(
          e.target.closest(
            "input, textarea, select, button, a, [role='button'], [role='menuitem'], [contenteditable='true']",
          ),
        );

      if (e.key === "Enter" && !isOnInteractiveControl) {
        if (snapshot.phase === "swap_setup") {
          if (humanPlayer.swap_ready || swapHandCardId !== null || swapFaceUpCardId !== null) return;
          e.preventDefault();
          audioEngine.play("ui_click");
          dispatchAction({ type: "confirm_setup", player_id: humanPlayer.id });
        } else if (selectedCardIds.length > 0 && snapshot.legal_moves.is_human_turn) {
          e.preventDefault();
          handlePlaySelected();
        }
      } else if (
        (e.key === "f" || e.key === "F") &&
        !isOnInteractiveControl &&
        snapshot.phase === "playing" &&
        snapshot.legal_moves.can_call_fault
      ) {
        e.preventDefault();
        dispatchAction({ type: "call_fault", caller_player_id: humanPlayer.id });
      } else if (
        (e.key === "p" || e.key === "P") &&
        !isOnInteractiveControl &&
        snapshot.phase === "playing" &&
        snapshot.legal_moves.is_human_turn &&
        snapshot.legal_moves.can_pick_up_pile
      ) {
        e.preventDefault();
        dispatchAction({ type: "pick_up_pile", player_id: humanPlayer.id });
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    snapshot,
    humanPlayer,
    selectedCardIds,
    swapHandCardId,
    swapFaceUpCardId,
    showQuickRules,
    dispatchAction,
    handlePlaySelected,
  ]);

  // Auto-scroll active opponent into view on narrow mobile strips (respecting reduced motion).
  useEffect(() => {
    if (!snapshot || snapshot.phase !== "playing" || watchFast) return;
    if (typeof window === "undefined" || window.innerWidth >= 640) return;
    const el = seatRefs.current.get(snapshot.current_player_id);
    if (el) {
      el.scrollIntoView({
        behavior: prefersReducedMotion() ? "auto" : "smooth",
        inline: "center",
        block: "nearest",
      });
    }
  }, [snapshot?.current_player_id, snapshot?.phase, snapshot, watchFast]);

  if (errorMessage && !snapshot) {
    return (
      <div className="poker-room-floor flex flex-1 flex-col items-center justify-center p-8 text-center">
        <ShieldAlert className="h-10 w-10 text-[#dc4a24]" aria-hidden="true" />
        <p className="mt-3 font-display text-xl font-bold text-[#f4efe4]">
          {locale === "es" ? "Error de mesa" : "Table Error"}
        </p>
        <p className="mt-1 max-w-md text-sm text-[#cbbda3]">{errorMessage}</p>
        <button
          type="button"
          onClick={() => {
            audioEngine.play("ui_click");
            onBackToLobby();
          }}
          className="mt-5 min-h-[44px] rounded-lg bg-[#a94712] px-4 py-2 text-sm font-semibold text-[#fffbf4] hover:bg-[#bd5217]"
        >
          {dict.table.backToLobby}
        </button>
      </div>
    );
  }

  if (!snapshot || !humanPlayer) {
    return (
      <div
        data-strict={
          (config?.rules.strict_mode || online?.state.room?.rules.strict_mode)
            ? "true"
            : undefined
        }
        className="poker-room-floor flex flex-1 items-center justify-center p-12 text-sm text-[#cbbda3]"
      >
        {locale === "es" ? "Repartiendo cartas..." : "Dealing cards..."}
      </div>
    );
  }

  const constraint = snapshot.pile_constraint;
  const isGlassTop =
    snapshot.rules.three_is_glass &&
    constraint.top_card?.rank === "three" &&
    constraint.effective_rank !== null;

  const constraintSymbol =
    constraint.mode === "any"
      ? dict.table.constraintAny
      : constraint.mode === "at_most_seven"
        ? dict.table.constraintAtMostSeven
        : constraint.effective_rank
          ? isGlassTop
            ? `3 → ≥ ${RANK_DISPLAY[constraint.effective_rank]}`
            : dict.table.constraintAtLeast(constraint.effective_rank)
          : dict.table.constraintAny;

  const isStrict = snapshot.rules.strict_mode;
  const feedText = formatLatestEventFeed(
    snapshot.last_events,
    snapshot.players,
    locale,
    isStrict,
  );

  const selectedRank = selectedCardIds.length
    ? activeZoneCards.find((c) => c.id === selectedCardIds[0])?.rank ?? null
    : null;
  const matchingPlayableCount = selectedRank
    ? activeZoneCards.filter(
        (c) => c.rank === selectedRank && playableSet.has(c.id),
      ).length
    : 0;

  const opponentContainerClass =
    opponents.length >= 3
      ? "flex gap-3 overflow-x-auto pb-1 pr-6 snap-x [mask-image:linear-gradient(to_right,black_88%,transparent)] sm:[mask-image:none] sm:pr-0 sm:grid sm:overflow-visible sm:pb-0 " +
        (opponents.length === 3
          ? "sm:grid-cols-3 max-w-3xl mx-auto"
          : opponents.length === 4
            ? "sm:grid-cols-2 md:grid-cols-4 max-w-5xl mx-auto"
            : "sm:grid-cols-3 xl:grid-cols-5 max-w-[1180px] mx-auto")
      : opponents.length === 1
        ? "grid grid-cols-1 max-w-[240px] mx-auto"
        : "grid grid-cols-2 max-w-xl mx-auto gap-4";

  const handCount = humanPlayer.hand.length;
  const handSpacingClass =
    handCount > 12
      ? "-space-x-12 sm:-space-x-14"
      : handCount > 8
        ? "-space-x-10 sm:-space-x-11"
        : handCount > 5
          ? "-space-x-8 sm:-space-x-5"
          : handCount >= 4
            ? "-space-x-5 sm:space-x-0 sm:gap-2.5"
            : "gap-2 sm:gap-2.5";

  const isHumanPlayingTurn =
    snapshot.phase === "playing" && snapshot.legal_moves.is_human_turn;

  return (
    <LazyMotion features={domAnimation}>
      <MotionConfig reducedMotion="user">
        <div
          data-strict={isStrict ? "true" : undefined}
          className="poker-room-floor flex flex-1 flex-col items-center justify-between px-2 py-2.5 sm:px-5 sm:py-3"
        >
          {/* Floating Top Parlor Utility Strip (above the leather bolster) */}
          <div className="relative z-20 mx-auto mb-2.5 flex w-full max-w-7xl flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => {
                audioEngine.play("ui_click");
                if (online) online.onLeaveRoom();
                else onBackToLobby();
              }}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full border border-[rgba(212,168,87,0.28)] bg-[#140e0a]/90 px-3.5 text-xs font-semibold text-[#e6dac3] shadow-sm transition-colors hover:border-[#d4a857]/65 hover:text-white"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              {online ? dict.online.leaveRoom : dict.table.backToLobby}
            </button>

            <div
              role="status"
              aria-live="polite"
              className="order-3 w-full truncate rounded-full border border-[rgba(212,168,87,0.24)] bg-[#140e0a]/88 px-4 py-1.5 text-center text-xs font-medium text-[#f4efe4] shadow-sm sm:order-2 sm:w-auto sm:max-w-xl"
            >
              {feedText}
            </div>

            <div className="order-2 flex items-center gap-1.5 sm:order-3">
              {online?.state.room ? (
                <span
                  className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-full border px-3 font-mono-tabular text-[11px] font-bold tracking-wider ${
                    online.state.status === "reconnecting"
                      ? "border-[#fbbf24]/60 bg-[#2e1e09]/92 text-[#fde68a]"
                      : "border-[#d4a857]/35 bg-[#140e0a]/90 text-[#e2bd72]"
                  }`}
                >
                  <Wifi className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>
                    {online.state.status === "reconnecting"
                      ? dict.online.reconnectingBanner
                      : online.state.room.code}
                  </span>
                </span>
              ) : null}
              {isStrict ? (
                <span className="inline-flex min-h-[38px] items-center gap-1 rounded-full border border-[#fb923c]/55 bg-[#2e1107]/92 px-3 font-mono-tabular text-[11px] font-bold tracking-wider text-[#fed7aa]">
                  <Flame className="h-3.5 w-3.5 text-[#fb923c]" aria-hidden="true" />
                  {dict.table.strictBadge}
                </span>
              ) : null}

              <span
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full border border-[rgba(212,168,87,0.28)] bg-[#140e0a]/90 px-3 text-xs font-medium text-[#cbbda3]"
                title={
                  snapshot.direction === "clockwise"
                    ? dict.table.directionCw
                    : dict.table.directionCcw
                }
              >
                <span ref={directionIconRef} className="inline-flex">
                  {snapshot.direction === "clockwise" ? (
                    <RotateCw className="h-3.5 w-3.5 text-[#d4a857]" aria-hidden="true" />
                  ) : (
                    <RotateCcw className="h-3.5 w-3.5 text-[#d4a857]" aria-hidden="true" />
                  )}
                </span>
                <span className="hidden sm:inline">
                  {snapshot.direction === "clockwise"
                    ? dict.table.directionCw
                    : dict.table.directionCcw}
                </span>
              </span>

              <button
                type="button"
                onClick={() => {
                  audioEngine.play("modal_open");
                  setShowQuickRules(true);
                }}
                className="inline-flex min-h-[38px] min-w-[38px] items-center justify-center gap-1.5 rounded-full border border-[rgba(212,168,87,0.28)] bg-[#140e0a]/90 px-3 text-xs font-semibold text-[#e6dac3] transition-colors hover:border-[#d4a857]/65 hover:text-white"
                aria-label={locale === "es" ? "Ver reglas" : "Open rules"}
                title={locale === "es" ? "Reglas" : "Rules"}
              >
                <HelpCircle className="h-4 w-4 text-[#d4a857]" aria-hidden="true" />
                <span className="hidden md:inline">
                  {locale === "es" ? "Reglas" : "Rules"}
                </span>
              </button>
            </div>
          </div>

          {/* Authentic Stadium-Oval Poker Table: Bolstered Leather Rail -> Brass Bezel -> Wool Baize Felt */}
          <div className="poker-table-rail mx-auto flex w-full max-w-[1340px] flex-1 flex-col">
            <div className="poker-table-bezel flex flex-1 flex-col">
              <div
                ref={feltRef}
                className="poker-table-felt flex flex-1 flex-col justify-between px-4 py-5 sm:px-9 sm:py-7 lg:px-14 lg:py-9"
                style={
                  {
                    "--felt-center": equippedFelt.centerColor,
                    "--felt-edge": equippedFelt.edgeColor,
                  } as React.CSSProperties
                }
              >
                {/* GPU-Only Spatial Flight Layer (pile sweeps, 3D blind flips, swaps, reverse arcs) */}
                <TableFlightLayer
                  flights={flights}
                  backId={profile.equippedCardBack}
                  onFlightComplete={removeFlight}
                />

                {/* Upper Felt Arc: Seated Opponents directly on the baize */}
                <section
                  ref={opponentsScrollRef}
                  onScroll={measureAnchors}
                  aria-label="Opponents"
                  className={`relative z-10 w-full min-w-0 max-w-full ${opponentContainerClass}`}
                >
                  {opponents.map((bot) => (
                    <div
                      key={bot.id}
                      ref={(el) => {
                        if (el) seatRefs.current.set(bot.id, el);
                        else seatRefs.current.delete(bot.id);
                      }}
                      className={
                        opponents.length >= 3 ? "min-w-[208px] snap-center sm:min-w-0" : ""
                      }
                    >
                      <OpponentSeat
                        player={bot}
                        isActiveTurn={
                          snapshot.phase === "playing" &&
                          snapshot.current_player_id === bot.id
                        }
                        isVictimPulse={victimPulseId === bot.id}
                        faultReaction={faultReactions[bot.id] ?? null}
                        presence={
                          online?.state.room?.seats.find((s) => s.seat_id === bot.id)?.presence
                        }
                        showSwapReady={isOnline && snapshot.phase === "swap_setup"}
                        backId={profile.equippedCardBack}
                        locale={locale}
                      />
                    </div>
                  ))}
                </section>

                {/* Center Felt Arena: Contextual Banners + Draw / Discard / Burned Wells */}
                <section
                  aria-label="Center table piles"
                  className="relative z-10 mx-auto my-5 flex w-full max-w-3xl flex-col items-center justify-center sm:my-3"
                >
                  {errorMessage ? (
                    <div className="mb-3 flex w-full flex-wrap items-center justify-between gap-2 rounded-xl border border-[#dc4a24]/60 bg-[#2b110c]/95 px-4 py-2.5 text-xs text-[#fecaca]">
                      <span>{errorMessage}</span>
                      <button
                        type="button"
                        onClick={() => {
                          audioEngine.play("ui_click");
                          setErrorMessage(null);
                          setBotErrorTick((t) => t + 1);
                        }}
                        className="rounded-md bg-[#a94712] px-3 py-1 font-semibold text-[#fffbf4]"
                      >
                        {locale === "es" ? "Reintentar" : "Retry"}
                      </button>
                    </div>
                  ) : null}

                  {snapshot.human_escaped && snapshot.phase === "playing" ? (
                    <div className="modal-surface-enter mb-3 flex w-full flex-wrap items-center justify-between gap-3 rounded-xl border border-[#4ade80]/55 bg-[#10261a]/95 px-4 py-2.5 shadow-lg">
                      <div>
                        <p className="font-display text-base font-bold text-[#bbf7d0]">
                          {dict.table.escapedBannerTitle(humanPlayer.finish_rank ?? 1)}
                        </p>
                        <p className="text-xs text-[#d1fae5]/85">
                          {dict.table.escapedBannerSub}
                        </p>
                      </div>
                      {!isOnline ? (
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={handleInstantFinish}
                            className="flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#d4a857] px-3.5 py-1.5 text-xs font-bold text-[#140e0a] hover:bg-[#e5ba6a]"
                          >
                            <Zap className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                            {dict.table.instantFinish}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              audioEngine.play("ui_click");
                              setFlights([]);
                              setWatchFast(true);
                            }}
                            className={`flex min-h-[38px] items-center gap-1 rounded-lg border px-3 py-1.5 text-xs font-semibold ${
                              watchFast
                                ? "border-[#86efac] bg-[#1c3d2a] text-[#bbf7d0]"
                                : "border-[#d4a857]/35 bg-[#19130e] text-[#f4efe4]"
                            }`}
                          >
                            <FastForward className="h-3.5 w-3.5" aria-hidden="true" />
                            {dict.table.watch4x}
                          </button>
                        </div>
                      ) : null}
                    </div>
                  ) : null}

                  {snapshot.phase === "swap_setup" ? (
                    <div className="modal-surface-enter mb-3 flex w-full flex-wrap items-center justify-between gap-3 rounded-xl border border-[#d4a857]/55 bg-[#19120d]/94 px-4 py-2.5 shadow-xl backdrop-blur-xs">
                      <div className="flex items-center gap-2.5">
                        <ArrowRightLeft
                          className="h-5 w-5 shrink-0 text-[#d4a857]"
                          aria-hidden="true"
                        />
                        <div>
                          <p className="font-display text-base font-bold text-[#f4efe4]">
                            {dict.table.swapHeadline}
                          </p>
                          <p className="text-xs text-[#cbbda3]">{dict.table.swapHint}</p>
                        </div>
                      </div>
                      {humanPlayer.swap_ready ? (
                        <span className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#4ade80]/45 bg-[#122b1d] px-3.5 py-2 text-xs font-semibold text-[#bbf7d0]">
                          <Check className="h-4 w-4" aria-hidden="true" />
                          {dict.online.waitingSwapPeers}
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            audioEngine.play("ui_click");
                            dispatchAction({
                              type: "confirm_setup",
                              player_id: humanPlayer.id,
                            });
                          }}
                          className="flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#a94712] px-4 py-2 text-xs font-bold text-[#fffbf4] shadow-md transition-colors hover:bg-[#bd5217]"
                        >
                          <Check className="h-4 w-4" aria-hidden="true" />
                          {dict.table.lockSetup}
                        </button>
                      )}
                    </div>
                  ) : null}

                  {/* Physical Card Wells printed into the wool baize (mat-scoped WAAPI recoil!) */}
                  <div
                    ref={centerArenaRef}
                    className="relative flex items-center justify-center gap-3 sm:gap-12"
                  >
                    {/* Draw Deck */}
                    <div className="flex flex-col items-center gap-1.5 sm:gap-2">
                      <div
                        ref={drawWellRef}
                        className="felt-card-mat relative flex h-[108px] w-[78px] items-center justify-center sm:h-[148px] sm:w-[107px]"
                      >
                        {constraint.draw_count > 0 ? (
                          <div className="relative h-[100px] w-[72px] sm:h-[144px] sm:w-[103px]">
                            {constraint.draw_count > 10 ? (
                              <div className="absolute -top-1.5 -left-1.5 h-full w-full rounded-[7px] border border-[#efe6d3]/35 bg-[#201610] sm:rounded-[9px]" />
                            ) : null}
                            {constraint.draw_count > 3 ? (
                              <div className="absolute -top-0.5 -left-0.5 h-full w-full rounded-[7px] border border-[#efe6d3]/45 bg-[#2a1e15] sm:rounded-[9px]" />
                            ) : null}
                            <PlayingCard
                              faceDown
                              backId={profile.equippedCardBack}
                              size="table"
                              locale={locale}
                            />
                          </div>
                        ) : (
                          <span className="font-mono-tabular text-xs font-semibold text-[#cbbda3]/70">
                            0
                          </span>
                        )}
                      </div>
                      <span className="font-mono-tabular text-[11px] font-semibold tracking-wide text-[#e5d9c3]">
                        {dict.table.drawDeck} · {constraint.draw_count}
                      </span>
                    </div>

                    {/* Center Discard Well */}
                    <div className="flex flex-col items-center gap-1.5 sm:gap-2">
                      <div
                        ref={discardWellRef}
                        className={`felt-card-mat relative flex h-[114px] w-[84px] items-center justify-center sm:h-[154px] sm:w-[114px] ${
                          isStrict
                            ? "border-[#e8c684]/45 shadow-[inset_0_2px_10px_rgba(0,0,0,0.52),0_0_0_1px_rgba(196,112,54,0.28)]"
                            : ""
                        }`}
                      >
                        {/* 1.4s non-blocking Turn-1 felt stamp on Strict entry */}
                        {showStrictIntro && !callout ? (
                          <div
                            ref={strictIntroElRef}
                            aria-hidden="true"
                            style={{ opacity: 0 }}
                            className="pointer-events-none absolute top-1/2 left-1/2 z-40 flex flex-col items-center rounded-xl border border-[#e8c684]/55 bg-[#1b0d07]/94 px-3.5 py-1.5 text-center whitespace-nowrap shadow-2xl backdrop-blur-xs"
                          >
                            <span className="font-display text-xs font-extrabold tracking-[0.14em] text-[#ffedd5] uppercase">
                              {locale === "es" ? "MESA ESTRICTA" : "STRICT TABLE"}
                            </span>
                            <span className="font-mono-tabular mt-0.5 text-[10px] font-semibold tracking-wider text-[#e8c684]">
                              {locale === "es"
                                ? "SIN AYUDAS · [F] FALTA"
                                : "NO AIDS · [F] FAULT"}
                            </span>
                          </div>
                        ) : null}

                        {/* Interruptible WAAPI felt callout anchored inside the Discard Well */}
                        {callout ? (
                          <div
                            key={callout.id}
                            ref={calloutElRef}
                            aria-hidden="true"
                            style={{ opacity: 0 }}
                            className={`pointer-events-none absolute top-1/2 left-1/2 z-40 rounded-full border px-3 py-1 font-display text-xs font-extrabold tracking-wide whitespace-nowrap shadow-2xl sm:px-3.5 sm:text-sm ${
                              callout.tone === "ember"
                                ? "border-[#fb923c] bg-[#451307]/95 text-[#ffedd5]"
                                : callout.tone === "teal"
                                  ? "border-[#5eead4] bg-[#0a2f2b]/95 text-[#ccfbf1]"
                                  : "border-[#e2bd72] bg-[#2a1d0f]/95 text-[#fef3c7]"
                            }`}
                          >
                            {callout.label}
                          </div>
                        ) : null}

                        {/* Subtle GPU ember burst on burn (scale 0.92 -> 1.18, never < 0.90) */}
                        <AnimatePresence>
                          {burnPulse ? (
                            <m.div
                              initial={{ opacity: 0.85, transform: "scale(0.92)" }}
                              animate={{ opacity: 0, transform: "scale(1.18)" }}
                              exit={{ opacity: 0 }}
                              transition={{ duration: 0.28, ease: EASE_OUT_TUPLE }}
                              className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center rounded-xl bg-[#dc4a24]/30"
                              aria-hidden="true"
                            >
                              <Flame className="h-12 w-12 text-[#fb923c] sm:h-14 sm:w-14" />
                            </m.div>
                          ) : null}
                        </AnimatePresence>

                        {snapshot.play_pile_preview.length === 0 ? (
                          <div className="flex flex-col items-center justify-center text-center">
                            <Sparkles
                              className="h-4 w-4 text-[#e2bd72]/45"
                              aria-hidden="true"
                            />
                            <span className="mt-1 text-[10px] font-semibold tracking-[0.14em] text-[#cbbda3]/80 uppercase">
                              {dict.table.discardPile}
                            </span>
                          </div>
                        ) : (
                          <AnimatePresence initial={false}>
                            {snapshot.play_pile_preview.map((card, idx) => {
                              const isTop = idx === snapshot.play_pile_preview.length - 1;
                              const offset =
                                (idx - (snapshot.play_pile_preview.length - 1)) * 3.5;
                              const tilt = isTop
                                ? ((card.id % 5) - 2) * 1.4
                                : ((card.id % 7) - 3) * 3.2;
                              const comboPos = playFlight.playedIds.indexOf(card.id);
                              const isBlindFlipHandoff = playFlight.blindCardId === card.id;
                              const staggerDelay = isBlindFlipHandoff
                                ? 0.21
                                : comboPos > 0 && !watchFast
                                  ? (COMBO_STAGGER_SEC[Math.min(comboPos, 3)] ?? 0.08)
                                  : 0;
                              return (
                                <m.div
                                  key={card.id}
                                  initial={
                                    isBlindFlipHandoff
                                      ? {
                                          opacity: 0,
                                          transform: `translate3d(${offset}px, ${offset * 0.45}px, 0px) scale(1) rotate(${tilt}deg)`,
                                        }
                                      : {
                                          opacity: 0.2,
                                          transform: `translate3d(${playFlight.dx}px, ${playFlight.dy}px, 0px) scale(0.92) rotate(${tilt * 1.4}deg)`,
                                        }
                                  }
                                  animate={{
                                    opacity: 1,
                                    transform: `translate3d(${offset}px, ${offset * 0.45}px, 0px) scale(1) rotate(${tilt}deg)`,
                                  }}
                                  exit={{
                                    opacity: 0,
                                    transform: "translate3d(0px, 0px, 0px) scale(0.92)",
                                    transition: { duration: 0.11, ease: EASE_OUT_TUPLE },
                                  }}
                                  transition={{
                                    duration: isBlindFlipHandoff ? 0.08 : playFlight.durSec,
                                    delay: staggerDelay,
                                    ease: EASE_OUT_TUPLE,
                                  }}
                                  className="absolute"
                                  style={{ zIndex: idx + 1 }}
                                >
                                  <PlayingCard
                                    card={card}
                                    locale={locale}
                                    size="table"
                                  />
                                </m.div>
                              );
                            })}
                          </AnimatePresence>
                        )}
                      </div>

                      {/* Crisp tabletop constraint pill (pure pile count only in Strict Mode — zero spoilers!) */}
                      <div className="flex flex-wrap items-center justify-center gap-1.5">
                        {isStrict ? (
                          <div className="inline-flex items-center gap-1.5 rounded-full border border-[#d4a857]/45 bg-[#17110c]/95 px-3 py-0.5 font-mono-tabular text-xs font-bold whitespace-nowrap text-[#f4efe4] shadow-md">
                            <span>{dict.table.discardPile}</span>
                            <span className="text-[#d4a857]/50">·</span>
                            <span className="text-[#e2bd72]">{constraint.pile_count}</span>
                          </div>
                        ) : (
                          <>
                            <div
                              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-mono-tabular text-xs font-bold whitespace-nowrap shadow-md sm:px-3 ${
                                constraint.mode === "at_most_seven"
                                  ? "border-[#fb923c] bg-[#431407]/95 text-[#ffedd5]"
                                  : constraint.mode === "any"
                                    ? "border-[#5eead4]/45 bg-[#0c2d29]/92 text-[#ccfbf1]"
                                    : "border-[#d4a857]/55 bg-[#17110c]/95 text-[#f4efe4]"
                              }`}
                            >
                              <span>{constraintSymbol}</span>
                              <span className="text-[#d4a857]/50">·</span>
                              <span className="text-[#e2bd72]">{constraint.pile_count}</span>
                            </div>

                            {snapshot.rules.four_of_a_kind_burns &&
                            constraint.consecutive_top_rank_count >= 2 &&
                            constraint.top_card ? (
                              <span className="inline-flex items-center gap-1 rounded-full bg-[#7c2d12]/95 px-2.5 py-0.5 font-mono-tabular text-[11px] font-bold whitespace-nowrap text-[#fed7aa]">
                                <Flame className="h-3 w-3" aria-hidden="true" />
                                {dict.table.fourKindThreat(
                                  constraint.consecutive_top_rank_count,
                                  constraint.top_card.rank,
                                )}
                              </span>
                            ) : null}
                          </>
                        )}
                      </div>
                    </div>

                    {/* Burned Pile Well: charred physical card stack when burned > 0 */}
                    <div className="flex flex-col items-center gap-1.5 sm:gap-2">
                      <div
                        ref={burnedWellRef}
                        className="felt-card-mat relative flex h-[108px] w-[78px] flex-col items-center justify-center sm:h-[148px] sm:w-[107px]"
                      >
                        {constraint.burned_count > 0 ? (
                          <div className="relative flex h-[100px] w-[72px] items-center justify-center sm:h-[144px] sm:w-[103px]">
                            <div className="pointer-events-none absolute inset-0 -rotate-6 brightness-[0.34] sepia-[0.55] saturate-[1.35]">
                              <PlayingCard
                                faceDown
                                backId={profile.equippedCardBack}
                                size="table"
                                locale={locale}
                              />
                            </div>
                            <div className="pointer-events-none absolute inset-0 rotate-3 brightness-[0.42] sepia-[0.45] saturate-[1.35]">
                              <PlayingCard
                                faceDown
                                backId={profile.equippedCardBack}
                                size="table"
                                locale={locale}
                              />
                            </div>
                            <span className="relative z-10 inline-flex items-center gap-1 rounded-full border border-[#fb923c]/70 bg-[#2d1007]/92 px-2.5 py-1 font-mono-tabular text-xs font-bold text-[#fed7aa] shadow-lg">
                              <Flame className="h-3.5 w-3.5 text-[#fb923c]" aria-hidden="true" />
                              {constraint.burned_count}
                            </span>
                          </div>
                        ) : (
                          <>
                            <Flame
                              className="h-5 w-5 text-[#cbbda3]/45"
                              aria-hidden="true"
                            />
                            <span className="mt-1 font-mono-tabular text-xs font-semibold text-[#cbbda3]/55">
                              0
                            </span>
                          </>
                        )}
                      </div>
                      <span className="font-mono-tabular text-[11px] font-semibold tracking-wide text-[#e5d9c3]">
                        {dict.table.burnedVoid}
                      </span>
                    </div>
                  </div>

                  {/* Diegetic silk-screened wool baize inscription (Strict Table only) */}
                  {isStrict ? (
                    <div
                      aria-hidden="true"
                      className="pointer-events-none mt-2.5 flex select-none items-center gap-3 text-[10px] font-bold tracking-[0.26em] text-[#efd49c]/40 uppercase sm:mt-3.5"
                    >
                      <span className="h-px w-8 bg-[#efd49c]/25 sm:w-12" />
                      <span>
                        {locale === "es"
                          ? "MESA ESTRICTA · CANTA FALTA"
                          : "STRICT TABLE · CALL FAULT"}
                      </span>
                      <span className="h-px w-8 bg-[#efd49c]/25 sm:w-12" />
                    </div>
                  ) : null}
                </section>

                {/* Lower Felt Arc: Human Reserve & Gently Fanned Hand directly on the baize */}
                <section
                  aria-label="Your cards"
                  className="relative z-10 mx-auto flex w-full max-w-5xl flex-col-reverse items-center justify-center gap-4 pt-1 md:flex-row md:items-end md:gap-12"
                >
                  {/* 3 Face-Down slots + 3 Face-Up cards resting directly on felt */}
                  <div ref={humanReserveRef} className="flex flex-col items-center gap-1.5">
                    <span className="font-mono-tabular text-[10px] font-semibold tracking-wider text-[#e2d6bf]/85 uppercase drop-shadow-xs">
                      {dict.table.zoneFaceUp} · {humanPlayer.face_up.length} /{" "}
                      {dict.table.zoneFaceDown} · {humanPlayer.face_down_count}
                    </span>

                    <div className="flex items-center gap-2.5 pt-2">
                      {[0, 1, 2].map((slotIdx) => {
                        const hasFaceDown = humanPlayer.face_down_slots[slotIdx];
                        const faceUpCard = humanPlayer.face_up[slotIdx];
                        const blindPlayable =
                          isHumanPlayingTurn &&
                          humanPlayer.active_zone === "face_down" &&
                          snapshot.legal_moves.playable_face_down_slots.includes(slotIdx);

                        const faceUpInteractive =
                          snapshot.phase === "swap_setup" ||
                          (isHumanPlayingTurn && humanPlayer.active_zone === "face_up");

                        const faceUpPlayable =
                          snapshot.phase === "swap_setup" ||
                          (isHumanPlayingTurn &&
                            humanPlayer.active_zone === "face_up" &&
                            Boolean(faceUpCard && playableSet.has(faceUpCard.id)));

                        const faceUpSelected = Boolean(
                          faceUpCard &&
                            (swapFaceUpCardId === faceUpCard.id ||
                              selectedCardIds.includes(faceUpCard.id)),
                        );

                        return (
                          <div
                            key={slotIdx}
                            ref={(el) => {
                              humanBlindRefs.current[slotIdx] = el;
                            }}
                            className="relative h-[100px] w-[70px] sm:h-[112px] sm:w-[78px]"
                          >
                            {hasFaceDown ? (
                              <PlayingCard
                                faceDown
                                backId={profile.equippedCardBack}
                                size="sm"
                                locale={locale}
                                playable={blindPlayable}
                                disabled={!blindPlayable}
                                ariaLabel={
                                  locale === "es"
                                    ? `Voltear carta boca abajo #${slotIdx + 1}`
                                    : `Flip blind face-down card #${slotIdx + 1}`
                                }
                                onClick={
                                  blindPlayable
                                    ? () =>
                                        dispatchAction({
                                          type: "play_face_down",
                                          player_id: humanPlayer.id,
                                          slot_index: slotIdx,
                                        })
                                    : undefined
                                }
                                className="absolute bottom-0 left-0"
                              />
                            ) : (
                              <div className="felt-card-mat absolute bottom-0 left-0 h-[92px] w-[66px] sm:h-[104px] sm:w-[74px]" />
                            )}

                            {faceUpCard ? (
                              <div className="absolute -top-2.5 left-1.5 z-10">
                                <PlayingCard
                                  card={faceUpCard}
                                  locale={locale}
                                  size="sm"
                                  playable={faceUpPlayable}
                                  selected={faceUpSelected}
                                  disabled={
                                    snapshot.phase === "playing" &&
                                    (!faceUpInteractive || !faceUpPlayable)
                                  }
                                  onClick={
                                    faceUpInteractive
                                      ? () => handleCardClick(faceUpCard, "face_up")
                                      : undefined
                                  }
                                  onDoubleClick={
                                    faceUpInteractive
                                      ? () => handleCardDoubleClick(faceUpCard, "face_up")
                                      : undefined
                                  }
                                />
                              </div>
                            ) : null}
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Interactive Hand Fan directly on the lower baize */}
                  <div ref={humanHandRef} className="flex min-w-0 flex-col items-center">
                    <span className="font-mono-tabular text-[10px] font-semibold tracking-wider text-[#e2d6bf]/85 uppercase drop-shadow-xs">
                      {dict.table.zoneHand} · {humanPlayer.hand.length}
                    </span>
                    {humanPlayer.hand.length === 0 ? (
                      <div className="felt-card-mat mt-2 flex h-[116px] w-full min-w-[220px] max-w-sm items-center justify-center px-4 text-center text-xs text-[#dfd3bc] sm:h-[136px]">
                        {humanPlayer.active_zone === "escaped"
                          ? dict.table.zoneEscaped
                          : humanPlayer.active_zone === "face_down"
                            ? dict.table.zoneFaceDown
                            : dict.table.zoneFaceUp}
                      </div>
                    ) : (
                      <div className="flex max-w-full items-end overflow-x-auto overflow-y-hidden px-5 pt-8 pb-7 sm:px-6">
                        <div className={`mx-auto flex items-end ${handSpacingClass}`}>
                          {humanPlayer.hand.map((card, idx) => {
                            const isPlayable =
                              snapshot.phase === "swap_setup" ||
                              (isHumanPlayingTurn &&
                                humanPlayer.active_zone === "hand" &&
                                playableSet.has(card.id));

                            const isSelected =
                              swapHandCardId === card.id ||
                              selectedCardIds.includes(card.id);

                            const mid = (handCount - 1) / 2;
                            const dist = idx - mid;
                            const spreadDeg =
                              handCount <= 1
                                ? 0
                                : handCount <= 5
                                  ? 3.2
                                  : handCount <= 10
                                    ? 1.9
                                    : 0;
                            const deg = Math.max(-10, Math.min(10, dist * spreadDeg));
                            const arcDrop =
                              spreadDeg > 0 ? Math.min(10, Math.abs(dist) * Math.abs(dist) * 0.9) : 0;

                            return (
                              <div
                                key={card.id}
                                style={{
                                  transform: `translateY(${arcDrop}px) rotate(${deg}deg)`,
                                  zIndex: isSelected ? 30 : idx + 1,
                                }}
                                className="shrink-0"
                              >
                                <PlayingCard
                                  card={card}
                                  locale={locale}
                                  size="md"
                                  playable={isPlayable}
                                  selected={isSelected}
                                  disabled={isHumanPlayingTurn && !isPlayable}
                                  onClick={() => handleCardClick(card, "hand")}
                                  onDoubleClick={() => handleCardDoubleClick(card, "hand")}
                                />
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                </section>
              </div>
            </div>
          </div>

          {/* Low-Profile Walnut & Brass Armrest Action Bar */}
          <section
            aria-label="Turn controls"
            className={`relative z-20 mx-auto mt-2.5 flex w-full max-w-4xl flex-wrap items-center justify-between gap-2 overflow-hidden rounded-2xl border px-3.5 py-2 transition-colors sm:px-5 ${
              isStrict
                ? "shadow-[inset_0_1px_0_rgba(232,169,104,0.28),0_14px_32px_rgba(0,0,0,0.75)]"
                : "shadow-[0_14px_32px_rgba(0,0,0,0.7)]"
            } ${
              isHumanPlayingTurn
                ? "border-[#e2bd72]/75 bg-[#19120d]/95"
                : "border-[rgba(212,168,87,0.24)] bg-[#140e0a]/92"
            }`}
          >
            {/* Online turn/swap countdown brass hairline (GPU scaleX only) */}
            <span
              ref={turnClockRef}
              aria-hidden="true"
              style={{ opacity: 0, transform: "scaleX(0)" }}
              className="pointer-events-none absolute top-0 right-0 left-0 h-[2px] origin-left bg-gradient-to-r from-[#d4a857] to-[#fb923c]"
            />
            <div className="flex items-center gap-2.5">
              <span
                className={`inline-flex items-center rounded-full px-3 py-1 text-xs font-bold ${
                  isHumanPlayingTurn
                    ? "bg-[#a94712] text-[#fffbf4]"
                    : "bg-[#241b14] text-[#cbbda3]"
                }`}
              >
                {isHumanPlayingTurn ? dict.table.yourTurn : humanPlayer.name}
              </span>

              {isHumanPlayingTurn && humanPlayer.active_zone === "face_down" ? (
                <span className="text-xs font-semibold text-[#e2bd72]">
                  {dict.table.blindZoneHint}
                </span>
              ) : isHumanPlayingTurn && snapshot.legal_moves.must_pick_up ? (
                <span className="text-xs font-semibold text-[#fb923c]">
                  {locale === "es"
                    ? "Sin jugada — come el pozo"
                    : "No legal play — take pile"}
                </span>
              ) : snapshot.phase === "swap_setup" &&
                (swapHandCardId !== null || swapFaceUpCardId !== null) ? (
                <span className="text-xs font-semibold text-[#e2bd72]">
                  {swapHandCardId !== null
                    ? locale === "es"
                      ? "Elige una carta boca arriba para cambiar"
                      : "Pick a face-up card to swap"
                    : locale === "es"
                      ? "Elige una carta de tu mano para cambiar"
                      : "Pick a hand card to swap"}
                </span>
              ) : null}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {isHumanPlayingTurn &&
              matchingPlayableCount > 1 &&
              selectedCardIds.length < matchingPlayableCount ? (
                <button
                  type="button"
                  onClick={handleSelectAllMatching}
                  className="min-h-[38px] rounded-lg border border-[#d4a857]/45 bg-[#261b12] px-3 font-mono-tabular text-xs font-semibold text-[#f4efe4] hover:border-[#d4a857]"
                >
                  ×{matchingPlayableCount}
                </button>
              ) : null}

              {isStrict && snapshot.phase === "playing" ? (
                <>
                  <button
                    type="button"
                    disabled={!snapshot.legal_moves.can_call_fault}
                    onClick={() =>
                      dispatchAction({
                        type: "call_fault",
                        caller_player_id: humanPlayer.id,
                      })
                    }
                    title={
                      locale === "es"
                        ? "Reclamar carta ilegal en el pozo (F) — Si la jugada era válida, comes tú"
                        : "Challenge an illegal play on the pile (F) — False calls eat the pile"
                    }
                    className="relative flex min-h-[38px] items-center gap-1.5 overflow-hidden rounded-lg border border-[#e8a968]/65 bg-gradient-to-b from-[#4c2110] via-[#34140a] to-[#210b05] px-3.5 text-xs font-bold text-[#ffedd5] shadow-[inset_0_1px_0_rgba(255,224,180,0.28),0_3px_10px_rgba(0,0,0,0.55)] transition-[transform,border-color,opacity] duration-100 ease-out hover:border-[#fb923c] active:translate-y-[2px] disabled:cursor-not-allowed disabled:opacity-35 disabled:active:translate-y-0"
                  >
                    <ShieldAlert className="h-3.5 w-3.5 text-[#fb923c]" aria-hidden="true" />
                    <span>{dict.table.callFault}</span>
                    <kbd className="font-mono-tabular hidden rounded border border-[#e8a968]/35 bg-[#160804] px-1 text-[10px] text-[#fed7aa] sm:inline">
                      F
                    </kbd>
                    <span
                      ref={faultDrainRef}
                      aria-hidden="true"
                      style={{ opacity: 0, transform: "scaleX(0)" }}
                      className="pointer-events-none absolute right-0 bottom-0 left-0 h-[2px] origin-left bg-gradient-to-r from-[#fb923c] to-[#fde68a]"
                    />
                  </button>
                  <span
                    aria-hidden="true"
                    className="hidden h-5 w-px bg-[#d4a857]/20 sm:block"
                  />
                </>
              ) : null}

              <button
                type="button"
                disabled={!isHumanPlayingTurn || !snapshot.legal_moves.can_pick_up_pile}
                onClick={() =>
                  dispatchAction({
                    type: "pick_up_pile",
                    player_id: humanPlayer.id,
                  })
                }
                className={`flex min-h-[38px] items-center gap-1.5 rounded-lg border px-3.5 text-xs font-bold transition-colors disabled:cursor-not-allowed disabled:opacity-35 ${
                  isHumanPlayingTurn && snapshot.legal_moves.must_pick_up
                    ? "border-[#fb923c] bg-[#9a3412] text-[#fff7ed] hover:bg-[#b93e15]"
                    : "border-[rgba(212,168,87,0.3)] bg-[#221a14] text-[#dfd3bc] hover:border-[#d4a857]/60"
                }`}
              >
                <Hand className="h-3.5 w-3.5" aria-hidden="true" />
                {dict.table.pickUpPile(constraint.pile_count)}
              </button>

              <button
                type="button"
                disabled={
                  !isHumanPlayingTurn ||
                  humanPlayer.active_zone === "face_down" ||
                  selectedCardIds.length === 0
                }
                onClick={handlePlaySelected}
                className="flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#a94712] px-4 text-xs font-bold text-[#fffbf4] shadow-md transition-colors hover:bg-[#bd5217] disabled:cursor-not-allowed disabled:bg-[#3a2a1e] disabled:text-[#a9987d]"
              >
                {dict.table.playSelected(selectedCardIds.length)}
              </button>
            </div>
          </section>

          {/* Clean In-Table Quick Rules Modal */}
          {showQuickRules ? (
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="quick-rules-heading"
              className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs"
              onClick={() => {
                audioEngine.play("modal_close");
                setShowQuickRules(false);
              }}
            >
              <div
                className="modal-surface-enter max-h-[85vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-[#d4a857]/40 bg-[#18120e] p-5 shadow-2xl"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex items-center justify-between border-b border-[rgba(212,168,87,0.18)] pb-3">
                  <h2
                    id="quick-rules-heading"
                    className="font-display text-xl font-bold text-[#f4efe4]"
                  >
                    {locale === "es" ? "Reglas de Mesa" : "Table Rules"}
                  </h2>
                  <button
                    type="button"
                    onClick={() => {
                      audioEngine.play("modal_close");
                      setShowQuickRules(false);
                    }}
                    className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg border border-[rgba(212,168,87,0.25)] text-[#e6dac3] hover:border-[#d4a857]"
                    aria-label={locale === "es" ? "Cerrar" : "Close"}
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>

                <ul className="mt-3 space-y-2">
                  {QUICK_RULES_POWERS.map(({ rank, power }) => {
                    const meta = POWER_BADGES[power];
                    return (
                      <li
                        key={rank}
                        className="flex items-center gap-3 rounded-lg border border-[rgba(212,168,87,0.14)] bg-[#130e0b] px-3 py-2 text-xs"
                      >
                        <span className="font-display w-12 shrink-0 text-sm font-bold text-[#f4efe4]">
                          {rank}
                        </span>
                        <span
                          style={{ backgroundColor: meta.bg, color: meta.fg }}
                          className="w-16 shrink-0 rounded py-0.5 text-center text-[10px] font-bold uppercase"
                        >
                          {locale === "es" ? meta.shortEs : meta.shortEn}
                        </span>
                        <span className="text-[#dfd3bc]">
                          {locale === "es" ? meta.descEs : meta.descEn}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </div>
            </div>
          ) : null}

          {/* Final results modal */}
          {snapshot.phase === "finished" && settlement ? (
            <MatchResultsModal
              snapshot={snapshot}
              settlement={settlement}
              locale={locale}
              onRematch={
                online ? () => online.client.voteRematch() : onRematch
              }
              onBackToLobby={
                online ? online.onLeaveRoom : onBackToLobby
              }
              backLabel={online ? dict.online.leaveRoom : undefined}
              rematchLabel={
                online?.state.room
                  ? dict.online.rematchVoteLabel(
                      online.state.room.rematch_votes,
                      online.state.room.rematch_needed,
                    )
                  : undefined
              }
              rematchDisabled={
                online?.state.room
                  ? Boolean(
                      online.state.room.seats.find(
                        (s) => s.seat_id === online.state.youSeatId,
                      )?.rematch_voted,
                    )
                  : undefined
              }
              onReturnToRoom={
                online?.state.room &&
                online.state.youSeatId === online.state.room.host_seat_id
                  ? () => online.client.returnToRoom()
                  : undefined
              }
            />
          ) : null}
        </div>
      </MotionConfig>
    </LazyMotion>
  );
}

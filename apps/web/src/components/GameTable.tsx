"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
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
  X,
  Zap,
} from "lucide-react";
import { AnimatePresence, domAnimation, LazyMotion, m, MotionConfig } from "motion/react";
import { MatchResultsModal } from "@/components/MatchResultsModal";
import { OpponentSeat } from "@/components/OpponentSeat";
import { PlayingCard } from "@/components/PlayingCard";
import { audioEngine } from "@/lib/audio";
import { formatLatestEventFeed, resolveEventAudio } from "@/lib/event-format";
import { DICTIONARIES, POWER_BADGES } from "@/lib/i18n";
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
  RANK_DISPLAY,
} from "@/types/game";

interface GameTableProps {
  config: MatchConfig;
  onBackToLobby: () => void;
  onRematch: () => void;
}

interface FeltCallout {
  id: number;
  label: string;
  tone: "ember" | "gold" | "teal";
}

const TEMPO_MS: Record<BotTempo, number> = {
  relaxed: 640,
  crisp: 360,
  turbo: 190,
};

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

function deriveImpactCallout(
  events: GameEvent[],
  locale: "en" | "es",
): Omit<FeltCallout, "id"> | null {
  for (const ev of events) {
    if (ev.type === "blind_flip_failed") {
      const code = formatCardCode(ev.card);
      return {
        label:
          locale === "es"
            ? `¡FALLÓ ${code}! (+${ev.picked_count})`
            : `BUST ${code} (+${ev.picked_count})`,
        tone: "ember",
      };
    }
    if (ev.type === "blind_flip_succeeded") {
      const code = formatCardCode(ev.card);
      return {
        label: locale === "es" ? `¡A CIEGAS ${code}!` : `BLIND ${code}!`,
        tone: "teal",
      };
    }
    if (ev.type === "pile_burned") {
      if (ev.reason === "four_of_a_kind") {
        return {
          label: locale === "es" ? "¡4 IGUALES!" : "4-OF-A-KIND!",
          tone: "ember",
        };
      }
      return {
        label: locale === "es" ? "¡QUEMA!" : "BURNED!",
        tone: "ember",
      };
    }
    if (ev.type === "joker_dumped") {
      return {
        label:
          locale === "es"
            ? `¡JOKER +${ev.dumped_count}!`
            : `JOKER +${ev.dumped_count}!`,
        tone: "ember",
      };
    }
    if (ev.type === "direction_reversed") {
      return {
        label: locale === "es" ? "¡GIRO!" : "REVERSED!",
        tone: "gold",
      };
    }
    if (ev.type === "player_skipped") {
      return {
        label: locale === "es" ? "¡SALTA!" : "SKIPPED!",
        tone: "gold",
      };
    }
    if (ev.type === "cards_played" && ev.cards[0]?.rank === "two") {
      return {
        label: "RESET",
        tone: "teal",
      };
    }
  }
  return null;
}

export function GameTable({ config, onBackToLobby, onRematch }: GameTableProps) {
  const locale = useProfileStore((s) => s.locale);
  const profile = useProfileStore((s) => s.profile);
  const botTempo = useProfileStore((s) => s.botTempo);
  const recordMatch = useProfileStore((s) => s.recordMatch);

  const dict = DICTIONARIES[locale];
  const equippedFelt =
    FELT_CATALOG.find((f) => f.id === profile.equippedFelt) ?? FELT_CATALOG[0]!;

  const sessionRef = useRef<RustyHeadSession | null>(null);
  const settledMatchRef = useRef<boolean>(false);
  const prevWasHumanTurnRef = useRef<boolean>(false);
  const burnTimerRef = useRef<number | null>(null);
  const victimTimerRef = useRef<number | null>(null);
  const calloutTimerRef = useRef<number | null>(null);
  const calloutSeqRef = useRef<number>(0);
  const seatRefs = useRef<Map<number, HTMLDivElement>>(new Map());

  const [snapshot, setSnapshot] = useState<GameSnapshot | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [botErrorTick, setBotErrorTick] = useState<number>(0);
  const [selectedCardIds, setSelectedCardIds] = useState<number[]>([]);
  const [swapHandCardId, setSwapHandCardId] = useState<number | null>(null);
  const [swapFaceUpCardId, setSwapFaceUpCardId] = useState<number | null>(null);
  const [burnPulse, setBurnPulse] = useState(false);
  const [victimPulseId, setVictimPulseId] = useState<number | null>(null);
  const [callout, setCallout] = useState<FeltCallout | null>(null);
  const [lastPlayFromHuman, setLastPlayFromHuman] = useState(true);
  const [watchFast, setWatchFast] = useState(false);
  const [showQuickRules, setShowQuickRules] = useState(false);
  const [settlement, setSettlement] = useState<MatchSettlement | null>(null);

  useEffect(() => {
    return () => {
      if (burnTimerRef.current !== null) window.clearTimeout(burnTimerRef.current);
      if (victimTimerRef.current !== null) window.clearTimeout(victimTimerRef.current);
      if (calloutTimerRef.current !== null) window.clearTimeout(calloutTimerRef.current);
    };
  }, []);

  // Return music cleanly to the calm Lobby theme whenever leaving the table (including header nav).
  useEffect(() => {
    return () => {
      audioEngine.setIntensity("lobby");
    };
  }, []);

  const triggerFeedbackForSnapshot = useCallback(
    (next: GameSnapshot) => {
      const audio = resolveEventAudio(next.last_events, next.human_player_id);
      if (audio) {
        audioEngine.play(audio.cue, audio.intensity);
      }

      const playEvent = next.last_events.find((e) => e.type === "cards_played");
      if (playEvent && playEvent.type === "cards_played") {
        setLastPlayFromHuman(playEvent.player_id === next.human_player_id);
      }

      const nextCallout = deriveImpactCallout(next.last_events, locale);
      if (nextCallout) {
        if (calloutTimerRef.current !== null) {
          window.clearTimeout(calloutTimerRef.current);
        }
        calloutSeqRef.current += 1;
        setCallout({ id: calloutSeqRef.current, ...nextCallout });
        calloutTimerRef.current = window.setTimeout(() => {
          setCallout(null);
          calloutTimerRef.current = null;
        }, 880);
      }

      const burned = next.last_events.some((e) => e.type === "pile_burned");
      if (burned) {
        if (burnTimerRef.current !== null) window.clearTimeout(burnTimerRef.current);
        setBurnPulse(true);
        burnTimerRef.current = window.setTimeout(() => {
          setBurnPulse(false);
          burnTimerRef.current = null;
        }, 380);
      }

      const dumpEvent = next.last_events.find((e) => e.type === "joker_dumped");
      if (dumpEvent && dumpEvent.type === "joker_dumped") {
        if (victimTimerRef.current !== null) window.clearTimeout(victimTimerRef.current);
        setVictimPulseId(dumpEvent.victim_player_id);
        victimTimerRef.current = window.setTimeout(() => {
          setVictimPulseId(null);
          victimTimerRef.current = null;
        }, 650);
      }
    },
    [locale],
  );

  // Initialize match session whenever config changes.
  useEffect(() => {
    let cancelled = false;
    settledMatchRef.current = false;
    prevWasHumanTurnRef.current = false;
    setSnapshot(null);
    setSettlement(null);
    setWatchFast(false);
    setSelectedCardIds([]);
    setSwapHandCardId(null);
    setSwapFaceUpCardId(null);
    setCallout(null);
    setErrorMessage(null);
    audioEngine.setIntensity("normal");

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
  }, [config]);

  // Switch between match groove & endgame intensity automatically.
  useEffect(() => {
    if (!snapshot) return;
    const anyBlind = snapshot.players.some(
      (p) => p.active_zone === "face_down" && p.finish_rank === null,
    );
    audioEngine.setIntensity(anyBlind ? "endgame" : "normal");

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
      const session = sessionRef.current;
      if (!session) return;
      try {
        const next = session.applyAction(action);
        setSelectedCardIds([]);
        setSwapHandCardId(null);
        setSwapFaceUpCardId(null);
        setErrorMessage(null);
        setSnapshot(next);
        triggerFeedbackForSnapshot(next);
      } catch (err: unknown) {
        setErrorMessage(err instanceof Error ? err.message : "Invalid action.");
      }
    },
    [triggerFeedbackForSnapshot],
  );

  const handleInstantFinish = useCallback(() => {
    audioEngine.play("ui_click");
    const session = sessionRef.current;
    if (!session) return;
    try {
      const next = session.simulateToFinish();
      setErrorMessage(null);
      setSnapshot(next);
      triggerFeedbackForSnapshot(next);
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error ? err.message : "Simulation failed.");
    }
  }, [triggerFeedbackForSnapshot]);

  // Automated bot turn scheduler.
  useEffect(() => {
    if (!snapshot || snapshot.phase !== "playing" || showQuickRules) return;
    const currentPlayer = snapshot.players.find(
      (p) => p.id === snapshot.current_player_id,
    );
    if (!currentPlayer || currentPlayer.is_human) return;
    if (snapshot.human_escaped && !watchFast) return;

    const hasDramaticBeat = snapshot.last_events.some(
      (e) => e.type === "blind_flip_failed" || e.type === "joker_dumped",
    );
    const baseDelay = watchFast ? 95 : TEMPO_MS[botTempo];
    const delay = !watchFast && hasDramaticBeat ? Math.max(baseDelay, 950) : baseDelay;
    const timer = window.setTimeout(() => {
      const session = sessionRef.current;
      if (!session) return;
      try {
        const next = session.stepBot();
        setErrorMessage(null);
        setSnapshot(next);
        triggerFeedbackForSnapshot(next);
      } catch (err: unknown) {
        setErrorMessage(err instanceof Error ? err.message : "Bot turn error.");
      }
    }, delay);

    return () => window.clearTimeout(timer);
  }, [snapshot, botTempo, watchFast, showQuickRules, botErrorTick, triggerFeedbackForSnapshot]);

  const humanPlayer = useMemo(
    () => snapshot?.players.find((p) => p.is_human) ?? null,
    [snapshot],
  );

  const opponents = useMemo(
    () => snapshot?.players.filter((p) => !p.is_human) ?? [],
    [snapshot],
  );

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

  // Global keyboard shortcuts — cleanly yield to focused interactive controls.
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
          // Guard against accidentally locking setup mid-swap when one card is already picked
          if (swapHandCardId !== null || swapFaceUpCardId !== null) return;
          e.preventDefault();
          audioEngine.play("ui_click");
          dispatchAction({ type: "confirm_setup", player_id: humanPlayer.id });
        } else if (selectedCardIds.length > 0 && snapshot.legal_moves.is_human_turn) {
          e.preventDefault();
          handlePlaySelected();
        }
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

  // Auto-scroll active opponent into view on narrow mobile horizontal seat strips.
  useEffect(() => {
    if (!snapshot || snapshot.phase !== "playing") return;
    if (typeof window === "undefined" || window.innerWidth >= 640) return;
    const el = seatRefs.current.get(snapshot.current_player_id);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" });
    }
  }, [snapshot?.current_player_id, snapshot?.phase, snapshot]);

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
      <div className="poker-room-floor flex flex-1 items-center justify-center p-12 text-sm text-[#cbbda3]">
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

  const feedText = formatLatestEventFeed(
    snapshot.last_events,
    snapshot.players,
    locale,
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
          className={`poker-room-floor flex flex-1 flex-col items-center justify-between px-2 py-2.5 sm:px-5 sm:py-3 ${
            burnPulse ? "animate-burn-recoil" : ""
          }`}
        >
          {/* Floating Top Parlor Utility Strip (above the leather bolster) */}
          <div className="relative z-20 mx-auto mb-2.5 flex w-full max-w-7xl flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => {
                audioEngine.play("ui_click");
                onBackToLobby();
              }}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full border border-[rgba(212,168,87,0.28)] bg-[#140e0a]/90 px-3.5 text-xs font-semibold text-[#e6dac3] shadow-sm transition-colors hover:border-[#d4a857]/65 hover:text-white"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              {dict.table.backToLobby}
            </button>

            <div
              role="status"
              aria-live="polite"
              className="order-3 w-full truncate rounded-full border border-[rgba(212,168,87,0.24)] bg-[#140e0a]/88 px-4 py-1.5 text-center text-xs font-medium text-[#f4efe4] shadow-sm sm:order-2 sm:w-auto sm:max-w-xl"
            >
              {feedText}
            </div>

            <div className="order-2 flex items-center gap-1.5 sm:order-3">
              <span
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full border border-[rgba(212,168,87,0.28)] bg-[#140e0a]/90 px-3 text-xs font-medium text-[#cbbda3]"
                title={
                  snapshot.direction === "clockwise"
                    ? dict.table.directionCw
                    : dict.table.directionCcw
                }
              >
                {snapshot.direction === "clockwise" ? (
                  <RotateCw className="h-3.5 w-3.5 text-[#d4a857]" aria-hidden="true" />
                ) : (
                  <RotateCcw className="h-3.5 w-3.5 text-[#d4a857]" aria-hidden="true" />
                )}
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
                className="poker-table-felt flex flex-1 flex-col justify-between px-4 py-5 sm:px-9 sm:py-7 lg:px-14 lg:py-9"
                style={
                  {
                    "--felt-center": equippedFelt.centerColor,
                    "--felt-edge": equippedFelt.edgeColor,
                  } as React.CSSProperties
                }
              >
                {/* Upper Felt Arc: Seated Opponents directly on the baize */}
                <section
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
                    <div className="mb-3 flex w-full flex-wrap items-center justify-between gap-3 rounded-xl border border-[#4ade80]/55 bg-[#10261a]/95 px-4 py-2.5 shadow-lg">
                      <div>
                        <p className="font-display text-base font-bold text-[#bbf7d0]">
                          {dict.table.escapedBannerTitle(humanPlayer.finish_rank ?? 1)}
                        </p>
                        <p className="text-xs text-[#d1fae5]/85">
                          {dict.table.escapedBannerSub}
                        </p>
                      </div>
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
                    </div>
                  ) : null}

                  {snapshot.phase === "swap_setup" ? (
                    <div className="mb-3 flex w-full flex-wrap items-center justify-between gap-3 rounded-xl border border-[#d4a857]/55 bg-[#19120d]/94 px-4 py-2.5 shadow-xl backdrop-blur-xs">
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
                    </div>
                  ) : null}

                  {/* Physical Card Wells printed into the wool baize (ZERO dashed orbit circle!) */}
                  <div className="relative flex items-center justify-center gap-3 sm:gap-12">
                    {/* Draw Deck */}
                    <div className="flex flex-col items-center gap-1.5 sm:gap-2">
                      <div className="felt-card-mat relative flex h-[108px] w-[78px] items-center justify-center sm:h-[148px] sm:w-[107px]">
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
                      <div className="felt-card-mat relative flex h-[114px] w-[84px] items-center justify-center sm:h-[154px] sm:w-[114px]">
                        {/* Theatrical brief impact callout anchored over the discard well (never collides with opponent seats) */}
                        {callout ? (
                          <div
                            key={callout.id}
                            aria-hidden="true"
                            className={`animate-felt-callout pointer-events-none absolute top-1/2 left-1/2 z-40 -translate-x-1/2 -translate-y-1/2 rounded-full border px-3 py-1 font-display text-xs font-extrabold tracking-wide whitespace-nowrap shadow-2xl sm:px-3.5 sm:text-sm ${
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

                        {/* Subtle ember flash on burn without any persistent circle */}
                        <AnimatePresence>
                          {burnPulse ? (
                            <m.div
                              initial={{ opacity: 0.9, transform: "scale(0.84)" }}
                              animate={{ opacity: 0, transform: "scale(1.32)" }}
                              exit={{ opacity: 0 }}
                              transition={{ duration: 0.34, ease: [0.23, 1, 0.32, 1] }}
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
                          <AnimatePresence initial={false} mode="popLayout">
                            {snapshot.play_pile_preview.map((card, idx) => {
                              const isTop = idx === snapshot.play_pile_preview.length - 1;
                              const offset =
                                (idx - (snapshot.play_pile_preview.length - 1)) * 3.5;
                              const tilt = isTop
                                ? ((card.id % 5) - 2) * 1.4
                                : ((card.id % 7) - 3) * 3.2;
                              const entryY = lastPlayFromHuman ? 44 : -42;
                              return (
                                <m.div
                                  key={card.id}
                                  initial={{
                                    opacity: 0,
                                    transform: `translate3d(0px, ${entryY}px, 0px) scale(0.92) rotate(${tilt * 1.5}deg)`,
                                  }}
                                  animate={{
                                    opacity: 1,
                                    transform: `translate3d(${offset}px, ${offset * 0.45}px, 0px) scale(1) rotate(${tilt}deg)`,
                                  }}
                                  exit={{
                                    opacity: 0,
                                    transform: "translate3d(84px, 0px, 0px) scale(0.86)",
                                  }}
                                  transition={{
                                    duration: 0.2,
                                    ease: [0.23, 1, 0.32, 1],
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

                      {/* Crisp tabletop constraint pill */}
                      <div className="flex flex-wrap items-center justify-center gap-1.5">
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
                      </div>
                    </div>

                    {/* Burned Pile Well: charred physical card stack when burned > 0 */}
                    <div className="flex flex-col items-center gap-1.5 sm:gap-2">
                      <div className="felt-card-mat relative flex h-[108px] w-[78px] flex-col items-center justify-center sm:h-[148px] sm:w-[107px]">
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
                </section>

                {/* Lower Felt Arc: Human Reserve & Gently Fanned Hand directly on the baize */}
                <section
                  aria-label="Your cards"
                  className="relative z-10 mx-auto flex w-full max-w-5xl flex-col-reverse items-center justify-center gap-4 pt-1 md:flex-row md:items-end md:gap-12"
                >
                  {/* 3 Face-Down slots + 3 Face-Up cards resting directly on felt */}
                  <div className="flex flex-col items-center gap-1.5">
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
                  <div className="flex min-w-0 flex-col items-center">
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
                      <div className="flex max-w-full items-end overflow-x-auto px-3 pt-8 pb-4 sm:px-4">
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

                            // Subtle natural fan curve for <= 10 cards; wrapper handles curve so card hover lift stays silky.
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
            className={`relative z-20 mx-auto mt-2.5 flex w-full max-w-4xl flex-wrap items-center justify-between gap-2 rounded-2xl border px-3.5 py-2 shadow-[0_14px_32px_rgba(0,0,0,0.7)] transition-colors sm:px-5 ${
              isHumanPlayingTurn
                ? "border-[#e2bd72]/75 bg-[#19120d]/95"
                : "border-[rgba(212,168,87,0.24)] bg-[#140e0a]/92"
            }`}
          >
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

          {/* Clean In-Table Quick Rules Modal (helper-badge toggle permanently removed) */}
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
                className="max-h-[85vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-[#d4a857]/40 bg-[#18120e] p-5 shadow-2xl"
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
              onRematch={onRematch}
              onBackToLobby={onBackToLobby}
            />
          ) : null}
        </div>
      </MotionConfig>
    </LazyMotion>
  );
}

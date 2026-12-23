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
  Layers,
  Lock,
  RotateCcw,
  RotateCw,
  ShieldAlert,
  Sparkles,
  X,
  Zap,
} from "lucide-react";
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
  type GameSnapshot,
  type MatchConfig,
  RANK_DISPLAY,
} from "@/types/game";

interface GameTableProps {
  config: MatchConfig;
  onBackToLobby: () => void;
  onRematch: () => void;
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
  const burnTimerRef = useRef<number | null>(null);
  const victimTimerRef = useRef<number | null>(null);

  const [snapshot, setSnapshot] = useState<GameSnapshot | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [botErrorTick, setBotErrorTick] = useState<number>(0);
  const [selectedCardIds, setSelectedCardIds] = useState<number[]>([]);
  const [swapHandCardId, setSwapHandCardId] = useState<number | null>(null);
  const [swapFaceUpCardId, setSwapFaceUpCardId] = useState<number | null>(null);
  const [burnPulse, setBurnPulse] = useState(false);
  const [victimPulseId, setVictimPulseId] = useState<number | null>(null);
  const [watchFast, setWatchFast] = useState(false);
  const [showQuickRules, setShowQuickRules] = useState(false);
  const [settlement, setSettlement] = useState<MatchSettlement | null>(null);

  // Clean up pulse timers on unmount.
  useEffect(() => {
    return () => {
      if (burnTimerRef.current !== null) window.clearTimeout(burnTimerRef.current);
      if (victimTimerRef.current !== null) window.clearTimeout(victimTimerRef.current);
    };
  }, []);

  const triggerFeedbackForSnapshot = useCallback((next: GameSnapshot) => {
    const audio = resolveEventAudio(next.last_events, next.human_player_id);
    if (audio) {
      audioEngine.play(audio.cue, audio.intensity);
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
  }, []);

  // Initialize WASM match session whenever config changes, clearing stale snapshot immediately.
  useEffect(() => {
    let cancelled = false;
    settledMatchRef.current = false;
    setSnapshot(null);
    setSettlement(null);
    setWatchFast(false);
    setSelectedCardIds([]);
    setSwapHandCardId(null);
    setSwapFaceUpCardId(null);
    setErrorMessage(null);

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
            err instanceof Error ? err.message : "Failed to initialize Rust WASM engine.",
          );
        }
      });

    return () => {
      cancelled = true;
      sessionRef.current?.dispose();
      sessionRef.current = null;
    };
  }, [config]);

  // Settle XP, stats, achievements, and contracts exactly once when a match finishes.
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

  // Automated bot turn scheduler (pauses cleanly when human is active, modal is open, or match ends).
  useEffect(() => {
    if (!snapshot || snapshot.phase !== "playing" || showQuickRules) return;
    const currentPlayer = snapshot.players.find(
      (p) => p.id === snapshot.current_player_id,
    );
    if (!currentPlayer || currentPlayer.is_human) return;
    if (snapshot.human_escaped && !watchFast) return;

    const delay = watchFast ? 95 : TEMPO_MS[botTempo];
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

  // Global keyboard shortcuts — strictly yield to focused interactive controls (WCAG 2.1.1).
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!snapshot || !humanPlayer) return;

      if (e.key === "Escape") {
        if (showQuickRules) {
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
          e.preventDefault();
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
  }, [snapshot, humanPlayer, selectedCardIds, showQuickRules, dispatchAction, handlePlaySelected]);

  if (errorMessage && !snapshot) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
        <ShieldAlert className="h-10 w-10 text-[#dc4a24]" aria-hidden="true" />
        <p className="mt-3 font-display text-xl font-bold text-[#f4efe4]">
          Engine Error
        </p>
        <p className="mt-1 max-w-md text-sm text-[#cbbda3]">{errorMessage}</p>
        <button
          type="button"
          onClick={onBackToLobby}
          className="mt-5 min-h-[44px] rounded-lg bg-[#a94712] px-4 py-2 text-sm font-semibold text-[#fffbf4] hover:bg-[#bd5217]"
        >
          {dict.table.backToLobby}
        </button>
      </div>
    );
  }

  if (!snapshot || !humanPlayer) {
    return (
      <div className="flex flex-1 items-center justify-center p-12 text-sm text-[#cbbda3]">
        {locale === "es"
          ? "Inicializando motor Rust WebAssembly..."
          : "Booting Rust WebAssembly engine..."}
      </div>
    );
  }

  const constraint = snapshot.pile_constraint;
  const isGlassTop =
    snapshot.rules.three_is_glass &&
    constraint.top_card?.rank === "three" &&
    constraint.effective_rank !== null;

  const constraintLabel =
    constraint.mode === "any"
      ? dict.table.constraintAny
      : constraint.mode === "at_most_seven"
        ? dict.table.constraintAtMostSeven
        : constraint.effective_rank
          ? isGlassTop
            ? locale === "es"
              ? `3 Vidrio → Juega ${RANK_DISPLAY[constraint.effective_rank]} o mayor`
              : `Glass 3 → Play ${RANK_DISPLAY[constraint.effective_rank]} or higher`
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

  // Compact responsive opponent layout: snap horizontal rail on narrow mobile when >= 3 bots so hand stays above fold!
  const opponentContainerClass =
    opponents.length >= 3
      ? "flex gap-2 overflow-x-auto pb-1 snap-x sm:grid sm:overflow-visible sm:pb-0 " +
        (opponents.length === 3
          ? "sm:grid-cols-3 max-w-3xl mx-auto"
          : opponents.length === 4
            ? "sm:grid-cols-2 md:grid-cols-4 max-w-5xl mx-auto"
            : "sm:grid-cols-3 lg:grid-cols-5 max-w-6xl mx-auto")
      : opponents.length === 1
        ? "grid grid-cols-1 max-w-[230px] mx-auto"
        : "grid grid-cols-2 max-w-lg mx-auto gap-2";

  // Positive spacing on small hands (<=5 cards) so card indices are never sliced!
  const isHandOverlapped = humanPlayer.hand.length > 5;
  const handSpacingClass =
    humanPlayer.hand.length > 12
      ? "-space-x-9 sm:-space-x-10"
      : humanPlayer.hand.length > 8
        ? "-space-x-6 sm:-space-x-7"
        : humanPlayer.hand.length > 5
          ? "-space-x-3 sm:-space-x-4"
          : "gap-2 sm:gap-2.5";

  const isHumanPlayingTurn =
    snapshot.phase === "playing" && snapshot.legal_moves.is_human_turn;

  const turnGuidanceText =
    snapshot.phase === "swap_setup"
      ? locale === "es"
        ? "Toca 1 carta de mano + 1 boca arriba para cambiar"
        : "Click 1 hand card + 1 face-up card to swap"
      : !isHumanPlayingTurn
        ? dict.table.botThinking
        : humanPlayer.active_zone === "face_down"
          ? dict.table.blindZoneHint
          : snapshot.legal_moves.must_pick_up
            ? dict.table.mustPickUpHint
            : selectedCardIds.length === 0
              ? dict.table.selectLegalHint
              : locale === "es"
                ? `${selectedCardIds.length} seleccionada(s) — pulsa Jugar o Enter`
                : `${selectedCardIds.length} selected — press Play or Enter`;

  return (
    <div
      className={`table-felt-surface flex flex-1 flex-col justify-between px-2.5 py-3 sm:px-5 sm:py-4 ${
        burnPulse ? "animate-burn-recoil" : ""
      }`}
      style={
        {
          "--felt-center": equippedFelt.centerColor,
          "--felt-edge": equippedFelt.edgeColor,
        } as React.CSSProperties
      }
    >
      {/* Top status bar: lobby back, live turn feed, direction + in-table quick rules */}
      <div className="relative z-10 mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={onBackToLobby}
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[rgba(212,168,87,0.24)] bg-[#140f0c]/90 px-3 text-xs font-semibold text-[#e6dac3] transition-colors hover:border-[#d4a857]/60 hover:text-white"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          {dict.table.backToLobby}
        </button>

        {/* Crisp 1-line live narration pill */}
        <div
          role="status"
          aria-live="polite"
          className="order-3 w-full truncate rounded-lg border border-[rgba(212,168,87,0.24)] bg-[#140f0c]/90 px-3 py-2 text-center text-xs font-medium text-[#f4efe4] sm:order-2 sm:w-auto sm:max-w-xl"
        >
          {feedText}
        </div>

        <div className="order-2 flex items-center gap-1.5 sm:order-3">
          <span
            className="inline-flex min-h-[40px] items-center gap-1 rounded-lg border border-[rgba(212,168,87,0.24)] bg-[#140f0c]/90 px-2.5 text-xs font-medium text-[#cbbda3]"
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
            onClick={() => setShowQuickRules(true)}
            className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center gap-1 rounded-lg border border-[rgba(212,168,87,0.24)] bg-[#140f0c]/90 px-2.5 text-xs font-semibold text-[#e6dac3] transition-colors hover:border-[#d4a857]/60 hover:text-white"
            aria-label={locale === "es" ? "Ver reglas rápidas" : "Open quick rules"}
            title={locale === "es" ? "Reglas rápidas" : "Quick Rules"}
          >
            <HelpCircle className="h-4 w-4 text-[#d4a857]" aria-hidden="true" />
            <span className="hidden md:inline">
              {locale === "es" ? "Reglas" : "Rules"}
            </span>
          </button>
        </div>
      </div>

      {/* Opponent arc */}
      <section
        aria-label="Opponents"
        className={`relative z-10 mt-2.5 w-full min-w-0 max-w-full ${opponentContainerClass}`}
      >
        {opponents.map((bot) => (
          <div
            key={bot.id}
            className={opponents.length >= 3 ? "min-w-[178px] snap-start sm:min-w-0" : ""}
          >
            <OpponentSeat
              player={bot}
              isActiveTurn={
                snapshot.phase === "playing" && snapshot.current_player_id === bot.id
              }
              isVictimPulse={victimPulseId === bot.id}
              rules={snapshot.rules}
              backId={profile.equippedCardBack}
              locale={locale}
            />
          </div>
        ))}
      </section>

      {/* Center Table Arena: Draw Deck + Discard Pile + Burned Void + Active Rule Stamp */}
      <section
        aria-label="Center table piles"
        className="relative z-10 mx-auto my-3 flex w-full max-w-3xl flex-col items-center justify-center"
      >
        {/* Bot-error recovery banner if a step ever fails */}
        {errorMessage ? (
          <div className="mb-3 flex w-full flex-wrap items-center justify-between gap-2 rounded-xl border border-[#dc4a24]/60 bg-[#2b110c]/95 px-4 py-2.5 text-xs text-[#fecaca]">
            <span>{errorMessage}</span>
            <button
              type="button"
              onClick={() => {
                setErrorMessage(null);
                setBotErrorTick((t) => t + 1);
              }}
              className="rounded-md bg-[#a94712] px-3 py-1 font-semibold text-[#fffbf4]"
            >
              {locale === "es" ? "Reintentar" : "Retry Turn"}
            </button>
          </div>
        ) : null}

        {/* Post-escape fast-finish bar */}
        {snapshot.human_escaped && snapshot.phase === "playing" ? (
          <div className="mb-3 flex w-full flex-wrap items-center justify-between gap-3 rounded-xl border border-[#4ade80]/50 bg-[#11261b]/95 px-4 py-3 shadow-lg">
            <div>
              <p className="font-display text-base font-bold text-[#bbf7d0]">
                {dict.table.escapedBannerTitle(humanPlayer.finish_rank ?? 1)}
              </p>
              <p className="text-xs text-[#d1fae5]/85">{dict.table.escapedBannerSub}</p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleInstantFinish}
                className="flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#d4a857] px-3.5 py-2 text-xs font-bold text-[#140e0a] hover:bg-[#e5ba6a]"
              >
                <Zap className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                {dict.table.instantFinish}
              </button>
              <button
                type="button"
                onClick={() => setWatchFast(true)}
                className={`flex min-h-[40px] items-center gap-1 rounded-lg border px-3 py-2 text-xs font-semibold ${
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

        {/* Swap setup instruction banner */}
        {snapshot.phase === "swap_setup" ? (
          <div className="mb-3 flex w-full flex-wrap items-center justify-between gap-3 rounded-xl border border-[#d4a857]/55 bg-[#1b140e]/95 px-4 py-3 shadow-lg">
            <div className="flex items-start gap-2.5">
              <ArrowRightLeft
                className="mt-0.5 h-5 w-5 shrink-0 text-[#d4a857]"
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
              onClick={() =>
                dispatchAction({
                  type: "confirm_setup",
                  player_id: humanPlayer.id,
                })
              }
              className="flex min-h-[42px] items-center gap-1.5 rounded-lg bg-[#a94712] px-4 py-2 text-xs font-bold text-[#fffbf4] shadow-md transition-colors hover:bg-[#bd5217]"
            >
              <Check className="h-4 w-4" aria-hidden="true" />
              {dict.table.lockSetup}
            </button>
          </div>
        ) : null}

        {/* Physical table piles row */}
        <div className="flex items-center justify-center gap-5 sm:gap-10">
          {/* Draw Deck */}
          <div className="flex flex-col items-center gap-1.5">
            <div className="relative h-[112px] w-[78px] sm:h-[132px] sm:w-[92px]">
              {constraint.draw_count > 0 ? (
                <>
                  {constraint.draw_count > 6 ? (
                    <div className="absolute -top-1 -left-1 h-full w-full rounded-xl border border-[#d4a857]/30 bg-[#1a130e]" />
                  ) : null}
                  <PlayingCard
                    faceDown
                    backId={profile.equippedCardBack}
                    size="md"
                    locale={locale}
                  />
                </>
              ) : (
                <div className="flex h-full w-full items-center justify-center rounded-xl border border-dashed border-[#d4a857]/25 bg-black/15 text-xs font-medium text-[#cbbda3]">
                  0
                </div>
              )}
            </div>
            <span className="font-mono-tabular text-xs font-semibold text-[#dfd3bc]">
              {dict.table.drawDeck}: {constraint.draw_count}
            </span>
          </div>

          {/* Center Discard Pile */}
          <div className="flex flex-col items-center gap-2">
            <div className="relative flex h-[126px] w-[112px] items-center justify-center sm:h-[144px] sm:w-[132px]">
              {burnPulse ? (
                <div
                  className="pointer-events-none absolute inset-0 flex items-center justify-center rounded-2xl bg-[#dc4a24]/25 ring-2 ring-[#f97316]"
                  aria-hidden="true"
                >
                  <Flame className="h-12 w-12 text-[#fb923c]" />
                </div>
              ) : null}

              {snapshot.play_pile_preview.length === 0 ? (
                <div className="flex h-[112px] w-[78px] flex-col items-center justify-center rounded-xl border-2 border-dashed border-[#d4a857]/30 bg-black/20 text-center sm:h-[132px] sm:w-[92px]">
                  <Sparkles className="h-5 w-5 text-[#d4a857]/60" aria-hidden="true" />
                  <span className="mt-1 px-1 text-[10px] font-semibold tracking-wide text-[#cbbda3] uppercase">
                    {dict.table.discardPile}
                  </span>
                </div>
              ) : (
                snapshot.play_pile_preview.map((card, idx) => {
                  const isTop = idx === snapshot.play_pile_preview.length - 1;
                  const offset = (idx - (snapshot.play_pile_preview.length - 1)) * 5;
                  const tilt = isTop ? 0 : ((card.id % 7) - 3) * 3;
                  return (
                    <div
                      key={card.id}
                      className="absolute"
                      style={{
                        transform: `translate(${offset}px, ${offset * 0.5}px) rotate(${tilt}deg)`,
                        zIndex: idx + 1,
                      }}
                    >
                      <PlayingCard
                        card={card}
                        rules={snapshot.rules}
                        locale={locale}
                        size="md"
                      />
                    </div>
                  );
                })
              )}
            </div>

            {/* Active pile rule stamp — unmistakable turn-1 clarity */}
            <div className="flex flex-col items-center gap-1">
              <div
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-bold shadow-sm ${
                  constraint.mode === "at_most_seven"
                    ? "border-[#fb923c] bg-[#431407] text-[#ffedd5]"
                    : constraint.mode === "any"
                      ? "border-[#5eead4]/50 bg-[#0d2e2a] text-[#ccfbf1]"
                      : "border-[#d4a857]/55 bg-[#1b140e]/95 text-[#f4efe4]"
                }`}
              >
                <span>{constraintLabel}</span>
                <span className="text-[#d4a857]/60">·</span>
                <span className="font-mono-tabular text-[#d4a857]">
                  {constraint.pile_count}
                </span>
              </div>

              {snapshot.rules.four_of_a_kind_burns &&
              constraint.consecutive_top_rank_count >= 2 &&
              constraint.top_card ? (
                <span className="inline-flex items-center gap-1 rounded-md bg-[#7c2d12]/90 px-2 py-0.5 text-[11px] font-semibold text-[#fed7aa]">
                  <Flame className="h-3 w-3" aria-hidden="true" />
                  {dict.table.fourKindThreat(
                    constraint.consecutive_top_rank_count,
                    constraint.top_card.rank,
                  )}
                </span>
              ) : null}
            </div>
          </div>

          {/* Burned Void Counter */}
          <div className="flex flex-col items-center gap-1.5">
            <div
              className={`flex h-[112px] w-[78px] flex-col items-center justify-center rounded-xl border sm:h-[132px] sm:w-[92px] ${
                constraint.burned_count > 0
                  ? "border-[#dc4a24]/45 bg-[#23100b]/85 text-[#fb923c]"
                  : "border-[#d4a857]/18 bg-black/15 text-[#cbbda3]/60"
              }`}
            >
              <Flame className="h-6 w-6" aria-hidden="true" />
              <span className="mt-1 font-mono-tabular text-lg font-bold">
                {constraint.burned_count}
              </span>
            </div>
            <span className="font-mono-tabular text-xs font-semibold text-[#dfd3bc]">
              {dict.table.burnedVoid}
            </span>
          </div>
        </div>
      </section>

      {/* Human Player Ergonomic Dock */}
      <section
        aria-label="Your cards and controls"
        className={`relative z-10 mx-auto w-full max-w-4xl rounded-2xl border p-3 shadow-2xl transition-colors sm:p-4 ${
          isHumanPlayingTurn
            ? "border-[#d4a857]/75 bg-[#17110d]/95"
            : "border-[rgba(212,168,87,0.22)] bg-[#140f0c]/92"
        }`}
      >
        {/* Fixed-height permanent action bar (eliminates turn-to-turn layout shift) */}
        <div className="flex min-h-[44px] flex-wrap items-center justify-between gap-2 border-b border-[rgba(212,168,87,0.16)] pb-3">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold ${
                isHumanPlayingTurn
                  ? "bg-[#a94712] text-[#fffbf4]"
                  : "bg-[#241b14] text-[#cbbda3]"
              }`}
            >
              {isHumanPlayingTurn ? dict.table.yourTurn : humanPlayer.name}
            </span>

            <span className="inline-flex items-center gap-1 rounded-md border border-[rgba(212,168,87,0.2)] bg-[#1e1712] px-2 py-1 text-xs text-[#cbbda3]">
              <Layers className="h-3.5 w-3.5 text-[#d4a857]" aria-hidden="true" />
              {humanPlayer.active_zone === "hand"
                ? dict.table.zoneHand
                : humanPlayer.active_zone === "face_up"
                  ? dict.table.zoneFaceUp
                  : humanPlayer.active_zone === "face_down"
                    ? dict.table.zoneFaceDown
                    : dict.table.zoneEscaped}
            </span>

            <span className="text-xs font-medium text-[#dfd3bc]">
              {turnGuidanceText}
            </span>
          </div>

          {/* Permanently mounted ergonomic action controls */}
          <div className="flex flex-wrap items-center gap-2">
            {isHumanPlayingTurn &&
            matchingPlayableCount > 1 &&
            selectedCardIds.length < matchingPlayableCount ? (
              <button
                type="button"
                onClick={handleSelectAllMatching}
                className="min-h-[40px] rounded-lg border border-[#d4a857]/45 bg-[#261b12] px-3 text-xs font-semibold text-[#f4efe4] hover:border-[#d4a857]"
              >
                {locale === "es"
                  ? `Todos (${matchingPlayableCount}×)`
                  : `Select All (${matchingPlayableCount}×)`}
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
              className={`flex min-h-[40px] items-center gap-1.5 rounded-lg border px-3.5 text-xs font-bold transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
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
              className="flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#a94712] px-4 text-xs font-bold text-[#fffbf4] shadow-md transition-colors hover:bg-[#bd5217] disabled:cursor-not-allowed disabled:bg-[#3a2a1e] disabled:text-[#a9987d]"
            >
              {dict.table.playSelected(selectedCardIds.length)}
            </button>
          </div>
        </div>

        {/* Bottom card layout: mobile puts playable HAND on top; desktop balances Reserve + Hand symmetrically */}
        <div className="mt-3 flex flex-col-reverse items-center gap-4 md:flex-row md:items-start md:justify-center md:gap-12">
          {/* Reserve Row: 3 face-down slots + 3 face-up cards */}
          <div className="flex flex-col items-center gap-2">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold tracking-wide text-[#cbbda3] uppercase">
              <span>
                {dict.table.zoneFaceUp} / {dict.table.zoneFaceDown}
              </span>
              {snapshot.phase === "playing" && humanPlayer.active_zone === "hand" ? (
                <span className="inline-flex items-center gap-1 rounded bg-[#221a14] px-1.5 py-0.5 text-[10px] font-medium normal-case text-[#a9987d]">
                  <Lock className="h-2.5 w-2.5" aria-hidden="true" />
                  {locale === "es" ? "Tras mano" : "After hand"}
                </span>
              ) : null}
            </div>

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
                  <div key={slotIdx} className="flex flex-col items-center gap-1.5">
                    <div className="relative h-[96px] w-[66px] sm:h-[106px] sm:w-[74px]">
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
                        <div className="absolute bottom-0 left-0 h-[88px] w-[62px] rounded-lg border border-dashed border-[#d4a857]/15 bg-black/15 sm:h-[98px] sm:w-[70px]" />
                      )}

                      {faceUpCard ? (
                        <div className="absolute -top-2 left-1.5">
                          <PlayingCard
                            card={faceUpCard}
                            rules={snapshot.rules}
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
                    <span
                      className={`h-1.5 w-6 rounded-full ${
                        hasFaceDown ? "bg-[#d4a857]/80" : "bg-[#d4a857]/15"
                      }`}
                      aria-hidden="true"
                    />
                  </div>
                );
              })}
            </div>
          </div>

          {/* Interactive Human Hand */}
          <div className="flex min-w-0 flex-col items-center">
            <span className="text-[11px] font-semibold tracking-wide text-[#cbbda3] uppercase">
              {dict.table.zoneHand} ({humanPlayer.hand.length})
            </span>
            {humanPlayer.hand.length === 0 ? (
              <div className="mt-2 flex h-[112px] w-full min-w-[240px] max-w-sm items-center justify-center rounded-xl border border-dashed border-[#d4a857]/20 bg-black/15 px-4 text-center text-xs text-[#cbbda3] sm:h-[132px]">
                {humanPlayer.active_zone === "face_up"
                  ? locale === "es"
                    ? "Mano vacía — juega tus cartas boca arriba."
                    : "Hand cleared — play from your face-up reserve."
                  : humanPlayer.active_zone === "face_down"
                    ? dict.table.blindZoneHint
                    : dict.table.zoneEscaped}
              </div>
            ) : (
              <div className="flex max-w-full items-end justify-center overflow-x-auto px-3 pt-5 pb-2">
                <div className={`flex items-end ${handSpacingClass}`}>
                  {humanPlayer.hand.map((card) => {
                    const isPlayable =
                      snapshot.phase === "swap_setup" ||
                      (isHumanPlayingTurn &&
                        humanPlayer.active_zone === "hand" &&
                        playableSet.has(card.id));

                    const isSelected =
                      swapHandCardId === card.id ||
                      selectedCardIds.includes(card.id);

                    return (
                      <PlayingCard
                        key={card.id}
                        card={card}
                        rules={snapshot.rules}
                        locale={locale}
                        size="md"
                        playable={isPlayable}
                        selected={isSelected}
                        overlapped={isHandOverlapped}
                        disabled={isHumanPlayingTurn && !isPlayable}
                        onClick={() => handleCardClick(card, "hand")}
                        onDoubleClick={() => handleCardDoubleClick(card, "hand")}
                      />
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* In-Table Quick Rules Modal (preserves live WASM match state!) */}
      {showQuickRules ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="quick-rules-heading"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs"
          onClick={() => setShowQuickRules(false)}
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
                {locale === "es" ? "Reglas Rápidas de Mesa" : "Quick Table Reference"}
              </h2>
              <button
                type="button"
                onClick={() => setShowQuickRules(false)}
                className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg border border-[rgba(212,168,87,0.25)] text-[#e6dac3] hover:border-[#d4a857]"
                aria-label={locale === "es" ? "Cerrar" : "Close"}
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <p className="mt-3 text-xs leading-relaxed text-[#cbbda3]">
              {locale === "es"
                ? "Juega igual o mayor que la carta superior (puedes lanzar varias del mismo valor). Vacía Mano → Boca Arriba → 3 A Ciegas. El último con cartas queda Carecaca."
                : "Play equal or higher than the top card (stack matching ranks together!). Clear Hand → Face-Up → 3 Blind cards. Last player holding cards is the RustyHead."}
            </p>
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
  );
}

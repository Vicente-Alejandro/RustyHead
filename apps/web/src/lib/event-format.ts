import { type SoundCue } from "@/lib/audio";
import { type Locale } from "@/lib/i18n";
import { type Card, type GameEvent, type PlayerView, RANK_DISPLAY } from "@/types/game";

function formatCardShort(card: Card): string {
  if (card.rank === "joker") return "JOKER";
  const suitChar =
    card.suit === "spades"
      ? "♠"
      : card.suit === "hearts"
        ? "♥"
        : card.suit === "diamonds"
          ? "♦"
          : card.suit === "clubs"
            ? "♣"
            : "";
  return `${RANK_DISPLAY[card.rank]}${suitChar}`;
}

export function formatLatestEventFeed(
  events: GameEvent[],
  players: PlayerView[],
  locale: Locale,
  strictMode = false,
): string {
  if (events.length === 0) {
    return locale === "es"
      ? "Mesa lista. Revisa tus cartas."
      : "Table ready. Inspect your cards.";
  }

  const nameOf = (id: number) =>
    players.find((p) => p.id === id)?.name ?? `Player ${id + 1}`;

  // Prioritize the highest-signal event in the batch.
  // In strict mode, suppress seven_trap_set reminders so the feed stays purely factual.
  const priorityOrder: GameEvent["type"][] = strictMode
    ? [
        "match_finished",
        "fault_called",
        "pile_burned",
        "joker_dumped",
        "blind_flip_failed",
        "blind_flip_succeeded",
        "player_escaped",
        "player_skipped",
        "direction_reversed",
        "pile_picked_up",
        "cards_played",
        "swap_performed",
        "setup_locked",
        "match_started",
      ]
    : [
        "match_finished",
        "fault_called",
        "pile_burned",
        "joker_dumped",
        "blind_flip_failed",
        "blind_flip_succeeded",
        "player_escaped",
        "seven_trap_set",
        "player_skipped",
        "direction_reversed",
        "pile_picked_up",
        "cards_played",
        "swap_performed",
        "setup_locked",
        "match_started",
      ];

  let chosen: GameEvent | undefined;
  for (const kind of priorityOrder) {
    const match = [...events].reverse().find((e) => e.type === kind);
    if (match) {
      chosen = match;
      break;
    }
  }

  if (!chosen) return "";

  switch (chosen.type) {
    case "match_started":
      return locale === "es"
        ? `Mesa de ${chosen.player_count} jugadores repartida (${chosen.deck_count} ${chosen.deck_count === 1 ? "mazo" : "mazos"}).`
        : `${chosen.player_count}-player table dealt (${chosen.deck_count} ${chosen.deck_count === 1 ? "deck" : "decks"}).`;

    case "swap_performed":
      return locale === "es"
        ? `Intercambiaste ${formatCardShort(chosen.hand_card)} ↔ ${formatCardShort(chosen.face_up_card)}.`
        : `Swapped ${formatCardShort(chosen.hand_card)} ↔ ${formatCardShort(chosen.face_up_card)}.`;

    case "setup_locked":
      return locale === "es"
        ? `¡Arranca ${nameOf(chosen.starting_player_id)} con la carta más baja!`
        : `${nameOf(chosen.starting_player_id)} leads Turn 1 with the lowest opener.`;

    case "cards_played": {
      const actor = nameOf(chosen.player_id);
      const count = chosen.cards.length;
      const sample = chosen.cards[0] ? formatCardShort(chosen.cards[0]) : "";
      const label = count > 1 ? `${count}× ${RANK_DISPLAY[chosen.cards[0]!.rank]}` : sample;
      if (!strictMode && chosen.power === "reset") {
        return locale === "es"
          ? `${actor} jugó ${label} — ¡Pozo reseteado a 2!`
          : `${actor} played ${label} — Pile reset to 2!`;
      }
      if (!strictMode && chosen.power === "glass") {
        return locale === "es"
          ? `${actor} jugó ${label} (Vidrio) — mantiene la carta debajo.`
          : `${actor} played ${label} (Glass) — copies the card beneath.`;
      }
      return locale === "es"
        ? `${actor} jugó ${label}.`
        : `${actor} played ${label}.`;
    }

    case "fault_called": {
      const caller = nameOf(chosen.caller_player_id);
      const offender = nameOf(chosen.offender_player_id);
      if (chosen.auto_audited) {
        return locale === "es"
          ? `¡No se sale con falta! ${offender} intentó escapar con carta ilegal y comió ${chosen.picked_count} cartas.`
          : `Illegal finish! ${offender} tried escaping on a foul and ate ${chosen.picked_count} cards.`;
      }
      if (chosen.was_valid) {
        return locale === "es"
          ? `¡FALTA PILLADA! ${caller} descubrió a ${offender} — come ${chosen.picked_count} cartas.`
          : `FAULT CAUGHT! ${caller} busted ${offender} — eats ${chosen.picked_count} cards.`;
      }
      return locale === "es"
        ? `¡FALSA ALARMA! ${caller} reclamó una jugada válida y comió ${chosen.picked_count} cartas.`
        : `FALSE CALL! ${caller} challenged a legal play and ate ${chosen.picked_count} cards.`;
    }

    case "pile_burned": {
      const actor = nameOf(chosen.player_id);
      if (chosen.reason === "four_of_a_kind") {
        return locale === "es"
          ? `¡QUEMA DE 4! ${actor} incineró ${chosen.burned_cards} cartas y repite turno.`
          : `FOUR-OF-A-KIND BURN! ${actor} incinerated ${chosen.burned_cards} cards and goes again.`;
      }
      return locale === "es"
        ? `¡10 QUEMA! ${actor} borró ${chosen.burned_cards} cartas del pozo y repite turno.`
        : `10 BURN! ${actor} cleared ${chosen.burned_cards} cards and gets another turn.`;
    }

    case "seven_trap_set":
      return locale === "es"
        ? `${nameOf(chosen.player_id)} lanzó un 7 — ¡Siguiente carta debe ser ≤ 7!`
        : `${nameOf(chosen.player_id)} set a 7 TRAP — Next normal card must be ≤ 7.`;

    case "player_skipped": {
      const skippedNames = chosen.skipped_player_ids.map(nameOf).join(", ");
      return locale === "es"
        ? `${nameOf(chosen.by_player_id)} jugó 8 — bloqueó a ${skippedNames}.`
        : `${nameOf(chosen.by_player_id)} played 8 — skipped ${skippedNames}.`;
    }

    case "direction_reversed":
      return locale === "es"
        ? `${nameOf(chosen.by_player_id)} jugó J — ¡cambió el sentido de la mesa!`
        : `${nameOf(chosen.by_player_id)} played J — table direction reversed!`;

    case "joker_dumped":
      return locale === "es"
        ? `¡JOKER! ${nameOf(chosen.by_player_id)} le pasó ${chosen.dumped_count} cartas a ${nameOf(chosen.victim_player_id)}.`
        : `JOKER DUMP! ${nameOf(chosen.by_player_id)} forced ${chosen.dumped_count} cards onto ${nameOf(chosen.victim_player_id)}.`;

    case "pile_picked_up":
      return locale === "es"
        ? `${nameOf(chosen.player_id)} comió el pozo (${chosen.picked_count} cartas).`
        : `${nameOf(chosen.player_id)} picked up the pile (${chosen.picked_count} cards).`;

    case "blind_flip_succeeded":
      return locale === "es"
        ? `¡A ciegas! ${nameOf(chosen.player_id)} acertó con ${formatCardShort(chosen.card)}.`
        : `Blind flip! ${nameOf(chosen.player_id)} survived with ${formatCardShort(chosen.card)}.`;

    case "blind_flip_failed":
      return locale === "es"
        ? `¡Falló a ciegas! ${nameOf(chosen.player_id)} volteó ${formatCardShort(chosen.card)} y comió ${chosen.picked_count} cartas.`
        : `Blind flip busted! ${nameOf(chosen.player_id)} revealed ${formatCardShort(chosen.card)} and took ${chosen.picked_count} cards.`;

    case "player_escaped":
      return locale === "es"
        ? `¡${nameOf(chosen.player_id)} escapó en #${chosen.finish_rank}!`
        : `${nameOf(chosen.player_id)} escaped in #${chosen.finish_rank}!`;

    case "match_finished":
      return locale === "es"
        ? `Partida terminada — ${nameOf(chosen.loser_player_id)} quedó como Carecaca.`
        : `Match over — ${nameOf(chosen.loser_player_id)} is crowned the RustyHead.`;
  }
}

export function resolveEventAudio(
  events: GameEvent[],
  humanId: number | null,
): { cue: SoundCue; intensity: number } | null {
  for (const e of [...events].reverse()) {
    switch (e.type) {
      case "match_finished":
        return {
          cue: e.loser_player_id === humanId ? "carecaca_loss" : "escape_win",
          intensity: 2,
        };
      case "fault_called":
        return {
          cue: e.was_valid ? "fault_caught" : "fault_false",
          intensity: e.was_valid
            ? e.caller_player_id === humanId && !e.auto_audited
              ? 3
              : 2
            : 2,
        };
      case "pile_burned":
        return { cue: "burn_pile", intensity: e.reason === "four_of_a_kind" ? 4 : 2 };
      case "joker_dumped":
        return { cue: "joker_dump", intensity: 3 };
      case "blind_flip_failed":
        return { cue: "blind_fail", intensity: 2 };
      case "blind_flip_succeeded":
        return { cue: "blind_success", intensity: 2 };
      case "player_escaped":
        if (e.player_id === humanId) {
          return { cue: "escape_win", intensity: 3 };
        }
        break;
      case "seven_trap_set":
        return { cue: "seven_trap", intensity: 1 };
      case "player_skipped":
        return { cue: "skip_player", intensity: 1 };
      case "direction_reversed":
        return { cue: "reverse_table", intensity: 1 };
      case "pile_picked_up":
        return { cue: "pile_pickup", intensity: 1 };
      case "swap_performed":
        return { cue: "card_swap", intensity: 1 };
      case "cards_played":
        if (e.cards.length >= 2) {
          return { cue: "combo_slam", intensity: e.cards.length };
        }
        return { cue: "card_play", intensity: 1 };
      default:
        break;
    }
  }
  return null;
}

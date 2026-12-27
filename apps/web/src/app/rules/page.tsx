"use client";

import Link from "next/link";
import { ArrowRight, Flame, Keyboard, Layers } from "lucide-react";
import { PlayingCard } from "@/components/PlayingCard";
import { POWER_BADGES } from "@/lib/i18n";
import { useProfileStore } from "@/store/useProfileStore";
import { type Card, type CardPower } from "@/types/game";

const SPECIAL_GALLERY: Array<{
  card: Card;
  power: CardPower;
  titleEn: string;
  titleEs: string;
}> = [
  {
    card: { id: 1, rank: "two", suit: "spades", deck_index: 0 },
    power: "reset",
    titleEn: "2 — Pile Reset",
    titleEs: "2 — Resetea el Pozo",
  },
  {
    card: { id: 2, rank: "three", suit: "clubs", deck_index: 0 },
    power: "glass",
    titleEn: "3 — Glass (Transparent)",
    titleEs: "3 — Carta de Vidrio",
  },
  {
    card: { id: 3, rank: "seven", suit: "hearts", deck_index: 0 },
    power: "lower_trap",
    titleEn: "7 — Lower-or-Equal Trap",
    titleEs: "7 — Trampa Menor o Igual",
  },
  {
    card: { id: 4, rank: "eight", suit: "diamonds", deck_index: 0 },
    power: "skip",
    titleEn: "8 — Skip Opponent",
    titleEs: "8 — Salta Siguiente",
  },
  {
    card: { id: 5, rank: "ten", suit: "spades", deck_index: 0 },
    power: "burn",
    titleEn: "10 — Burn Pile & Extra Turn",
    titleEs: "10 — Quema y Turno Extra",
  },
  {
    card: { id: 6, rank: "jack", suit: "hearts", deck_index: 0 },
    power: "reverse",
    titleEn: "J — Reverse Direction",
    titleEs: "J — Cambia Sentido",
  },
  {
    card: { id: 7, rank: "joker", suit: null, deck_index: 0 },
    power: "joker_dump",
    titleEn: "Joker — Nuclear Pile Dump",
    titleEs: "Joker — Bomba al Siguiente",
  },
];

export default function RulesPage() {
  const locale = useProfileStore((s) => s.locale);

  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-8 sm:px-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[rgba(212,168,87,0.2)] pb-5">
        <div>
          <h1 className="font-display text-3xl font-extrabold tracking-tight text-[#f4efe4] sm:text-4xl">
            {locale === "es"
              ? "Guía Visual de Carecaca"
              : "Carecaca / Shithead Field Guide"}
          </h1>
          <p className="mt-1.5 max-w-2xl text-sm text-[#cbbda3]">
            {locale === "es"
              ? "El objetivo es simple: deshacerte de todas tus cartas. Quien quede al final con cartas en mesa es coronado Carecaca."
              : "Shed every card in front of you. Every player who empties all three tiers escapes — the last player holding cards is crowned the RustyHead."}
          </p>
        </div>

        <Link
          href="/"
          className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg bg-[#a94712] px-4 py-2 text-xs font-bold text-[#fffbf4] hover:bg-[#bd5217]"
        >
          {locale === "es" ? "Ir a la Mesa" : "Play Now"}
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      </div>

      {/* Three-tier progression */}
      <section className="mt-8">
        <h2 className="flex items-center gap-2 font-display text-2xl font-bold text-[#f4efe4]">
          <Layers className="h-5 w-5 text-[#d4a857]" aria-hidden="true" />
          {locale === "es" ? "Las Tres Capas del Juego" : "The Three Card Tiers"}
        </h2>
        <ol className="mt-4 grid gap-4 md:grid-cols-3">
          {[
            {
              titleEn: "1. Hand (3 cards)",
              titleEs: "1. Mano (3 cartas)",
              bodyEn:
                "Play equal or higher than the top discard card (or stack multiples of the same rank!). Automatically refill to 3 cards while the draw deck lasts.",
              bodyEs:
                "Juega igual o mayor que la carta superior (¡puedes lanzar varias del mismo valor juntas!). Roba hasta mantener 3 cartas mientras quede mazo.",
            },
            {
              titleEn: "2. Face-Up Reserve (3 cards)",
              titleEs: "2. Reserva Boca Arriba (3 cartas)",
              bodyEn:
                "Unlocked once your hand and draw deck are empty. During the Pre-Match Swap, place your strongest cards (10s, 2s, Jokers, Aces) here!",
              bodyEs:
                "Se desbloquean cuando vacías tu mano y no queda mazo. En el Cambio Inicial guarda aquí tus mejores cartas (10, 2, Jokers y Ases).",
            },
            {
              titleEn: "3. Blind Face-Down (3 cards)",
              titleEs: "3. A Ciegas Boca Abajo (3 cartas)",
              bodyEn:
                "Flip one blind card per turn. If it beats the pile, it plays and triggers powers. If it busts, you sweep the entire pile back into your hand!",
              bodyEs:
                "Voltea una carta a ciegas por turno. Si sirve, se juega con su poder. Si falla, comes todo el pozo de vuelta a tu mano.",
            },
          ].map((tier) => (
            <li
              key={tier.titleEn}
              className="rounded-xl border border-[rgba(212,168,87,0.2)] bg-[#18120e] p-4"
            >
              <h3 className="font-display text-lg font-bold text-[#f4efe4]">
                {locale === "es" ? tier.titleEs : tier.titleEn}
              </h3>
              <p className="mt-1.5 text-sm leading-relaxed text-[#cbbda3]">
                {locale === "es" ? tier.bodyEs : tier.bodyEn}
              </p>
            </li>
          ))}
        </ol>
      </section>

      {/* Balanced 8-item Power Cards + Four-of-a-Kind Grid */}
      <section className="mt-10">
        <h2 className="font-display text-2xl font-bold text-[#f4efe4]">
          {locale === "es" ? "Cartas Especiales y Quemas" : "Power Cards & Burns"}
        </h2>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          {SPECIAL_GALLERY.map(({ card, power, titleEn, titleEs }) => {
            const meta = POWER_BADGES[power];
            return (
              <div
                key={card.id}
                className="flex items-center gap-4 rounded-xl border border-[rgba(212,168,87,0.2)] bg-[#18120e] p-3.5"
              >
                <PlayingCard card={card} locale={locale} size="sm" />
                <div>
                  <h3 className="font-display text-base font-bold text-[#f4efe4]">
                    {locale === "es" ? titleEs : titleEn}
                  </h3>
                  <p className="mt-1 text-sm leading-relaxed text-[#dfd3bc]">
                    {locale === "es" ? meta.descEs : meta.descEn}
                  </p>
                </div>
              </div>
            );
          })}

          {/* 8th balanced grid item: Four-of-a-Kind Burn */}
          <div className="flex items-center gap-4 rounded-xl border border-[#d4a857]/40 bg-[#221811] p-3.5">
            <div className="flex h-[88px] w-[62px] shrink-0 flex-col items-center justify-center rounded-lg border border-[#dc4a24]/55 bg-[#2e130c] text-[#fb923c] sm:h-[98px] sm:w-[70px]">
              <Flame className="h-6 w-6" aria-hidden="true" />
              <span className="mt-1 font-mono-tabular text-xs font-bold">4×</span>
            </div>
            <div>
              <h3 className="font-display text-base font-bold text-[#f4efe4]">
                {locale === "es" ? "Quema de 4 Iguales" : "Four-of-a-Kind Burn"}
              </h3>
              <p className="mt-1 text-sm leading-relaxed text-[#dfd3bc]">
                {locale === "es"
                  ? "Si caen 4 cartas consecutivas del mismo valor en la cima del pozo, el pozo se quema al instante y repites turno."
                  : "Four consecutive cards of the same rank on top of the discard pile immediately incinerate the pile and grant an extra turn."}
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Competitive / Strict Mode Rules */}
      <section className="mt-10 rounded-xl border border-[#fb923c]/35 bg-[#20120c] p-5">
        <h2 className="flex items-center gap-2 font-display text-xl font-bold text-[#ffedd5]">
          <Flame className="h-5 w-5 text-[#fb923c]" aria-hidden="true" />
          {locale === "es"
            ? "Modo Estricto / Competitivo (+25% XP y Fichas)"
            : "Strict / Competitive Mode (+25% XP & Chips)"}
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-[#e6dac3]">
          {locale === "es"
            ? "Elimina todas las ayudas de mesa (sin cartas oscurecidas ni indicadores de ≥ / ≤7 / 3 de 4) y permite lanzar cartas ilegales como en una sobremesa real. Si detectas que un rival tiró una carta inválida, presiona ¡Falta! (tecla F) antes de que alguien la tape para que coma todo el pozo — si otro jugador también se equivoca encima, come el último en equivocarse. Cuidado: una falsa alarma sobre una jugada válida te hace comer el pozo a ti."
            : "Removes every table aid (no dimmed cards or ≥ / ≤7 / 3-of-4 hints) and lets anyone drop illegal cards just like a real card club. Spot an opponent's foul and hit Call Fault! (key F) before someone covers it to force them to eat the pile — if another player also errs on top, the last offender eats the pile. Beware: a false alarm on a legal play makes you eat the pile."}
        </p>
      </section>

      {/* Keyboard Controls */}
      <section className="mt-6 rounded-xl border border-[rgba(212,168,87,0.2)] bg-[#18120e] p-5">
        <h2 className="flex items-center gap-2 font-display text-xl font-bold text-[#f4efe4]">
          <Keyboard className="h-5 w-5 text-[#d4a857]" aria-hidden="true" />
          {locale === "es" ? "Atajos de Teclado" : "Keyboard Controls"}
        </h2>
        <div className="mt-3 flex flex-wrap items-center gap-x-8 gap-y-2 text-sm text-[#cbbda3]">
          <div className="whitespace-nowrap">
            <kbd className="font-mono-tabular rounded border border-[#d4a857]/40 bg-[#120e0b] px-2 py-0.5 text-xs text-[#f4efe4]">
              Enter
            </kbd>{" "}
            — {locale === "es" ? "Jugar selección / Confirmar" : "Play selected / Lock swap"}
          </div>
          <div className="whitespace-nowrap">
            <kbd className="font-mono-tabular rounded border border-[#d4a857]/40 bg-[#120e0b] px-2 py-0.5 text-xs text-[#f4efe4]">
              P
            </kbd>{" "}
            — {locale === "es" ? "Comer el pozo" : "Take discard pile"}
          </div>
          <div className="whitespace-nowrap">
            <kbd className="font-mono-tabular rounded border border-[#fb923c]/45 bg-[#200d07] px-2 py-0.5 text-xs text-[#fed7aa]">
              F
            </kbd>{" "}
            — {locale === "es" ? "Gritar ¡Falta! (Estricto)" : "Call Fault! (Strict)"}
          </div>
          <div className="whitespace-nowrap">
            <kbd className="font-mono-tabular rounded border border-[#d4a857]/40 bg-[#120e0b] px-2 py-0.5 text-xs text-[#f4efe4]">
              Esc
            </kbd>{" "}
            — {locale === "es" ? "Limpiar selección / Cerrar" : "Clear selection / Close"}
          </div>
        </div>
      </section>
    </div>
  );
}

"use client";

import { Check, Coins, Lock, Volume2 } from "lucide-react";
import { CardBackArt, PlayingCard } from "@/components/PlayingCard";
import { audioEngine, type SoundCue } from "@/lib/audio";
import {
  CARD_BACK_CATALOG,
  EMBLEM_CATALOG,
  FELT_CATALOG,
} from "@/lib/progression";
import { useProfileStore } from "@/store/useProfileStore";
import { buildPresetRules, type Card } from "@/types/game";

const PREVIEW_CARD: Card = {
  id: 101,
  rank: "ten",
  suit: "spades",
  deck_index: 0,
};

const SOUND_TESTS: Array<{ cue: SoundCue; labelEn: string; labelEs: string }> = [
  { cue: "card_play", labelEn: "Card Snap", labelEs: "Carta" },
  { cue: "combo_slam", labelEn: "Combo Slam", labelEs: "Combo" },
  { cue: "burn_pile", labelEn: "10 Burn", labelEs: "Quema 10" },
  { cue: "joker_dump", labelEn: "Joker Dump", labelEs: "Joker" },
  { cue: "escape_win", labelEn: "Victory", labelEs: "Victoria" },
];

export default function CustomizePage() {
  const locale = useProfileStore((s) => s.locale);
  const profile = useProfileStore((s) => s.profile);
  const volume = useProfileStore((s) => s.volume);
  const muted = useProfileStore((s) => s.muted);
  const setVolume = useProfileStore((s) => s.setVolume);
  const equipOrBuyFelt = useProfileStore((s) => s.equipOrBuyFelt);
  const equipOrBuyCardBack = useProfileStore((s) => s.equipOrBuyCardBack);
  const equipOrBuyEmblem = useProfileStore((s) => s.equipOrBuyEmblem);

  const activeFelt =
    FELT_CATALOG.find((f) => f.id === profile.equippedFelt) ?? FELT_CATALOG[0]!;
  const rules = buildPresetRules("chilean_classic");

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[rgba(212,168,87,0.2)] pb-5">
        <div>
          <h1 className="font-display text-3xl font-extrabold tracking-tight text-[#f4efe4] sm:text-4xl">
            {locale === "es" ? "Taller de Mesa" : "Table Workshop"}
          </h1>
          <p className="mt-1.5 text-sm text-[#cbbda3]">
            {locale === "es"
              ? "Personaliza el paño, los dorsos vectoriales y prueba la acústica sintética."
              : "Customize your baize felt, engraved SVG card backs, and procedural tabletop acoustics."}
          </p>
        </div>

        <div className="flex items-center gap-2 rounded-xl border border-[#d4a857]/40 bg-[#1c1510] px-4 py-2.5">
          <Coins className="h-5 w-5 text-[#d4a857]" aria-hidden="true" />
          <span className="font-mono-tabular text-lg font-bold text-[#d4a857]">
            {profile.chips}
          </span>
          <span className="text-xs text-[#cbbda3]">
            {locale === "es" ? "Fichas" : "Chips"}
          </span>
        </div>
      </div>

      {/* Live Preview Stage */}
      <section
        aria-label="Equipped table preview"
        className="table-felt-surface mt-6 flex flex-col items-center justify-center gap-4 overflow-hidden rounded-2xl border border-[#d4a857]/35 px-6 py-8 shadow-2xl sm:flex-row sm:gap-10"
        style={
          {
            "--felt-center": activeFelt.centerColor,
            "--felt-edge": activeFelt.edgeColor,
          } as React.CSSProperties
        }
      >
        <div className="relative z-10 flex items-center gap-4">
          <div className="-rotate-6">
            <PlayingCard
              faceDown
              backId={profile.equippedCardBack}
              size="md"
              locale={locale}
            />
          </div>
          <div className="rotate-6">
            <PlayingCard
              card={PREVIEW_CARD}
              rules={rules}
              size="md"
              locale={locale}
            />
          </div>
        </div>
        <div className="relative z-10 text-center sm:text-left">
          <p className="font-display text-xl font-bold text-[#f4efe4]">
            {locale === "es" ? activeFelt.nameEs : activeFelt.nameEn}
          </p>
          <p className="mt-1 max-w-sm text-xs text-[#dfd3bc]">
            {locale === "es" ? activeFelt.descEs : activeFelt.descEn}
          </p>
        </div>
      </section>

      {/* Table Felts */}
      <section className="mt-8">
        <h2 className="font-display text-2xl font-bold text-[#f4efe4]">
          {locale === "es" ? "Paños de Mesa" : "Table Felts"}
        </h2>
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {FELT_CATALOG.map((felt) => {
            const unlocked = profile.unlockedFelts.includes(felt.id);
            const equipped = profile.equippedFelt === felt.id;
            const canAfford = profile.chips >= felt.cost;
            return (
              <button
                key={felt.id}
                type="button"
                onClick={() => equipOrBuyFelt(felt.id)}
                disabled={!unlocked && !canAfford}
                className={`flex flex-col overflow-hidden rounded-xl border text-left transition-colors ${
                  equipped
                    ? "border-[#d4a857] bg-[#241a12]"
                    : unlocked
                      ? "border-[rgba(212,168,87,0.22)] bg-[#18120e] hover:border-[#d4a857]/55"
                      : canAfford
                        ? "border-[rgba(212,168,87,0.28)] bg-[#18120e] hover:border-[#d4a857]"
                        : "cursor-not-allowed border-[rgba(212,168,87,0.14)] bg-[#140f0c]"
                }`}
              >
                <div
                  className="h-20 w-full"
                  style={{
                    backgroundImage: `radial-gradient(circle at 50% 45%, ${felt.centerColor}, ${felt.edgeColor})`,
                  }}
                />
                <div className="flex flex-1 flex-col justify-between p-3.5">
                  <div>
                    <p className="text-sm font-bold text-[#f4efe4]">
                      {locale === "es" ? felt.nameEs : felt.nameEn}
                    </p>
                    <p className="mt-0.5 text-xs text-[#cbbda3]">
                      {locale === "es" ? felt.descEs : felt.descEn}
                    </p>
                  </div>
                  <div className="mt-3 flex items-center justify-between text-xs font-semibold">
                    {equipped ? (
                      <span className="inline-flex items-center gap-1 text-[#86efac]">
                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                        {locale === "es" ? "Equipado" : "Equipped"}
                      </span>
                    ) : unlocked ? (
                      <span className="text-[#d4a857]">
                        {locale === "es" ? "Equipar" : "Equip"}
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 font-mono-tabular text-[#d4a857]">
                        <Lock className="h-3 w-3" aria-hidden="true" />
                        {felt.cost} {locale === "es" ? "Fichas" : "Chips"}
                      </span>
                    )}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Card Backs */}
      <section className="mt-8">
        <h2 className="font-display text-2xl font-bold text-[#f4efe4]">
          {locale === "es" ? "Dorsos de Naipe" : "Engraved Card Backs"}
        </h2>
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {CARD_BACK_CATALOG.map((back) => {
            const unlocked = profile.unlockedCardBacks.includes(back.id);
            const equipped = profile.equippedCardBack === back.id;
            const canAfford = profile.chips >= back.cost;
            return (
              <button
                key={back.id}
                type="button"
                onClick={() => equipOrBuyCardBack(back.id)}
                disabled={!unlocked && !canAfford}
                className={`flex flex-col items-center rounded-xl border p-4 text-center transition-colors ${
                  equipped
                    ? "border-[#d4a857] bg-[#241a12]"
                    : unlocked
                      ? "border-[rgba(212,168,87,0.22)] bg-[#18120e] hover:border-[#d4a857]/55"
                      : canAfford
                        ? "border-[rgba(212,168,87,0.28)] bg-[#18120e] hover:border-[#d4a857]"
                        : "cursor-not-allowed border-[rgba(212,168,87,0.14)] bg-[#140f0c]"
                }`}
              >
                <div className="h-[116px] w-[82px]">
                  <CardBackArt backId={back.id} />
                </div>
                <p className="mt-3 text-sm font-bold text-[#f4efe4]">
                  {locale === "es" ? back.nameEs : back.nameEn}
                </p>
                <p className="mt-0.5 text-xs text-[#cbbda3]">
                  {locale === "es" ? back.descEs : back.descEn}
                </p>
                <div className="mt-3 text-xs font-semibold">
                  {equipped ? (
                    <span className="inline-flex items-center gap-1 text-[#86efac]">
                      <Check className="h-3.5 w-3.5" aria-hidden="true" />
                      {locale === "es" ? "Equipado" : "Equipped"}
                    </span>
                  ) : unlocked ? (
                    <span className="text-[#d4a857]">
                      {locale === "es" ? "Equipar" : "Equip"}
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 font-mono-tabular text-[#d4a857]">
                      <Lock className="h-3 w-3" aria-hidden="true" />
                      {back.cost}
                    </span>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Emblems + Foley Audio Mixer */}
      <div className="mt-8 grid gap-6 lg:grid-cols-2">
        <section className="rounded-2xl border border-[rgba(212,168,87,0.22)] bg-[#18120e] p-5">
          <h2 className="font-display text-xl font-bold text-[#f4efe4]">
            {locale === "es" ? "Emblemas de Jugador" : "Player Crests"}
          </h2>
          <div className="mt-3 grid grid-cols-2 gap-2.5">
            {EMBLEM_CATALOG.map((emb) => {
              const unlocked = profile.unlockedEmblems.includes(emb.id);
              const equipped = profile.equippedEmblem === emb.id;
              const canAfford = profile.chips >= emb.cost;
              return (
                <button
                  key={emb.id}
                  type="button"
                  onClick={() => equipOrBuyEmblem(emb.id)}
                  disabled={!unlocked && !canAfford}
                  className={`flex items-center justify-between rounded-lg border px-3 py-2.5 text-left text-xs font-semibold transition-colors ${
                    equipped
                      ? "border-[#d4a857] bg-[#2a1e14] text-[#f4efe4]"
                      : unlocked
                        ? "border-[rgba(212,168,87,0.2)] bg-[#140f0c] text-[#dfd3bc] hover:border-[#d4a857]/50"
                        : canAfford
                          ? "border-[rgba(212,168,87,0.25)] bg-[#140f0c] text-[#d4a857]"
                          : "cursor-not-allowed border-[rgba(212,168,87,0.14)] bg-[#120e0b] text-[#a9987d]"
                  }`}
                >
                  <span>{locale === "es" ? emb.nameEs : emb.nameEn}</span>
                  {equipped ? (
                    <Check className="h-4 w-4 text-[#86efac]" aria-hidden="true" />
                  ) : unlocked ? null : (
                    <span className="font-mono-tabular">{emb.cost}</span>
                  )}
                </button>
              );
            })}
          </div>
        </section>

        <section className="rounded-2xl border border-[rgba(212,168,87,0.22)] bg-[#18120e] p-5">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-xl font-bold text-[#f4efe4]">
              {locale === "es" ? "Mesa de Sonido Web Audio" : "Procedural Foley Mixer"}
            </h2>
            <Volume2 className="h-5 w-5 text-[#d4a857]" aria-hidden="true" />
          </div>

          <div className="mt-4">
            <div className="flex items-center justify-between text-xs text-[#cbbda3]">
              <label htmlFor="audio-volume-slider">
                {locale === "es" ? "Volumen Maestro" : "Master Volume"}
              </label>
              <span className="font-mono-tabular text-[#f4efe4]">
                {muted ? "0%" : `${Math.round(volume * 100)}%`}
              </span>
            </div>
            <input
              id="audio-volume-slider"
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={muted ? 0 : volume}
              onChange={(e) => setVolume(Number.parseFloat(e.target.value))}
              className="brass-slider mt-3 w-full"
            />
          </div>

          <div className="mt-4 flex flex-wrap gap-2">
            {SOUND_TESTS.map((s) => (
              <button
                key={s.cue}
                type="button"
                onClick={() => audioEngine.play(s.cue, 3)}
                className="rounded-lg border border-[rgba(212,168,87,0.25)] bg-[#221912] px-3 py-1.5 text-xs font-semibold text-[#f4efe4] hover:border-[#d4a857]"
              >
                {locale === "es" ? s.labelEs : s.labelEn}
              </button>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}

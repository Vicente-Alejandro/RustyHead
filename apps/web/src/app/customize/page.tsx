"use client";

import { useSyncExternalStore } from "react";
import {
  Check,
  CloudRain,
  Coins,
  Compass,
  Crown,
  Flame,
  Lock,
  Music,
  SkipForward,
  Sparkles,
  Volume2,
} from "lucide-react";
import { CardBackArt, PlayingCard } from "@/components/PlayingCard";
import { audioEngine, SOUNDTRACK_CATALOG, type SoundCue } from "@/lib/audio";
import {
  CARD_BACK_CATALOG,
  EMBLEM_CATALOG,
  FELT_CATALOG,
  type TableEmblemId,
} from "@/lib/progression";
import { type Card } from "@/types/game";
import { useProfileStore } from "@/store/useProfileStore";

const EMBLEM_ICONS: Record<TableEmblemId, typeof Crown> = {
  crown_rust: Crown,
  compass_rose: Compass,
  flame_ten: Flame,
  jester_mask: Sparkles,
};

const PREVIEW_CARD: Card = {
  id: 101,
  rank: "king",
  suit: "hearts",
  deck_index: 0,
};

const SOUND_TESTS: Array<{ cue: SoundCue; labelEn: string; labelEs: string }> = [
  { cue: "ui_click", labelEn: "UI Click", labelEs: "Botón" },
  { cue: "deal_riffle", labelEn: "Deal Riffle", labelEs: "Reparto" },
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
  const musicVolume = useProfileStore((s) => s.musicVolume);
  const ambienceVolume = useProfileStore((s) => s.ambienceVolume);
  const musicEnabled = useProfileStore((s) => s.musicEnabled);
  const ambienceEnabled = useProfileStore((s) => s.ambienceEnabled);
  const sfxEnabled = useProfileStore((s) => s.sfxEnabled);
  const muted = useProfileStore((s) => s.muted);
  const setVolume = useProfileStore((s) => s.setVolume);
  const setMusicVolume = useProfileStore((s) => s.setMusicVolume);
  const setAmbienceVolume = useProfileStore((s) => s.setAmbienceVolume);
  const toggleMusic = useProfileStore((s) => s.toggleMusic);
  const toggleAmbience = useProfileStore((s) => s.toggleAmbience);
  const toggleSfx = useProfileStore((s) => s.toggleSfx);
  const equipOrBuyFelt = useProfileStore((s) => s.equipOrBuyFelt);
  const equipOrBuyCardBack = useProfileStore((s) => s.equipOrBuyCardBack);
  const equipOrBuyEmblem = useProfileStore((s) => s.equipOrBuyEmblem);

  const activeFelt =
    FELT_CATALOG.find((f) => f.id === profile.equippedFelt) ?? FELT_CATALOG[0]!;
  const currentTrack = useSyncExternalStore(
    audioEngine.subscribeTrack,
    audioEngine.getCurrentTrack,
    () => null,
  );

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[rgba(212,168,87,0.2)] pb-5">
        <div>
          <h1 className="font-display text-3xl font-extrabold tracking-tight text-[#f4efe4] sm:text-4xl">
            {locale === "es" ? "Taller de Mesa" : "Table Workshop"}
          </h1>
          <p className="mt-1.5 text-sm text-[#cbbda3]">
            {locale === "es"
              ? "Personaliza el paño, los dorsos grabados y el paisaje sonoro del club."
              : "Customize your baize felt, engraved card backs, and cantina soundscape."}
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

      {/* Live Preview Stage wrapped in authentic leather rail & wool baize */}
      <section aria-label="Equipped table preview" className="mt-6">
        <div className="poker-table-rail !rounded-3xl !p-3 sm:!p-4">
          <div className="poker-table-bezel !rounded-2xl">
            <div
              className="poker-preview-felt flex flex-col items-center justify-center gap-5 rounded-[14px] px-6 py-8 sm:flex-row sm:gap-10"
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
                  <PlayingCard card={PREVIEW_CARD} size="md" locale={locale} />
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
            </div>
          </div>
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
                <div className="h-[116px] w-[82px] overflow-hidden rounded-[7px] shadow-[0_6px_14px_rgba(0,0,0,0.5)]">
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
                      {back.cost} {locale === "es" ? "Fichas" : "Chips"}
                    </span>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Emblems + 3-Channel Soundscape & Foley Mixer */}
      <div className="mt-8 grid gap-6 lg:grid-cols-2">
        <section className="flex flex-col justify-between rounded-2xl border border-[rgba(212,168,87,0.22)] bg-[#18120e] p-5">
          <div>
            <h2 className="font-display text-xl font-bold text-[#f4efe4]">
              {locale === "es" ? "Emblemas de Jugador" : "Player Crests"}
            </h2>
            <p className="mt-1 text-xs text-[#cbbda3]">
              {locale === "es"
                ? "Medallones de bronce grabados para tu perfil y mesa."
                : "Engraved brass medallions displayed on your profile and seat."}
            </p>
          </div>
          <div className="mt-4 grid flex-1 grid-cols-2 gap-3">
            {EMBLEM_CATALOG.map((emb) => {
              const Icon = EMBLEM_ICONS[emb.id];
              const unlocked = profile.unlockedEmblems.includes(emb.id);
              const equipped = profile.equippedEmblem === emb.id;
              const canAfford = profile.chips >= emb.cost;
              return (
                <button
                  key={emb.id}
                  type="button"
                  onClick={() => equipOrBuyEmblem(emb.id)}
                  disabled={!unlocked && !canAfford}
                  className={`flex min-h-[106px] flex-col items-start justify-between rounded-xl border p-3.5 text-left transition-colors ${
                    equipped
                      ? "border-[#d4a857] bg-[#2a1e14] text-[#f4efe4]"
                      : unlocked
                        ? "border-[rgba(212,168,87,0.22)] bg-[#140f0c] text-[#dfd3bc] hover:border-[#d4a857]/55"
                        : canAfford
                          ? "border-[rgba(212,168,87,0.28)] bg-[#140f0c] text-[#f4efe4] hover:border-[#d4a857]"
                          : "cursor-not-allowed border-[rgba(212,168,87,0.14)] bg-[#120e0b] text-[#a9987d]"
                  }`}
                >
                  <div className="flex w-full items-center justify-between">
                    <span
                      className={`flex h-9 w-9 items-center justify-center rounded-full border ${
                        equipped
                          ? "border-[#e2bd72] bg-[#3a2614] text-[#e2bd72]"
                          : "border-[#d4a857]/35 bg-[#211710] text-[#d4a857]"
                      }`}
                    >
                      <Icon className="h-4 w-4" aria-hidden="true" />
                    </span>
                    {equipped ? (
                      <Check className="h-4 w-4 text-[#86efac]" aria-hidden="true" />
                    ) : null}
                  </div>
                  <div className="mt-3 w-full">
                    <p className="text-xs font-bold text-[#f4efe4]">
                      {locale === "es" ? emb.nameEs : emb.nameEn}
                    </p>
                    <p className="mt-0.5 text-[11px] font-semibold">
                      {equipped ? (
                        <span className="text-[#86efac]">
                          {locale === "es" ? "Equipado" : "Equipped"}
                        </span>
                      ) : unlocked ? (
                        <span className="text-[#d4a857]">
                          {locale === "es" ? "Equipar" : "Equip"}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 font-mono-tabular text-[#d4a857]">
                          <Lock className="h-3 w-3" aria-hidden="true" />
                          {emb.cost} {locale === "es" ? "Fichas" : "Chips"}
                        </span>
                      )}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        <section className="rounded-2xl border border-[rgba(212,168,87,0.22)] bg-[#18120e] p-5">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-xl font-bold text-[#f4efe4]">
              {locale === "es" ? "Música, Ambiente y Foley" : "Music, Ambience & Foley"}
            </h2>
            <Volume2 className="h-5 w-5 text-[#d4a857]" aria-hidden="true" />
          </div>

          <div className="mt-4 space-y-3.5">
            <div>
              <div className="flex items-center justify-between text-xs">
                <button
                  type="button"
                  onClick={toggleMusic}
                  className={`flex items-center gap-1.5 font-semibold ${
                    musicEnabled ? "text-[#f4efe4]" : "text-[#9e8e74] line-through"
                  }`}
                >
                  <Music className="h-3.5 w-3.5 text-[#d4a857]" aria-hidden="true" />
                  {locale === "es" ? "Música de Cantina" : "Cantina Music"}
                </button>
                <span className="font-mono-tabular text-[#cbbda3]">
                  {muted || !musicEnabled ? "OFF" : `${Math.round(musicVolume * 100)}%`}
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={muted || !musicEnabled ? 0 : musicVolume}
                onChange={(e) => setMusicVolume(Number.parseFloat(e.target.value))}
                aria-label={locale === "es" ? "Volumen de música" : "Music volume"}
                className="brass-slider mt-1.5 w-full"
              />
            </div>

            <div>
              <div className="flex items-center justify-between text-xs">
                <button
                  type="button"
                  onClick={toggleAmbience}
                  className={`flex items-center gap-1.5 font-semibold ${
                    ambienceEnabled ? "text-[#f4efe4]" : "text-[#9e8e74] line-through"
                  }`}
                >
                  <CloudRain className="h-3.5 w-3.5 text-[#d4a857]" aria-hidden="true" />
                  {locale === "es" ? "Sonido Ambiental de Sala" : "Room Ambience"}
                </button>
                <span className="font-mono-tabular text-[#cbbda3]">
                  {muted || !ambienceEnabled ? "OFF" : `${Math.round(ambienceVolume * 100)}%`}
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={muted || !ambienceEnabled ? 0 : ambienceVolume}
                onChange={(e) => setAmbienceVolume(Number.parseFloat(e.target.value))}
                aria-label={locale === "es" ? "Volumen ambiental" : "Ambience volume"}
                className="brass-slider mt-1.5 w-full"
              />
            </div>

            <div>
              <div className="flex items-center justify-between text-xs">
                <button
                  type="button"
                  onClick={toggleSfx}
                  className={`flex items-center gap-1.5 font-semibold ${
                    sfxEnabled ? "text-[#f4efe4]" : "text-[#9e8e74] line-through"
                  }`}
                >
                  <Volume2 className="h-3.5 w-3.5 text-[#d4a857]" aria-hidden="true" />
                  {locale === "es" ? "Efectos de Cartas y UI" : "Card & UI Foley"}
                </button>
                <span className="font-mono-tabular text-[#cbbda3]">
                  {muted || !sfxEnabled ? "OFF" : `${Math.round(volume * 100)}%`}
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={muted || !sfxEnabled ? 0 : volume}
                onChange={(e) => setVolume(Number.parseFloat(e.target.value))}
                aria-label={locale === "es" ? "Volumen de efectos" : "SFX volume"}
                className="brass-slider mt-1.5 w-full"
              />
            </div>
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

          {/* 7-Track Club Jukebox Selector */}
          <div className="mt-5 border-t border-[rgba(212,168,87,0.16)] pt-4">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold tracking-wide text-[#cbbda3] uppercase">
                {locale === "es"
                  ? "Rockola del Club (7 pistas)"
                  : "Club Jukebox (7 tracks)"}
              </p>
              <button
                type="button"
                onClick={() => audioEngine.nextTrack()}
                disabled={muted || !musicEnabled}
                className="inline-flex items-center gap-1 rounded-md border border-[rgba(212,168,87,0.28)] bg-[#221912] px-2.5 py-1 text-[11px] font-semibold text-[#e2bd72] hover:border-[#d4a857] disabled:cursor-not-allowed disabled:opacity-40"
              >
                <SkipForward className="h-3 w-3" aria-hidden="true" />
                {locale === "es" ? "Siguiente" : "Next"}
              </button>
            </div>
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {SOUNDTRACK_CATALOG.map((track) => {
                const isPlaying = currentTrack?.id === track.id;
                return (
                  <button
                    key={track.id}
                    type="button"
                    disabled={muted || !musicEnabled}
                    onClick={() => audioEngine.selectTrack(track.id)}
                    title={locale === "es" ? track.subtitleEs : track.subtitleEn}
                    className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
                      isPlaying
                        ? "border-[#e2bd72] bg-[#312214] text-[#fff8e7]"
                        : "border-[rgba(212,168,87,0.2)] bg-[#140f0c] text-[#cbbda3] hover:border-[#d4a857]/60 hover:text-[#f4efe4]"
                    }`}
                  >
                    {track.title}
                  </button>
                );
              })}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}

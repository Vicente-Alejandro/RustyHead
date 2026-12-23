"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Award,
  BookOpen,
  CloudRain,
  Coins,
  Globe,
  Music,
  Palette,
  SkipForward,
  Sliders,
  Spade,
  Volume2,
  VolumeX,
} from "lucide-react";
import { audioEngine } from "@/lib/audio";
import { DICTIONARIES, type Locale } from "@/lib/i18n";
import { computeLevelInfo } from "@/lib/progression";
import { useProfileStore } from "@/store/useProfileStore";

/** Isolated mixer popover so AppHeader stays at minimal store subscriptions when closed. */
function AudioMixerPopover({ locale }: { locale: Locale }) {
  const muted = useProfileStore((s) => s.muted);
  const volume = useProfileStore((s) => s.volume);
  const musicVolume = useProfileStore((s) => s.musicVolume);
  const ambienceVolume = useProfileStore((s) => s.ambienceVolume);
  const musicEnabled = useProfileStore((s) => s.musicEnabled);
  const ambienceEnabled = useProfileStore((s) => s.ambienceEnabled);
  const sfxEnabled = useProfileStore((s) => s.sfxEnabled);
  const setVolume = useProfileStore((s) => s.setVolume);
  const setMusicVolume = useProfileStore((s) => s.setMusicVolume);
  const setAmbienceVolume = useProfileStore((s) => s.setAmbienceVolume);
  const toggleMusic = useProfileStore((s) => s.toggleMusic);
  const toggleAmbience = useProfileStore((s) => s.toggleAmbience);
  const toggleSfx = useProfileStore((s) => s.toggleSfx);

  const currentTrack = useSyncExternalStore(
    audioEngine.subscribeTrack,
    audioEngine.getCurrentTrack,
    () => null,
  );

  return (
    <div
      role="dialog"
      aria-label={locale === "es" ? "Mezclador de audio" : "Audio Mixer"}
      className="absolute top-12 right-0 z-50 w-72 rounded-xl border border-[#d4a857]/40 bg-[#18120e] p-4 shadow-2xl"
    >
      <p className="font-display text-sm font-bold text-[#f4efe4]">
        {locale === "es" ? "Ambiente y Sonido" : "Sound & Atmosphere"}
      </p>

      {/* Now Playing Jukebox Bar */}
      <div className="mt-2.5 flex items-center justify-between gap-2 rounded-lg border border-[rgba(212,168,87,0.2)] bg-[#120d0a] px-2.5 py-2">
        <div className="min-w-0">
          <p className="truncate text-xs font-semibold text-[#f4efe4]">
            {currentTrack
              ? currentTrack.title
              : locale === "es"
                ? "Rockola del Club (7 pistas)"
                : "Club Jukebox (7 tracks)"}
          </p>
          <p className="truncate text-[10px] text-[#cbbda3]">
            {currentTrack
              ? locale === "es"
                ? currentTrack.subtitleEs
                : currentTrack.subtitleEn
              : locale === "es"
                ? "Rotación automática"
                : "Auto-shuffling playlist"}
          </p>
        </div>
        <button
          type="button"
          onClick={() => audioEngine.nextTrack()}
          disabled={muted || !musicEnabled}
          aria-label={locale === "es" ? "Siguiente pista" : "Next track"}
          title={locale === "es" ? "Siguiente pista" : "Next track"}
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-[rgba(212,168,87,0.28)] bg-[#221811] text-[#e2bd72] transition-colors hover:border-[#d4a857] hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
        >
          <SkipForward className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>

      <div className="mt-3 space-y-3">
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
              {locale === "es" ? "Música" : "Music"}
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
              {locale === "es" ? "Ambiente" : "Ambience"}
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
              {locale === "es" ? "Efectos" : "SFX"}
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
    </div>
  );
}

export function AppHeader() {
  const pathname = usePathname();
  const hydrate = useProfileStore((s) => s.hydrate);
  const xp = useProfileStore((s) => s.profile.xp);
  const chips = useProfileStore((s) => s.profile.chips);
  const locale = useProfileStore((s) => s.locale);
  const muted = useProfileStore((s) => s.muted);
  const setLocale = useProfileStore((s) => s.setLocale);
  const toggleMute = useProfileStore((s) => s.toggleMute);

  const [mixerOpen, setMixerOpen] = useState(false);
  const mixerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    hydrate();
  }, [hydrate]);

  useEffect(() => {
    if (!mixerOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (mixerRef.current && !mixerRef.current.contains(e.target as Node)) {
        setMixerOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMixerOpen(false);
    };
    window.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [mixerOpen]);

  const dict = DICTIONARIES[locale];
  const levelInfo = computeLevelInfo(xp);

  const navItems = [
    { href: "/", label: dict.nav.play, icon: Spade },
    { href: "/stats", label: dict.nav.stats, icon: Award },
    { href: "/customize", label: dict.nav.customize, icon: Palette },
    { href: "/rules", label: dict.nav.rules, icon: BookOpen },
  ];

  return (
    <header className="sticky top-0 z-40 border-b border-[rgba(212,168,87,0.22)] bg-[#100c09]/95 backdrop-blur-sm">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-1 px-2 py-2 sm:gap-3 sm:px-5">
        <Link
          href="/"
          prefetch={true}
          onClick={() => audioEngine.play("ui_tab")}
          className="group flex shrink-0 items-center gap-1.5 rounded-md py-1 focus-visible:outline-2 sm:gap-2"
          aria-label="RustyHead Home"
        >
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-[#d4a857]/50 bg-[#251911] text-[#d4a857] shadow-sm sm:h-8 sm:w-8">
            <svg viewBox="0 0 24 24" className="h-4 w-4 sm:h-5 sm:w-5" aria-hidden="true">
              <path
                d="M12 2L14.8 7.6L21 8.5L16.5 12.9L17.6 19.1L12 16.2L6.4 19.1L7.5 12.9L3 8.5L9.2 7.6L12 2Z"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.75"
                strokeLinejoin="round"
              />
              <circle cx="12" cy="11.5" r="2.2" fill="#a94712" />
            </svg>
          </span>
          <span className="font-display text-sm font-bold tracking-tight whitespace-nowrap text-[#f4efe4] sm:text-lg">
            RustyHead
          </span>
        </Link>

        <nav aria-label="Primary navigation" className="flex items-center gap-0.5 sm:gap-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                prefetch={true}
                onClick={() => audioEngine.play("ui_tab")}
                title={item.label}
                aria-current={active ? "page" : undefined}
                className={`flex h-9 w-9 items-center justify-center gap-1.5 rounded-md text-sm font-medium whitespace-nowrap transition-colors sm:h-10 sm:w-auto sm:px-3 ${
                  active
                    ? "bg-[#2a1e15] text-[#f4efe4] ring-1 ring-[#d4a857]/50"
                    : "text-[#cbbda3] hover:bg-[#1d1610] hover:text-[#f4efe4]"
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="sr-only sm:not-sr-only">{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="flex shrink-0 items-center gap-1 sm:gap-2">
          <Link
            href="/stats"
            prefetch={true}
            onClick={() => audioEngine.play("ui_tab")}
            className="hidden min-h-[38px] items-center gap-2 rounded-md border border-[rgba(212,168,87,0.24)] bg-[#1b1511] px-2.5 text-xs whitespace-nowrap transition-colors hover:border-[#d4a857]/50 lg:flex"
            title={locale === "es" ? levelInfo.titleEs : levelInfo.titleEn}
          >
            <span className="font-mono-tabular font-semibold text-[#d4a857]">
              Lv.{levelInfo.level}
            </span>
            <span className="h-3 w-px bg-[#d4a857]/25" aria-hidden="true" />
            <span className="flex items-center gap-1 font-mono-tabular font-semibold text-[#f4efe4]">
              <Coins className="h-3.5 w-3.5 text-[#d4a857]" aria-hidden="true" />
              {chips}
            </span>
          </Link>

          <button
            type="button"
            onClick={() => setLocale(locale === "en" ? "es" : "en")}
            className="flex h-9 items-center gap-1 rounded-md border border-[rgba(212,168,87,0.25)] bg-[#1b1511] px-2 text-xs font-semibold text-[#e6dac3] transition-colors hover:border-[#d4a857]/60 hover:text-white sm:h-10"
            aria-label={
              locale === "en"
                ? "Switch language to Spanish"
                : "Cambiar idioma a Inglés"
            }
            title={locale === "en" ? "Cambiar a Español" : "Switch to English"}
          >
            <Globe className="h-3.5 w-3.5 text-[#d4a857]" aria-hidden="true" />
            <span>{locale === "en" ? "EN" : "ES"}</span>
          </button>

          {/* Compact Audio Controls: Master Mute + lazy-mounted 3-channel Mixer Popover */}
          <div ref={mixerRef} className="relative flex items-center gap-1">
            <button
              type="button"
              onClick={toggleMute}
              className="flex h-9 w-9 items-center justify-center rounded-md border border-[rgba(212,168,87,0.25)] bg-[#1b1511] text-[#e6dac3] transition-colors hover:border-[#d4a857]/60 hover:text-white sm:h-10 sm:w-10"
              aria-label={muted ? dict.table.soundOff : dict.table.soundOn}
              title={muted ? dict.table.soundOff : dict.table.soundOn}
            >
              {muted ? (
                <VolumeX className="h-4 w-4 text-[#b39f81]" aria-hidden="true" />
              ) : (
                <Volume2 className="h-4 w-4 text-[#d4a857]" aria-hidden="true" />
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                audioEngine.play("ui_click");
                setMixerOpen((v) => !v);
              }}
              aria-expanded={mixerOpen}
              aria-label={locale === "es" ? "Mezclador de audio" : "Audio mixer"}
              title={locale === "es" ? "Música y Ambiente" : "Music & Ambience"}
              className={`hidden h-10 w-10 items-center justify-center rounded-md border transition-colors sm:flex ${
                mixerOpen
                  ? "border-[#d4a857] bg-[#2a1e15] text-[#f4efe4]"
                  : "border-[rgba(212,168,87,0.25)] bg-[#1b1511] text-[#e6dac3] hover:border-[#d4a857]/60"
              }`}
            >
              <Sliders className="h-4 w-4 text-[#d4a857]" aria-hidden="true" />
            </button>

            {mixerOpen ? <AudioMixerPopover locale={locale} /> : null}
          </div>
        </div>
      </div>
    </header>
  );
}

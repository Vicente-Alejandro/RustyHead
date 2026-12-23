"use client";

import { useEffect } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Award,
  BookOpen,
  Coins,
  Globe,
  Palette,
  Spade,
  Volume2,
  VolumeX,
} from "lucide-react";
import { DICTIONARIES } from "@/lib/i18n";
import { computeLevelInfo } from "@/lib/progression";
import { useProfileStore } from "@/store/useProfileStore";

export function AppHeader() {
  const pathname = usePathname();
  const hydrate = useProfileStore((s) => s.hydrate);
  const profile = useProfileStore((s) => s.profile);
  const locale = useProfileStore((s) => s.locale);
  const muted = useProfileStore((s) => s.muted);
  const setLocale = useProfileStore((s) => s.setLocale);
  const toggleMute = useProfileStore((s) => s.toggleMute);

  useEffect(() => {
    hydrate();
  }, [hydrate]);

  const dict = DICTIONARIES[locale];
  const levelInfo = computeLevelInfo(profile.xp);

  const navItems = [
    { href: "/", label: dict.nav.play, icon: Spade },
    { href: "/stats", label: dict.nav.stats, icon: Award },
    { href: "/customize", label: dict.nav.customize, icon: Palette },
    { href: "/rules", label: dict.nav.rules, icon: BookOpen },
  ];

  return (
    <header className="sticky top-0 z-40 border-b border-[rgba(212,168,87,0.22)] bg-[#120e0b]/95 backdrop-blur-sm">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-1 px-2 py-2 sm:gap-3 sm:px-5">
        <Link
          href="/"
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
          <div className="flex flex-col leading-none">
            <span className="font-display text-sm font-bold tracking-tight whitespace-nowrap text-[#f4efe4] sm:text-lg">
              RustyHead
            </span>
            <span className="hidden text-[11px] font-medium whitespace-nowrap text-[#cbbda3] lg:block">
              {locale === "es" ? "Carecaca · Motor Rust" : "Carecaca · Rust Engine"}
            </span>
          </div>
        </Link>

        <nav aria-label="Primary navigation" className="flex items-center gap-0.5 sm:gap-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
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
            className="hidden min-h-[38px] items-center gap-2 rounded-md border border-[rgba(212,168,87,0.24)] bg-[#1b1511] px-2.5 text-xs whitespace-nowrap transition-colors hover:border-[#d4a857]/50 lg:flex"
            title={locale === "es" ? levelInfo.titleEs : levelInfo.titleEn}
          >
            <span className="font-mono-tabular font-semibold text-[#d4a857]">
              Lv.{levelInfo.level}
            </span>
            <span className="h-3 w-px bg-[#d4a857]/25" aria-hidden="true" />
            <span className="flex items-center gap-1 font-mono-tabular font-semibold text-[#f4efe4]">
              <Coins className="h-3.5 w-3.5 text-[#d4a857]" aria-hidden="true" />
              {profile.chips}
            </span>
          </Link>

          <button
            type="button"
            onClick={() => setLocale(locale === "en" ? "es" : "en")}
            className="flex h-9 items-center gap-1 rounded-md border border-[rgba(212,168,87,0.25)] bg-[#1b1511] px-2 text-xs font-semibold text-[#e6dac3] transition-colors hover:border-[#d4a857]/60 hover:text-white sm:h-10"
            aria-label={
              locale === "en"
                ? "Switch language to Chilean Spanish"
                : "Cambiar idioma a Inglés"
            }
            title={locale === "en" ? "Switch to Español (Chile)" : "Switch to English"}
          >
            <Globe className="h-3.5 w-3.5 text-[#d4a857]" aria-hidden="true" />
            <span>{locale === "en" ? "EN" : "ES"}</span>
          </button>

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
        </div>
      </div>
    </header>
  );
}

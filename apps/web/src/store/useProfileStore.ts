"use client";

import { z } from "zod";
import { create } from "zustand";
import { audioEngine } from "@/lib/audio";
import { type Locale } from "@/lib/i18n";
import {
  CARD_BACK_CATALOG,
  type CardBackId,
  createDefaultContracts,
  createDefaultProfile,
  EMBLEM_CATALOG,
  FELT_CATALOG,
  type FeltThemeId,
  type MatchSettlement,
  type PlayerProfile,
  PlayerProfileSchema,
  settleCompletedMatch,
  type TableEmblemId,
} from "@/lib/progression";
import { type GameSnapshot } from "@/types/game";

const STORAGE_KEY = "rustyhead.profile.v1";
const PREFS_KEY = "rustyhead.prefs.v1";

export const BotTempoSchema = z.enum(["relaxed", "crisp", "turbo"]);
export type BotTempo = z.infer<typeof BotTempoSchema>;

const UserPrefsSchema = z.object({
  locale: z.enum(["en", "es"]),
  muted: z.boolean(),
  volume: z.number().finite().min(0).max(1),
  musicVolume: z.number().finite().min(0).max(1),
  ambienceVolume: z.number().finite().min(0).max(1),
  musicEnabled: z.boolean(),
  ambienceEnabled: z.boolean(),
  sfxEnabled: z.boolean(),
  botTempo: BotTempoSchema,
});
type UserPrefs = z.infer<typeof UserPrefsSchema>;

const DEFAULT_PREFS: UserPrefs = {
  locale: "en",
  muted: false,
  volume: 0.72,
  musicVolume: 0.42,
  ambienceVolume: 0.25,
  musicEnabled: true,
  ambienceEnabled: true,
  sfxEnabled: true,
  botTempo: "crisp",
};

interface ProfileStoreState extends UserPrefs {
  hydrated: boolean;
  profile: PlayerProfile;
  hydrate: () => void;
  setLocale: (locale: Locale) => void;
  toggleMute: () => void;
  setVolume: (volume: number) => void;
  setMusicVolume: (volume: number) => void;
  setAmbienceVolume: (volume: number) => void;
  toggleMusic: () => void;
  toggleAmbience: () => void;
  toggleSfx: () => void;
  setBotTempo: (tempo: BotTempo) => void;
  setPlayerName: (name: string) => void;
  recordMatch: (snapshot: GameSnapshot) => MatchSettlement;
  equipOrBuyFelt: (id: FeltThemeId) => boolean;
  equipOrBuyCardBack: (id: CardBackId) => boolean;
  equipOrBuyEmblem: (id: TableEmblemId) => boolean;
  refreshContracts: () => void;
  resetProgress: () => void;
}

function saveProfile(profile: PlayerProfile): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(profile));
  } catch {
    // Ignore storage quota errors gracefully.
  }
}

function savePrefs(prefs: UserPrefs): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota errors gracefully.
  }
}

function extractPrefs(state: ProfileStoreState): UserPrefs {
  return {
    locale: state.locale,
    muted: state.muted,
    volume: state.volume,
    musicVolume: state.musicVolume,
    ambienceVolume: state.ambienceVolume,
    musicEnabled: state.musicEnabled,
    ambienceEnabled: state.ambienceEnabled,
    sfxEnabled: state.sfxEnabled,
    botTempo: state.botTempo,
  };
}

function syncAudio(prefs: UserPrefs): void {
  audioEngine.configure({
    muted: prefs.muted,
    sfxVolume: prefs.volume,
    musicVolume: prefs.musicVolume,
    ambienceVolume: prefs.ambienceVolume,
    musicEnabled: prefs.musicEnabled,
    ambienceEnabled: prefs.ambienceEnabled,
    sfxEnabled: prefs.sfxEnabled,
  });
}

export const useProfileStore = create<ProfileStoreState>((set, get) => ({
  hydrated: false,
  profile: createDefaultProfile(),
  ...DEFAULT_PREFS,

  hydrate: () => {
    if (get().hydrated || typeof window === "undefined") return;

    let loadedProfile = createDefaultProfile();
    let loadedPrefs: UserPrefs = { ...DEFAULT_PREFS };

    try {
      const rawProfile = window.localStorage.getItem(STORAGE_KEY);
      if (rawProfile) {
        const parsed = PlayerProfileSchema.safeParse(JSON.parse(rawProfile));
        if (parsed.success) {
          loadedProfile = parsed.data;
        }
      }
    } catch {
      loadedProfile = createDefaultProfile();
    }

    try {
      const rawPrefs = window.localStorage.getItem(PREFS_KEY);
      if (rawPrefs) {
        const parsed = UserPrefsSchema.partial().safeParse(JSON.parse(rawPrefs));
        if (parsed.success) {
          loadedPrefs = {
            ...DEFAULT_PREFS,
            ...parsed.data,
          };
        }
      }
    } catch {
      loadedPrefs = { ...DEFAULT_PREFS };
    }

    syncAudio(loadedPrefs);
    audioEngine.bindAutoUnlock();

    set({
      hydrated: true,
      profile: loadedProfile,
      ...loadedPrefs,
    });
  },

  setLocale: (locale) => {
    if (!get().hydrated) get().hydrate();
    const next = { ...extractPrefs(get()), locale };
    savePrefs(next);
    audioEngine.play("ui_toggle");
    set({ locale });
  },

  toggleMute: () => {
    if (!get().hydrated) get().hydrate();
    const next = { ...extractPrefs(get()), muted: !get().muted };
    syncAudio(next);
    savePrefs(next);
    if (!next.muted) audioEngine.play("ui_toggle");
    set({ muted: next.muted });
  },

  setVolume: (volume) => {
    if (!Number.isFinite(volume)) return;
    if (!get().hydrated) get().hydrate();
    const clamped = Math.max(0, Math.min(1, volume));
    const next = { ...extractPrefs(get()), volume: clamped };
    syncAudio(next);
    savePrefs(next);
    set({ volume: clamped });
  },

  setMusicVolume: (musicVolume) => {
    if (!Number.isFinite(musicVolume)) return;
    if (!get().hydrated) get().hydrate();
    const clamped = Math.max(0, Math.min(1, musicVolume));
    const next = { ...extractPrefs(get()), musicVolume: clamped };
    syncAudio(next);
    savePrefs(next);
    set({ musicVolume: clamped });
  },

  setAmbienceVolume: (ambienceVolume) => {
    if (!Number.isFinite(ambienceVolume)) return;
    if (!get().hydrated) get().hydrate();
    const clamped = Math.max(0, Math.min(1, ambienceVolume));
    const next = { ...extractPrefs(get()), ambienceVolume: clamped };
    syncAudio(next);
    savePrefs(next);
    set({ ambienceVolume: clamped });
  },

  toggleMusic: () => {
    if (!get().hydrated) get().hydrate();
    const next = { ...extractPrefs(get()), musicEnabled: !get().musicEnabled };
    syncAudio(next);
    savePrefs(next);
    audioEngine.play("ui_toggle");
    set({ musicEnabled: next.musicEnabled });
  },

  toggleAmbience: () => {
    if (!get().hydrated) get().hydrate();
    const next = { ...extractPrefs(get()), ambienceEnabled: !get().ambienceEnabled };
    syncAudio(next);
    savePrefs(next);
    audioEngine.play("ui_toggle");
    set({ ambienceEnabled: next.ambienceEnabled });
  },

  toggleSfx: () => {
    if (!get().hydrated) get().hydrate();
    const next = { ...extractPrefs(get()), sfxEnabled: !get().sfxEnabled };
    syncAudio(next);
    savePrefs(next);
    if (next.sfxEnabled) audioEngine.play("ui_toggle");
    set({ sfxEnabled: next.sfxEnabled });
  },

  setBotTempo: (botTempo) => {
    if (!get().hydrated) get().hydrate();
    const next = { ...extractPrefs(get()), botTempo };
    savePrefs(next);
    audioEngine.play("ui_click");
    set({ botTempo });
  },

  setPlayerName: (name) => {
    if (!get().hydrated) get().hydrate();
    const trimmed = name.trim().slice(0, 24);
    if (!trimmed) return;
    const updated = { ...get().profile, playerName: trimmed };
    saveProfile(updated);
    audioEngine.play("ui_click");
    set({ profile: updated });
  },

  recordMatch: (snapshot) => {
    if (!get().hydrated) get().hydrate();
    const settlement = settleCompletedMatch(get().profile, snapshot);
    saveProfile(settlement.updatedProfile);
    set({ profile: settlement.updatedProfile });
    return settlement;
  },

  equipOrBuyFelt: (id) => {
    if (!get().hydrated) get().hydrate();
    const { profile } = get();
    if (profile.unlockedFelts.includes(id)) {
      const updated = { ...profile, equippedFelt: id };
      saveProfile(updated);
      audioEngine.play("ui_click");
      set({ profile: updated });
      return true;
    }
    const item = FELT_CATALOG.find((f) => f.id === id);
    if (!item || profile.chips < item.cost) return false;
    const updated: PlayerProfile = {
      ...profile,
      chips: profile.chips - item.cost,
      unlockedFelts: [...profile.unlockedFelts, id],
      equippedFelt: id,
    };
    saveProfile(updated);
    audioEngine.play("chip_clink");
    set({ profile: updated });
    return true;
  },

  equipOrBuyCardBack: (id) => {
    if (!get().hydrated) get().hydrate();
    const { profile } = get();
    if (profile.unlockedCardBacks.includes(id)) {
      const updated = { ...profile, equippedCardBack: id };
      saveProfile(updated);
      audioEngine.play("ui_click");
      set({ profile: updated });
      return true;
    }
    const item = CARD_BACK_CATALOG.find((c) => c.id === id);
    if (!item || profile.chips < item.cost) return false;
    const updated: PlayerProfile = {
      ...profile,
      chips: profile.chips - item.cost,
      unlockedCardBacks: [...profile.unlockedCardBacks, id],
      equippedCardBack: id,
    };
    saveProfile(updated);
    audioEngine.play("chip_clink");
    set({ profile: updated });
    return true;
  },

  equipOrBuyEmblem: (id) => {
    if (!get().hydrated) get().hydrate();
    const { profile } = get();
    if (profile.unlockedEmblems.includes(id)) {
      const updated = { ...profile, equippedEmblem: id };
      saveProfile(updated);
      audioEngine.play("ui_click");
      set({ profile: updated });
      return true;
    }
    const item = EMBLEM_CATALOG.find((e) => e.id === id);
    if (!item || profile.chips < item.cost) return false;
    const updated: PlayerProfile = {
      ...profile,
      chips: profile.chips - item.cost,
      unlockedEmblems: [...profile.unlockedEmblems, id],
      equippedEmblem: id,
    };
    saveProfile(updated);
    audioEngine.play("chip_clink");
    set({ profile: updated });
    return true;
  },

  refreshContracts: () => {
    if (!get().hydrated) get().hydrate();
    const updated: PlayerProfile = {
      ...get().profile,
      contracts: createDefaultContracts(),
    };
    saveProfile(updated);
    audioEngine.play("ui_click");
    set({ profile: updated });
  },

  resetProgress: () => {
    const fresh = createDefaultProfile();
    saveProfile(fresh);
    audioEngine.play("ui_click");
    set({ hydrated: true, profile: fresh });
  },
}));

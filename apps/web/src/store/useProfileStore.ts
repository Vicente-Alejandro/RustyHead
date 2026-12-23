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
  botTempo: BotTempoSchema,
});
type UserPrefs = z.infer<typeof UserPrefsSchema>;

const DEFAULT_PREFS: UserPrefs = {
  locale: "en",
  muted: false,
  volume: 0.65,
  botTempo: "crisp",
};

interface ProfileStoreState {
  hydrated: boolean;
  profile: PlayerProfile;
  locale: Locale;
  muted: boolean;
  volume: number;
  botTempo: BotTempo;
  hydrate: () => void;
  setLocale: (locale: Locale) => void;
  toggleMute: () => void;
  setVolume: (volume: number) => void;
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

export const useProfileStore = create<ProfileStoreState>((set, get) => ({
  hydrated: false,
  profile: createDefaultProfile(),
  ...DEFAULT_PREFS,

  hydrate: () => {
    if (get().hydrated || typeof window === "undefined") return;

    let loadedProfile = createDefaultProfile();
    let loadedPrefs: UserPrefs = { ...DEFAULT_PREFS };

    // Isolate profile and preference deserialization so corrupt prefs never wipe career progress.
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

    audioEngine.setMuted(loadedPrefs.muted);
    audioEngine.setVolume(loadedPrefs.volume);

    set({
      hydrated: true,
      profile: loadedProfile,
      ...loadedPrefs,
    });
  },

  setLocale: (locale) => {
    if (!get().hydrated) get().hydrate();
    const { muted, volume, botTempo } = get();
    savePrefs({ locale, muted, volume, botTempo });
    set({ locale });
  },

  toggleMute: () => {
    if (!get().hydrated) get().hydrate();
    const { locale, muted, volume, botTempo } = get();
    const nextMuted = !muted;
    audioEngine.setMuted(nextMuted);
    savePrefs({ locale, muted: nextMuted, volume, botTempo });
    set({ muted: nextMuted });
  },

  setVolume: (volume) => {
    if (!Number.isFinite(volume)) return;
    if (!get().hydrated) get().hydrate();
    const clamped = Math.max(0, Math.min(1, volume));
    const { locale, muted, botTempo } = get();
    audioEngine.setVolume(clamped);
    savePrefs({ locale, muted, volume: clamped, botTempo });
    set({ volume: clamped });
  },

  setBotTempo: (botTempo) => {
    if (!get().hydrated) get().hydrate();
    const { locale, muted, volume } = get();
    savePrefs({ locale, muted, volume, botTempo });
    set({ botTempo });
  },

  setPlayerName: (name) => {
    if (!get().hydrated) get().hydrate();
    const trimmed = name.trim().slice(0, 24);
    if (!trimmed) return;
    const updated = { ...get().profile, playerName: trimmed };
    saveProfile(updated);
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
    audioEngine.play("unlock_chime");
    set({ profile: updated });
    return true;
  },

  equipOrBuyCardBack: (id) => {
    if (!get().hydrated) get().hydrate();
    const { profile } = get();
    if (profile.unlockedCardBacks.includes(id)) {
      const updated = { ...profile, equippedCardBack: id };
      saveProfile(updated);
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
    audioEngine.play("unlock_chime");
    set({ profile: updated });
    return true;
  },

  equipOrBuyEmblem: (id) => {
    if (!get().hydrated) get().hydrate();
    const { profile } = get();
    if (profile.unlockedEmblems.includes(id)) {
      const updated = { ...profile, equippedEmblem: id };
      saveProfile(updated);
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
    audioEngine.play("unlock_chime");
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
    set({ profile: updated });
  },

  resetProgress: () => {
    const fresh = createDefaultProfile();
    saveProfile(fresh);
    set({ hydrated: true, profile: fresh });
  },
}));

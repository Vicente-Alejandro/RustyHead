import { beforeEach, describe, expect, it } from "vitest";
import { createDefaultProfile } from "@/lib/progression";
import { useProfileStore } from "@/store/useProfileStore";

describe("useProfileStore", () => {
  beforeEach(() => {
    window.localStorage.clear();
    useProfileStore.setState({
      hydrated: false,
      profile: createDefaultProfile(),
      locale: "en",
      muted: false,
      volume: 0.72,
      musicVolume: 0.34,
      ambienceVolume: 0.24,
      musicEnabled: true,
      ambienceEnabled: true,
      sfxEnabled: true,
      botTempo: "crisp",
    });
  });

  it("isolates corrupt preferences without wiping a valid persisted profile", () => {
    const saved = { ...createDefaultProfile(), playerName: "Alejandro", chips: 500 };
    window.localStorage.setItem("rustyhead.profile.v1", JSON.stringify(saved));
    window.localStorage.setItem("rustyhead.prefs.v1", "{bad-json");

    useProfileStore.getState().hydrate();
    const state = useProfileStore.getState();

    expect(state.profile.playerName).toBe("Alejandro");
    expect(state.profile.chips).toBe(500);
    expect(state.volume).toBe(0.72);
  });

  it("ignores NaN and out-of-range volume mutations", () => {
    useProfileStore.getState().hydrate();
    useProfileStore.getState().setVolume(Number.NaN);
    expect(useProfileStore.getState().volume).toBe(0.72);

    useProfileStore.getState().setVolume(1.8);
    expect(useProfileStore.getState().volume).toBe(1);
  });

  it("purchases and equips a locked felt when player has enough chips", () => {
    useProfileStore.setState({
      hydrated: true,
      profile: { ...createDefaultProfile(), chips: 300 },
    });

    const ok = useProfileStore.getState().equipOrBuyFelt("valparaiso_slate");
    expect(ok).toBe(true);
    expect(useProfileStore.getState().profile.equippedFelt).toBe("valparaiso_slate");
    expect(useProfileStore.getState().profile.chips).toBe(140);
  });
});

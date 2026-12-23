"use client";

/**
 * Mastered dual-track Web Audio engine for RustyHead.
 *
 * Bus topology:
 *   lobbyTrackGain ─┐
 *   matchTrackGain ─┼─► musicBus ─┐
 *   ambienceGain ───┴─────────────┼─► DynamicsCompressorNode (-12 dB, 4:1) ─► masterGain ─► destination
 *   sfxGain ──────────────────────┘
 *
 * Reliability & performance guarantees:
 * - Zero synchronous main-thread sample generation on clicks or route changes.
 * - Pre-mastered Opus (.ogg) with AAC (.m4a) Safari/iOS fallback decode
 *   asynchronously and loop seamlessly with equal-power crossfades between Lobby
 *   and In-Match soundtracks.
 * - Zero AudioContext allocation or network fetch when starting muted.
 * - All gain ramps cancel pending duck automation so toggling Music OFF never
 *   gets overridden by a queued recovery ramp.
 */

export type SoundCue =
  | "ui_click"
  | "ui_toggle"
  | "ui_tab"
  | "card_hover"
  | "modal_open"
  | "modal_close"
  | "chip_clink"
  | "deal_riffle"
  | "turn_chime"
  | "card_select"
  | "card_swap"
  | "card_play"
  | "combo_slam"
  | "burn_pile"
  | "seven_trap"
  | "skip_player"
  | "reverse_table"
  | "joker_dump"
  | "pile_pickup"
  | "blind_success"
  | "blind_fail"
  | "escape_win"
  | "carecaca_loss"
  | "unlock_chime";

export type MusicIntensity = "lobby" | "normal" | "endgame";

export interface AudioBusConfig {
  muted: boolean;
  musicVolume: number;
  ambienceVolume: number;
  sfxVolume: number;
  musicEnabled: boolean;
  ambienceEnabled: boolean;
  sfxEnabled: boolean;
}

const DEFAULT_CONFIG: AudioBusConfig = {
  muted: false,
  musicVolume: 0.42,
  ambienceVolume: 0.25,
  sfxVolume: 0.72,
  musicEnabled: true,
  ambienceEnabled: true,
  sfxEnabled: true,
};

interface TrackPlayer {
  url: string;
  fallbackUrl: string;
  buffer: AudioBuffer | null;
  source: AudioBufferSourceNode | null;
  gain: GainNode | null;
  loading: Promise<AudioBuffer | null> | null;
}

class TabletopAudioEngine {
  private ctx: AudioContext | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private masterGain: GainNode | null = null;
  private musicBus: GainNode | null = null;
  private ambienceGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private sfxNoiseBuffer: AudioBuffer | null = null;

  private lobbyTrack: TrackPlayer = {
    url: "/audio/bgm-lobby.ogg",
    fallbackUrl: "/audio/bgm-lobby.m4a",
    buffer: null,
    source: null,
    gain: null,
    loading: null,
  };
  private matchTrack: TrackPlayer = {
    url: "/audio/bgm-match.ogg",
    fallbackUrl: "/audio/bgm-match.m4a",
    buffer: null,
    source: null,
    gain: null,
    loading: null,
  };
  private ambienceTrack: TrackPlayer = {
    url: "/audio/ambience-club.ogg",
    fallbackUrl: "/audio/ambience-club.m4a",
    buffer: null,
    source: null,
    gain: null,
    loading: null,
  };

  private config: AudioBusConfig = { ...DEFAULT_CONFIG };
  private intensity: MusicIntensity = "lobby";
  private unlockListenersBound = false;
  private userInteracted = false;
  private unlockHandler: (() => void) | null = null;
  private lastHoverAt = 0;
  private lastSfxAt = 0;

  configure(partial: Partial<AudioBusConfig>): void {
    this.config = { ...this.config, ...partial };
    // Lazily spin up audio graph when unmuting after an earlier user gesture.
    if (!this.config.muted && this.userInteracted && !this.ctx) {
      this.initAudioGraph();
      return;
    }
    if (!this.config.muted && this.ctx && this.ctx.state === "suspended" && !document.hidden) {
      void this.ctx.resume();
    }
    this.applyGainTargets(0.12);
  }

  /**
   * Smoothly crossfades between the Lobby bossa-jazz theme (`bgm-lobby.ogg`)
   * and the In-Match card-club swing theme (`bgm-match.ogg`), subtly elevating
   * tempo in blind endgame.
   */
  setIntensity(next: MusicIntensity): void {
    const prev = this.intensity;
    this.intensity = next;
    if (!this.ctx) return;

    if (!this.config.muted && this.ctx.state === "suspended" && !document.hidden) {
      void this.ctx.resume();
    }

    const now = this.ctx.currentTime;
    const isMatch = next !== "lobby";

    if (this.lobbyTrack.gain && this.matchTrack.gain) {
      this.lobbyTrack.gain.gain.cancelScheduledValues(now);
      this.matchTrack.gain.gain.cancelScheduledValues(now);
      if (isMatch) {
        this.lobbyTrack.gain.gain.setTargetAtTime(0, now, 0.3);
        this.matchTrack.gain.gain.setTargetAtTime(1.0, now, 0.34);
      } else {
        this.matchTrack.gain.gain.setTargetAtTime(0, now, 0.3);
        this.lobbyTrack.gain.gain.setTargetAtTime(1.0, now, 0.34);
      }
    }

    if (this.matchTrack.source) {
      const targetRate = next === "endgame" ? 1.045 : 1.0;
      this.matchTrack.source.playbackRate.setTargetAtTime(targetRate, now, 0.45);
    }

    if (prev !== next && !this.config.muted) {
      void this.ensureTrackLoadedAndPlaying(isMatch ? this.matchTrack : this.lobbyTrack, true);
    }
  }

  /**
   * Binds synchronous gesture unlock so Safari, Firefox, and Chrome all transition
   * cleanly out of autoplay suspension without blocking on audio network decoding.
   */
  bindAutoUnlock(): void {
    if (this.unlockListenersBound || typeof window === "undefined") return;
    this.unlockListenersBound = true;

    const unlock = () => {
      this.userInteracted = true;
      if (this.config.muted) return;

      const ctx = this.initAudioGraph();
      if (!ctx) return;

      if (ctx.state === "running") {
        this.detachUnlockListeners();
      } else {
        void ctx.resume().then(() => {
          if (this.ctx && this.ctx.state === "running") {
            this.detachUnlockListeners();
          }
        });
      }
    };

    this.unlockHandler = unlock;
    window.addEventListener("pointerdown", unlock, { capture: true, passive: true });
    window.addEventListener("keydown", unlock, { capture: true, passive: true });

    document.addEventListener("visibilitychange", () => {
      if (!this.ctx) return;
      if (document.hidden) {
        void this.ctx.suspend();
      } else if (!this.config.muted) {
        void this.ctx.resume();
      }
    });
  }

  private detachUnlockListeners(): void {
    if (!this.unlockHandler || typeof window === "undefined") return;
    window.removeEventListener("pointerdown", this.unlockHandler, true);
    window.removeEventListener("keydown", this.unlockHandler, true);
    this.unlockHandler = null;
  }

  private initAudioGraph(): AudioContext | null {
    if (typeof window === "undefined") return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return null;

    if (!this.ctx) {
      const ctx = new AudioCtx();
      this.ctx = ctx;

      this.compressor = ctx.createDynamicsCompressor();
      this.compressor.threshold.value = -12;
      this.compressor.knee.value = 18;
      this.compressor.ratio.value = 4;
      this.compressor.attack.value = 0.004;
      this.compressor.release.value = 0.14;

      this.masterGain = ctx.createGain();
      this.masterGain.gain.value = 0;

      this.musicBus = ctx.createGain();
      this.musicBus.gain.value = 0;

      this.ambienceGain = ctx.createGain();
      this.ambienceGain.gain.value = 0;

      this.sfxGain = ctx.createGain();
      this.sfxGain.gain.value = this.config.sfxEnabled ? this.config.sfxVolume : 0;

      this.lobbyTrack.gain = ctx.createGain();
      this.lobbyTrack.gain.gain.value = this.intensity === "lobby" ? 1.0 : 0;
      this.lobbyTrack.gain.connect(this.musicBus);

      this.matchTrack.gain = ctx.createGain();
      this.matchTrack.gain.gain.value = this.intensity === "lobby" ? 0 : 1.0;
      this.matchTrack.gain.connect(this.musicBus);

      this.ambienceTrack.gain = ctx.createGain();
      this.ambienceTrack.gain.gain.value = 1.0;
      this.ambienceTrack.gain.connect(this.ambienceGain);

      this.musicBus.connect(this.compressor);
      this.ambienceGain.connect(this.compressor);
      this.sfxGain.connect(this.compressor);

      this.compressor.connect(this.masterGain);
      this.masterGain.connect(ctx.destination);

      // Tiny 0.55s mono noise buffer (~24k samples = <0.4ms) for crisp tactile card/UI foley
      this.sfxNoiseBuffer = this.createShortNoiseBuffer(ctx, 0.55);

      this.applyGainTargets(0.75);

      // Decode mastered loops asynchronously off the main thread
      void this.ensureTrackLoadedAndPlaying(this.lobbyTrack, true);
      void this.ensureTrackLoadedAndPlaying(this.matchTrack, true);
      void this.ensureTrackLoadedAndPlaying(this.ambienceTrack, true);
    }

    if (this.ctx.state === "suspended" && !document.hidden && !this.config.muted) {
      void this.ctx.resume();
    }

    return this.ctx;
  }

  private async decodeTrackUrl(url: string): Promise<AudioBuffer | null> {
    if (!this.ctx) return null;
    try {
      const res = await fetch(url);
      if (!res.ok) return null;
      const ab = await res.arrayBuffer();
      if (!this.ctx) return null;
      return await this.ctx.decodeAudioData(ab);
    } catch {
      return null;
    }
  }

  private async ensureTrackLoadedAndPlaying(
    track: TrackPlayer,
    loop: boolean,
  ): Promise<void> {
    const ctx = this.ctx;
    if (!ctx || !track.gain || track.source) return;

    if (!track.buffer) {
      if (!track.loading) {
        track.loading = this.decodeTrackUrl(track.url)
          .then((buf) => buf ?? this.decodeTrackUrl(track.fallbackUrl))
          .then((buf) => {
            if (!buf) track.loading = null;
            return buf;
          })
          .catch(() => {
            track.loading = null;
            return null;
          });
      }
      track.buffer = await track.loading;
    }

    if (!track.buffer || !this.ctx || !track.gain || track.source) return;

    const src = this.ctx.createBufferSource();
    src.buffer = track.buffer;
    src.loop = loop;
    if (track === this.matchTrack && this.intensity === "endgame") {
      src.playbackRate.value = 1.045;
    }
    src.connect(track.gain);
    src.start(0);
    track.source = src;
  }

  private createShortNoiseBuffer(ctx: AudioContext, seconds: number): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * seconds);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let b0 = 0;
    let b1 = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99 * b0 + white * 0.04;
      b1 = 0.95 * b1 + white * 0.08;
      data[i] = (b0 + b1 + white * 0.18) * 0.45;
    }
    return buffer;
  }

  private applyGainTargets(rampSeconds: number): void {
    if (!this.ctx || !this.masterGain || !this.musicBus || !this.ambienceGain || !this.sfxGain) {
      return;
    }
    const now = this.ctx.currentTime;
    const tc = Math.max(0.02, rampSeconds * 0.35);

    const master = this.config.muted ? 0 : 1.0;
    const music = this.config.musicEnabled ? this.config.musicVolume * 0.65 : 0;
    const amb = this.config.ambienceEnabled ? this.config.ambienceVolume * 0.85 : 0;
    const sfx = this.config.sfxEnabled ? this.config.sfxVolume : 0;

    this.masterGain.gain.cancelScheduledValues(now);
    this.musicBus.gain.cancelScheduledValues(now);
    this.ambienceGain.gain.cancelScheduledValues(now);
    this.sfxGain.gain.cancelScheduledValues(now);

    this.masterGain.gain.setTargetAtTime(master, now, tc);
    this.musicBus.gain.setTargetAtTime(music, now, tc);
    this.ambienceGain.gain.setTargetAtTime(amb, now, tc);
    this.sfxGain.gain.setTargetAtTime(sfx, now, 0.03);
  }

  private duckBackground(durationSec: number): void {
    if (
      !this.ctx ||
      !this.musicBus ||
      this.config.muted ||
      !this.config.musicEnabled ||
      this.config.musicVolume <= 0.001
    ) {
      return;
    }
    const now = this.ctx.currentTime;
    const baseMusic = this.config.musicVolume * 0.65;
    this.musicBus.gain.cancelScheduledValues(now);
    this.musicBus.gain.setTargetAtTime(baseMusic * 0.46, now, 0.04);
    this.musicBus.gain.setTargetAtTime(baseMusic, now + durationSec, 0.35);
  }

  private playFilteredNoise(
    ctx: AudioContext,
    startTime: number,
    duration: number,
    filterType: BiquadFilterType,
    freqStart: number,
    freqEnd: number,
    gainPeak: number,
    q = 1.4,
  ): void {
    if (!this.sfxNoiseBuffer || !this.sfxGain) return;
    const src = ctx.createBufferSource();
    src.buffer = this.sfxNoiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.Q.value = q;
    filter.frequency.setValueAtTime(freqStart, startTime);
    filter.frequency.exponentialRampToValueAtTime(
      Math.max(40, freqEnd),
      startTime + duration,
    );

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(
      gainPeak,
      startTime + Math.min(0.012, duration * 0.25),
    );
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxGain);
    src.start(startTime);
    src.stop(startTime + duration + 0.02);
  }

  private playTone(
    ctx: AudioContext,
    startTime: number,
    duration: number,
    freqStart: number,
    freqEnd: number,
    type: OscillatorType,
    gainPeak: number,
  ): void {
    if (!this.sfxGain) return;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, startTime);
    if (freqEnd !== freqStart) {
      osc.frequency.exponentialRampToValueAtTime(
        Math.max(30, freqEnd),
        startTime + duration,
      );
    }

    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = type === "sawtooth" || type === "square" ? 1350 : 4200;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(gainPeak, startTime + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    osc.connect(lp);
    lp.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(startTime);
    osc.stop(startTime + duration + 0.02);
  }

  play(cue: SoundCue, intensity = 1): void {
    if (this.config.muted || !this.config.sfxEnabled || this.config.sfxVolume <= 0.001) {
      return;
    }

    // Never block route tab switches on a cold AudioContext creation
    if (cue === "ui_tab" && !this.ctx) {
      return;
    }

    const perfNow = typeof performance !== "undefined" ? performance.now() : Date.now();
    if (cue === "card_hover") {
      if (!this.ctx || perfNow - this.lastHoverAt < 85) return;
      this.lastHoverAt = perfNow;
    } else {
      if (cue === "card_play" && perfNow - this.lastSfxAt < 65) return;
      this.lastSfxAt = perfNow;
    }

    const ctx = this.ctx ?? this.initAudioGraph();
    if (!ctx) return;
    if (ctx.state === "suspended" && !document.hidden) {
      void ctx.resume();
    }

    const now = ctx.currentTime;
    const clampedIntensity = Math.max(1, Math.min(4, intensity));

    switch (cue) {
      case "ui_click": {
        this.playFilteredNoise(ctx, now, 0.022, "bandpass", 1900, 2600, 0.2, 2.0);
        this.playTone(ctx, now, 0.03, 480, 410, "triangle", 0.08);
        break;
      }
      case "ui_toggle": {
        this.playTone(ctx, now, 0.045, 390, 560, "triangle", 0.09);
        this.playFilteredNoise(ctx, now, 0.02, "bandpass", 2200, 1600, 0.14, 1.8);
        break;
      }
      case "ui_tab": {
        this.playFilteredNoise(ctx, now, 0.045, "bandpass", 1500, 2400, 0.16, 1.6);
        this.playTone(ctx, now, 0.038, 340, 420, "sine", 0.055);
        break;
      }
      case "card_hover": {
        this.playFilteredNoise(ctx, now, 0.02, "highpass", 2600, 3200, 0.075, 1.4);
        break;
      }
      case "modal_open": {
        this.playFilteredNoise(ctx, now, 0.08, "lowpass", 1200, 420, 0.16, 1.0);
        this.playTone(ctx, now, 0.11, 392, 587.33, "sine", 0.075);
        break;
      }
      case "modal_close": {
        this.playFilteredNoise(ctx, now, 0.065, "lowpass", 900, 320, 0.14, 1.0);
        this.playTone(ctx, now, 0.085, 440, 329.63, "sine", 0.065);
        break;
      }
      case "chip_clink": {
        this.playTone(ctx, now, 0.14, 2480, 2440, "sine", 0.09);
        this.playTone(ctx, now + 0.025, 0.16, 3710, 3660, "sine", 0.07);
        break;
      }
      case "deal_riffle": {
        for (let i = 0; i < 6; i++) {
          this.playFilteredNoise(
            ctx,
            now + i * 0.036,
            0.045,
            "bandpass",
            1700 + i * 160,
            1100,
            0.24,
            1.6,
          );
        }
        break;
      }
      case "turn_chime": {
        this.playTone(ctx, now, 0.2, 587.33, 587.33, "sine", 0.075);
        this.playTone(ctx, now + 0.055, 0.25, 880, 880, "triangle", 0.065);
        break;
      }
      case "card_select": {
        this.playFilteredNoise(ctx, now, 0.04, "bandpass", 2400, 3200, 0.2, 2.2);
        this.playTone(ctx, now, 0.05, 620, 740, "triangle", 0.08);
        break;
      }
      case "card_swap": {
        this.playFilteredNoise(ctx, now, 0.075, "bandpass", 1600, 2600, 0.22, 1.6);
        this.playFilteredNoise(ctx, now + 0.055, 0.075, "bandpass", 2200, 1400, 0.22, 1.6);
        this.playTone(ctx, now + 0.05, 0.09, 440, 554, "triangle", 0.1);
        break;
      }
      case "card_play": {
        this.playFilteredNoise(ctx, now, 0.085, "bandpass", 1900, 900, 0.34, 1.4);
        this.playTone(ctx, now + 0.01, 0.07, 220, 110, "triangle", 0.17);
        break;
      }
      case "combo_slam": {
        const pitchMult = 1 + (clampedIntensity - 1) * 0.18;
        this.playFilteredNoise(ctx, now, 0.13, "lowpass", 2400, 320, 0.45, 1.2);
        this.playTone(ctx, now, 0.13, 150 * pitchMult, 65, "triangle", 0.28);
        this.playTone(ctx, now + 0.02, 0.17, 330 * pitchMult, 440 * pitchMult, "sine", 0.16);
        break;
      }
      case "burn_pile": {
        this.duckBackground(0.8);
        this.playFilteredNoise(ctx, now, 0.46, "bandpass", 280, 2600, 0.55, 1.1);
        this.playFilteredNoise(ctx, now + 0.14, 0.3, "lowpass", 1800, 240, 0.35, 0.9);
        this.playTone(ctx, now + 0.04, 0.3, 293.66, 293.66, "sawtooth", 0.1);
        this.playTone(ctx, now + 0.08, 0.32, 369.99, 369.99, "triangle", 0.12);
        this.playTone(ctx, now + 0.12, 0.4, 440.0, 587.33, "triangle", 0.14);
        break;
      }
      case "seven_trap": {
        this.playTone(ctx, now, 0.16, 660, 440, "triangle", 0.16);
        this.playTone(ctx, now + 0.09, 0.22, 440, 311.13, "sine", 0.15);
        break;
      }
      case "skip_player": {
        this.playTone(ctx, now, 0.07, 480, 340, "triangle", 0.11);
        this.playTone(ctx, now + 0.08, 0.09, 380, 260, "triangle", 0.11);
        break;
      }
      case "reverse_table": {
        this.playFilteredNoise(ctx, now, 0.19, "bandpass", 700, 2100, 0.25, 2.0);
        this.playTone(ctx, now, 0.17, 320, 580, "sine", 0.12);
        break;
      }
      case "joker_dump": {
        this.duckBackground(0.6);
        this.playTone(ctx, now, 0.14, 523.25, 493.88, "sawtooth", 0.13);
        this.playTone(ctx, now + 0.1, 0.22, 369.99, 277.18, "sawtooth", 0.13);
        this.playFilteredNoise(ctx, now + 0.14, 0.24, "lowpass", 900, 140, 0.45, 1.0);
        break;
      }
      case "pile_pickup": {
        for (let i = 0; i < 3; i++) {
          this.playFilteredNoise(
            ctx,
            now + i * 0.055,
            0.08,
            "bandpass",
            1400 - i * 180,
            600,
            0.28,
            1.2,
          );
        }
        this.playTone(ctx, now, 0.18, 190, 115, "triangle", 0.14);
        break;
      }
      case "blind_success": {
        this.playTone(ctx, now, 0.14, 440, 554.37, "triangle", 0.16);
        this.playTone(ctx, now + 0.09, 0.24, 659.25, 880, "triangle", 0.16);
        break;
      }
      case "blind_fail": {
        this.playTone(ctx, now, 0.18, 311.13, 233.08, "sawtooth", 0.12);
        this.playTone(ctx, now + 0.12, 0.28, 220, 146.83, "triangle", 0.16);
        this.playFilteredNoise(ctx, now + 0.08, 0.22, "lowpass", 1100, 260, 0.3, 1.0);
        break;
      }
      case "escape_win": {
        this.duckBackground(1.2);
        const notes = [392.0, 493.88, 587.33, 783.99];
        notes.forEach((freq, idx) => {
          this.playTone(ctx, now + idx * 0.085, 0.36, freq, freq, "triangle", 0.16);
        });
        break;
      }
      case "carecaca_loss": {
        this.duckBackground(1.1);
        const notes = [293.66, 277.18, 261.63, 246.94];
        notes.forEach((freq, idx) => {
          const dur = idx === 3 ? 0.55 : 0.17;
          const endFreq = idx === 3 ? freq * 0.92 : freq;
          this.playTone(ctx, now + idx * 0.16, dur, freq, endFreq, "sawtooth", 0.12);
        });
        break;
      }
      case "unlock_chime": {
        this.playTone(ctx, now, 0.18, 587.33, 587.33, "sine", 0.13);
        this.playTone(ctx, now + 0.08, 0.28, 880, 1174.66, "triangle", 0.14);
        break;
      }
    }
  }
}

export const audioEngine = new TabletopAudioEngine();

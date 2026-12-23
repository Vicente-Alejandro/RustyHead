"use client";

/**
 * Procedural Web Audio API foley synthesizer for RustyHead.
 *
 * Inspired by tactile tabletop acoustics: filtered noise bursts for linen card slides,
 * crisp woody transients for snaps, rising pitch harmonics for multi-card combos,
 * ember low-pass sweeps for 10/4-of-a-kind burns, and warm brass chords for outcomes.
 */

export type SoundCue =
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

class TabletopAudioEngine {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted = false;
  private volume = 0.65;

  setMuted(muted: boolean): void {
    this.muted = muted;
  }

  setVolume(volume: number): void {
    this.volume = Math.max(0, Math.min(1, volume));
  }

  private ensureContext(): AudioContext | null {
    if (this.muted || this.volume <= 0.001 || typeof window === "undefined") {
      return null;
    }
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) {
      return null;
    }
    if (!this.ctx) {
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === "suspended") {
      void this.ctx.resume();
    }
    if (!this.noiseBuffer) {
      this.noiseBuffer = this.createPinkNoiseBuffer(this.ctx, 1.5);
    }
    return this.ctx;
  }

  private createPinkNoiseBuffer(ctx: AudioContext, seconds: number): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * seconds);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.997 * b0 + white * 0.029;
      b1 = 0.985 * b1 + white * 0.032;
      b2 = 0.95 * b2 + white * 0.048;
      data[i] = (b0 + b1 + b2 + white * 0.18) * 0.45;
    }
    return buffer;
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
    if (!this.noiseBuffer) return;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.Q.value = q;
    filter.frequency.setValueAtTime(freqStart, startTime);
    filter.frequency.exponentialRampToValueAtTime(
      Math.max(40, freqEnd),
      startTime + duration,
    );

    const gain = ctx.createGain();
    const peak = gainPeak * this.volume;
    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(peak, startTime + Math.min(0.015, duration * 0.2));
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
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
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, startTime);
    if (freqEnd !== freqStart) {
      osc.frequency.exponentialRampToValueAtTime(
        Math.max(30, freqEnd),
        startTime + duration,
      );
    }

    const gain = ctx.createGain();
    const peak = gainPeak * this.volume;
    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(peak, startTime + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(startTime);
    osc.stop(startTime + duration + 0.02);
  }

  play(cue: SoundCue, intensity = 1): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const clampedIntensity = Math.max(1, Math.min(4, intensity));

    switch (cue) {
      case "card_select": {
        this.playFilteredNoise(ctx, now, 0.045, "bandpass", 2400, 3200, 0.2, 2.2);
        this.playTone(ctx, now, 0.055, 620, 740, "triangle", 0.08);
        break;
      }
      case "card_swap": {
        this.playFilteredNoise(ctx, now, 0.08, "bandpass", 1600, 2600, 0.22, 1.6);
        this.playFilteredNoise(ctx, now + 0.06, 0.08, "bandpass", 2200, 1400, 0.22, 1.6);
        this.playTone(ctx, now + 0.05, 0.09, 440, 554, "triangle", 0.1);
        break;
      }
      case "card_play": {
        this.playFilteredNoise(ctx, now, 0.09, "bandpass", 1900, 900, 0.32, 1.4);
        this.playTone(ctx, now + 0.01, 0.075, 220, 110, "triangle", 0.16);
        break;
      }
      case "combo_slam": {
        const pitchMult = 1 + (clampedIntensity - 1) * 0.18;
        this.playFilteredNoise(ctx, now, 0.14, "lowpass", 2400, 320, 0.45, 1.2);
        this.playTone(ctx, now, 0.14, 150 * pitchMult, 65, "triangle", 0.28);
        this.playTone(ctx, now + 0.02, 0.18, 330 * pitchMult, 440 * pitchMult, "sine", 0.15);
        break;
      }
      case "burn_pile": {
        // Ember whoosh + crackling burst + triumphant brass triad
        this.playFilteredNoise(ctx, now, 0.48, "bandpass", 280, 2600, 0.55, 1.1);
        this.playFilteredNoise(ctx, now + 0.14, 0.32, "lowpass", 1800, 240, 0.35, 0.9);
        this.playTone(ctx, now + 0.04, 0.32, 293.66, 293.66, "sawtooth", 0.09);
        this.playTone(ctx, now + 0.08, 0.34, 369.99, 369.99, "triangle", 0.12);
        this.playTone(ctx, now + 0.12, 0.42, 440.0, 587.33, "triangle", 0.14);
        break;
      }
      case "seven_trap": {
        // Metallic descending trap lock
        this.playTone(ctx, now, 0.16, 660, 440, "triangle", 0.16);
        this.playTone(ctx, now + 0.09, 0.22, 440, 311.13, "sine", 0.15);
        break;
      }
      case "skip_player": {
        this.playTone(ctx, now, 0.07, 480, 340, "square", 0.08);
        this.playTone(ctx, now + 0.08, 0.09, 380, 260, "square", 0.08);
        break;
      }
      case "reverse_table": {
        this.playFilteredNoise(ctx, now, 0.2, "bandpass", 700, 2100, 0.25, 2.0);
        this.playTone(ctx, now, 0.18, 320, 580, "sine", 0.12);
        break;
      }
      case "joker_dump": {
        // Mischievous brass sting + heavy dump thud
        this.playTone(ctx, now, 0.14, 523.25, 493.88, "sawtooth", 0.12);
        this.playTone(ctx, now + 0.1, 0.22, 369.99, 277.18, "sawtooth", 0.12);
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
        this.playTone(ctx, now, 0.18, 311.13, 233.08, "sawtooth", 0.11);
        this.playTone(ctx, now + 0.12, 0.28, 220, 146.83, "triangle", 0.16);
        this.playFilteredNoise(ctx, now + 0.08, 0.22, "lowpass", 1100, 260, 0.3, 1.0);
        break;
      }
      case "escape_win": {
        const notes = [392.0, 493.88, 587.33, 783.99];
        notes.forEach((freq, idx) => {
          this.playTone(ctx, now + idx * 0.085, 0.36, freq, freq, "triangle", 0.16);
        });
        break;
      }
      case "carecaca_loss": {
        // Comedic muted descending trombone
        const notes = [293.66, 277.18, 261.63, 246.94];
        notes.forEach((freq, idx) => {
          const dur = idx === 3 ? 0.55 : 0.17;
          const endFreq = idx === 3 ? freq * 0.92 : freq;
          this.playTone(ctx, now + idx * 0.16, dur, freq, endFreq, "sawtooth", 0.11);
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

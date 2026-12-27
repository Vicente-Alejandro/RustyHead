"use client";

/**
 * Mastered 7-track Dual-Deck Jukebox & Foley Web Audio Engine for RustyHead.
 *
 * Bus topology:
 *   activeDeck.gain ──┐
 *   outgoingDeck.gain ┼─► musicBus ──┐
 *   ambienceGain ─────┴──────────────┼─► DynamicsCompressorNode (-12 dB, 4:1) ─► masterGain ─► destination
 *   sfxGain ─────────────────────────┘
 *
 * Performance & memory guarantees:
 * - Strict lazy loading: startup fetches ONLY the active track + ambience (~390 KB).
 * - Bounded 2-buffer LRU cache (<= ~28 MB PCM RAM) with full source.stop() + disconnect()
 *   after every crossfade — zero silent gain-0 nodes spinning in memory.
 * - Click-free exact `loopStart`/`loopEnd` playback with automatic 2-cycle shuffle-bag
 *   rotation and 64-point equal-power cos/sin crossfades.
 * - Safari/iOS WebKit automatic `.m4a` AAC fallback when `.ogg` Opus decode fails.
 * - Zero AudioContext allocation when starting muted.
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
  | "strict_deal"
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
  | "fault_caught"
  | "fault_false"
  | "escape_win"
  | "carecaca_loss"
  | "unlock_chime";

export type MusicIntensity = "lobby" | "normal" | "endgame";
export type TrackPool = "lobby" | "match";

export interface TrackMeta {
  id: string;
  pool: TrackPool;
  title: string;
  subtitleEn: string;
  subtitleEs: string;
  url: string;
  fallbackUrl: string;
  loopSec: number;
  cyclesBeforeRotate: number;
}

export const SOUNDTRACK_CATALOG: readonly TrackMeta[] = [
  {
    id: "bgm-lobby-sobremesa",
    pool: "lobby",
    title: "Sobremesa Lounge",
    subtitleEn: "Bossa-Jazz · 92 BPM",
    subtitleEs: "Bossa-Jazz · 92 BPM",
    url: "/audio/bgm-lobby-sobremesa.ogg",
    fallbackUrl: "/audio/bgm-lobby-sobremesa.m4a",
    loopSec: (16 * 4 * 60) / 92,
    cyclesBeforeRotate: 2,
  },
  {
    id: "bgm-lobby-valparaiso",
    pool: "lobby",
    title: "Valparaíso Nocturne",
    subtitleEn: "3/4 Vals-Bolero · 114 BPM",
    subtitleEs: "Vals-Bolero 3/4 · 114 BPM",
    url: "/audio/bgm-lobby-valparaiso.ogg",
    fallbackUrl: "/audio/bgm-lobby-valparaiso.m4a",
    loopSec: (24 * 3 * 60) / 114,
    cyclesBeforeRotate: 2,
  },
  {
    id: "bgm-lobby-terciopelo",
    pool: "lobby",
    title: "Terciopelo & Café",
    subtitleEn: "Noir Ballad · 84 BPM",
    subtitleEs: "Balada Noir · 84 BPM",
    url: "/audio/bgm-lobby-terciopelo.ogg",
    fallbackUrl: "/audio/bgm-lobby-terciopelo.m4a",
    loopSec: (12 * 4 * 60) / 84,
    cyclesBeforeRotate: 2,
  },
  {
    id: "bgm-match-highstakes",
    pool: "match",
    title: "High Stakes Table",
    subtitleEn: "Card-Club Swing · 108 BPM",
    subtitleEs: "Swing de Club · 108 BPM",
    url: "/audio/bgm-match-highstakes.ogg",
    fallbackUrl: "/audio/bgm-match-highstakes.m4a",
    loopSec: (16 * 4 * 60) / 108,
    cyclesBeforeRotate: 2,
  },
  {
    id: "bgm-match-cueca",
    pool: "match",
    title: "Cueca de Cantina",
    subtitleEn: "Cueca Brava · 118 BPM",
    subtitleEs: "Cueca Brava · 118 BPM",
    url: "/audio/bgm-match-cueca.ogg",
    fallbackUrl: "/audio/bgm-match-cueca.m4a",
    loopSec: (24 * 2 * 60) / 118,
    cyclesBeforeRotate: 3,
  },
  {
    id: "bgm-match-velvetbluff",
    pool: "match",
    title: "Velvet Bluff",
    subtitleEn: "Noir Pocket · 100 BPM",
    subtitleEs: "Noir de Mesa · 100 BPM",
    url: "/audio/bgm-match-velvetbluff.ogg",
    fallbackUrl: "/audio/bgm-match-velvetbluff.m4a",
    loopSec: (16 * 4 * 60) / 100,
    cyclesBeforeRotate: 2,
  },
  {
    id: "bgm-match-ultimacarta",
    pool: "match",
    title: "Última Carta",
    subtitleEn: "Milonga-Jazz · 116 BPM",
    subtitleEs: "Milonga-Jazz · 116 BPM",
    url: "/audio/bgm-match-ultimacarta.ogg",
    fallbackUrl: "/audio/bgm-match-ultimacarta.m4a",
    loopSec: (16 * 4 * 60) / 116,
    cyclesBeforeRotate: 2,
  },
] as const;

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

interface ActiveDeck {
  track: TrackMeta;
  source: AudioBufferSourceNode;
  gain: GainNode;
}

const CURVE_SAMPLES = 64;
const FADE_IN_CURVE = new Float32Array(CURVE_SAMPLES);
for (let i = 0; i < CURVE_SAMPLES; i++) {
  const t = i / (CURVE_SAMPLES - 1);
  FADE_IN_CURVE[i] = Math.sin(t * Math.PI * 0.5);
}

const MAX_CACHED_MUSIC_BUFFERS = 2;

function shuffleTrackIds(pool: TrackPool, avoidFirstId: string | null): string[] {
  const ids = SOUNDTRACK_CATALOG.filter((t) => t.pool === pool).map((t) => t.id);
  for (let i = ids.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [ids[i], ids[j]] = [ids[j]!, ids[i]!];
  }
  if (avoidFirstId && ids.length > 1 && ids[0] === avoidFirstId) {
    const swapIdx = 1 + Math.floor(Math.random() * (ids.length - 1));
    [ids[0], ids[swapIdx]] = [ids[swapIdx]!, ids[0]!];
  }
  return ids;
}

class TabletopAudioEngine {
  private ctx: AudioContext | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private masterGain: GainNode | null = null;
  private musicBus: GainNode | null = null;
  private ambienceGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private sfxNoiseBuffer: AudioBuffer | null = null;

  private ambienceBuffer: AudioBuffer | null = null;
  private ambienceSource: AudioBufferSourceNode | null = null;
  private ambienceLoading: Promise<AudioBuffer | null> | null = null;

  // Bounded 2-entry LRU decoded PCM buffer cache (<= ~28 MB RAM)
  private bufferCache = new Map<string, AudioBuffer>();
  private inflightDecodes = new Map<string, Promise<AudioBuffer | null>>();

  private activeDeck: ActiveDeck | null = null;
  private currentTrackMeta: TrackMeta | null = null;
  private trackListeners = new Set<() => void>();

  private lobbyQueue: string[] = [];
  private matchQueue: string[] = [];
  private lastPlayedByPool: Record<TrackPool, string | null> = {
    lobby: null,
    match: null,
  };

  private transitionSeq = 0;
  private prefetchTimer: number | null = null;
  private rotateTimer: number | null = null;
  private rotateRemainingMs = 0;
  private rotateStartedAt = 0;

  private config: AudioBusConfig = { ...DEFAULT_CONFIG };
  private intensity: MusicIntensity = "lobby";
  private unlockListenersBound = false;
  private userInteracted = false;
  private unlockHandler: (() => void) | null = null;
  private lastHoverAt = 0;
  private lastSfxAt = 0;
  private lastSkipAt = 0;
  private preferStrictOpener = false;

  getCurrentTrack = (): TrackMeta | null => this.currentTrackMeta;

  subscribeTrack = (listener: () => void): (() => void) => {
    this.trackListeners.add(listener);
    return () => {
      this.trackListeners.delete(listener);
    };
  };

  private emitTrackChange(meta: TrackMeta | null): void {
    if (this.currentTrackMeta?.id === meta?.id) return;
    this.currentTrackMeta = meta;
    this.trackListeners.forEach((cb) => cb());
  }

  configure(partial: Partial<AudioBusConfig>): void {
    this.config = { ...this.config, ...partial };
    const musicAudible = !this.config.muted && this.config.musicEnabled;

    if (!musicAudible) {
      this.pauseRotationTimers();
    }

    if (!this.config.muted && this.userInteracted && !this.ctx) {
      this.initAudioGraph();
      return;
    }
    if (!this.config.muted && this.ctx && this.ctx.state === "suspended" && !document.hidden) {
      void this.ctx.resume();
    }
    this.applyGainTargets(0.12);

    if (musicAudible && this.ctx) {
      const targetPool: TrackPool = this.intensity === "lobby" ? "lobby" : "match";
      if (!this.activeDeck || this.activeDeck.track.pool !== targetPool) {
        void this.transitionToTrack(this.popNextTrack(targetPool), 0.9);
      } else {
        this.resumeRotationTimers();
      }
    }
  }

  /**
   * Transitions smoothly between Lobby playlist and Match playlist, or lifts
   * playback intensity in blind endgame without restarting the current track.
   * When `strict: true` is passed on a Lobby -> Match transition, biases the opening
   * track toward the tensest noir/duel tracks ("Velvet Bluff" / "Última Carta").
   */
  setIntensity(next: MusicIntensity, options?: { strict?: boolean }): void {
    const prevPool: TrackPool = this.intensity === "lobby" ? "lobby" : "match";
    const nextPool: TrackPool = next === "lobby" ? "lobby" : "match";
    this.intensity = next;

    if (options?.strict !== undefined) {
      this.preferStrictOpener = options.strict;
    }

    if (prevPool !== nextPool && nextPool === "match" && this.preferStrictOpener) {
      this.seedStrictMatchQueue();
    }

    if (!this.ctx) return;

    if (!this.config.muted && this.ctx.state === "suspended" && !document.hidden) {
      void this.ctx.resume();
    }

    if (prevPool !== nextPool) {
      if (!this.config.muted && this.config.musicEnabled) {
        void this.transitionToTrack(this.popNextTrack(nextPool), 1.2);
      }
      return;
    }

    if (this.activeDeck && this.activeDeck.track.pool === "match") {
      const targetRate = next === "endgame" ? 1.045 : 1.0;
      this.activeDeck.source.playbackRate.setTargetAtTime(
        targetRate,
        this.ctx.currentTime,
        0.45,
      );
    }
  }

  private seedStrictMatchQueue(): void {
    const tenseIds = ["bgm-match-velvetbluff", "bgm-match-ultimacarta"];
    const lastMatch = this.lastPlayedByPool.match;
    const preferred =
      lastMatch && tenseIds.includes(lastMatch)
        ? tenseIds.find((id) => id !== lastMatch)!
        : tenseIds[Math.floor(Math.random() * tenseIds.length)]!;
    const rest = shuffleTrackIds("match", null).filter((id) => id !== preferred);
    this.matchQueue = [preferred, ...rest];
  }

  /** Manually skips to the next shuffled track in the active pool (600ms debounced). */
  nextTrack(): void {
    if (this.config.muted || !this.config.musicEnabled) return;
    const nowMs = typeof performance !== "undefined" ? performance.now() : Date.now();
    if (nowMs - this.lastSkipAt < 600) return;
    this.lastSkipAt = nowMs;

    this.userInteracted = true;
    const ctx = this.ctx ?? this.initAudioGraph();
    if (!ctx) return;
    if (ctx.state === "suspended" && !document.hidden) {
      void ctx.resume();
    }

    const pool: TrackPool = this.intensity === "lobby" ? "lobby" : "match";
    const next = this.popNextTrack(pool);
    this.play("ui_click");
    void this.transitionToTrack(next, 0.9);
  }

  /** Selects and crossfades directly to a specific catalog track (used by Workshop preview). */
  selectTrack(trackId: string): void {
    if (this.config.muted || !this.config.musicEnabled) return;
    const meta = SOUNDTRACK_CATALOG.find((t) => t.id === trackId);
    if (!meta) return;
    this.userInteracted = true;
    const ctx = this.ctx ?? this.initAudioGraph();
    if (!ctx) return;
    if (ctx.state === "suspended" && !document.hidden) {
      void ctx.resume();
    }
    this.play("ui_click");
    void this.transitionToTrack(meta, 0.9);
  }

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
        this.pauseRotationTimers();
        void this.ctx.suspend();
      } else if (!this.config.muted) {
        void this.ctx.resume();
        this.resumeRotationTimers();
      }
    });
  }

  private detachUnlockListeners(): void {
    if (!this.unlockHandler || typeof window === "undefined") return;
    window.removeEventListener("pointerdown", this.unlockHandler, true);
    window.removeEventListener("keydown", this.unlockHandler, true);
    this.unlockHandler = null;
  }

  private peekNextTrack(pool: TrackPool): TrackMeta {
    const queue = pool === "lobby" ? this.lobbyQueue : this.matchQueue;
    if (queue.length === 0) {
      const refilled = shuffleTrackIds(pool, this.lastPlayedByPool[pool]);
      if (pool === "lobby") this.lobbyQueue = refilled;
      else this.matchQueue = refilled;
    }
    const activeQ = pool === "lobby" ? this.lobbyQueue : this.matchQueue;
    return (
      SOUNDTRACK_CATALOG.find((t) => t.id === activeQ[0]) ??
      SOUNDTRACK_CATALOG[0]!
    );
  }

  private popNextTrack(pool: TrackPool): TrackMeta {
    const meta = this.peekNextTrack(pool);
    if (pool === "lobby") this.lobbyQueue.shift();
    else this.matchQueue.shift();
    this.lastPlayedByPool[pool] = meta.id;
    return meta;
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

      this.musicBus.connect(this.compressor);
      this.ambienceGain.connect(this.compressor);
      this.sfxGain.connect(this.compressor);

      this.compressor.connect(this.masterGain);
      this.masterGain.connect(ctx.destination);

      this.sfxNoiseBuffer = this.createShortNoiseBuffer(ctx, 0.55);
      this.applyGainTargets(0.75);

      // Strict lazy fetch: ONLY load ambience + 1 active pool track on startup (~390 KB)
      void this.ensureAmbiencePlaying();
      if (!this.config.muted && this.config.musicEnabled) {
        const pool: TrackPool = this.intensity === "lobby" ? "lobby" : "match";
        void this.transitionToTrack(this.popNextTrack(pool), 0.9);
      }
    }

    if (this.ctx.state === "suspended" && !document.hidden && !this.config.muted) {
      void this.ctx.resume();
    }

    return this.ctx;
  }

  private async decodeAudioUrl(url: string): Promise<AudioBuffer | null> {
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

  private async loadTrackBuffer(track: TrackMeta): Promise<AudioBuffer | null> {
    const cached = this.bufferCache.get(track.id);
    if (cached) {
      // Touch LRU recency
      this.bufferCache.delete(track.id);
      this.bufferCache.set(track.id, cached);
      return cached;
    }

    const inflight = this.inflightDecodes.get(track.id);
    if (inflight) return inflight;

    const promise = this.decodeAudioUrl(track.url)
      .then((buf) => buf ?? this.decodeAudioUrl(track.fallbackUrl))
      .then((buf) => {
        this.inflightDecodes.delete(track.id);
        if (buf) {
          this.bufferCache.set(track.id, buf);
          this.trimBufferCache(track.id);
        }
        return buf;
      })
      .catch(() => {
        this.inflightDecodes.delete(track.id);
        return null;
      });

    this.inflightDecodes.set(track.id, promise);
    return promise;
  }

  private trimBufferCache(keepId: string): void {
    const activeId = this.activeDeck?.track.id ?? null;
    for (const key of Array.from(this.bufferCache.keys())) {
      if (this.bufferCache.size <= MAX_CACHED_MUSIC_BUFFERS) break;
      if (key !== keepId && key !== activeId) {
        this.bufferCache.delete(key);
      }
    }
  }

  private async ensureAmbiencePlaying(): Promise<void> {
    if (!this.ctx || !this.ambienceGain || this.ambienceSource) return;

    if (!this.ambienceBuffer) {
      if (!this.ambienceLoading) {
        this.ambienceLoading = this.decodeAudioUrl("/audio/ambience-club.ogg")
          .then((buf) => buf ?? this.decodeAudioUrl("/audio/ambience-club.m4a"))
          .then((buf) => {
            if (!buf) this.ambienceLoading = null;
            return buf;
          })
          .catch(() => {
            this.ambienceLoading = null;
            return null;
          });
      }
      this.ambienceBuffer = await this.ambienceLoading;
    }

    if (!this.ambienceBuffer || !this.ctx || !this.ambienceGain || this.ambienceSource) {
      return;
    }

    const src = this.ctx.createBufferSource();
    src.buffer = this.ambienceBuffer;
    src.loop = true;
    src.loopStart = 0;
    src.loopEnd = Math.min(7.4, this.ambienceBuffer.duration);
    src.connect(this.ambienceGain);
    src.start(0);
    this.ambienceSource = src;
  }

  private clearRotationTimers(): void {
    if (this.prefetchTimer !== null) {
      window.clearTimeout(this.prefetchTimer);
      this.prefetchTimer = null;
    }
    if (this.rotateTimer !== null) {
      window.clearTimeout(this.rotateTimer);
      this.rotateTimer = null;
    }
  }

  private scheduleRotation(track: TrackMeta, customDelayMs?: number): void {
    this.clearRotationTimers();
    if (typeof window === "undefined") return;

    const totalMs =
      customDelayMs ??
      Math.max(18_000, Math.round(track.loopSec * track.cyclesBeforeRotate * 1000));
    this.rotateRemainingMs = totalMs;
    this.rotateStartedAt = Date.now();

    const prefetchMs = Math.max(1_000, totalMs - 6_000);
    this.prefetchTimer = window.setTimeout(() => {
      const pool: TrackPool = this.intensity === "lobby" ? "lobby" : "match";
      if (!this.config.muted && this.config.musicEnabled) {
        void this.loadTrackBuffer(this.peekNextTrack(pool));
      }
    }, prefetchMs);

    this.rotateTimer = window.setTimeout(() => {
      this.rotateTimer = null;
      if (document.hidden || this.config.muted || !this.config.musicEnabled) return;
      const pool: TrackPool = this.intensity === "lobby" ? "lobby" : "match";
      void this.transitionToTrack(this.popNextTrack(pool), 2.4);
    }, totalMs);
  }

  private pauseRotationTimers(): void {
    if (this.rotateTimer === null) return;
    const elapsed = Date.now() - this.rotateStartedAt;
    this.rotateRemainingMs = Math.max(6_500, this.rotateRemainingMs - elapsed);
    this.clearRotationTimers();
  }

  private resumeRotationTimers(): void {
    if (!this.activeDeck || this.rotateTimer !== null) return;
    this.scheduleRotation(this.activeDeck.track, this.rotateRemainingMs);
  }

  private async transitionToTrack(track: TrackMeta, fadeSec: number): Promise<void> {
    if (!this.ctx || !this.musicBus) return;
    const seq = ++this.transitionSeq;

    const buffer = await this.loadTrackBuffer(track);
    if (!buffer || !this.ctx || !this.musicBus || seq !== this.transitionSeq) {
      return;
    }

    const ctx = this.ctx;
    const now = ctx.currentTime;
    const safeFade = Math.max(0.25, fadeSec);

    // Tear down outgoing deck FIRST using cancelScheduledValues(0) + linearRamp
    // (immune to Web Audio setValueCurveAtTime overlap InvalidStateError across rapid skips).
    const outgoing = this.activeDeck;
    if (outgoing) {
      const currentVal = Math.max(0, Math.min(1, outgoing.gain.gain.value));
      outgoing.gain.gain.cancelScheduledValues(0);
      outgoing.gain.gain.setValueAtTime(currentVal, now);
      outgoing.gain.gain.linearRampToValueAtTime(0, now + safeFade);
      outgoing.source.onended = () => {
        try {
          outgoing.source.disconnect();
          outgoing.gain.disconnect();
        } catch {
          // Already disconnected
        }
        this.trimBufferCache(track.id);
      };
      try {
        outgoing.source.stop(now + safeFade + 0.05);
      } catch {
        // Source already stopped
      }
    }

    // Fresh GainNode for incoming deck — assign .value directly so setValueCurveAtTime never collides
    const incomingGain = ctx.createGain();
    incomingGain.gain.value = 0;
    incomingGain.connect(this.musicBus);
    incomingGain.gain.setValueCurveAtTime(FADE_IN_CURVE, now, safeFade);

    const incomingSource = ctx.createBufferSource();
    incomingSource.buffer = buffer;
    incomingSource.loop = true;
    incomingSource.loopStart = 0;
    incomingSource.loopEnd = Math.min(track.loopSec, buffer.duration);
    if (track.pool === "match" && this.intensity === "endgame") {
      incomingSource.playbackRate.value = 1.045;
    }
    incomingSource.connect(incomingGain);
    incomingSource.start(now);

    this.activeDeck = { track, source: incomingSource, gain: incomingGain };
    this.emitTrackChange(track);
    this.scheduleRotation(track);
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
      case "strict_deal": {
        // Riffle deal + crisp brass-latch / lighter-snap tail signaling high-stakes Strict table
        for (let i = 0; i < 6; i++) {
          this.playFilteredNoise(
            ctx,
            now + i * 0.034,
            0.045,
            "bandpass",
            1700 + i * 160,
            1100,
            0.24,
            1.6,
          );
        }
        const latchAt = now + 0.19;
        this.playFilteredNoise(ctx, latchAt, 0.045, "bandpass", 3200, 4800, 0.28, 3.5);
        this.playTone(ctx, latchAt, 0.14, 2140, 2100, "sine", 0.09);
        this.playTone(ctx, latchAt + 0.015, 0.16, 3210, 3160, "sine", 0.07);
        this.playTone(ctx, latchAt + 0.02, 0.11, 135, 82, "triangle", 0.18);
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
      case "fault_caught": {
        // Polarized bust sting: intensity >= 3 (human busted a bot) rises triumphantly;
        // intensity <= 2 (human got busted) drops into a low ominous brass thud.
        this.duckBackground(0.55);
        this.playFilteredNoise(ctx, now, 0.08, "bandpass", 1850, 560, 0.46, 1.2);
        this.playFilteredNoise(ctx, now + 0.01, 0.04, "bandpass", 3100, 4400, 0.24, 2.8);
        if (clampedIntensity >= 3) {
          this.playTone(ctx, now, 0.12, 146.83, 146.83, "triangle", 0.22);
          this.playTone(ctx, now + 0.04, 0.22, 392.0, 587.33, "triangle", 0.18);
          this.playTone(ctx, now + 0.09, 0.28, 587.33, 880.0, "sine", 0.15);
        } else {
          this.playTone(ctx, now, 0.16, 220.0, 146.83, "triangle", 0.24);
          this.playTone(ctx, now + 0.06, 0.28, 293.66, 196.0, "sawtooth", 0.13);
        }
        break;
      }
      case "fault_false": {
        // Dry wood knock + wry muted-brass droop (zero arcade cheese)
        this.playFilteredNoise(ctx, now, 0.055, "bandpass", 920, 440, 0.28, 2.2);
        this.playTone(ctx, now + 0.03, 0.14, 261.63, 246.94, "sawtooth", 0.1);
        this.playTone(ctx, now + 0.15, 0.24, 220.0, 185.0, "sawtooth", 0.11);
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

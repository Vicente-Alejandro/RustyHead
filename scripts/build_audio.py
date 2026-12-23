"""
Offline studio soundtrack & ambience composer for RustyHead (v1.3 — 7-track jukebox).

Synthesizes and masters SEVEN distinct seamless looping tracks + subtle room tone
in Python/NumPy/SciPy + FFmpeg (72 kbps Opus .ogg + 96 kbps AAC .m4a Safari fallback),
with circular click-free reverb wrap and static LUFS calibration:

Lobby Pool (3 tracks):
  1. `bgm-lobby-sobremesa`   — "Sobremesa Lounge" (Dm/F, 92 BPM, 4/4 bossa-jazz, 41.74s)
  2. `bgm-lobby-valparaiso`  — "Valparaíso Nocturne" (Am, 114 BPM, 3/4 vals-bolero, 37.89s)
  3. `bgm-lobby-terciopelo`  — "Terciopelo & Café" (EbM, 84 BPM, 4/4 noir ballad, 34.29s)

Match Pool (4 tracks):
  4. `bgm-match-highstakes`  — "High Stakes Table" (Gm, 108 BPM, 4/4 jazz swing, 35.56s)
  5. `bgm-match-cueca`       — "Cueca de Cantina" (Cm/Eb, 118 BPM, 6/8-3/4 cueca brava, 36.61s)
  6. `bgm-match-velvetbluff` — "Velvet Bluff" (F# Dorian, 100 BPM, 4/4 noir pocket, 38.40s)
  7. `bgm-match-ultimacarta` — "Última Carta" (Bm, 116 BPM, 4/4 3-3-2 milonga-jazz, 33.10s)

Room Ambience:
  8. `ambience-club`         — Warm card-club room tone bed (7.40s)
"""

from __future__ import annotations

import subprocess
import tempfile
import wave
from pathlib import Path

import numpy as np
from scipy import signal

REPO_ROOT = Path(__file__).resolve().parents[1]
AUDIO_OUT = REPO_ROOT / "apps" / "web" / "public" / "audio"
SR = 44100


def midi_to_hz(midi: float) -> float:
    return 440.0 * (2.0 ** ((midi - 69.0) / 12.0))


def lowpass(audio: np.ndarray, cutoff: float, order: int = 3) -> np.ndarray:
    sos = signal.butter(order, min(cutoff / (SR * 0.5), 0.92), btype="low", output="sos")
    return signal.sosfilt(sos, audio, axis=0).astype(np.float32)


def circular_lowpass(audio: np.ndarray, cutoff: float, order: int = 3, pad: int = 4096) -> np.ndarray:
    """Zero-seam circular lowpass filter for click-free loop boundaries."""
    sos = signal.butter(order, min(cutoff / (SR * 0.5), 0.92), btype="low", output="sos")
    padded = np.concatenate([audio[-pad:], audio], axis=0)
    return signal.sosfilt(sos, padded, axis=0)[pad:].astype(np.float32)


def highpass(audio: np.ndarray, cutoff: float, order: int = 2) -> np.ndarray:
    sos = signal.butter(order, max(cutoff / (SR * 0.5), 0.002), btype="high", output="sos")
    return signal.sosfilt(sos, audio, axis=0).astype(np.float32)


def bandpass(audio: np.ndarray, lo: float, hi: float, order: int = 2) -> np.ndarray:
    sos = signal.butter(
        order,
        [max(lo / (SR * 0.5), 0.002), min(hi / (SR * 0.5), 0.92)],
        btype="band",
        output="sos",
    )
    return signal.sosfilt(sos, audio, axis=0).astype(np.float32)


def add_wrapped(buf: np.ndarray, note: np.ndarray, start_sample: int, pan: float = 0.0) -> None:
    """Mixes a mono note into a stereo loop buffer with wrap-around for seamless looping."""
    total = buf.shape[0]
    n = note.shape[0]
    gain_l = float(np.cos((pan + 1.0) * np.pi / 4.0))
    gain_r = float(np.sin((pan + 1.0) * np.pi / 4.0))

    pos = start_sample % total
    end = pos + n
    if end <= total:
        buf[pos:end, 0] += note * gain_l
        buf[pos:end, 1] += note * gain_r
    else:
        first = total - pos
        buf[pos:total, 0] += note[:first] * gain_l
        buf[pos:total, 1] += note[:first] * gain_r
        rem = n - first
        if rem > total:
            rem = total
        buf[0:rem, 0] += note[first : first + rem] * gain_l
        buf[0:rem, 1] += note[first : first + rem] * gain_r


# ============================================================================
# Acoustic & Card-Club DSP Instruments
# ============================================================================


def synth_nylon_guitar(
    freq: float, dur_s: float, vel: float, rng: np.random.Generator, decay: float = 0.9945
) -> np.ndarray:
    """Karplus-Strong plucked nylon acoustic guitar string."""
    n = max(16, int(dur_s * SR))
    period = max(2, int(round(SR / freq)))
    exc = rng.uniform(-1.0, 1.0, size=period).astype(np.float32)
    exc = np.convolve(exc, [0.25, 0.5, 0.25], mode="same")

    out = np.zeros(n, dtype=np.float32)
    out[: min(period, n)] = exc[: min(period, n)]
    for i in range(period, n):
        out[i] = decay * 0.5 * (out[i - period] + out[i - period + 1])

    t = np.arange(n, dtype=np.float32) / SR
    env = (1.0 - np.exp(-t * 280.0)) * np.exp(-t * 1.65)
    return lowpass(out * env * vel * 0.42, 2650.0)


def synth_upright_bass(freq: float, dur_s: float, vel: float, staccato: bool = False) -> np.ndarray:
    """Warm plucked acoustic upright double-bass note."""
    n = max(16, int(dur_s * SR))
    t = np.arange(n, dtype=np.float32) / SR
    inst_freq = freq * (1.0 + 0.014 * np.exp(-t * 42.0))
    phase = 2.0 * np.pi * np.cumsum(inst_freq) / SR
    body = (
        np.sin(phase) * 0.82
        + np.sin(phase * 2.0) * 0.34 * np.exp(-t * 5.5)
        + np.sin(phase * 3.0) * 0.12 * np.exp(-t * 11.0)
    )
    rel = 5.4 if staccato else 2.35
    env = (1.0 - np.exp(-t * 150.0)) * np.exp(-t * rel)
    return lowpass(body * env * vel * 0.56, 460.0 if staccato else 420.0)


def synth_rhodes(freq: float, dur_s: float, vel: float, bright: float = 1.0) -> np.ndarray:
    """Warm FM electric piano (Rhodes tine + mellow bell body)."""
    n = max(16, int(dur_s * SR))
    t = np.arange(n, dtype=np.float32) / SR
    tine_env = np.exp(-t * 14.0) * 0.55 * bright
    mod = np.sin(2.0 * np.pi * freq * 7.0 * t) * tine_env
    carrier = np.sin(2.0 * np.pi * freq * t + mod)
    second = 0.22 * np.sin(2.0 * np.pi * freq * 2.0 * t) * np.exp(-t * 4.0)
    tremolo = 1.0 + 0.06 * np.sin(2.0 * np.pi * 4.2 * t)
    env = (1.0 - np.exp(-t * 190.0)) * np.exp(-t * 1.45)
    return lowpass((carrier + second) * env * tremolo * vel * 0.32, 2400.0 * bright)


def synth_upright_piano(freq: float, dur_s: float, vel: float, rng: np.random.Generator) -> np.ndarray:
    """Felt-hammer parlor upright piano with warm harmonic decay."""
    n = max(16, int(dur_s * SR))
    t = np.arange(n, dtype=np.float32) / SR
    w = 2.0 * np.pi * freq * t
    tone = (
        0.72 * np.sin(w) * np.exp(-t * 1.6)
        + 0.36 * np.sin(w * 2.001) * np.exp(-t * 2.9)
        + 0.18 * np.sin(w * 3.003) * np.exp(-t * 4.8)
        + 0.08 * np.sin(w * 4.006) * np.exp(-t * 7.5)
    )
    hammer = lowpass(rng.normal(0.0, 1.0, size=n).astype(np.float32), 1400.0) * np.exp(-t * 140.0) * 0.18
    attack = 1.0 - np.exp(-t * 320.0)
    return lowpass((tone + hammer) * attack * vel * 0.34, 3100.0)


def synth_vibraphone(freq: float, dur_s: float, vel: float) -> np.ndarray:
    """Warm jazz vibraphone with classic 5.1 Hz motor fan tremolo."""
    n = max(16, int(dur_s * SR))
    t = np.arange(n, dtype=np.float32) / SR
    w = 2.0 * np.pi * freq * t
    bar = (
        0.86 * np.sin(w) * np.exp(-t * 1.15)
        + 0.18 * np.sin(w * 3.99) * np.exp(-t * 8.5)
        + 0.06 * np.sin(w * 9.2) * np.exp(-t * 26.0)
    )
    motor = 0.84 + 0.16 * np.sin(2.0 * np.pi * 5.1 * t)
    attack = 1.0 - np.exp(-t * 380.0)
    return lowpass(bar * motor * attack * vel * 0.34, 3600.0)


def synth_bandoneon(freq: float, dur_s: float, vel: float, staccato: bool = False) -> np.ndarray:
    """Warm dual-reed South American bandoneon / accordion voice."""
    n = max(16, int(dur_s * SR))
    t = np.arange(n, dtype=np.float32) / SR
    # Subtle dual-reed detune (+-1.8 cents) gives organic acoustic shimmer
    f1 = freq * 0.9989
    f2 = freq * 1.0011
    reed = np.zeros(n, dtype=np.float32)
    for h, amp in [(1, 0.72), (2, 0.44), (3, 0.30), (4, 0.16), (5, 0.11), (7, 0.05)]:
        reed += amp * (np.sin(2.0 * np.pi * f1 * h * t) + np.sin(2.0 * np.pi * f2 * h * t)) * 0.5
    if staccato:
        env = (1.0 - np.exp(-t * 110.0)) * np.exp(-t * 6.2)
    else:
        fade_out = np.clip((dur_s - t) / max(0.08, dur_s * 0.28), 0.0, 1.0)
        bellows = 0.85 + 0.15 * np.sin(np.pi * np.clip(t / max(dur_s, 0.01), 0.0, 1.0))
        env = (1.0 - np.exp(-t * 22.0)) * fade_out * bellows
    return lowpass(reed * env * vel * 0.24, 1950.0)


def synth_muted_brass(freq: float, dur_s: float, vel: float) -> np.ndarray:
    """Smoky Harmon-muted jazz brass / noir reed swell."""
    n = max(16, int(dur_s * SR))
    t = np.arange(n, dtype=np.float32) / SR
    vib = 1.0 + 0.004 * np.sin(2.0 * np.pi * 5.0 * t) * np.clip(t / 0.35, 0.0, 1.0)
    ph = 2.0 * np.pi * np.cumsum(freq * vib) / SR
    raw = (
        0.55 * np.sin(ph)
        + 0.45 * np.sin(ph * 2.0)
        + 0.34 * np.sin(ph * 3.0)
        + 0.22 * np.sin(ph * 4.0)
        + 0.12 * np.sin(ph * 5.0)
    )
    fade_out = np.clip((dur_s - t) / max(0.08, dur_s * 0.22), 0.0, 1.0)
    env = (1.0 - np.exp(-t * 26.0)) * fade_out
    shaped = bandpass(raw * env, 420.0, 1900.0)
    return shaped * vel * 0.30


def synth_marimba_stab(freq: float, dur_s: float, vel: float) -> np.ndarray:
    """Crisp wooden marimba percussive stab."""
    n = max(16, int(dur_s * SR))
    t = np.arange(n, dtype=np.float32) / SR
    body = (
        np.sin(2.0 * np.pi * freq * t)
        + 0.26 * np.sin(2.0 * np.pi * freq * 3.98 * t) * np.exp(-t * 22.0)
    )
    env = (1.0 - np.exp(-t * 420.0)) * np.exp(-t * 7.2)
    return body * env * vel * 0.32


def synth_brush_hit(dur_s: float, vel: float, hi: bool, rng: np.random.Generator) -> np.ndarray:
    """Brushed snare swirl or crisp hi-hat/shaker tap."""
    n = max(16, int(dur_s * SR))
    t = np.arange(n, dtype=np.float32) / SR
    noise = rng.normal(0.0, 1.0, size=n).astype(np.float32)
    if hi:
        shaped = bandpass(noise, 5200.0, 11500.0)
        env = (1.0 - np.exp(-t * 600.0)) * np.exp(-t * (28.0 if dur_s < 0.08 else 14.0))
    else:
        shaped = bandpass(noise, 1800.0, 6800.0)
        env = (1.0 - np.exp(-t * 240.0)) * np.exp(-t * 12.0)
    return shaped * env * vel * 0.22


def synth_rim_click(vel: float, rng: np.random.Generator) -> np.ndarray:
    """Dry wooden jazz cross-stick rim-click."""
    n = int(0.065 * SR)
    t = np.arange(n, dtype=np.float32) / SR
    tone = np.sin(2.0 * np.pi * 1120.0 * t) * 0.65 + np.sin(2.0 * np.pi * 1790.0 * t) * 0.35
    snap = bandpass(rng.normal(0.0, 1.0, size=n).astype(np.float32), 1400.0, 4800.0) * 0.45
    env = (1.0 - np.exp(-t * 1400.0)) * np.exp(-t * 62.0)
    return (tone + snap) * env * vel * 0.28


def synth_cajon_hit(kind: str, vel: float, rng: np.random.Generator) -> np.ndarray:
    """Chilean pandero / wooden cajón hit ('thump', 'slap', or 'jingle')."""
    if kind == "thump":
        n = int(0.16 * SR)
        t = np.arange(n, dtype=np.float32) / SR
        f = 68.0 + 95.0 * np.exp(-t * 48.0)
        ph = 2.0 * np.pi * np.cumsum(f) / SR
        wood = bandpass(rng.normal(0.0, 1.0, size=n).astype(np.float32), 220.0, 900.0) * np.exp(-t * 42.0) * 0.25
        env = (1.0 - np.exp(-t * 650.0)) * np.exp(-t * 18.0)
        return lowpass((np.sin(ph) * env + wood) * vel * 0.48, 420.0)
    if kind == "slap":
        n = int(0.095 * SR)
        t = np.arange(n, dtype=np.float32) / SR
        noise = bandpass(rng.normal(0.0, 1.0, size=n).astype(np.float32), 950.0, 4600.0)
        body = np.sin(2.0 * np.pi * 240.0 * t) * 0.35
        env = (1.0 - np.exp(-t * 1200.0)) * np.exp(-t * 34.0)
        return (noise + body) * env * vel * 0.34
    # 'jingle': subtle metallic pandero shimmer
    n = int(0.075 * SR)
    t = np.arange(n, dtype=np.float32) / SR
    noise = bandpass(rng.normal(0.0, 1.0, size=n).astype(np.float32), 6200.0, 12800.0)
    ring = np.sin(2.0 * np.pi * 7850.0 * t) * 0.16
    env = (1.0 - np.exp(-t * 800.0)) * np.exp(-t * 32.0)
    return (noise + ring) * env * vel * 0.18


def synth_soft_kick(vel: float) -> np.ndarray:
    """Warm jazz bass-drum thump."""
    n = int(0.18 * SR)
    t = np.arange(n, dtype=np.float32) / SR
    f = 48.0 + 75.0 * np.exp(-t * 36.0)
    ph = 2.0 * np.pi * np.cumsum(f) / SR
    env = (1.0 - np.exp(-t * 500.0)) * np.exp(-t * 15.0)
    return lowpass(np.sin(ph) * env * vel * 0.48, 220.0)


def apply_room_reverb(stereo: np.ndarray, wet: float = 0.22) -> np.ndarray:
    """Wraps a warm multitap club reverb tail circularly around the loop with zero seam tick."""
    total = stereo.shape[0]
    rev = np.zeros_like(stereo)
    taps = [
        (0.043, 0.34, 0, 1),
        (0.071, 0.26, 1, 0),
        (0.113, 0.20, 0, 0),
        (0.157, 0.16, 1, 1),
        (0.221, 0.11, 0, 1),
    ]
    for delay_s, gain, src_ch, dst_ch in taps:
        shift = int(delay_s * SR) % total
        rev[:, dst_ch] += np.roll(stereo[:, src_ch], shift) * gain
    rev = circular_lowpass(rev, 3200.0)
    return stereo * (1.0 - wet * 0.35) + rev * wet


# ============================================================================
# LOBBY POOL (3 Distinct Tracks)
# ============================================================================


def build_lobby_sobremesa() -> tuple[np.ndarray, float]:
    """Lobby 1: 'Sobremesa Lounge' — 92 BPM, 16-bar Dm/F warm bossa-nova parlor jazz."""
    rng = np.random.default_rng(101)
    bpm = 92.0
    beat = 60.0 / bpm
    loop_sec = 16 * 4 * beat
    total_samples = int(round(loop_sec * SR))
    buf = np.zeros((total_samples, 2), dtype=np.float32)

    prog = [
        (50, [62, 65, 69, 72, 76]),
        (43, [59, 64, 65, 69, 74]),
        (48, [60, 64, 67, 71, 74]),
        (45, [57, 61, 67, 69, 72]),
        (50, [62, 65, 69, 72, 76]),
        (43, [58, 62, 65, 69, 74]),
        (40, [58, 62, 64, 67, 71]),
        (45, [57, 61, 67, 70, 74]),
    ]
    bossa_hits = [(0.0, 0.72), (1.5, 0.58), (2.5, 0.65), (3.5, 0.5)]
    melody = [
        (0, 0.5, 76, 1.0), (0, 2.0, 77, 1.5),
        (1, 0.5, 74, 1.0), (1, 2.0, 76, 1.5),
        (2, 0.5, 74, 1.0), (2, 1.5, 72, 1.0), (2, 3.0, 71, 1.0),
        (3, 0.5, 69, 2.5),
        (4, 0.5, 76, 1.0), (4, 2.0, 79, 1.5),
        (5, 0.5, 77, 1.0), (5, 2.0, 74, 1.5),
        (6, 0.5, 72, 1.0), (6, 2.0, 71, 1.5),
        (7, 0.5, 69, 1.5), (7, 2.5, 73, 1.0),
        (8, 0.5, 81, 1.5), (8, 2.5, 79, 1.0),
        (9, 0.5, 77, 1.0), (9, 2.0, 76, 1.5),
        (10, 0.5, 74, 1.5), (10, 2.5, 72, 1.0),
        (11, 0.5, 73, 2.0), (11, 3.0, 76, 0.8),
        (12, 0.5, 77, 1.0), (12, 2.0, 76, 1.0), (12, 3.0, 74, 0.9),
        (13, 0.5, 72, 1.5), (13, 2.5, 74, 1.0),
        (14, 0.5, 76, 1.5), (14, 2.5, 71, 1.2),
        (15, 0.5, 73, 2.5),
    ]

    for bar in range(16):
        root, chord = prog[bar % len(prog)]
        bar_t = bar * 4 * beat
        for off, m, d, v in [
            (0.0, root, 1.3, 0.92),
            (1.5, root, 0.5, 0.55),
            (2.0, root + 7, 1.3, 0.82),
            (3.5, root + 5 if bar % 2 else root + 7, 0.5, 0.52),
        ]:
            add_wrapped(buf, synth_upright_bass(midi_to_hz(m), d * beat, v), int((bar_t + off * beat) * SR), pan=-0.12)
        for off, vel in bossa_hits:
            for ci, m in enumerate(chord[:4]):
                s = int((bar_t + off * beat + ci * 0.012) * SR)
                add_wrapped(buf, synth_nylon_guitar(midi_to_hz(m), 0.75 * beat, vel * 0.68, rng), s, pan=-0.38)
        for ci, m in enumerate(chord):
            s = int((bar_t + ci * 0.018) * SR)
            add_wrapped(buf, synth_rhodes(midi_to_hz(m), 2.3 * beat, 0.34, bright=0.85), s, pan=0.28)
        for off, v in [(0.0, 0.65), (1.5, 0.4), (2.0, 0.55), (3.5, 0.38)]:
            add_wrapped(buf, synth_soft_kick(v), int((bar_t + off * beat) * SR), pan=0.0)
        for eighth in range(8):
            accent = 0.58 if eighth % 2 == 0 else 0.32
            add_wrapped(buf, synth_brush_hit(0.055, accent, hi=True, rng=rng), int((bar_t + eighth * 0.5 * beat) * SR), pan=0.35)

    for bar, off, midi, dur in melody:
        t0 = (bar * 4 + off) * beat
        add_wrapped(buf, synth_rhodes(midi_to_hz(midi), dur * beat * 1.15, 0.58, bright=1.1), int(t0 * SR), pan=0.14)

    return apply_room_reverb(buf, wet=0.24), loop_sec


def build_lobby_valparaiso() -> tuple[np.ndarray, float]:
    """Lobby 2: 'Valparaíso Nocturne' — 114 BPM, 24-bar 3/4 Chilean vals-bolero in A minor."""
    rng = np.random.default_rng(112)
    bpm = 114.0
    beat = 60.0 / bpm
    loop_sec = 24 * 3 * beat
    total_samples = int(round(loop_sec * SR))
    buf = np.zeros((total_samples, 2), dtype=np.float32)

    # 12-bar nostalgic porteño vals progression repeated with B-variation:
    # Am9 | Am9 | Dm9 | Dm9 | G7 | Cmaj7 | Fmaj7 | Bm7b5 | E7b9 | E7 | Am9 | E7
    prog = [
        (45, [57, 60, 64, 67]),  # Am7
        (45, [57, 60, 64, 71]),  # Am9
        (50, [62, 65, 69, 72]),  # Dm7
        (50, [60, 65, 69, 74]),  # Dm9
        (43, [59, 62, 65, 69]),  # G9
        (48, [60, 64, 67, 71]),  # Cmaj7
        (41, [57, 60, 64, 69]),  # Fmaj7
        (47, [57, 59, 62, 65]),  # Bm7b5
        (40, [56, 62, 64, 65]),  # E7b9
        (40, [56, 59, 62, 64]),  # E7
        (45, [57, 60, 64, 71]),  # Am9
        (40, [56, 59, 62, 68]),  # E7 turnaround
    ]

    melody = [
        # A section (bars 0..11) — wistful bandoneon + nylon dialogue
        (0, 0.0, 76, 2.0), (0, 2.0, 72, 1.0),
        (1, 0.0, 71, 2.5),
        (2, 0.0, 74, 2.0), (2, 2.0, 77, 1.0),
        (3, 0.0, 76, 1.5), (3, 1.5, 74, 1.5),
        (4, 0.0, 71, 2.0), (4, 2.0, 74, 1.0),
        (5, 0.0, 72, 2.5),
        (6, 0.0, 69, 2.0), (6, 2.0, 72, 1.0),
        (7, 0.0, 71, 2.5),
        (8, 0.0, 68, 2.0), (8, 2.0, 71, 1.0),
        (9, 0.0, 76, 2.5),
        (10, 0.0, 72, 2.5),
        (11, 0.0, 71, 2.0), (11, 2.0, 74, 0.9),
        # B section (bars 12..23) — soaring romantic vals phrase
        (12, 0.0, 81, 2.0), (12, 2.0, 79, 1.0),
        (13, 0.0, 76, 2.5),
        (14, 0.0, 77, 2.0), (14, 2.0, 76, 1.0),
        (15, 0.0, 74, 2.5),
        (16, 0.0, 79, 2.0), (16, 2.0, 77, 1.0),
        (17, 0.0, 76, 2.0), (17, 2.0, 72, 1.0),
        (18, 0.0, 74, 2.0), (18, 2.0, 72, 1.0),
        (19, 0.0, 71, 2.5),
        (20, 0.0, 74, 1.5), (20, 1.5, 72, 1.5),
        (21, 0.0, 71, 2.0), (21, 2.0, 68, 1.0),
        (22, 0.0, 69, 2.5),
        (23, 0.0, 71, 1.5), (23, 1.5, 74, 1.4),
    ]

    for bar in range(24):
        root, chord = prog[bar % len(prog)]
        bar_t = bar * 3 * beat

        # Classic 3/4 waltz bass on beat 1 (+ gentle passing fifth on beat 3 every 2nd bar)
        add_wrapped(buf, synth_upright_bass(midi_to_hz(root), 1.65 * beat, 0.9), int(bar_t * SR), pan=-0.1)
        if bar % 2 == 1:
            add_wrapped(buf, synth_upright_bass(midi_to_hz(root + 7), 0.7 * beat, 0.55), int((bar_t + 2.0 * beat) * SR), pan=-0.1)

        # Rolling nylon guitar waltz arpeggio (6 eighth notes across the 3/4 bar)
        arp = [chord[0], chord[1], chord[2], chord[3], chord[2], chord[1]]
        for idx, m in enumerate(arp):
            vel = 0.72 if idx == 0 else (0.56 if idx in (2, 4) else 0.44)
            add_wrapped(buf, synth_nylon_guitar(midi_to_hz(m), 0.9 * beat, vel, rng), int((bar_t + idx * 0.5 * beat) * SR), pan=-0.36)

        # Warm bandoneon sustained cushion on even bars
        if bar % 2 == 0:
            for m in chord[1:4]:
                add_wrapped(buf, synth_bandoneon(midi_to_hz(m), 4.6 * beat, 0.24), int((bar_t + 0.05) * SR), pan=0.34)

        # Subtle waltz brushed drums: soft kick on 1, brush tap on 2, gentle brush swirl on 3
        add_wrapped(buf, synth_soft_kick(0.55), int(bar_t * SR), pan=0.0)
        add_wrapped(buf, synth_brush_hit(0.06, 0.44, hi=True, rng=rng), int((bar_t + 1.0 * beat) * SR), pan=0.28)
        add_wrapped(buf, synth_brush_hit(0.14, 0.56, hi=False, rng=rng), int((bar_t + 2.0 * beat) * SR), pan=-0.22)

    for bar, off, midi, dur in melody:
        t0 = (bar * 3 + off) * beat
        s = int(t0 * SR)
        add_wrapped(buf, synth_bandoneon(midi_to_hz(midi), dur * beat * 1.08, 0.52), s, pan=0.16)
        if bar >= 12:
            add_wrapped(buf, synth_nylon_guitar(midi_to_hz(midi), dur * beat, 0.34, rng), s, pan=-0.2)

    return apply_room_reverb(buf, wet=0.28), loop_sec


def build_lobby_terciopelo() -> tuple[np.ndarray, float]:
    """Lobby 3: 'Terciopelo & Café' — 84 BPM, 12-bar Eb Major late-night noir vibraphone ballad."""
    rng = np.random.default_rng(123)
    bpm = 84.0
    beat = 60.0 / bpm
    loop_sec = 12 * 4 * beat
    total_samples = int(round(loop_sec * SR))
    buf = np.zeros((total_samples, 2), dtype=np.float32)

    # Lush 12-bar jazz ballad changes in Eb Major:
    # Ebmaj9 | Cm9 | Fm9 | Bb13 | Ebmaj9 | Abmaj9 | Gm7 | C7b9 | Fm9 | Bb13b9 | Ebmaj9 | Bb9sus
    prog = [
        (39, [55, 58, 62, 65]),  # Ebmaj9
        (48, [55, 58, 62, 63]),  # Cm9
        (41, [56, 60, 63, 67]),  # Fm9
        (46, [56, 60, 62, 67]),  # Bb13
        (39, [55, 58, 62, 65]),  # Ebmaj9
        (44, [55, 58, 60, 63]),  # Abmaj9
        (43, [58, 62, 65, 67]),  # Gm7
        (48, [58, 61, 64, 67]),  # C7b9
        (41, [56, 60, 63, 67]),  # Fm9
        (46, [56, 59, 62, 67]),  # Bb13b9
        (39, [55, 58, 62, 65]),  # Ebmaj9
        (46, [56, 60, 63, 65]),  # Bb9sus
    ]

    melody = [
        (0, 0.5, 74, 1.5), (0, 2.5, 72, 1.5),
        (1, 0.5, 70, 2.0), (1, 3.0, 67, 1.0),
        (2, 0.5, 72, 1.5), (2, 2.0, 75, 1.8),
        (3, 0.5, 74, 2.5),
        (4, 0.5, 77, 1.5), (4, 2.5, 75, 1.5),
        (5, 0.5, 72, 2.0), (5, 3.0, 70, 1.0),
        (6, 0.5, 74, 1.5), (6, 2.0, 70, 1.5),
        (7, 0.5, 73, 1.5), (7, 2.5, 70, 1.2),
        (8, 0.5, 72, 1.5), (8, 2.0, 75, 1.5),
        (9, 0.5, 74, 1.5), (9, 2.5, 71, 1.2),
        (10, 0.5, 74, 2.0), (10, 3.0, 72, 1.0),
        (11, 0.5, 70, 2.8),
    ]

    for bar in range(12):
        root, chord = prog[bar]
        bar_t = bar * 4 * beat

        # Deep, unhurried upright bass
        add_wrapped(buf, synth_upright_bass(midi_to_hz(root), 2.1 * beat, 0.88), int(bar_t * SR), pan=-0.06)
        add_wrapped(buf, synth_upright_bass(midi_to_hz(root + 7), 1.6 * beat, 0.68), int((bar_t + 2.0 * beat) * SR), pan=-0.06)

        # Warm upright piano ballad voicings (beat 0 rolled + gentle offbeat on 2.5)
        for ci, m in enumerate(chord):
            add_wrapped(buf, synth_upright_piano(midi_to_hz(m), 2.4 * beat, 0.52, rng), int((bar_t + ci * 0.024) * SR), pan=-0.26)
        if bar % 2 == 1:
            for ci, m in enumerate(chord[1:]):
                add_wrapped(buf, synth_upright_piano(midi_to_hz(m), 1.3 * beat, 0.36, rng), int((bar_t + 2.5 * beat + ci * 0.018) * SR), pan=-0.22)

        # Whispered noir brushes
        add_wrapped(buf, synth_soft_kick(0.42), int(bar_t * SR), pan=0.0)
        for b_off, hi, d, v in [
            (0.0, True, 0.07, 0.36),
            (1.0, False, 0.16, 0.48),
            (2.0, True, 0.07, 0.34),
            (2.65, True, 0.05, 0.24),
            (3.0, False, 0.16, 0.50),
        ]:
            add_wrapped(buf, synth_brush_hit(d, v, hi=hi, rng=rng), int((bar_t + b_off * beat) * SR), pan=0.25 if hi else -0.15)

    # Motor-tremolo jazz vibraphone melody floating over the felt
    for bar, off, midi, dur in melody:
        t0 = (bar * 4 + off) * beat
        add_wrapped(buf, synth_vibraphone(midi_to_hz(midi), dur * beat * 1.35, 0.68), int(t0 * SR), pan=0.22)

    return apply_room_reverb(buf, wet=0.30), loop_sec


# ============================================================================
# MATCH POOL (4 Distinct Tracks)
# ============================================================================


def build_match_highstakes() -> tuple[np.ndarray, float]:
    """Match 1: 'High Stakes Table' — 108 BPM, 16-bar Gm playful-tense jazz swing."""
    rng = np.random.default_rng(202)
    bpm = 108.0
    beat = 60.0 / bpm
    swing = 0.62
    loop_sec = 16 * 4 * beat
    total_samples = int(round(loop_sec * SR))
    buf = np.zeros((total_samples, 2), dtype=np.float32)

    prog = [
        ([43, 46, 50, 48], [58, 62, 65, 69]),
        ([43, 45, 46, 49], [58, 62, 65, 69]),
        ([48, 51, 55, 53], [60, 63, 67, 70]),
        ([50, 48, 46, 45], [60, 66, 69, 73]),
        ([43, 46, 50, 52], [58, 62, 65, 69]),
        ([51, 50, 48, 46], [58, 62, 63, 67]),
        ([45, 48, 51, 49], [57, 60, 63, 67]),
        ([50, 48, 45, 42], [60, 66, 68, 73]),
    ]
    hook = [
        (0, 0.0, 74, 0.5), (0, 0.62, 77, 0.5), (0, 1.62, 74, 0.5), (0, 2.62, 70, 0.7),
        (1, 0.0, 67, 0.5), (1, 1.0, 70, 0.6), (1, 2.62, 72, 0.7),
        (2, 0.0, 75, 0.6), (2, 1.0, 74, 0.5), (2, 1.62, 72, 0.6), (2, 2.62, 70, 0.7),
        (3, 0.0, 69, 0.8), (3, 2.0, 73, 0.9),
        (4, 0.0, 74, 0.5), (4, 0.62, 77, 0.5), (4, 1.62, 79, 0.6), (4, 2.62, 77, 0.6),
        (5, 0.0, 75, 0.8), (5, 1.62, 74, 0.6), (5, 2.62, 70, 0.8),
        (6, 0.0, 72, 0.7), (6, 1.62, 70, 0.6), (6, 2.62, 69, 0.7),
        (7, 0.0, 66, 0.9), (7, 2.62, 69, 0.6),
        (8, 0.62, 79, 0.5), (8, 1.62, 77, 0.5), (8, 2.62, 74, 0.6),
        (9, 0.62, 72, 0.5), (9, 1.62, 74, 0.5), (9, 3.0, 77, 0.7),
        (10, 0.0, 79, 0.6), (10, 1.0, 82, 0.5), (10, 2.0, 79, 0.6), (10, 3.0, 75, 0.6),
        (11, 0.0, 74, 0.7), (11, 1.62, 73, 0.6), (11, 2.62, 69, 0.8),
        (12, 0.0, 74, 0.5), (12, 0.62, 77, 0.5), (12, 1.62, 79, 0.5), (12, 2.62, 82, 0.7),
        (13, 0.0, 79, 0.7), (13, 1.62, 77, 0.6), (13, 2.62, 75, 0.6),
        (14, 0.0, 74, 0.6), (14, 1.0, 72, 0.6), (14, 2.0, 70, 0.6), (14, 3.0, 69, 0.6),
        (15, 0.0, 66, 0.8), (15, 1.62, 69, 0.5), (15, 2.62, 73, 0.8),
    ]

    for bar in range(16):
        walk, chord = prog[bar % len(prog)]
        bar_t = bar * 4 * beat
        for bi, bass_m in enumerate(walk):
            add_wrapped(buf, synth_upright_bass(midi_to_hz(bass_m), 0.92 * beat, 0.95 if bi % 2 == 0 else 0.78), int((bar_t + bi * beat) * SR), pan=-0.08)
        for off, dur_b, vel in [(0.0, 0.45, 0.55), (1.0 + swing, 0.42, 0.48), (3.0, 0.35, 0.42)]:
            for ci, m in enumerate(chord):
                s = int((bar_t + off * beat + ci * 0.008) * SR)
                add_wrapped(buf, synth_rhodes(midi_to_hz(m), dur_b * beat, vel, bright=1.05), s, pan=-0.28)
                add_wrapped(buf, synth_marimba_stab(midi_to_hz(m + 12), 0.22 * beat, vel * 0.45), s, pan=0.34)
        add_wrapped(buf, synth_soft_kick(0.72), int(bar_t * SR), pan=0.0)
        add_wrapped(buf, synth_soft_kick(0.48), int((bar_t + 2.0 * beat) * SR), pan=0.0)
        add_wrapped(buf, synth_brush_hit(0.11, 0.72, hi=False, rng=rng), int((bar_t + 1.0 * beat) * SR), pan=-0.18)
        add_wrapped(buf, synth_brush_hit(0.11, 0.78, hi=False, rng=rng), int((bar_t + 3.0 * beat) * SR), pan=-0.18)
        for ride_off, v in [(0.0, 0.58), (1.0, 0.68), (1.0 + swing, 0.45), (2.0, 0.56), (3.0, 0.68), (3.0 + swing, 0.46)]:
            add_wrapped(buf, synth_brush_hit(0.055, v, hi=True, rng=rng), int((bar_t + ride_off * beat) * SR), pan=0.32)

    for bar, off, midi, dur in hook:
        t0 = (bar * 4 + off) * beat
        s = int(t0 * SR)
        add_wrapped(buf, synth_marimba_stab(midi_to_hz(midi), dur * beat * 1.1, 0.68), s, pan=0.22)
        add_wrapped(buf, synth_rhodes(midi_to_hz(midi - 12), dur * beat * 0.9, 0.35, bright=1.15), s, pan=-0.18)

    return apply_room_reverb(buf, wet=0.20), loop_sec


def build_match_cueca() -> tuple[np.ndarray, float]:
    """Match 2: 'Cueca de Cantina' — 118 BPM, 24-bar 6/8-3/4 Chilean cueca brava hemiola in Cm/Eb."""
    rng = np.random.default_rng(215)
    # 1 dotted-quarter pulse = 118 BPM -> 1 bar (6 eighth-note subdivisions) = 2 pulses
    pulse = 60.0 / 118.0
    eighth = pulse / 3.0
    bar_s = 6.0 * eighth
    loop_sec = 24 * bar_s
    total_samples = int(round(loop_sec * SR))
    buf = np.zeros((total_samples, 2), dtype=np.float32)

    # 8-bar lively cantina progression cycled 3× (Cm | G7 | G7 | Cm | Fm | Bb7 | Eb | G7):
    prog = [
        (48, [60, 63, 67, 70]),  # Cm7
        (43, [59, 62, 65, 67]),  # G7
        (43, [59, 62, 65, 68]),  # G7b9
        (48, [60, 63, 67, 72]),  # Cm
        (41, [56, 60, 63, 65]),  # Fm7
        (46, [56, 58, 62, 65]),  # Bb7
        (39, [55, 58, 63, 67]),  # Eb
        (43, [59, 62, 65, 68]),  # G7 turnaround
    ]

    # Cheeky syncopated cueca brava upright-piano + guitar melody (bar, eighth_idx, midi, dur_eighths)
    melody = [
        (0, 0, 72, 2), (0, 2, 75, 2), (0, 4, 79, 2),
        (1, 0, 77, 2), (1, 2, 74, 2), (1, 4, 71, 2),
        (2, 0, 74, 3), (2, 3, 77, 2), (2, 5, 75, 1),
        (3, 0, 72, 4),
        (4, 0, 77, 2), (4, 2, 80, 2), (4, 4, 77, 2),
        (5, 0, 75, 2), (5, 2, 74, 2), (5, 4, 70, 2),
        (6, 0, 75, 3), (6, 3, 79, 2), (6, 5, 77, 1),
        (7, 0, 74, 3), (7, 3, 71, 2),
        # Second 8 bars: playful hemiola variation
        (8, 1, 79, 2), (8, 3, 75, 2), (8, 5, 72, 1),
        (9, 0, 74, 2), (9, 2, 77, 2), (9, 4, 74, 2),
        (10, 0, 71, 2), (10, 2, 74, 2), (10, 4, 77, 2),
        (11, 0, 75, 2), (11, 2, 72, 3),
        (12, 0, 80, 2), (12, 2, 79, 2), (12, 4, 77, 2),
        (13, 0, 75, 2), (13, 2, 74, 2), (13, 4, 72, 2),
        (14, 0, 75, 2), (14, 2, 79, 2), (14, 4, 82, 2),
        (15, 0, 79, 3), (15, 3, 74, 2),
        # Final 8 bars: high-energy call-and-response
        (16, 0, 84, 2), (16, 2, 82, 1), (16, 3, 79, 2),
        (17, 0, 77, 2), (17, 2, 74, 2), (17, 4, 77, 2),
        (18, 0, 79, 2), (18, 2, 77, 2), (18, 4, 74, 2),
        (19, 0, 72, 3), (19, 3, 75, 2),
        (20, 0, 77, 2), (20, 2, 80, 2), (20, 4, 84, 2),
        (21, 0, 82, 2), (21, 2, 79, 2), (21, 4, 77, 2),
        (22, 0, 75, 2), (22, 2, 79, 2), (22, 4, 75, 2),
        (23, 0, 74, 2), (23, 2, 71, 2), (23, 4, 74, 2),
    ]

    for bar in range(24):
        root, chord = prog[bar % len(prog)]
        bar_t = bar * bar_s

        # Classic 6/8-3/4 cueca bass hemiola (accents on eighths 0, 2, 4 — crisp 3/4 feel against 6/8!)
        bass_notes = [(0, root, 0.92), (2, root + 7, 0.72), (4, root + 5 if bar % 2 else root + 7, 0.8)]
        for e_idx, m, v in bass_notes:
            add_wrapped(buf, synth_upright_bass(midi_to_hz(m), 1.9 * eighth, v, staccato=True), int((bar_t + e_idx * eighth) * SR), pan=-0.1)

        # Nylon guitar cueca rasgueo strums (eighths 0, 2, 3, 5)
        for e_idx, v in [(0, 0.76), (2, 0.56), (3, 0.68), (5, 0.52)]:
            for ci, m in enumerate(chord):
                s = int((bar_t + e_idx * eighth + ci * 0.009) * SR)
                add_wrapped(buf, synth_nylon_guitar(midi_to_hz(m), 1.5 * eighth, v * 0.65, rng, decay=0.991), s, pan=-0.34)

        # Upright piano rhythmic comping on eighths 1 and 4
        for e_idx, v in [(1, 0.44), (4, 0.50)]:
            for m in chord[:3]:
                add_wrapped(buf, synth_upright_piano(midi_to_hz(m), 1.4 * eighth, v, rng), int((bar_t + e_idx * eighth) * SR), pan=0.28)

        # Authentic Chilean pandero & cajón pattern:
        # Thump on 0 & 4, crisp wood slap on 2 & 5, metallic pandero jingle on 1, 3, 5
        add_wrapped(buf, synth_cajon_hit("thump", 0.85, rng), int((bar_t + 0 * eighth) * SR), pan=-0.06)
        add_wrapped(buf, synth_cajon_hit("slap", 0.78, rng), int((bar_t + 2 * eighth) * SR), pan=0.18)
        add_wrapped(buf, synth_cajon_hit("thump", 0.72, rng), int((bar_t + 4 * eighth) * SR), pan=-0.06)
        add_wrapped(buf, synth_cajon_hit("slap", 0.62, rng), int((bar_t + 5 * eighth) * SR), pan=0.18)
        for e_idx, v in [(1, 0.55), (3, 0.68), (5, 0.48)]:
            add_wrapped(buf, synth_cajon_hit("jingle", v, rng), int((bar_t + e_idx * eighth) * SR), pan=0.36)

    for bar, e_idx, midi, dur_e in melody:
        t0 = bar * bar_s + e_idx * eighth
        s = int(t0 * SR)
        add_wrapped(buf, synth_upright_piano(midi_to_hz(midi), dur_e * eighth * 1.15, 0.62, rng), s, pan=0.14)
        if bar >= 16:
            add_wrapped(buf, synth_bandoneon(midi_to_hz(midi), dur_e * eighth, 0.34, staccato=True), s, pan=-0.16)

    return apply_room_reverb(buf, wet=0.18), loop_sec


def build_match_velvetbluff() -> tuple[np.ndarray, float]:
    """Match 3: 'Velvet Bluff' — 100 BPM, 16-bar F# Dorian cool noir poker groove."""
    rng = np.random.default_rng(226)
    bpm = 100.0
    beat = 60.0 / bpm
    loop_sec = 16 * 4 * beat
    total_samples = int(round(loop_sec * SR))
    buf = np.zeros((total_samples, 2), dtype=np.float32)

    # Hypnotic F# Dorian poker-room progression (16 bars):
    # F#m9 | F#m9 | B13 | B13 | F#m9 | Dmaj7 | C#7#9 | C#7alt
    prog = [
        ([42, 42, 45, 49], [57, 61, 64, 68]),  # F#m9
        ([42, 45, 47, 49], [57, 61, 64, 68]),  # F#m9
        ([47, 47, 51, 54], [57, 61, 63, 68]),  # B13
        ([47, 51, 52, 49], [57, 61, 63, 66]),  # B9
        ([42, 42, 45, 49], [57, 61, 64, 68]),  # F#m9
        ([50, 50, 49, 45], [57, 61, 62, 66]),  # Dmaj7
        ([49, 49, 47, 45], [59, 64, 65, 68]),  # C#7#9
        ([49, 47, 45, 44], [59, 63, 65, 69]),  # C#7alt
    ]

    # Cool smoky muted-brass + dark vibraphone phrases
    brass_lines = [
        (0, 1.5, 73, 2.0), (1, 0.5, 76, 1.5), (1, 2.5, 73, 1.2),
        (2, 1.5, 75, 2.0), (3, 0.5, 73, 1.5), (3, 2.5, 71, 1.2),
        (4, 1.5, 73, 2.0), (5, 0.5, 78, 2.0), (5, 3.0, 76, 1.0),
        (6, 0.5, 75, 1.5), (6, 2.5, 73, 1.2), (7, 0.5, 71, 2.0),
        # B section: tighter noir call-response
        (8, 0.5, 78, 1.5), (8, 2.5, 76, 1.2),
        (9, 0.5, 73, 2.0), (10, 0.5, 75, 1.5), (10, 2.5, 78, 1.2),
        (11, 0.5, 76, 2.0), (12, 0.5, 81, 1.5), (12, 2.5, 78, 1.2),
        (13, 0.5, 76, 1.5), (13, 2.5, 74, 1.2),
        (14, 0.5, 73, 1.5), (14, 2.5, 71, 1.2), (15, 0.5, 72, 2.2),
    ]

    for bar in range(16):
        walk, chord = prog[bar % len(prog)]
        bar_t = bar * 4 * beat

        # Slinky noir bass ostinato: 0, 1.5, 2.0, 3.5
        for off, m, v in [(0.0, walk[0], 0.94), (1.5, walk[1], 0.62), (2.0, walk[2], 0.84), (3.5, walk[3], 0.66)]:
            add_wrapped(buf, synth_upright_bass(midi_to_hz(m), 0.85 * beat, v, staccato=True), int((bar_t + off * beat) * SR), pan=-0.12)

        # Dark vibraphone minor-9th stabs on beat 1.5 and 3.0
        for off, v in [(1.5, 0.44), (3.0, 0.36)]:
            for ci, m in enumerate(chord):
                add_wrapped(buf, synth_vibraphone(midi_to_hz(m), 1.1 * beat, v), int((bar_t + off * beat + ci * 0.014) * SR), pan=0.30)

        # Subtle cool Rhodes pad on beat 0 every 2 bars
        if bar % 2 == 0:
            for m in chord[:3]:
                add_wrapped(buf, synth_rhodes(midi_to_hz(m), 3.4 * beat, 0.28, bright=0.72), int(bar_t * SR), pan=-0.28)

        # Deep pocket groove: kick on 0 & 2.5, dry rim-click on 1 & 3, crisp 8th hi-hat
        add_wrapped(buf, synth_soft_kick(0.76), int(bar_t * SR), pan=0.0)
        add_wrapped(buf, synth_soft_kick(0.56), int((bar_t + 2.5 * beat) * SR), pan=0.0)
        add_wrapped(buf, synth_rim_click(0.84, rng), int((bar_t + 1.0 * beat) * SR), pan=-0.22)
        add_wrapped(buf, synth_rim_click(0.90, rng), int((bar_t + 3.0 * beat) * SR), pan=-0.22)
        for eighth_i in range(8):
            v = 0.56 if eighth_i % 2 == 0 else 0.30
            add_wrapped(buf, synth_brush_hit(0.045, v, hi=True, rng=rng), int((bar_t + eighth_i * 0.5 * beat) * SR), pan=0.34)

    for bar, off, midi, dur in brass_lines:
        t0 = (bar * 4 + off) * beat
        s = int(t0 * SR)
        add_wrapped(buf, synth_muted_brass(midi_to_hz(midi), dur * beat, 0.62), s, pan=0.12)
        if bar % 2 == 1:
            add_wrapped(buf, synth_vibraphone(midi_to_hz(midi), dur * beat * 0.9, 0.32), s, pan=-0.18)

    return apply_room_reverb(buf, wet=0.25), loop_sec


def build_match_ultimacarta() -> tuple[np.ndarray, float]:
    """Match 4: 'Última Carta' — 116 BPM, 16-bar Bm 3-3-2 milonga-jazz endgame duel."""
    rng = np.random.default_rng(237)
    bpm = 116.0
    beat = 60.0 / bpm
    loop_sec = 16 * 4 * beat
    total_samples = int(round(loop_sec * SR))
    buf = np.zeros((total_samples, 2), dtype=np.float32)

    # Sharp dramatic Rioplatense / Southern Cone 3-3-2 milonga changes:
    # Bm | Em | F#7b9 | Bm | Gmaj7 | C#m7b5 | F#7b9 | Bm
    prog = [
        (47, [59, 62, 66, 69]),  # Bm7
        (40, [59, 62, 64, 67]),  # Em7
        (42, [58, 61, 64, 67]),  # F#7b9
        (47, [59, 62, 66, 71]),  # Bm
        (43, [59, 62, 66, 67]),  # Gmaj7
        (49, [59, 61, 64, 67]),  # C#m7b5
        (42, [58, 61, 64, 67]),  # F#7b9
        (47, [59, 62, 66, 71]),  # Bm
    ]

    lead = [
        (0, 0.0, 74, 0.7), (0, 1.5, 78, 0.7), (0, 3.0, 74, 0.7),
        (1, 0.0, 76, 0.8), (1, 1.5, 79, 0.8), (1, 3.0, 76, 0.7),
        (2, 0.0, 73, 0.8), (2, 1.5, 76, 0.7), (2, 3.0, 73, 0.8),
        (3, 0.0, 71, 1.4), (3, 2.0, 74, 1.2),
        (4, 0.0, 79, 0.8), (4, 1.5, 78, 0.7), (4, 3.0, 74, 0.7),
        (5, 0.0, 76, 0.8), (5, 1.5, 73, 0.8), (5, 3.0, 71, 0.7),
        (6, 0.0, 73, 1.2), (6, 1.5, 76, 0.8), (6, 3.0, 79, 0.8),
        (7, 0.0, 78, 1.5), (7, 2.5, 74, 1.0),
        # Second 8 bars: heightened staccato counterpoint
        (8, 0.0, 83, 0.7), (8, 1.5, 81, 0.7), (8, 3.0, 78, 0.7),
        (9, 0.0, 79, 0.7), (9, 1.5, 76, 0.7), (9, 3.0, 79, 0.7),
        (10, 0.0, 82, 0.8), (10, 1.5, 79, 0.7), (10, 3.0, 76, 0.7),
        (11, 0.0, 78, 1.3), (11, 2.0, 83, 1.2),
        (12, 0.0, 86, 0.7), (12, 1.5, 83, 0.7), (12, 3.0, 79, 0.7),
        (13, 0.0, 81, 0.7), (13, 1.5, 79, 0.7), (13, 3.0, 76, 0.7),
        (14, 0.0, 78, 0.8), (14, 1.5, 76, 0.7), (14, 3.0, 73, 0.8),
        (15, 0.0, 71, 1.5), (15, 2.5, 73, 1.0),
    ]

    for bar in range(16):
        root, chord = prog[bar % len(prog)]
        bar_t = bar * 4 * beat

        # Iconic 3-3-2 milonga bass pulse (beats 0.0, 1.5, 3.0)
        for off, m, v in [(0.0, root, 0.96), (1.5, root + 7, 0.82), (3.0, root + 5 if bar % 2 else root + 7, 0.86)]:
            add_wrapped(buf, synth_upright_bass(midi_to_hz(m), 0.75 * beat, v, staccato=True), int((bar_t + off * beat) * SR), pan=-0.1)

        # Staccato bandoneon 3-3-2 accent chords
        for off, v in [(0.0, 0.62), (1.5, 0.56), (3.0, 0.58)]:
            for m in chord[:3]:
                add_wrapped(buf, synth_bandoneon(midi_to_hz(m), 0.55 * beat, v, staccato=True), int((bar_t + off * beat) * SR), pan=-0.30)

        # Driving crisp drums (3-3-2 kick + snare on 1/3 + tight brushed hat)
        for off, v in [(0.0, 0.74), (1.5, 0.60), (3.0, 0.56)]:
            add_wrapped(buf, synth_soft_kick(v), int((bar_t + off * beat) * SR), pan=0.0)
        add_wrapped(buf, synth_brush_hit(0.09, 0.68, hi=False, rng=rng), int((bar_t + 1.0 * beat) * SR), pan=-0.16)
        add_wrapped(buf, synth_brush_hit(0.09, 0.72, hi=False, rng=rng), int((bar_t + 3.0 * beat) * SR), pan=-0.16)
        for ei in range(8):
            add_wrapped(buf, synth_brush_hit(0.045, 0.54 if ei in (0, 3, 6) else 0.28, hi=True, rng=rng), int((bar_t + ei * 0.5 * beat) * SR), pan=0.34)

    for bar, off, midi, dur in lead:
        t0 = (bar * 4 + off) * beat
        s = int(t0 * SR)
        add_wrapped(buf, synth_upright_piano(midi_to_hz(midi), dur * beat * 1.15, 0.66, rng), s, pan=0.18)
        add_wrapped(buf, synth_marimba_stab(midi_to_hz(midi), dur * beat * 0.9, 0.42), s, pan=0.30)

    return apply_room_reverb(buf, wet=0.20), loop_sec


def build_club_ambience() -> tuple[np.ndarray, float]:
    """Seamless 7.4-second subtle warm lounge room tone bed."""
    rng = np.random.default_rng(303)
    n = 8 * SR
    out = np.zeros((n, 2), dtype=np.float32)
    t = np.arange(n, dtype=np.float32) / SR
    for ch in range(2):
        white = rng.normal(0.0, 1.0, size=n).astype(np.float32)
        warm = bandpass(white, 110.0, 380.0) * (0.75 + 0.25 * np.sin(2.0 * np.pi * t / 8.0 + ch * 1.4))
        air = bandpass(white, 900.0, 2300.0) * 0.16
        out[:, ch] = (warm + air) * 0.22

    xf = int(0.6 * SR)
    fade = np.linspace(0.0, 1.0, xf, dtype=np.float32)[:, None]
    out[:xf] = out[:xf] * fade + out[-xf:] * (1.0 - fade)
    trimmed = out[:-xf]
    return trimmed, float(trimmed.shape[0]) / SR


def master_and_export(
    stereo: np.ndarray,
    stem: str,
    target_rms_db: float = -16.5,
) -> tuple[int, int]:
    """
    Static loudness calibration (constant gain across loop -> zero seam drift!)
    with soft tanh ceiling (-1.5 dBFS), exported as 72k Opus (.ogg) + 96k AAC (.m4a).
    """
    # Remove any DC offset cleanly
    centered = stereo - np.mean(stereo, axis=0, keepdims=True)
    rms = float(np.sqrt(np.mean(centered**2)) + 1e-8)
    target_rms = 10.0 ** (target_rms_db / 20.0)
    scaled = centered * (target_rms / rms)
    # Soft analog console limiter protecting -1.5 dBFS ceiling without pumping the loop seam
    ceiling = 0.84
    limited = ceiling * np.tanh(scaled / ceiling)
    pcm = np.round(np.clip(limited, -0.98, 0.98) * 32767.0).astype(np.int16)

    ogg_path = AUDIO_OUT / f"{stem}.ogg"
    m4a_path = AUDIO_OUT / f"{stem}.m4a"

    with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as tmp:
        wav_path = Path(tmp.name)

    try:
        with wave.open(str(wav_path), "wb") as wf:
            wf.setnchannels(2)
            wf.setsampwidth(2)
            wf.setframerate(SR)
            wf.writeframes(pcm.reshape(-1).tobytes())

        subprocess.run(
            [
                "ffmpeg", "-y", "-hide_banner", "-loglevel", "error",
                "-i", str(wav_path),
                "-c:a", "libopus", "-b:a", "72k",
                str(ogg_path),
            ],
            check=True,
        )
        subprocess.run(
            [
                "ffmpeg", "-y", "-hide_banner", "-loglevel", "error",
                "-i", str(wav_path),
                "-c:a", "aac", "-b:a", "96k", "-movflags", "+faststart",
                str(m4a_path),
            ],
            check=True,
        )
    finally:
        wav_path.unlink(missing_ok=True)

    return ogg_path.stat().st_size, m4a_path.stat().st_size


def main() -> None:
    AUDIO_OUT.mkdir(parents=True, exist_ok=True)

    tracks = [
        ("bgm-lobby-sobremesa", "Lobby 1: Sobremesa Lounge (92 BPM Bossa)", build_lobby_sobremesa, -16.8),
        ("bgm-lobby-valparaiso", "Lobby 2: Valparaíso Nocturne (114 BPM 3/4 Vals)", build_lobby_valparaiso, -16.8),
        ("bgm-lobby-terciopelo", "Lobby 3: Terciopelo & Café (84 BPM Ballad)", build_lobby_terciopelo, -17.2),
        ("bgm-match-highstakes", "Match 1: High Stakes Table (108 BPM Swing)", build_match_highstakes, -15.6),
        ("bgm-match-cueca", "Match 2: Cueca de Cantina (118 BPM Cueca Brava)", build_match_cueca, -15.6),
        ("bgm-match-velvetbluff", "Match 3: Velvet Bluff (100 BPM Noir Pocket)", build_match_velvetbluff, -15.8),
        ("bgm-match-ultimacarta", "Match 4: Última Carta (116 BPM Milonga-Jazz)", build_match_ultimacarta, -15.6),
        ("ambience-club", "Room Ambience: Club Tone", build_club_ambience, -28.0),
    ]

    total_bytes = 0
    for stem, desc, builder, target_db in tracks:
        print(f"Composing {desc}...")
        audio, loop_sec = builder()
        ogg_b, m4a_b = master_and_export(audio, stem, target_rms_db=target_db)
        total_bytes += ogg_b + m4a_b
        print(
            f"  -> {stem}: loopSec={loop_sec:.4f}s | ogg={ogg_b // 1024} KB | m4a={m4a_b // 1024} KB"
        )

    # Clean up legacy single-track filenames so Git stays lean
    for legacy in ("bgm-lobby.ogg", "bgm-lobby.m4a", "bgm-match.ogg", "bgm-match.m4a"):
        p = AUDIO_OUT / legacy
        if p.exists():
            p.unlink()
            print(f"  Removed legacy {legacy}")

    print(f"\nTotal audio bundle size (.ogg + .m4a): {total_bytes / (1024 * 1024):.2f} MB")


if __name__ == "__main__":
    main()

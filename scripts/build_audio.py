"""
Offline studio soundtrack & ambience composer for RustyHead.

Synthesizes and masters THREE distinct seamless looping tracks in Python/SciPy + FFmpeg
targeting -14 LUFS loudness (Opus .ogg inside `apps/web/public/audio/`):

1. `bgm-lobby.ogg` — "Sobremesa Lounge" (92 BPM, 16 bars, D minor / F major):
   Warm acoustic bossa-nova / parlor jazz groove with Karplus-Strong nylon guitar
   syncopated comping, soft walking upright bass, brushed cabasa/hi-hat groove,
   FM Rhodes voicings, and a relaxed lyrical melody motif.

2. `bgm-match.ogg` — "High Stakes Table" (108 BPM, 16 bars, G minor):
   Distinct, punchier, playful-tense card-club swing groove with driving upright
   walking bass, crisp brushed-snare jazz ride groove, staccato clavinet/marimba
   offbeat stabs, and a catchy tabletop hook built for long sessions without fatigue.

3. `ambience-club.ogg` — Seamless 8-second warm card-club room tone bed.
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
        buf[0:rem, 0] += note[first:] * gain_l
        buf[0:rem, 1] += note[first:] * gain_r


def synth_nylon_guitar(freq: float, dur_s: float, vel: float, rng: np.random.Generator) -> np.ndarray:
    """Karplus-Strong plucked nylon acoustic guitar string."""
    n = int(dur_s * SR)
    period = max(2, int(round(SR / freq)))
    # Warm filtered pluck excitation
    exc = rng.uniform(-1.0, 1.0, size=period).astype(np.float32)
    exc = np.convolve(exc, [0.25, 0.5, 0.25], mode="same")

    out = np.zeros(n, dtype=np.float32)
    out[:period] = exc
    decay = 0.9945
    for i in range(period, n):
        out[i] = decay * 0.5 * (out[i - period] + out[i - period + 1])

    t = np.arange(n, dtype=np.float32) / SR
    env = (1.0 - np.exp(-t * 280.0)) * np.exp(-t * 1.6)
    return lowpass(out * env * vel * 0.42, 2600.0)


def synth_upright_bass(freq: float, dur_s: float, vel: float) -> np.ndarray:
    """Warm plucked acoustic upright double-bass note."""
    n = int(dur_s * SR)
    t = np.arange(n, dtype=np.float32) / SR
    # Pitch slightly drops 1.5% on initial finger pluck transient
    inst_freq = freq * (1.0 + 0.014 * np.exp(-t * 42.0))
    phase = 2.0 * np.pi * np.cumsum(inst_freq) / SR
    body = (
        np.sin(phase) * 0.82
        + np.sin(phase * 2.0) * 0.34 * np.exp(-t * 5.5)
        + np.sin(phase * 3.0) * 0.12 * np.exp(-t * 11.0)
    )
    env = (1.0 - np.exp(-t * 140.0)) * np.exp(-t * 2.4)
    return lowpass(body * env * vel * 0.55, 420.0)


def synth_rhodes(freq: float, dur_s: float, vel: float, bright: float = 1.0) -> np.ndarray:
    """Warm FM electric piano (Rhodes tine + mellow bell body)."""
    n = int(dur_s * SR)
    t = np.arange(n, dtype=np.float32) / SR
    tine_env = np.exp(-t * 14.0) * 0.55 * bright
    mod = np.sin(2.0 * np.pi * freq * 7.0 * t) * tine_env
    carrier = np.sin(2.0 * np.pi * freq * t + mod)
    second = 0.22 * np.sin(2.0 * np.pi * freq * 2.0 * t) * np.exp(-t * 4.0)
    tremolo = 1.0 + 0.06 * np.sin(2.0 * np.pi * 4.2 * t)
    env = (1.0 - np.exp(-t * 190.0)) * np.exp(-t * 1.45)
    return lowpass((carrier + second) * env * tremolo * vel * 0.32, 2400.0 * bright)


def synth_marimba_stab(freq: float, dur_s: float, vel: float) -> np.ndarray:
    """Crisp wooden marimba / jazz vibraphone percussive stab."""
    n = int(dur_s * SR)
    t = np.arange(n, dtype=np.float32) / SR
    body = (
        np.sin(2.0 * np.pi * freq * t)
        + 0.26 * np.sin(2.0 * np.pi * freq * 3.98 * t) * np.exp(-t * 22.0)
    )
    env = (1.0 - np.exp(-t * 420.0)) * np.exp(-t * 7.2)
    return body * env * vel * 0.32


def synth_brush_hit(dur_s: float, vel: float, hi: bool, rng: np.random.Generator) -> np.ndarray:
    """Brushed snare swirl or crisp hi-hat/shaker tap."""
    n = int(dur_s * SR)
    t = np.arange(n, dtype=np.float32) / SR
    noise = rng.normal(0.0, 1.0, size=n).astype(np.float32)
    if hi:
        shaped = bandpass(noise, 5200.0, 11500.0)
        env = (1.0 - np.exp(-t * 600.0)) * np.exp(-t * (28.0 if dur_s < 0.08 else 14.0))
    else:
        shaped = bandpass(noise, 1800.0, 6800.0)
        env = (1.0 - np.exp(-t * 240.0)) * np.exp(-t * 12.0)
    return shaped * env * vel * 0.22


def synth_soft_kick(vel: float) -> np.ndarray:
    """Warm jazz bass-drum thump."""
    n = int(0.18 * SR)
    t = np.arange(n, dtype=np.float32) / SR
    f = 48.0 + 75.0 * np.exp(-t * 36.0)
    ph = 2.0 * np.pi * np.cumsum(f) / SR
    env = (1.0 - np.exp(-t * 500.0)) * np.exp(-t * 15.0)
    return lowpass(np.sin(ph) * env * vel * 0.48, 220.0)


def apply_room_reverb(stereo: np.ndarray, wet: float = 0.22) -> np.ndarray:
    """Wraps a subtle multitap warm jazz-club room tail seamlessly around the loop."""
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
    rev = lowpass(rev, 3200.0)
    return stereo * (1.0 - wet * 0.35) + rev * wet


def build_lobby_theme() -> np.ndarray:
    """Theme A: 'Sobremesa Lounge' — 92 BPM, 16-bar warm bossa-nova / parlor jazz loop."""
    rng = np.random.default_rng(101)
    bpm = 92.0
    beat = 60.0 / bpm
    total_samples = int(round(16 * 4 * beat * SR))
    buf = np.zeros((total_samples, 2), dtype=np.float32)

    # 8-bar progression played twice (A + B variation):
    # Dm9 | G13 | Cmaj9 | A7b13 | Dm9 | Gm9 | Em7b5 | A7alt
    prog = [
        (50, [62, 65, 69, 72, 76]),  # Dm9
        (43, [59, 64, 65, 69, 74]),  # G13
        (48, [60, 64, 67, 71, 74]),  # Cmaj9
        (45, [57, 61, 67, 69, 72]),  # A7alt
        (50, [62, 65, 69, 72, 76]),  # Dm9
        (43, [58, 62, 65, 69, 74]),  # Gm9
        (40, [58, 62, 64, 67, 71]),  # Em7b5
        (45, [57, 61, 67, 70, 74]),  # A7b9
    ]

    # Classic bossa nova guitar syncopation offsets (in beats): 0, 1.5, 2.5, 3.5
    bossa_hits = [(0.0, 0.72), (1.5, 0.58), (2.5, 0.65), (3.5, 0.5)]

    # Lyrical A/B Rhodes top motif (bar_idx, beat_offset, midi, dur_beats)
    melody = [
        (0, 0.5, 76, 1.0), (0, 2.0, 77, 1.5),
        (1, 0.5, 74, 1.0), (1, 2.0, 76, 1.5),
        (2, 0.5, 74, 1.0), (2, 1.5, 72, 1.0), (2, 3.0, 71, 1.0),
        (3, 0.5, 69, 2.5),
        (4, 0.5, 76, 1.0), (4, 2.0, 79, 1.5),
        (5, 0.5, 77, 1.0), (5, 2.0, 74, 1.5),
        (6, 0.5, 72, 1.0), (6, 2.0, 71, 1.5),
        (7, 0.5, 69, 1.5), (7, 2.5, 73, 1.0),
        # Second 8 bars: lifted warm jazz counter-phrase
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

        # Bossa bass pattern: root on 0 & 1.5, fifth on 2 & 3.5
        bass_pat = [
            (0.0, root, 1.3, 0.92),
            (1.5, root, 0.5, 0.55),
            (2.0, root + 7, 1.3, 0.82),
            (3.5, root + 5 if bar % 2 else root + 7, 0.5, 0.52),
        ]
        for off, m, d, v in bass_pat:
            add_wrapped(buf, synth_upright_bass(midi_to_hz(m), d * beat, v), int((bar_t + off * beat) * SR), pan=-0.12)

        # Nylon guitar bossa comping
        for off, vel in bossa_hits:
            for ci, m in enumerate(chord[:4]):
                s = int((bar_t + off * beat + ci * 0.012) * SR)
                add_wrapped(buf, synth_nylon_guitar(midi_to_hz(m), 0.75 * beat, vel * 0.68, rng), s, pan=-0.38)

        # Soft Rhodes pad chord on beat 0 & 2.5
        for ci, m in enumerate(chord):
            s = int((bar_t + ci * 0.018) * SR)
            add_wrapped(buf, synth_rhodes(midi_to_hz(m), 2.3 * beat, 0.34, bright=0.85), s, pan=0.28)

        # Gentle bossa percussion: soft kick on 0 / 1.5 / 2 / 3.5 + eighth-note shaker
        for off, v in [(0.0, 0.65), (1.5, 0.4), (2.0, 0.55), (3.5, 0.38)]:
            add_wrapped(buf, synth_soft_kick(v), int((bar_t + off * beat) * SR), pan=0.0)
        for eighth in range(8):
            accent = 0.58 if eighth % 2 == 0 else 0.32
            add_wrapped(
                buf,
                synth_brush_hit(0.055, accent, hi=True, rng=rng),
                int((bar_t + eighth * 0.5 * beat) * SR),
                pan=0.35,
            )

    # Layer lyrical Rhodes melody
    for bar, off, midi, dur in melody:
        t0 = (bar * 4 + off) * beat
        add_wrapped(buf, synth_rhodes(midi_to_hz(midi), dur * beat * 1.15, 0.58, bright=1.1), int(t0 * SR), pan=0.14)

    return apply_room_reverb(buf, wet=0.25)


def build_match_theme() -> np.ndarray:
    """Theme B: 'High Stakes Table' — 108 BPM, 16-bar playful-tense card-club swing groove."""
    rng = np.random.default_rng(202)
    bpm = 108.0
    beat = 60.0 / bpm
    swing = 0.62  # Authentic triplet-leaning jazz swing feel!
    total_samples = int(round(16 * 4 * beat * SR))
    buf = np.zeros((total_samples, 2), dtype=np.float32)

    # Punchy mischievous G-minor card-table progression (16 bars):
    # Gm9 | Gm9 | Cm9 | D7#9 | Gm9 | Ebmaj7 | Am7b5 | D7alt
    prog = [
        ([43, 46, 50, 48], [58, 62, 65, 69]),  # Gm9
        ([43, 45, 46, 49], [58, 62, 65, 69]),  # Gm9 walk-up
        ([48, 51, 55, 53], [60, 63, 67, 70]),  # Cm9
        ([50, 48, 46, 45], [60, 66, 69, 73]),  # D7#9
        ([43, 46, 50, 52], [58, 62, 65, 69]),  # Gm9
        ([51, 50, 48, 46], [58, 62, 63, 67]),  # Ebmaj7
        ([45, 48, 51, 49], [57, 60, 63, 67]),  # Am7b5
        ([50, 48, 45, 42], [60, 66, 68, 73]),  # D7alt turnaround
    ]

    # Playful mischievous tabletop hook (marimba + Rhodes unison accents)
    hook = [
        (0, 0.0, 74, 0.5), (0, 0.62, 77, 0.5), (0, 1.62, 74, 0.5), (0, 2.62, 70, 0.7),
        (1, 0.0, 67, 0.5), (1, 1.0, 70, 0.6), (1, 2.62, 72, 0.7),
        (2, 0.0, 75, 0.6), (2, 1.0, 74, 0.5), (2, 1.62, 72, 0.6), (2, 2.62, 70, 0.7),
        (3, 0.0, 69, 0.8), (3, 2.0, 73, 0.9),
        (4, 0.0, 74, 0.5), (4, 0.62, 77, 0.5), (4, 1.62, 79, 0.6), (4, 2.62, 77, 0.6),
        (5, 0.0, 75, 0.8), (5, 1.62, 74, 0.6), (5, 2.62, 70, 0.8),
        (6, 0.0, 72, 0.7), (6, 1.62, 70, 0.6), (6, 2.62, 69, 0.7),
        (7, 0.0, 66, 0.9), (7, 2.62, 69, 0.6),
        # Second 8 bars: syncopated staccato B-section tension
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

        # Driving 4-beat upright walking bass
        for bi, bass_m in enumerate(walk):
            add_wrapped(
                buf,
                synth_upright_bass(midi_to_hz(bass_m), 0.92 * beat, 0.95 if bi % 2 == 0 else 0.78),
                int((bar_t + bi * beat) * SR),
                pan=-0.08,
            )

        # Swing Rhodes & crisp nylon offbeat stabs (Charleston / jazz comping!)
        for off, dur_b, vel in [(0.0, 0.45, 0.55), (1.0 + swing, 0.42, 0.48), (3.0, 0.35, 0.42)]:
            for ci, m in enumerate(chord):
                s = int((bar_t + off * beat + ci * 0.008) * SR)
                add_wrapped(buf, synth_rhodes(midi_to_hz(m), dur_b * beat, vel, bright=1.05), s, pan=-0.28)
                add_wrapped(buf, synth_marimba_stab(midi_to_hz(m + 12), 0.22 * beat, vel * 0.45), s, pan=0.34)

        # Crisp jazz club swing drums: kick feather on 0/2, brushed snare on 1/3, swing ride (0, 1, 1+swing, 2, 3, 3+swing)
        add_wrapped(buf, synth_soft_kick(0.72), int(bar_t * SR), pan=0.0)
        add_wrapped(buf, synth_soft_kick(0.48), int((bar_t + 2.0 * beat) * SR), pan=0.0)
        add_wrapped(buf, synth_brush_hit(0.11, 0.72, hi=False, rng=rng), int((bar_t + 1.0 * beat) * SR), pan=-0.18)
        add_wrapped(buf, synth_brush_hit(0.11, 0.78, hi=False, rng=rng), int((bar_t + 3.0 * beat) * SR), pan=-0.18)

        for ride_off, v in [
            (0.0, 0.58),
            (1.0, 0.68),
            (1.0 + swing, 0.45),
            (2.0, 0.56),
            (3.0, 0.68),
            (3.0 + swing, 0.46),
        ]:
            add_wrapped(
                buf,
                synth_brush_hit(0.055, v, hi=True, rng=rng),
                int((bar_t + ride_off * beat) * SR),
                pan=0.32,
            )

    # Layer mischievous marimba + Rhodes swing hook
    for bar, off, midi, dur in hook:
        t0 = (bar * 4 + off) * beat
        s = int(t0 * SR)
        add_wrapped(buf, synth_marimba_stab(midi_to_hz(midi), dur * beat * 1.1, 0.68), s, pan=0.22)
        add_wrapped(buf, synth_rhodes(midi_to_hz(midi - 12), dur * beat * 0.9, 0.35, bright=1.15), s, pan=-0.18)

    return apply_room_reverb(buf, wet=0.2)


def build_club_ambience() -> np.ndarray:
    """Seamless 8-second subtle warm lounge room tone bed."""
    rng = np.random.default_rng(303)
    n = 8 * SR
    out = np.zeros((n, 2), dtype=np.float32)
    t = np.arange(n, dtype=np.float32) / SR
    for ch in range(2):
        white = rng.normal(0.0, 1.0, size=n).astype(np.float32)
        warm = bandpass(white, 110.0, 380.0) * (0.75 + 0.25 * np.sin(2.0 * np.pi * t / 8.0 + ch * 1.4))
        air = bandpass(white, 900.0, 2300.0) * 0.16
        out[:, ch] = (warm + air) * 0.22

    # Crossfade wrap last 0.6s into start for 100% clickless loop
    xf = int(0.6 * SR)
    fade = np.linspace(0.0, 1.0, xf, dtype=np.float32)[:, None]
    out[:xf] = out[:xf] * fade + out[-xf:] * (1.0 - fade)
    return out[:-xf]


def master_and_export_ogg(stereo: np.ndarray, out_path: Path, target_lufs: float = -15.0) -> None:
    """Writes normalized WAV and encodes mastered Opus .ogg via FFmpeg loudnorm."""
    peak = float(np.max(np.abs(stereo))) + 1e-6
    norm = np.clip((stereo / peak) * 0.88, -0.98, 0.98)
    pcm = np.round(norm * 32767.0).astype(np.int16)

    with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as tmp:
        wav_path = Path(tmp.name)

    try:
        with wave.open(str(wav_path), "wb") as wf:
            wf.setnchannels(2)
            wf.setsampwidth(2)
            wf.setframerate(SR)
            wf.writeframes(pcm.reshape(-1).tobytes())

        cmd_ogg = [
            "ffmpeg",
            "-y",
            "-hide_banner",
            "-loglevel",
            "error",
            "-i",
            str(wav_path),
            "-af",
            f"loudnorm=I={target_lufs}:TP=-1.5:LRA=8",
            "-c:a",
            "libopus",
            "-b:a",
            "96k",
            str(out_path),
        ]
        subprocess.run(cmd_ogg, check=True)

        # Safari / iOS WebKit AAC fallback alongside Ogg/Opus
        m4a_path = out_path.with_suffix(".m4a")
        cmd_m4a = [
            "ffmpeg",
            "-y",
            "-hide_banner",
            "-loglevel",
            "error",
            "-i",
            str(out_path),
            "-c:a",
            "aac",
            "-b:a",
            "128k",
            "-movflags",
            "+faststart",
            str(m4a_path),
        ]
        subprocess.run(cmd_m4a, check=True)
    finally:
        wav_path.unlink(missing_ok=True)


def main() -> None:
    AUDIO_OUT.mkdir(parents=True, exist_ok=True)
    print("Composing Lobby theme ('Sobremesa Lounge' 92 BPM)...")
    master_and_export_ogg(build_lobby_theme(), AUDIO_OUT / "bgm-lobby.ogg", target_lufs=-15.5)

    print("Composing Match theme ('High Stakes Table' 108 BPM)...")
    master_and_export_ogg(build_match_theme(), AUDIO_OUT / "bgm-match.ogg", target_lufs=-14.5)

    print("Synthesizing seamless club room ambience...")
    master_and_export_ogg(build_club_ambience(), AUDIO_OUT / "ambience-club.ogg", target_lufs=-28.0)

    for f in sorted(AUDIO_OUT.glob("*.ogg")):
        print(f"  {f.name}: {f.stat().st_size // 1024} KB")


if __name__ == "__main__":
    main()

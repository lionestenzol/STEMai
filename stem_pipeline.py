"""
stem_pipeline.py
================
Full Stem → JSON + MIDI + Strudel Export Pipeline

Canonical timing model: beat_dur = 60.0 / bpm, step_dur = beat_dur / steps_per_beat
This matches the JavaScript implementation in shared/timing.js (canonicalTiming function).

Features:
  - Batch process multiple stems at once
  - Extracts BPM, key, onsets, spectral data, pattern grid
  - Exports MIDI files per stem
  - Outputs Strudel-ready pattern strings
  - Saves combined session JSON for AI chat context

Install:
    pip install librosa soundfile numpy scipy mido

Usage:
    # Single file
    python stem_pipeline.py kick.wav

    # Batch mode (multiple stems → one session)
    python stem_pipeline.py kick.wav snare.wav hihat.wav 808.wav --session my_beat

    # Custom options
    python stem_pipeline.py stem.wav --subdivisions 32 --bpm 140 --midi --strudel
"""

import json
import argparse
import os
import sys
import numpy as np
from pathlib import Path

try:
    import librosa
except ImportError:
    print("ERROR: pip install librosa soundfile")
    sys.exit(1)

try:
    import mido
    from mido import MidiFile, MidiTrack, Message
    MIDI_AVAILABLE = True
except ImportError:
    MIDI_AVAILABLE = False
    print("WARNING: mido not installed. MIDI export disabled. Run: pip install mido")


# ─── UTILS ────────────────────────────────────────────────────────────────────

NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']

MAJOR_PROFILE = np.array([6.35, 2.23, 3.48, 2.33, 4.38, 4.09,
                           2.52, 5.19, 2.39, 3.66, 2.29, 2.88])
MINOR_PROFILE = np.array([6.33, 2.68, 3.52, 5.38, 2.60, 3.53,
                           2.54, 4.75, 3.98, 2.69, 3.34, 3.17])

# MIDI drum map (General MIDI)
DRUM_MAP = {
    "kick":    36,
    "bass":    36,
    "snare":   38,
    "hihat":   42,
    "hat":     42,
    "cymbal":  49,
    "crash":   49,
    "ride":    51,
    "tom":     45,
    "clap":    39,
    "perc":    60,
    "808":     36,
    "default": 60,
}


def freq_to_note(freq_hz):
    if freq_hz <= 0:
        return "N/A"
    semitones = 12 * np.log2(freq_hz / 440.0)
    return NOTE_NAMES[int(round(semitones)) % 12]


def detect_key(y, sr):
    chroma = librosa.feature.chroma_cqt(y=y, sr=sr).mean(axis=1)
    best_score, best_key = -np.inf, "C major"
    for i in range(12):
        rotated = np.roll(chroma, -i)
        for profile, mode in [(MAJOR_PROFILE, "major"), (MINOR_PROFILE, "minor")]:
            score = np.corrcoef(rotated, profile)[0, 1]
            if score > best_score:
                best_score = score
                best_key = f"{NOTE_NAMES[i]} {mode}"
    return best_key


def build_pattern_grid(onset_times, beat_times, bpm, subdivisions=16,
                       onset_velocities=None, instrument="other",
                       force_first_beat=None):
    if len(beat_times) < 2:
        return [], 0.0, 0.0
    # Canonical timing model: derive from BPM, never from median
    beat_dur = 60.0 / bpm
    steps_per_beat = subdivisions // 4
    step_dur = beat_dur / steps_per_beat
    first_beat_offset = force_first_beat if force_first_beat is not None else (beat_times[0] if len(beat_times) > 0 else 0.0)
    total = beat_times[-1] + beat_dur
    num_steps = int(round((total - first_beat_offset) / step_dur))
    grid = [[] for _ in range(num_steps)]
    for i, t in enumerate(onset_times):
        idx = int(round((t - first_beat_offset) / step_dur))
        if idx < 0:
            idx = 0
        if idx < num_steps:
            vel = onset_velocities[i] if onset_velocities and i < len(onset_velocities) else 0.8
            grid[idx].append({
                "time_sec": round(t, 4),
                "velocity": round(float(vel), 4),
                "instrument": instrument,
                "confidence": round(float(vel), 4)
            })
    return grid, step_dur, first_beat_offset


def grid_to_strudel(grid, name="s", subdivisions=16, steps_per_bar=16):
    """Convert event-list grid to Strudel mini-notation strings per bar."""
    bars = []
    for i in range(0, len(grid), steps_per_bar):
        bar = grid[i:i+steps_per_bar]
        # Pad short bars with empty lists
        bar += [[] for _ in range(steps_per_bar - len(bar))]
        hits = ' '.join('x' if h else '~' for h in bar)
        bars.append(f'"{hits}"')

    pattern = ', '.join(bars)
    return f'stack(\n  s("{name}").struct(slowcat({pattern}))\n)'


def grid_to_mini(grid, steps_per_bar=16):
    """Convert event-list grid to raw mini-notation string."""
    out = []
    for i in range(0, len(grid), steps_per_bar):
        bar = grid[i:i+steps_per_bar]
        bar += [[] for _ in range(steps_per_bar - len(bar))]
        out.append(''.join('x' if h else '~' for h in bar))
    return ' | '.join(out)


def get_drum_note(filename):
    name = Path(filename).stem.lower()
    for keyword, note in DRUM_MAP.items():
        if keyword in name:
            return note
    return DRUM_MAP["default"]


def get_instrument_from_name(name):
    """Derive instrument label from stem filename."""
    name_lower = name.lower()
    for kw in ["kick", "bass", "808"]:
        if kw in name_lower:
            return "kick"
    for kw in ["snare", "clap"]:
        if kw in name_lower:
            return "snare"
    for kw in ["hihat", "hat", "cymbal", "crash", "ride"]:
        if kw in name_lower:
            return "hihat"
    return "other"


# ─── MIDI EXPORT ──────────────────────────────────────────────────────────────

def export_midi(onset_times, bpm, output_path, stem_name="stem", velocity_map=None):
    if not MIDI_AVAILABLE:
        print("  Skipping MIDI (mido not installed)")
        return None

    mid = MidiFile(type=0, ticks_per_beat=480)
    track = MidiTrack()
    mid.tracks.append(track)

    note = get_drum_note(stem_name)
    tempo = mido.bpm2tempo(bpm)
    track.append(mido.MetaMessage('set_tempo', tempo=tempo, time=0))
    track.append(mido.MetaMessage('track_name', name=stem_name, time=0))

    ticks_per_sec = (480 * bpm) / 60.0

    prev_tick = 0
    for i, t in enumerate(onset_times):
        tick = int(round(t * ticks_per_sec))
        velocity = int(min(127, max(40, (velocity_map[i] * 100) if velocity_map else 100)))
        delta = max(0, tick - prev_tick)

        track.append(Message('note_on',  channel=9, note=note, velocity=velocity, time=delta))
        track.append(Message('note_off', channel=9, note=note, velocity=0, time=24))
        prev_tick = tick + 24

    mid.save(output_path)
    return output_path


def export_midi_from_grid(grid_hits, bpm, step_dur, first_beat, output_path,
                          stem_name="stem"):
    """Export MIDI with notes placed at exact grid step positions."""
    if not MIDI_AVAILABLE:
        print("  Skipping MIDI (mido not installed)")
        return None

    mid = MidiFile(type=0, ticks_per_beat=480)
    track = MidiTrack()
    mid.tracks.append(track)

    note = get_drum_note(stem_name)
    tempo = mido.bpm2tempo(bpm)
    track.append(mido.MetaMessage('set_tempo', tempo=tempo, time=0))
    track.append(mido.MetaMessage('track_name', name=stem_name, time=0))

    ticks_per_sec = (480 * bpm) / 60.0

    prev_tick = 0
    for step_idx, step_events in enumerate(grid_hits):
        if not step_events:
            continue
        step_time_sec = first_beat + step_idx * step_dur
        tick = int(round(step_time_sec * ticks_per_sec))
        max_vel = max(e.get("velocity", 0.8) for e in step_events)
        velocity = int(min(127, max(40, max_vel * 127)))
        delta = max(0, tick - prev_tick)

        track.append(Message('note_on', channel=9, note=note, velocity=velocity, time=delta))
        track.append(Message('note_off', channel=9, note=note, velocity=0, time=24))
        prev_tick = tick + 24

    mid.save(output_path)
    return output_path


# ─── CORE ANALYSIS ────────────────────────────────────────────────────────────

def analyze_stem(filepath, subdivisions=16, force_bpm=None, hop_length=512,
                 force_first_beat=None):
    name = Path(filepath).stem
    print(f"\n  Analyzing: {name}")

    y, sr = librosa.load(filepath, sr=None, mono=True)
    duration = librosa.get_duration(y=y, sr=sr)

    # Tempo
    if force_bpm:
        bpm = force_bpm
        _, beat_frames = librosa.beat.beat_track(y=y, sr=sr, hop_length=hop_length, bpm=force_bpm)
    else:
        tempo, beat_frames = librosa.beat.beat_track(y=y, sr=sr, hop_length=hop_length)
        bpm = float(tempo)

    beat_times = librosa.frames_to_time(beat_frames, sr=sr, hop_length=hop_length).tolist()
    bar_times = beat_times[::4]

    # Onsets
    onset_frames = librosa.onset.onset_detect(
        y=y, sr=sr, hop_length=hop_length, backtrack=True, units='frames'
    )
    onset_times = librosa.frames_to_time(onset_frames, sr=sr, hop_length=hop_length).tolist()
    onset_strengths_all = librosa.onset.onset_strength(y=y, sr=sr, hop_length=hop_length)
    onset_velocities = [
        float(np.clip(onset_strengths_all[f] / onset_strengths_all.max(), 0, 1))
        for f in onset_frames if f < len(onset_strengths_all)
    ]

    # Spectral
    rms = librosa.feature.rms(y=y, hop_length=hop_length)[0]
    centroid = librosa.feature.spectral_centroid(y=y, sr=sr, hop_length=hop_length)[0]
    fft = np.abs(np.fft.rfft(y))
    freqs = np.fft.rfftfreq(len(y), 1 / sr)
    dom_freq = float(np.round(freqs[np.argmax(fft)], 2))

    # Key
    key = detect_key(y, sr)

    # Pattern grid (canonical timing + multi-event)
    instrument = get_instrument_from_name(name)
    beat_dur = 60.0 / bpm
    steps_per_beat = subdivisions // 4
    grid, step_dur, first_beat_offset = build_pattern_grid(
        onset_times, beat_times, bpm, subdivisions,
        onset_velocities=onset_velocities, instrument=instrument,
        force_first_beat=force_first_beat
    )
    strudel_pattern = grid_to_strudel(grid, name=name, subdivisions=subdivisions)
    mini_notation = grid_to_mini(grid, steps_per_bar=subdivisions)

    # RMS downsample
    step = max(1, len(rms) // 64)
    rms_down = [round(float(v), 4) for v in rms[::step]]

    return {
        "stem_name": name,
        "filepath": str(filepath),
        "meta": {
            "duration_sec": round(duration, 3),
            "sample_rate": sr,
            "bpm": bpm,
            "key": key,
            "time_signature": "4/4",
            "total_bars": len(bar_times),
            "onset_count": len(onset_times),
        },
        "grid": {
            "beats": [round(t, 4) for t in beat_times],
            "bars": [round(t, 4) for t in bar_times],
            "beat_duration_sec": round(beat_dur, 6),
            "step_duration_sec": round(step_dur, 6),
            "first_beat_sec": round(first_beat_offset, 4),
            "subdivisions": subdivisions,
        },
        "onsets": [
            {
                "time_sec": round(t, 4),
                "velocity_norm": round(v, 4),
                "midi_velocity": int(round(v * 127))
            }
            for t, v in zip(onset_times, onset_velocities)
        ],
        "spectral": {
            "rms_envelope": rms_down,
            "rms_mean": round(float(np.mean(rms)), 4),
            "centroid_mean_hz": round(float(np.mean(centroid)), 2),
            "dominant_freq_hz": dom_freq,
            "dominant_note": freq_to_note(dom_freq),
        },
        "pattern": {
            f"{subdivisions}th_steps": len(grid),
            "hits": grid,
            "density": round(sum(1 for s in grid if s) / len(grid), 4) if grid else 0,
            "mini_notation": mini_notation,
            "strudel": strudel_pattern,
        },
        "_onset_velocities_for_midi": onset_velocities,
    }


# ─── BATCH PROCESSING ─────────────────────────────────────────────────────────

def process_batch(filepaths, subdivisions=16, force_bpm=None,
                  export_midi_flag=True, session_name="session", out_dir=".",
                  reference_stem=None, midi_raw=False):

    out_dir = Path(out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)

    session = {
        "session": session_name,
        "stem_count": len(filepaths),
        "subdivisions": subdivisions,
        "stems": [],
        "strudel_combined": "",
        "ai_context": ""
    }

    strudel_parts = []

    # Reference stem: analyze first to lock BPM + first_beat for all stems
    ref_bpm = force_bpm
    ref_first_beat = None

    if reference_stem:
        ref_path = None
        for fp in filepaths:
            if Path(fp).name == reference_stem or Path(fp).stem == Path(reference_stem).stem:
                ref_path = Path(fp)
                break
        if ref_path is None:
            print(f"  WARNING: --reference-stem '{reference_stem}' not found in inputs. "
                  f"Available: {[Path(fp).name for fp in filepaths]}")
        elif not ref_path.exists():
            print(f"  WARNING: reference stem file not found: {ref_path}")
        else:
            print(f"\n  === Reference stem: {ref_path.name} ===")
            ref_data = analyze_stem(ref_path, subdivisions=subdivisions, force_bpm=force_bpm)
            ref_bpm = ref_data["meta"]["bpm"]
            ref_first_beat = ref_data["grid"]["first_beat_sec"]
            print(f"  Reference BPM: {ref_bpm:.2f}, first_beat: {ref_first_beat:.4f}s")

    for fp in filepaths:
        fp = Path(fp)
        if not fp.exists():
            print(f"  SKIP: {fp} not found")
            continue

        data = analyze_stem(fp, subdivisions=subdivisions,
                            force_bpm=ref_bpm if ref_bpm else force_bpm,
                            force_first_beat=ref_first_beat)
        velocities = data.pop("_onset_velocities_for_midi", [])

        # MIDI export
        if export_midi_flag:
            midi_path = out_dir / f"{data['stem_name']}.mid"
            if midi_raw:
                result = export_midi(
                    onset_times=[o["time_sec"] for o in data["onsets"]],
                    bpm=data["meta"]["bpm"],
                    output_path=str(midi_path),
                    stem_name=data["stem_name"],
                    velocity_map=velocities
                )
            else:
                result = export_midi_from_grid(
                    grid_hits=data["pattern"]["hits"],
                    bpm=data["meta"]["bpm"],
                    step_dur=data["grid"]["step_duration_sec"],
                    first_beat=data["grid"]["first_beat_sec"],
                    output_path=str(midi_path),
                    stem_name=data["stem_name"]
                )
            if result:
                data["midi_export"] = str(midi_path)
                print(f"  MIDI -> {midi_path.name}" +
                      (" (raw)" if midi_raw else " (grid-quantized)"))

        # Individual JSON
        stem_json_path = out_dir / f"{data['stem_name']}.json"
        with open(stem_json_path, "w") as f:
            json.dump(data, f, indent=2)
        print(f"  JSON -> {stem_json_path.name}")

        strudel_parts.append(data["pattern"]["strudel"])
        session["stems"].append(data)

    # Combined Strudel stack
    combined = "// === COMBINED SESSION STACK ===\n"
    combined += "stack(\n"
    for part in strudel_parts:
        combined += f"  // --- stem ---\n  {part},\n"
    combined = combined.rstrip(",\n") + "\n)"
    session["strudel_combined"] = combined

    # Canonical timing model for session (from reference stem or first stem)
    if session["stems"]:
        timing_source = None
        if reference_stem:
            ref_stem_name = Path(reference_stem).stem
            timing_source = next(
                (s for s in session["stems"] if s["stem_name"] == ref_stem_name),
                None
            )
        if timing_source is None:
            timing_source = session["stems"][0]

        session["timing"] = {
            "bpm": timing_source["meta"]["bpm"],
            "beat_duration_sec": timing_source["grid"]["beat_duration_sec"],
            "step_duration_sec": timing_source["grid"]["step_duration_sec"],
            "steps_per_beat": subdivisions // 4,
            "first_beat_sec": timing_source["grid"]["first_beat_sec"],
        }

    # AI context summary
    ai_ctx = f"Session '{session_name}' contains {len(session['stems'])} stems:\n"
    for s in session["stems"]:
        ai_ctx += (
            f"  - {s['stem_name']}: {s['meta']['bpm']:.2f} BPM, key={s['meta']['key']}, "
            f"onsets={s['meta']['onset_count']}, density={s['pattern']['density']:.0%}, "
            f"dominant={s['spectral']['dominant_note']}\n"
        )
    ai_ctx += "\nPattern grids use event lists per step at 16th-note resolution.\n"
    ai_ctx += "Each step contains a list of {time_sec, velocity, instrument, confidence} events.\n"
    ai_ctx += "Strudel mini-notation uses 'x' for hits and '~' for rests.\n"
    session["ai_context"] = ai_ctx

    # Session JSON
    session_path = out_dir / f"{session_name}_session.json"
    with open(session_path, "w") as f:
        json.dump(session, f, indent=2)

    # Strudel .js export
    strudel_path = out_dir / f"{session_name}_strudel.js"
    with open(strudel_path, "w") as f:
        f.write("// Generated by stem_pipeline.py\n")
        f.write("// Paste into strudel.cc REPL\n\n")
        f.write(combined)

    print(f"\nSession complete!")
    print(f"   Session JSON: {session_path}")
    print(f"   Strudel JS:   {strudel_path}")
    print(f"\n--- AI CONTEXT ---\n{ai_ctx}")

    return session


# ─── CLI ──────────────────────────────────────────────────────────────────────

def main():
    parser = argparse.ArgumentParser(description="Stem → JSON + MIDI + Strudel Pipeline")
    parser.add_argument("inputs", nargs="+", help="Audio files (.wav .mp3 .flac .aif)")
    parser.add_argument("--subdivisions", type=int, default=16,
                        help="Grid resolution, default 16 (16th notes)")
    parser.add_argument("--bpm", type=float, default=None,
                        help="Force a specific BPM instead of detecting")
    parser.add_argument("--session", type=str, default="session",
                        help="Session name for batch output files")
    parser.add_argument("--out", type=str, default="./output",
                        help="Output directory (default: ./output)")
    parser.add_argument("--no-midi", action="store_true",
                        help="Skip MIDI export")
    parser.add_argument("--reference-stem", type=str, default=None,
                        help="Stem file to use as BPM/timing reference for all other stems")
    parser.add_argument("--midi-raw", action="store_true",
                        help="Export MIDI from raw onsets instead of quantized grid (default: grid)")
    args = parser.parse_args()

    print(f"=== Stem Pipeline ===")
    print(f"Files: {len(args.inputs)} | Subdivisions: {args.subdivisions} | Session: {args.session}")

    process_batch(
        filepaths=args.inputs,
        subdivisions=args.subdivisions,
        force_bpm=args.bpm,
        export_midi_flag=not args.no_midi,
        session_name=args.session,
        out_dir=args.out,
        reference_stem=args.reference_stem,
        midi_raw=args.midi_raw
    )


if __name__ == "__main__":
    main()

# Architecture

## Data Flow

```
Audio Files (.wav/.mp3/.flac)
       |
       v
  stem_pipeline.py (librosa)
       |
       +---> Per-stem JSON  (onset times, grid, spectral, pattern)
       +---> Session JSON   (all stems + shared timing)
       +---> MIDI files     (grid-quantized or raw onsets)
       +---> Strudel .js    (combined pattern notation)
       |
       v
  Browser Tools
       |
       +---> beat_grid.html   (load session JSON, visualize/edit grids)
       +---> stem_player.html (load audio, mix stems)
       +---> StemAI.jsx       (AI chat with session context)
```

## Canonical Timing Model

All timing derives from BPM using this model, shared between Python and JavaScript:

```
beat_duration = 60.0 / bpm
steps_per_beat = subdivisions / 4     (default: 16/4 = 4)
step_duration = beat_duration / steps_per_beat
first_beat = time of first detected beat (seconds)
```

**Python** (`stem_pipeline.py:105-107`):
```python
beat_dur = 60.0 / bpm
steps_per_beat = subdivisions // 4
step_dur = beat_dur / steps_per_beat
```

**JavaScript** (`shared/timing.js:canonicalTiming`):
```javascript
const beatDur = 60.0 / bpm;
const stepDur = beatDur / stepsPerBeat;
```

Grid step positions are computed as:
```
step_time = first_beat + step_index * step_duration
```

## Grid Data Model

Each grid step holds a list of events (not a binary on/off). This preserves multi-hits -- flams, ghost notes, and simultaneous instruments on the same 16th note.

```
grid[step_index] = [
    { time_sec, velocity, instrument, confidence },
    { time_sec, velocity, instrument, confidence },
    ...
]
```

- **Empty step**: `[]`
- **Single hit**: `[{...}]`
- **Multi-hit** (flam, layered): `[{...}, {...}]`

### Instrument Classification

Stems are classified by filename keywords:

| Keywords | Instrument |
|----------|------------|
| kick, bass, 808 | `kick` |
| snare, clap | `snare` |
| hihat, hat, cymbal, crash, ride | `hihat` |
| (anything else) | `other` |

Source: `stem_pipeline.py:get_instrument_from_name()`

### MIDI Drum Mapping

| Keyword | MIDI Note | GM Standard |
|---------|-----------|-------------|
| kick | 36 | Bass Drum 1 |
| snare | 38 | Acoustic Snare |
| hihat, hat | 42 | Closed Hi-Hat |
| clap | 39 | Hand Clap |
| cymbal, crash | 49 | Crash Cymbal 1 |
| ride | 51 | Ride Cymbal 1 |
| tom | 45 | Low Tom |
| perc | 56 | Cowbell |
| 808 | 36 | Bass Drum 1 |
| (default) | 60 | High Bongo |

Source: `stem_pipeline.py:DRUM_MAP` and `get_drum_note()`

## Session JSON Schema

The session JSON bundles all stems with shared timing. It is the primary exchange format between the pipeline and browser tools.

```json
{
  "session": "my_beat",
  "stem_count": 4,
  "subdivisions": 16,

  "timing": {
    "bpm": 105.47,
    "beat_duration_sec": 0.5691,
    "step_duration_sec": 0.1423,
    "steps_per_beat": 4,
    "first_beat_sec": 0.1974
  },

  "stems": [ ... ],

  "strudel_combined": "stack(\n  s(\"drums\").struct(...),\n  ...\n)",
  "ai_context": "Session 'my_beat' contains 4 stems:\n  - drums: 105.47 BPM, ..."
}
```

### `timing` (session-level)

Canonical timing from the reference stem (or first stem if no reference). All stems in the session share these values when `--reference-stem` is used.

### `stems[]` (per-stem)

Each stem contains:

```json
{
  "stem_name": "drums",
  "filepath": "/path/to/drums.wav",

  "meta": {
    "duration_sec": 196.654,
    "sample_rate": 44100,
    "bpm": 105.47,
    "key": "Eb minor",
    "time_signature": "4/4",
    "total_bars": 83,
    "onset_count": 1247
  },

  "grid": {
    "beats": [0.1974, 0.7665, ...],
    "bars": [0.1974, 2.4737, ...],
    "beat_duration_sec": 0.5691,
    "step_duration_sec": 0.1423,
    "first_beat_sec": 0.1974,
    "subdivisions": 16
  },

  "onsets": [
    { "time_sec": 0.2089, "velocity_norm": 0.73, "midi_velocity": 93 },
    ...
  ],

  "spectral": {
    "rms_envelope": [0.0012, 0.0034, ...],
    "rms_mean": 0.0891,
    "centroid_mean_hz": 3241.56,
    "dominant_freq_hz": 86.13,
    "dominant_note": "F"
  },

  "pattern": {
    "16th_steps": 1384,
    "hits": [
      [],
      [{"time_sec": 0.2089, "velocity": 0.73, "instrument": "kick", "confidence": 0.73}],
      [],
      [{"time_sec": 0.6312, "velocity": 0.45, "instrument": "kick", "confidence": 0.45},
       {"time_sec": 0.6298, "velocity": 0.51, "instrument": "kick", "confidence": 0.51}],
      ...
    ],
    "density": 0.1847,
    "mini_notation": "~x~~x... | ...",
    "strudel": "stack(\n  s(\"drums\").struct(slowcat(...))\n)"
  }
}
```

## Shared JavaScript Modules

### `shared/constants.js`

Single source of truth for instrument definitions and UI theming:

| Export | Value |
|--------|-------|
| `INSTRUMENTS` | `['hihat', 'snare', 'kick']` |
| `INST_COLORS` | kick: `#ff6644`, snare: `#ffaa00`, hihat: `#44aaff` |
| `INST_LABELS` | kick: `KK`, snare: `SN`, hihat: `HH` |
| `FREQ_BANDS` | kick: 0-250Hz, snare: 250-4kHz, hihat: 4kHz+ |
| `THEME` | Dark theme palette (bg, surface, border, accent, etc.) |

### `shared/timing.js`

DSP and timing utilities shared between beat_grid.html and stem_player.html. See [API Reference](API_REFERENCE.md#sharedtimingjs) for full function docs.

## Reference Stem System

When `--reference-stem` is specified, the pipeline:

1. Analyzes the reference stem first (e.g., drums)
2. Extracts its detected BPM and first_beat_sec
3. Forces those values on all other stems via `force_bpm` and `force_first_beat`
4. Uses the reference stem's timing for the session-level `timing` block

This ensures all stems share identical grid alignment, solving the cross-stem drift problem where different stems detect different BPMs or first beats.

## MIDI Export Modes

| Mode | Flag | Behavior |
|------|------|----------|
| Grid-quantized (default) | (none) | Notes placed at exact `first_beat + step * step_dur` positions |
| Raw onsets | `--midi-raw` | Notes placed at original onset detection times |

Grid-quantized MIDI matches exactly what the beat grid visualizes. Raw mode preserves the original onset timing for use cases where micro-timing is important.

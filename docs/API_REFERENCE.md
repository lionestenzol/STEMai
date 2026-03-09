# API Reference

## stem_pipeline.py

### `detect_key(y, sr)`

Detect musical key using chroma feature correlation.

| Param | Type | Description |
|-------|------|-------------|
| `y` | np.ndarray | Audio time series |
| `sr` | int | Sample rate |

**Returns:** `str` -- key name (e.g., `"Eb minor"`, `"C major"`)

Uses Krumhansl-Kessler key profiles correlated against chroma features.

---

### `freq_to_note(freq_hz)`

Convert frequency in Hz to nearest note name.

| Param | Type | Description |
|-------|------|-------------|
| `freq_hz` | float | Frequency in Hz |

**Returns:** `str` -- note name (e.g., `"A#"`, `"C"`)

---

### `build_pattern_grid(onset_times, beat_times, bpm, subdivisions=16, onset_velocities=None, instrument="other", force_first_beat=None)`

Quantize onset times to a grid of 16th-note steps.

| Param | Type | Default | Description |
|-------|------|---------|-------------|
| `onset_times` | list[float] | required | Onset timestamps in seconds |
| `beat_times` | list[float] | required | Beat timestamps in seconds |
| `bpm` | float | required | Tempo |
| `subdivisions` | int | 16 | Grid resolution |
| `onset_velocities` | list[float] | None | Per-onset velocity values (0-1) |
| `instrument` | str | "other" | Instrument label for events |
| `force_first_beat` | float | None | Override first beat time (for reference stem alignment) |

**Returns:** `tuple(grid, step_dur, first_beat_offset)`
- `grid`: `list[list[dict]]` -- event lists per step
- `step_dur`: `float` -- duration of one step in seconds
- `first_beat_offset`: `float` -- time of first beat in seconds

Each event dict: `{time_sec, velocity, instrument, confidence}`

---

### `grid_to_strudel(grid, name="s", subdivisions=16, steps_per_bar=16)`

Convert event-list grid to Strudel `stack(s(...).struct(slowcat(...)))` notation.

| Param | Type | Default | Description |
|-------|------|---------|-------------|
| `grid` | list[list] | required | Grid from `build_pattern_grid` |
| `name` | str | "s" | Sample name |
| `subdivisions` | int | 16 | Grid resolution |
| `steps_per_bar` | int | 16 | Steps per bar |

**Returns:** `str` -- Strudel pattern code

---

### `grid_to_mini(grid, steps_per_bar=16)`

Convert grid to mini-notation: `x` for hits, `~` for rests, bars separated by `|`.

| Param | Type | Default | Description |
|-------|------|---------|-------------|
| `grid` | list[list] | required | Grid from `build_pattern_grid` |
| `steps_per_bar` | int | 16 | Steps per bar |

**Returns:** `str` -- e.g., `"x~~x x~~~ | x~~x x~~~"`

Note: Multi-hits are collapsed to `x` -- velocity/instrument info is lost.

---

### `get_drum_note(filename)`

Map a stem filename to a General MIDI drum note number.

| Param | Type | Description |
|-------|------|-------------|
| `filename` | str | Stem filename or path |

**Returns:** `int` -- MIDI note number (36-60)

See [Architecture > MIDI Drum Mapping](ARCHITECTURE.md#midi-drum-mapping) for the full table.

---

### `get_instrument_from_name(name)`

Classify a stem as kick, snare, hihat, or other based on filename keywords.

| Param | Type | Description |
|-------|------|-------------|
| `name` | str | Stem name (without extension) |

**Returns:** `str` -- one of `"kick"`, `"snare"`, `"hihat"`, `"other"`

---

### `export_midi(onset_times, bpm, output_path, stem_name="stem", velocity_map=None)`

Export MIDI file with notes at raw onset positions.

| Param | Type | Default | Description |
|-------|------|---------|-------------|
| `onset_times` | list[float] | required | Onset timestamps in seconds |
| `bpm` | float | required | Tempo for MIDI tempo meta-message |
| `output_path` | str | required | Path for .mid file |
| `stem_name` | str | "stem" | Track name and drum note lookup |
| `velocity_map` | list[float] | None | Per-onset velocity (0-1) |

**Returns:** `str` (output path) on success, `None` if mido not installed

Notes are placed at exact onset times. Use `export_midi_from_grid` for grid-quantized output.

---

### `export_midi_from_grid(grid_hits, bpm, step_dur, first_beat, output_path, stem_name="stem")`

Export MIDI file with notes at exact grid step positions.

| Param | Type | Default | Description |
|-------|------|---------|-------------|
| `grid_hits` | list[list[dict]] | required | Grid from `pattern["hits"]` |
| `bpm` | float | required | Tempo |
| `step_dur` | float | required | Step duration in seconds |
| `first_beat` | float | required | First beat time in seconds |
| `output_path` | str | required | Path for .mid file |
| `stem_name` | str | "stem" | Track name and drum note lookup |

**Returns:** `str` (output path) on success, `None` if mido not installed

Velocity is taken as the max across all events at each step, clamped to MIDI range 40-127.

---

### `analyze_stem(filepath, subdivisions=16, force_bpm=None, hop_length=512, force_first_beat=None)`

Full analysis of a single audio stem.

| Param | Type | Default | Description |
|-------|------|---------|-------------|
| `filepath` | str | required | Path to audio file |
| `subdivisions` | int | 16 | Grid resolution |
| `force_bpm` | float | None | Force BPM (skip detection) |
| `hop_length` | int | 512 | librosa hop length |
| `force_first_beat` | float | None | Override first beat time |

**Returns:** `dict` with keys:

| Key | Type | Description |
|-----|------|-------------|
| `stem_name` | str | Filename without extension |
| `filepath` | str | Full path |
| `meta` | dict | `{duration_sec, sample_rate, bpm, key, time_signature, total_bars, onset_count}` |
| `grid` | dict | `{beats, bars, beat_duration_sec, step_duration_sec, first_beat_sec, subdivisions}` |
| `onsets` | list[dict] | `[{time_sec, velocity_norm, midi_velocity}]` |
| `spectral` | dict | `{rms_envelope, rms_mean, centroid_mean_hz, dominant_freq_hz, dominant_note}` |
| `pattern` | dict | `{16th_steps, hits, density, mini_notation, strudel}` |

---

### `process_batch(filepaths, subdivisions=16, force_bpm=None, export_midi_flag=True, session_name="session", out_dir=".", reference_stem=None, midi_raw=False)`

Batch-analyze multiple stems and produce a session JSON.

| Param | Type | Default | Description |
|-------|------|---------|-------------|
| `filepaths` | list[str] | required | Audio file paths |
| `subdivisions` | int | 16 | Grid resolution |
| `force_bpm` | float | None | Force BPM for all stems |
| `export_midi_flag` | bool | True | Export MIDI files |
| `session_name` | str | "session" | Session name |
| `out_dir` | str | "." | Output directory |
| `reference_stem` | str | None | Filename to use as timing reference |
| `midi_raw` | bool | False | Use raw onsets for MIDI (else grid-quantized) |

**Returns:** `dict` -- session object (also written to `{session_name}_session.json`)

**Output files:**
- `{session_name}_session.json` -- combined session
- `{stem_name}.json` -- per-stem analysis
- `{stem_name}.mid` -- MIDI (unless `--no-midi`)
- `{session_name}_strudel.js` -- Strudel pattern

---

## shared/timing.js

### `fft(real, imag)`

Radix-2 Cooley-Tukey FFT (in-place).

| Param | Type | Description |
|-------|------|-------------|
| `real` | Float32Array | Real component (modified in-place) |
| `imag` | Float32Array | Imaginary component (modified in-place) |

Array length must be a power of 2.

---

### `detectOnsets(buf, thresh = 1.4)`

Multi-band spectral flux onset detection.

| Param | Type | Default | Description |
|-------|------|---------|-------------|
| `buf` | AudioBuffer | required | Web Audio decoded buffer |
| `thresh` | float | 1.4 | Sensitivity (lower = more onsets) |

**Returns:**
```javascript
{
  times: number[],           // onset times in seconds
  strengths: number[],       // 0-1 normalized strength
  instruments: object[],     // [{kick: bool, snare: bool, hihat: bool}]
  totalFlux: Float32Array,   // raw spectral flux
  sr: number,                // sample rate
  hop: 512                   // hop size
}
```

Processing: 2048-point FFT, 512-sample hop, multi-band flux (kick 0-250Hz, snare 250-4kHz, hihat 4kHz+), adaptive threshold, parabolic interpolation, 60ms minimum inter-onset interval.

---

### `detectBPMFromFlux(onsetData)`

Estimate tempo from spectral flux peaks.

| Param | Type | Description |
|-------|------|-------------|
| `onsetData` | object | Return value from `detectOnsets` |

**Returns:** `number | null` -- estimated BPM (integer) or null if undetectable

Finds local peaks above 80th percentile, converts inter-onset intervals to BPM, clusters within +/-2 BPM, applies halftime correction if result > 120.

---

### `canonicalTiming(bpm, stepsPerBeat = 4)`

Compute canonical beat and step durations.

| Param | Type | Default | Description |
|-------|------|---------|-------------|
| `bpm` | number | required | Tempo |
| `stepsPerBeat` | number | 4 | Steps per beat |

**Returns:** `{beatDur: number, stepDur: number}`

---

### `formatTime(sec)`

Format seconds as `M:SS`.

| Param | Type | Description |
|-------|------|-------------|
| `sec` | number | Time in seconds |

**Returns:** `string` -- e.g., `"3:24"`

---

### `detectBPMQuick(buf, thresh = 1.4)`

Convenience wrapper: runs `detectOnsets` then `detectBPMFromFlux`.

| Param | Type | Default | Description |
|-------|------|---------|-------------|
| `buf` | AudioBuffer | required | Web Audio decoded buffer |
| `thresh` | float | 1.4 | Onset sensitivity |

**Returns:** `number | null` -- BPM or null

---

## shared/constants.js

| Export | Type | Value |
|--------|------|-------|
| `INSTRUMENTS` | string[] | `['hihat', 'snare', 'kick']` |
| `INST_COLORS` | object | `{kick: '#ff6644', snare: '#ffaa00', hihat: '#44aaff'}` |
| `INST_LABELS` | object | `{kick: 'KK', snare: 'SN', hihat: 'HH'}` |
| `FREQ_BANDS` | object | `{kick: {lo:0, hi:250}, snare: {lo:250, hi:4000}, hihat: {lo:4000, hi:Infinity}}` |
| `THEME` | object | Dark theme colors (bg, surface, border, text, accent, etc.) |

---

## Diagnostic Tools

### diagnostic_drift.py

```bash
python diagnostic_drift.py <session_json>
```

Compares each onset's actual `time_sec` against its expected grid position (`first_beat + step_index * step_dur`). Reports per-stem drift statistics: mean, max, min, and count of outliers beyond 25ms and 50ms.

### inspect_session.py

```bash
python inspect_session.py <session_json>
```

Inspects multi-event preservation and grid structure. Shows per-stem stats (total/occupied/multi-hit steps), detailed multi-hit breakdown, and event structure dumps.

### create_test_audio.py

```bash
python create_test_audio.py
```

Generates `test_95.5bpm_offset0.25.wav` -- a synthetic click track at 95.5 BPM with a 0.25s first-beat offset. Useful for validating BPM detection accuracy and grid alignment.

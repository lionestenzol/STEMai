# STEMai — DeepSeek Engineering Handoff

## What Was Changed

### Timing Stabilization (Phase A)

**Problem:** Python and browser used different timing calculations, causing ~1 second of grid drift over a 3-minute track.

**Root cause:** Python derived step duration from `median(diff(beat_times))` (frame-quantized librosa output), while browser derived it from `60.0 / bpm`. These produce different values.

**Changes made:**

1. **`stem_pipeline.py:96-120` — `build_pattern_grid()`**
   - Replaced `beat_dur = float(np.median(np.diff(beat_times)))` with `beat_dur = 60.0 / bpm`
   - Step duration now canonical: `step_dur = beat_dur / (subdivisions // 4)`
   - Added `first_beat_offset = beat_times[0]` — grid starts at first detected downbeat, not time 0
   - Grid index: `round((onset_time - first_beat_offset) / step_dur)` instead of `round(onset_time / step_dur)`

2. **`stem_pipeline.py:202` — BPM precision**
   - Replaced `bpm = float(np.round(tempo, 2))` with `bpm = float(tempo)`
   - Full float precision preserved (was losing ~0.04 BPM → 76ms cumulative over 200 beats)

3. **`stem_pipeline.py` — Session JSON output**
   - Added `timing` block to session JSON:
     ```json
     "timing": {
       "bpm": float,
       "beat_duration_sec": float,
       "step_duration_sec": float,
       "steps_per_beat": int,
       "first_beat_sec": float
     }
     ```
   - Added `step_duration_sec` and `first_beat_sec` to per-stem `grid` data
   - `beat_duration_sec` now derived from BPM (was median-derived)

4. **`beat_grid.html` — `quantizeToGrid()`**
   - Added `sessionTiming` global variable for pipeline timing data
   - Uses session timing values when available, falls back to `60.0 / bpm` (never median)
   - Grid index: `Math.round((onset_time - firstBeat) / stepDur)` with first-beat offset

5. **`beat_grid.html` — `updatePlayhead()`**
   - Playhead sync now accounts for first-beat offset: `Math.floor((elapsed - firstBeat) / stepDur)`
   - Returns `stepIdx = -1` for elapsed time before first beat

### Multi-Event Grid Steps (Phase B)

**Problem:** Grid stored binary `0|1` per step. When multiple onsets fell within one 16th-note step, later events overwrote earlier ones. Rolls, flams, ghost notes, and 32nd-note patterns were silently discarded.

**Changes made:**

1. **`stem_pipeline.py` — Grid data model**
   - Grid steps changed from `int` (0 or 1) to `list` of event dicts:
     ```json
     grid[step] = [
       { "time_sec": float, "velocity": float, "instrument": str, "confidence": float }
     ]
     ```
   - Empty step = `[]`, single hit = `[{...}]`, multi-hit = `[{...}, {...}]`
   - Added `get_instrument_from_name()` to derive instrument label from stem filename
   - Density calculation: `sum(1 for s in grid if s) / len(grid)` (was `sum(grid) / len(grid)`)
   - Strudel/mini-notation: unchanged — `[]` is falsy, `[{...}]` is truthy, so `'x' if h else '~'` still works

2. **`beat_grid.html` — `quantizeToGrid()`**
   - Per-step structure changed from `{ kick: { hit, vel }, snare: {...}, hihat: {...} }` to flat event list `[{ time_sec, velocity, instrument, confidence }]`
   - Events appended via `grid[idx].push(event)` — no overwrites
   - Roll markers stored in separate `rolls` object keyed by instrument
   - One event added per flagged instrument per onset (an onset can flag multiple instruments)

3. **`beat_grid.html` — `renderGrid()`**
   - Single hit (1 event for instrument): full cell highlight (same as before)
   - Multi-hit (2+ events for instrument): semi-transparent cell background + positioned dots
   - Dot horizontal position: `relPos = (event.time_sec - stepStartTime) / stepDur`
   - Early hits render left, late hits render right within the cell
   - New CSS classes: `.multi-hit-kick`, `.multi-hit-snare`, `.multi-hit-hihat`, `.sub-hit`

4. **`beat_grid.html` — `toggleStep()`, `clearGrid()`, `updateStats()`, `exportMiniNotation()`**
   - All updated to work with event-list model
   - Toggle: removes all events for instrument at step, or adds manual event
   - Stats: `step.some(e => e.instrument === inst)` instead of `step[inst].hit`

5. **`StemAI.jsx` — `PatternViz`**
   - Backward compatible: handles both old `0|1` format and new event-list format
   - Shows count badge on steps with 2+ events
   - `buildSystemPrompt()`: serializes grid as event counts instead of binary

---

## Current Data Model

### Session JSON Schema (after changes)

```json
{
  "session": "string",
  "stem_count": int,
  "subdivisions": int,
  "timing": {
    "bpm": float,
    "beat_duration_sec": float,
    "step_duration_sec": float,
    "steps_per_beat": int,
    "first_beat_sec": float
  },
  "stems": [{
    "stem_name": "string",
    "meta": { "bpm": float, "key": "string", ... },
    "grid": {
      "beats": [float],
      "bars": [float],
      "beat_duration_sec": float,
      "step_duration_sec": float,
      "first_beat_sec": float,
      "subdivisions": int
    },
    "pattern": {
      "hits": [
        [],
        [{ "time_sec": float, "velocity": float, "instrument": "string", "confidence": float }],
        [{ ... }, { ... }]
      ],
      "density": float,
      "mini_notation": "string",
      "strudel": "string"
    },
    "onsets": [{ "time_sec": float, "velocity_norm": float, "midi_velocity": int }],
    "spectral": { ... }
  }],
  "strudel_combined": "string",
  "ai_context": "string"
}
```

### Browser Grid Data (after changes)

```javascript
gridData = {
  grid: [                           // flat event list per step
    [],                              // empty step
    [{ time_sec, velocity, instrument, confidence }],  // single hit
    [{ ... }, { ... }],              // multi-hit (roll, flam, etc.)
  ],
  bars: [ step[16], step[16], ... ], // grouped by 16 steps per bar
  stepDur: float,                    // seconds per 16th note
  numSteps: int,
  rolls: {                           // per-instrument roll markers
    kick: [null, null, 'start', 'mid', 'end', null, ...],
    snare: [...],
    hihat: [...]
  },
  firstBeat: float                   // first beat offset in seconds
}
```

---

## Remaining Architectural Issues

### 1. ~~Duplicate Detection Engines~~ (RESOLVED)
BPM detection was deduplicated:
- `stem_pipeline.py`: librosa `beat_track()` (Python — independent)
- `shared/timing.js`: canonical spectral flux + histogram (used by both HTML files)
- `beat_grid.html` and `stem_player.html` now import from `shared/timing.js`
- The old energy-based detector in `stem_player.html` was replaced with the more accurate spectral flux version

Browser detection is still independent from Python. The browser should consume the Python pipeline's timing model from the session JSON when available.

### 2. No Cross-Stem Timing Reference
Each stem is analyzed independently with its own beat tracking. Different stems detect different first-beat positions and even different BPM values. The session-level `timing` block uses the first stem's values, but there's no mechanism to enforce this across all stems during analysis.

**Recommendation:** Detect BPM once from the most rhythmically clear stem (drums), then force that BPM for all other stems via `force_bpm`.

### 3. hop_length Quantization Floor
All Python timing is quantized to 11.61ms boundaries (512 samples / 44100 Hz). The browser's parabolic interpolation provides sub-frame precision. This means Python-detected onset times have lower resolution than browser-detected times.

**Recommendation:** Reduce `hop_length` to 256 (5.8ms resolution) or implement sub-frame refinement in Python using `librosa.onset.onset_detect` with `backtrack=False` and manual refinement.

### 4. MIDI Export Uses Raw Onset Times
MIDI export (`export_midi()`) uses raw onset times from `librosa.onset.onset_detect`, not the quantized grid. This means MIDI timing doesn't match the grid or Strudel output.

**Recommendation:** Add option to export MIDI from the quantized grid (step index × step_duration + first_beat_offset).

### 5. Monolithic File Structure (PARTIALLY RESOLVED)
Shared utilities have been extracted into `shared/`:
- `shared/constants.js` — instrument colors, labels, frequency bands, theme
- `shared/timing.js` — FFT, onset detection, BPM detection, canonical timing, formatTime

**Remaining split opportunities:**
- `stem_pipeline.py` could extract: exporters (MIDI, Strudel, JSON), grid builder
- `beat_grid.html` could extract: grid renderer, playback sync into separate JS files
- `stem_player.html` could extract: visualizer, stem mixing into separate JS files

### 6. PatternViz Shows Only 64 Steps
`StemAI.jsx`'s `PatternViz` limits display to first 64 steps (`Math.min(grid.length, 64)`). A 3-minute track at 79 BPM has 800+ steps. User sees less than 8% of the pattern.

### 7. No Session JSON Loading in beat_grid.html
`beat_grid.html` can only load raw audio files and runs its own detection. There's no UI to load a pipeline-generated session JSON to use the canonical timing model. The `sessionTiming` variable is ready but has no input path.

**Recommendation:** Add a "Load Session" button to `beat_grid.html` that accepts a session JSON file and populates `sessionTiming`, onset data, and grid data from the pipeline output.

---

## Recommended Next Steps (Priority Order)

1. **Add session JSON loading to beat_grid.html** — connect the `sessionTiming` variable to a file input so the browser uses pipeline timing instead of its own detection
2. **Force shared BPM across stems** — detect once from drums stem, apply to all
3. **Add MIDI export from quantized grid** — option to export grid-snapped MIDI instead of raw onsets
4. **Modularize stem_pipeline.py** — extract timing, detection, grid, and export into separate modules
5. **Add scrolling/pagination to PatternViz** — show all bars, not just first 4
6. **Reduce hop_length** — try 256 for better onset precision in Python

---

## File Summary After Changes

| File | Lines | Changes |
|------|-------|---------|
| `stem_pipeline.py` | ~440 | Canonical timing, multi-event grid, instrument helper, timing block in JSON |
| `beat_grid.html` | ~920 | Event-list grid model, multi-hit rendering, first-beat offset, shared imports (detection extracted) |
| `stem_player.html` | ~680 | Shared BPM detection via shared/timing.js (old energy-based detector removed) |
| `StemAI.jsx` | ~545 | Backward-compatible PatternViz, multi-event count badges, updated prompt serialization |
| `shared/constants.js` | ~35 | NEW — shared instrument colors, labels, frequency bands, theme palette |
| `shared/timing.js` | ~210 | NEW — canonical FFT, onset detection, BPM detection, timing model, formatTime |
| `serve_stems.py` | 26 | No changes (serves shared/ subdirectory automatically) |

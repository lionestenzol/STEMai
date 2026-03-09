# STEMai Diagnostic Extraction Report — Real Data

**Pipeline re-run:** `python stem_pipeline.py bass.wav drums.wav other.wav vocals.wav --session heart_on_ice --out output`
**Session JSON:** `output/heart_on_ice_session.json` — fresh with timing block, event-list grid

---

## Item 1 — Tempo Detection in `stem_pipeline.py`

**Location:** `stem_pipeline.py` lines 215-222 in `analyze_stem()`

```python
if force_bpm:
    bpm = force_bpm
    _, beat_frames = librosa.beat.beat_track(y=y, sr=sr, hop_length=hop_length, bpm=force_bpm)
else:
    tempo, beat_frames = librosa.beat.beat_track(y=y, sr=sr, hop_length=hop_length)
    bpm = float(tempo)
beat_times = librosa.frames_to_time(beat_frames, sr=sr, hop_length=hop_length).tolist()
```

**Session-level timing chosen at lines 366-375:**
```python
if session["stems"]:
    first = session["stems"][0]
    session["timing"] = {
        "bpm": first["meta"]["bpm"],
        "beat_duration_sec": first["grid"]["beat_duration_sec"],
        "step_duration_sec": first["grid"]["step_duration_sec"],
        "steps_per_beat": subdivisions // 4,
        "first_beat_sec": first["grid"]["first_beat_sec"],
    }
```

**Key facts:**
- Each stem runs `librosa.beat.beat_track()` independently — no shared reference
- No post-processing (no median filtering, no cross-stem consensus)
- Session timing always comes from `session["stems"][0]` (first stem alphabetically)
- `bpm = float(tempo)` triggers a numpy DeprecationWarning — `tempo` is an ndarray, not scalar

---

## Item 2 — Example Session JSON (Real Data)

**Session-level canonical timing:**
```json
{
  "bpm": 105.46875,
  "beat_duration_sec": 0.568889,
  "step_duration_sec": 0.142222,
  "steps_per_beat": 4,
  "first_beat_sec": 0.1974
}
```

**Per-stem timing comparison (REAL DATA):**

| Stem | BPM | first_beat_sec | step_dur_sec | beat_dur_sec | grid_steps | multi-hits |
|------|-----|----------------|--------------|--------------|------------|------------|
| **Session** | **105.4688** | **0.1974** | **0.142222** | **0.568889** | — | — |
| bass | 105.4688 | 0.1974 | 0.142222 | 0.568889 | 1068 | 0 |
| drums | 105.4688 | **23.4289** | 0.142222 | 0.568889 | 934 | 8 |
| other | 105.4688 | 0.1741 | 0.142222 | 0.568889 | 1145 | 17 |
| vocals | **39.4501** | 0.1858 | **0.380227** | **1.520907** | 413 | 29 |

**Critical findings:**
1. **Drums first_beat is 23.4289s** — over 23 seconds into the track. The drums stem has silence at the start and librosa found its first beat very late. This means the drums grid starts 23 seconds later than bass/other.
2. **Vocals BPM is 39.45** — completely different from other stems (105.47). librosa detected a fundamentally different tempo for the vocal track.
3. **BPM is 105.47, not 79.** The old pipeline used `np.round(tempo, 2)` which rounded, plus the browser's halftime correction (>120 → /2) would produce ~53. The original "79 BPM" in the subtitle may have come from a different detection method or manual entry.
4. All stems share the same BPM (105.47) except vocals — because librosa independently arrived at the same tempo for bass/drums/other.

---

## Item 3 — Browser Session JSON Loading

**Location:** `beat_grid.html` line 291
```javascript
let sessionTiming = null;  // populated if pipeline session JSON is loaded
```

**Status: CONFIRMED GAP.**
- `sessionTiming` is declared as `null` and **never assigned anywhere** in beat_grid.html
- No `<input type="file">` for JSON, no `JSON.parse`, no fetch of session data
- `quantizeToGrid()` (lines 378-380) checks it but always falls through to `canonicalTiming(bpm)`
- `StemAI.jsx` (lines 325-337) CAN load session JSON, but feeds the React chat UI — not beat_grid.html

**The browser always runs its own detection and never uses pipeline timing.**

---

## Item 4 — Onset Time vs Grid Index Drift (Real Data)

**Drift analysis for `bass` stem (BPM=105.47, step_dur=0.142222s):**

| Metric | Value |
|--------|-------|
| Total events | 127 |
| Mean drift | -2.09 ms |
| Max drift | +69.82 ms |
| Min drift | -81.30 ms |
| Events with |drift| > 50ms | 33 (26%) |
| Events with |drift| > 25ms | 65 (51%) |

**Drift analysis for `vocals` stem (BPM=39.45, step_dur=0.380227s):**

| Metric | Value |
|--------|-------|
| Total events | 211 |
| Mean drift | -1.06 ms |
| Max drift | +188.63 ms |
| Min drift | -188.83 ms |
| Events with |drift| > 50ms | 103 (49%) |
| Events with |drift| > 25ms | 155 (73%) |

**Sample drift log (bass stem, first 10 events):**
```
  Step   onset_sec  expected_sec   drift_ms   instrument
     0      0.1161      0.197400     -81.30         kick
     4      0.8127      0.766288     +46.41         kick
     6      1.0217      1.050732     -29.03         kick
    26      3.8313      3.895172     -63.87         kick
    72     10.4490     10.437384     +11.62         kick
    80     11.6100     11.575160     +34.84         kick
    88     12.7594     12.712936     +46.46         kick
   115     16.5094     16.552930     -43.53         kick
   123     17.6704     17.690706     -20.31         kick
   124     17.8561     17.832928     +23.17         kick
```

**Root cause:** The constant-tempo grid model assumes perfectly steady BPM, but real music has micro-timing variations. The hop_length quantization (11.6ms) adds jitter on top.

---

## Item 5 — Multi-Hit Rendering in `beat_grid.html`

**Location:** `beat_grid.html` `renderGrid()` lines 493-519

```javascript
if (instEvents.length === 1) {
  // Single hit — full cell highlight
  cell.classList.add(`active-${inst}`);
  cell.style.opacity = (0.4 + instEvents[0].velocity * 0.6).toString();
} else if (instEvents.length > 1) {
  // Multiple hits — sub-step dot positioning
  cell.classList.add(`multi-hit-${inst}`);
  cell.style.position = 'relative';
  cell.style.overflow = 'hidden';
  const stepStartTime = globalStep * gridData.stepDur + (gridData.firstBeat || 0);
  for (const evt of instEvents) {
    const relPos = Math.max(0, Math.min(1,
      (evt.time_sec - stepStartTime) / gridData.stepDur
    ));
    const dot = document.createElement('div');
    dot.className = `sub-hit ${inst}`;
    dot.style.left = `${relPos * 100}%`;
    // ... 4px colored dot
  }
}
```

**Rolls object (lines 408-426):** Marks runs of 3+ consecutive instrument hits as `'start'`/`'mid'`/`'end'`.

**Visual confirmation:** beat_grid.html with drums.wav loaded shows colored dots inside multi-hit cells, positioned horizontally by relative time within the step.

---

## Item 6 — MIDI Export Function

**Location:** `stem_pipeline.py` `export_midi()` lines 175-202

```python
def export_midi(onset_times, bpm, output_path, stem_name="stem", velocity_map=None):
    mid = MidiFile()
    track = MidiTrack()
    mid.tracks.append(track)
    ticks_per_sec = (480 * bpm) / 60.0
    # ...
    for i, t in enumerate(onset_times):
        tick = int(round(t * ticks_per_sec))   # <-- RAW onset time, not grid-quantized
        velocity = int(min(127, max(40, (velocity_map[i] * 100) if velocity_map else 100)))
        delta = max(0, tick - prev_tick)
        track.append(Message('note_on', channel=9, note=note, velocity=velocity, time=delta))
```

**CONFIRMED: MIDI uses raw onset times, not quantized grid.**
The grid and Strudel output show a rhythm snapped to 16th-note boundaries, but MIDI preserves the original timing. These two representations will not match.

---

## Item 7 — Complex Rhythm Audio + Pipeline Output

**Test file:** `drums.wav` (Heart On Ice drum stem)

**Multi-hit preservation (REAL DATA from inspect_session.py):**
```
drums stem:
  Total steps:      934
  Occupied steps:   638
  Multi-hit steps:  8
  Density:          68.3%

  Multi-hit details:
    Step 0: 7 events (all instrument="other", velocities: 0.002-0.003)
    Step 5: 2 events (instrument="other", velocities: 0.004, 0.01)
    Step 330: 2 events
    Step 587: 2 events
    Step 619: 2 events
    Step 670: 2 events
    Step 689: 2 events
    Step 817: 2 events
```

**Notable:** All drum events have `instrument="other"` — the `get_instrument_from_name()` function didn't match "drums" to kick/snare/hihat because the stem filename doesn't contain those keywords. The instrument detection is filename-based, not content-based.

**Mini-notation match:** 638 'x' in mini-notation = 638 occupied steps ✓ (no loss at the step level)

---

## Item 8 — Browser Manual Edit Functions

**`toggleStep()` (lines 533-562):**
```javascript
if (hasHit) {
  const filtered = step.filter(e => e.instrument !== inst);  // preserves other instruments
  gridData.bars[barIdx][stepIdx] = filtered;
  gridData.grid[globalIdx] = filtered;
} else {
  const evt = { time_sec: globalIdx * gridData.stepDur + firstBeat, velocity: 1.0, instrument: inst, confidence: 1.0 };
  step.push(evt);                                            // appends, doesn't overwrite
  gridData.grid[globalIdx].push(evt);
}
```

**`clearGrid()` (lines 873-884):** Sets all steps to `[]` — correct.

**`exportMiniNotation()` (lines 849-871):** `step.some(e => e.instrument === inst) ? 'x' : '~'`
- Multi-hit steps produce single 'x' — **lossy**, no count info in notation.

**Verdict:** Edit functions correctly preserve the event-list structure. Export is lossy by design.

---

## Item 9 — PatternViz + buildSystemPrompt in StemAI.jsx

**`PatternViz` (lines 223-256):**
```javascript
for (let i = 0; i < Math.min(grid.length, 64); i += subdivisions) {
  bars.push(grid.slice(i, i + subdivisions));
}
// ...
const active = Array.isArray(step) ? step.length > 0 : !!step;
const count = Array.isArray(step) ? step.length : (step ? 1 : 0);
```
**Truncation: 64 steps max** (4 bars of 16th notes). A 3-minute track has 800+ steps → only 8% visible.

**`buildSystemPrompt()` (line 278):**
```javascript
s.pattern.hits.slice(0, 32).map(step =>
  Array.isArray(step) ? (step.length > 0 ? step.length : '0') : step
).join("")
```
**Truncation: 32 steps** for AI context. Uses event counts (e.g., "2" for multi-hit), not binary.

---

## Item 10 — Density and Mini-Notation Generation

**Python density** (`stem_pipeline.py` line 299):
```python
sum(1 for s in grid if s) / len(grid)
```
Counts steps with ANY event / total steps. **Does not weight multi-hits.**

**Browser density** (`beat_grid.html` lines 889-905):
```javascript
(total / (totalSteps * 3)) * 100
```
Sums hits across all 3 instruments / (total steps × 3). **Different formula than Python.**

**Mini-notation (both Python and browser):** `'x' if step else '~'` — **multi-hit info is lost.** Both treat any non-empty step as 'x'.

**Strudel** (`grid_to_strudel()` lines 126-137): Same — `'x' if h else '~'`.

---

## Item 11 — Shared timing.js Functions

**`detectOnsets()` (lines 40-172):**
- 2048-point FFT, hop=512, Hann window
- Multi-band spectral flux: kick (0-250Hz), snare (250-4kHz), hihat (4kHz+)
- Parabolic interpolation for sub-frame onset timing:
```javascript
const denom = a - 2*b + c;
if (denom < 0) refinedFrame = i + 0.5 * (a - c) / denom;
```

**`detectBPMFromFlux()` (lines 176-240):**
- BPM histogram from inter-onset intervals
- ±2 BPM clustering with weighted average
- Halftime correction: `if (best > 120) best = best / 2`

**`canonicalTiming()` (lines 245-249):**
```javascript
function canonicalTiming(bpm, stepsPerBeat = 4) {
  const beatDur = 60.0 / bpm;
  const stepDur = beatDur / stepsPerBeat;
  return { beatDur, stepDur };
}
```

**Precision comparison:**
- Python: onset times quantized to 11.61ms (hop=512/44100)
- Browser: parabolic interpolation gives fractional frames → sub-ms precision
- But browser uses `Math.round(best)` for BPM → integer BPM (loses fractional precision)

---

## Item 12 — Synthetic Test Audio Ground Truth

**Test file:** `test_95.5bpm_offset0.25.wav` — 30s click track at exactly 95.5 BPM, first beat at 0.25s

**Pipeline detection results vs ground truth:**

| Metric | Ground Truth | Detected | Error |
|--------|-------------|----------|-------|
| BPM | 95.500 | 95.703 | +0.203 (0.21%) |
| first_beat_sec | 0.2500 | 0.2554 | +5.40 ms |
| step_dur_sec | 0.157068 | 0.156735 | -0.333 ms |
| onset_count | 190 | 190 | 0 |
| occupied_steps | 190 | 190 | 0 |
| multi-hit_steps | 0 | 0 | 0 |

**Analysis:**
- BPM detection is 0.21% off — over a 3-minute track, this accumulates to ~0.38 seconds of drift
- First-beat offset is 5.4ms late — within one hop frame (11.6ms), acceptable
- All 190 clicks detected, all mapped to unique grid steps, no collisions
- Step duration error of 0.33ms per step → over 190 steps = 63ms cumulative drift

---

## Summary of Real Findings

| Item | Finding | Severity |
|------|---------|----------|
| 1 | Each stem runs beat_track independently; no shared BPM reference | **HIGH** |
| 2 | Drums first_beat is 23.4s (!) — silence at start misdetected. Vocals BPM is 39.45 vs 105.47 for others | **CRITICAL** |
| 3 | beat_grid.html has no session JSON loader; sessionTiming is always null | **HIGH** |
| 4 | 49-73% of events have >25ms drift; vocals has drifts up to ±189ms | **HIGH** |
| 5 | Multi-hit rendering works correctly (dots with relPos) | Low |
| 6 | MIDI export uses raw onsets, not grid-quantized timing | **HIGH** |
| 7 | Drums stem events all labeled "other" — filename-based instrument detection fails for "drums.wav" | **MEDIUM** |
| 8 | Manual edit functions correctly preserve event lists | Low |
| 9 | AI prompt truncates to 32 steps (4% of a 3-min track); PatternViz shows 64 (8%) | Medium |
| 10 | Mini-notation and Strudel are lossy — multi-hits compressed to single 'x'. Python and browser use different density formulas | Medium |
| 11 | Browser has sub-frame precision but rounds BPM to integer; Python preserves fractional BPM but quantizes onset times to 11.6ms frames | Medium |
| 12 | Synthetic test: 0.21% BPM error, 5.4ms first-beat error, 0.33ms/step drift → 63ms over full track | Medium |

**Top 3 Critical Issues for DeepSeek:**
1. **Cross-stem timing disaster** — drums starts 23s late, vocals has completely different BPM
2. **No pipeline-to-browser timing bridge** — beat_grid.html always re-detects independently
3. **MIDI export is unquantized** — doesn't match grid or Strudel output

---

## Diagnostic Scripts Created
- `diagnostic_drift.py` — onset vs grid drift analysis
- `inspect_session.py` — multi-hit preservation and session structure inspection
- `create_test_audio.py` — synthetic click track generator for ground truth testing

## Test Artifacts Generated
- `output/heart_on_ice_session.json` — fresh session with new data model
- `output/test_synthetic_session.json` — synthetic audio detection results
- `test_95.5bpm_offset0.25.wav` — synthetic test audio (known ground truth)

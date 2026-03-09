# Contributing

## Dev Setup

### Prerequisites

- Python 3.7+
- A modern browser (Chrome, Firefox, Safari)

### Install Python Dependencies

```bash
pip install librosa numpy scipy mido soundfile
```

### Start the Dev Server

```bash
python serve_stems.py
```

This runs a CORS-enabled HTTP server on port 8081, serving the project directory. Open `http://localhost:8081/beat_grid.html` or `stem_player.html` in your browser.

### Run the Pipeline

```bash
python stem_pipeline.py drums.wav bass.wav --session test --out output
```

Audio files (.wav, .mp3, etc.) are not committed to git. You need to provide your own or generate synthetic test audio (see below).

---

## Testing

### Synthetic Test Audio

Generate a click track with known BPM and timing:

```bash
python create_test_audio.py
```

This creates `test_95.5bpm_offset0.25.wav` -- a 30-second click at 95.5 BPM with a 0.25s first-beat offset. Use it to validate:
- BPM detection accuracy (should be within 1% of 95.5)
- First beat alignment (should be ~0.25s)
- Grid quantization (all clicks should land on exact grid positions)

### Diagnostic Tools

After running the pipeline, validate output with:

```bash
# Check timing drift between onset times and grid positions
python diagnostic_drift.py output/test_session.json

# Inspect grid structure and multi-hit preservation
python inspect_session.py output/test_session.json
```

**What to check in drift output:**
- Mean drift should be < 10ms for clean audio
- No events with > 50ms drift (indicates timing model mismatch)
- All stems should show identical BPM when using `--reference-stem`

### Browser Testing

1. Start the dev server (`python serve_stems.py`)
2. Open `beat_grid.html`
3. Click SESSION and load a session JSON
4. Verify: stem selector appears, grid populates, stats update
5. Switch stems via dropdown -- each stem should show different patterns
6. Load audio -- playback should work with session-aligned timing

---

## Code Conventions

### Python (`stem_pipeline.py`)

- Functions use snake_case
- Timing always derives from the canonical model (`60.0 / bpm`)
- Grid data is always event lists per step (never binary)
- New features should be backward compatible -- existing behavior unchanged when new flags are omitted

### JavaScript (`shared/`, `beat_grid.html`, `stem_player.html`)

- Shared constants and DSP live in `shared/constants.js` and `shared/timing.js`
- Both HTML tools import shared modules via `<script src="shared/...">`
- State is stored in module-level `let` variables
- UI updates go through `renderGrid()` / `updateStats()` in beat_grid.html

### Timing Model Parity

The canonical timing model must stay in sync between Python and JavaScript:

```
Python:  beat_dur = 60.0 / bpm;  step_dur = beat_dur / (subdivisions // 4)
JS:      beatDur  = 60.0 / bpm;  stepDur  = beatDur  / stepsPerBeat
```

If you change timing logic in one, update the other to match.

---

## Project Structure

```
stem_pipeline.py        # Core pipeline -- add new analysis here
beat_grid.html           # Browser grid editor -- UI changes here
stem_player.html         # Browser mixer -- UI changes here
StemAI.jsx               # React chat -- AI integration here
shared/
  constants.js           # Instrument defs, colors, theme -- shared config
  timing.js              # FFT, onset detection, BPM -- shared DSP
diagnostic_drift.py      # Drift checker -- validation tool
inspect_session.py       # Grid inspector -- validation tool
create_test_audio.py     # Test audio generator
serve_stems.py           # Dev server (port 8081)
docs/                    # Documentation
```

---

## Known Issues

| Issue | Severity | Notes |
|-------|----------|-------|
| Mini-notation loses multi-hit info | Medium | All multi-events collapse to single `x` |
| Filename-based instrument detection can misclassify | Medium | `drums.wav` maps to "other" since "drums" isn't a keyword |
| PatternViz in StemAI.jsx truncates to 64 steps | Medium | Only shows first 4 bars of long tracks |
| No undo in beat_grid.html grid editing | Low | Clicking a cell is the only way to toggle |
| stem_player.html hardcodes Heart On Ice stems | Low | Default stems won't load without those audio files |

---

## Adding a New Feature

1. Check if it fits an existing file or needs a new one (prefer existing)
2. If it touches timing, ensure Python/JS parity
3. If adding a CLI flag, add it to both `argparse` and `process_batch()`
4. If changing output format, update the session JSON schema in `docs/ARCHITECTURE.md`
5. Test with `diagnostic_drift.py` and `inspect_session.py`
6. Update relevant docs

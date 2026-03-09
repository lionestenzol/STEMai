# STEMai

Audio stem analysis pipeline that extracts BPM, key, onsets, and rhythmic patterns from separated audio stems, then exports quantized grids as JSON, MIDI, and [Strudel](https://strudel.cc) notation. Includes browser-based tools for visualizing and editing drum patterns.

## Features

- **Automatic BPM & key detection** via librosa
- **Multi-band onset detection** (kick / snare / hihat classification)
- **16th-note quantized pattern grids** with multi-hit support
- **Reference stem alignment** -- force consistent BPM and timing across all stems
- **MIDI export** from grid-quantized positions (or raw onsets via `--midi-raw`)
- **Strudel pattern export** -- paste directly into [strudel.cc](https://strudel.cc)
- **Session JSON** bundles all stems with shared timing for downstream tools
- **Beat Grid editor** -- browser-based step sequencer with playback
- **Stem Player** -- multi-track mixer with mute/solo/volume per stem

## Quick Start

### Install Dependencies

```bash
pip install librosa numpy scipy mido soundfile
```

### Run the Pipeline

```bash
# Analyze a single stem
python stem_pipeline.py drums.wav

# Analyze multiple stems with shared timing from a reference
python stem_pipeline.py drums.wav bass.wav vocals.wav other.wav \
  --reference-stem drums.wav \
  --session my_beat \
  --out output
```

Output goes to `output/`:
- `my_beat_session.json` -- session with all stems and shared timing
- `drums.json`, `bass.json`, ... -- per-stem analysis
- `drums.mid`, `bass.mid`, ... -- MIDI files (grid-quantized)
- `my_beat_strudel.js` -- combined Strudel pattern

### Open Browser Tools

```bash
python serve_stems.py    # starts CORS server on port 8081
```

Then open in your browser:
- `http://localhost:8081/beat_grid.html` -- drum pattern editor
- `http://localhost:8081/stem_player.html` -- multi-stem mixer

## CLI Reference

```
python stem_pipeline.py [files...] [options]
```

| Flag | Type | Default | Description |
|------|------|---------|-------------|
| `inputs` | positional | required | Audio files (.wav .mp3 .flac .aif) |
| `--subdivisions` | int | 16 | Grid resolution (16 = 16th notes) |
| `--bpm` | float | auto | Force specific BPM instead of detecting |
| `--session` | string | "session" | Session name for output files |
| `--out` | string | "./output" | Output directory |
| `--no-midi` | flag | false | Skip MIDI export |
| `--reference-stem` | string | none | Stem file to use as BPM/timing reference |
| `--midi-raw` | flag | false | Export MIDI from raw onsets (default: grid-quantized) |

### Examples

```bash
# Force BPM to 140, 32nd-note resolution
python stem_pipeline.py drums.wav --bpm 140 --subdivisions 32

# All stems aligned to drums timing, skip MIDI
python stem_pipeline.py drums.wav bass.wav vocals.wav \
  --reference-stem drums.wav --no-midi --session aligned_test

# Export raw-onset MIDI (legacy behavior)
python stem_pipeline.py drums.wav --midi-raw
```

## Diagnostic Tools

```bash
# Check timing drift across stems
python diagnostic_drift.py output/my_beat_session.json

# Inspect multi-hit preservation and grid structure
python inspect_session.py output/my_beat_session.json

# Generate synthetic test audio with known BPM
python create_test_audio.py
```

## Project Structure

```
STEMai/
  stem_pipeline.py        # Core analysis pipeline (Python/librosa)
  beat_grid.html           # Drum pattern editor (browser)
  stem_player.html         # Multi-stem mixer (browser)
  StemAI.jsx               # React chat interface with Claude AI
  serve_stems.py           # CORS-enabled dev server (port 8081)
  shared/
    constants.js           # Instrument definitions, colors, theme
    timing.js              # FFT, onset detection, BPM detection
  diagnostic_drift.py      # Timing drift analysis tool
  inspect_session.py       # Grid structure inspector
  create_test_audio.py     # Synthetic test audio generator
  strudel_samples.json     # Sample mapping for Strudel
  docs/
    ARCHITECTURE.md        # System design and data models
    API_REFERENCE.md       # Function-level documentation
    BROWSER_TOOLS.md       # UI documentation
    CONTRIBUTING.md        # Dev setup and contribution guide
```

## Documentation

- [Architecture](docs/ARCHITECTURE.md) -- system design, data flow, timing model, JSON schemas
- [API Reference](docs/API_REFERENCE.md) -- every function, parameter, and return type
- [Browser Tools](docs/BROWSER_TOOLS.md) -- beat grid editor, stem player, React chat
- [Contributing](docs/CONTRIBUTING.md) -- dev setup, testing, known issues

## Dependencies

| Package | Purpose |
|---------|---------|
| [librosa](https://librosa.org) | Beat tracking, onset detection, spectral analysis, key detection |
| [numpy](https://numpy.org) | Numerical computing |
| [scipy](https://scipy.org) | Scientific computing (used by librosa) |
| [mido](https://mido.readthedocs.io) | MIDI file creation |
| [soundfile](https://python-soundfile.readthedocs.io) | Audio I/O |

Browser tools use vanilla JavaScript with the Web Audio API -- no build step required.

## License

MIT

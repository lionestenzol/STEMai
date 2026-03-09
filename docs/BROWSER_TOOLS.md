# Browser Tools

All browser tools run from a local server with no build step required.

```bash
python serve_stems.py    # CORS server on port 8081
# Open http://localhost:8081/beat_grid.html or stem_player.html
```

---

## Beat Grid (`beat_grid.html`)

Drum pattern editor and step sequencer. Detects onsets from audio, quantizes them to a 16th-note grid, and allows manual editing.

### Loading Data

**Audio file** -- click `+ UPLOAD` or type a URL and click `LOAD`:
- Supported: .wav, .mp3, .flac, .ogg, .m4a, .aac
- Runs multi-band onset detection and BPM estimation
- Quantizes onsets to a 16th-note grid

**Session JSON** -- click `SESSION`:
- Load a `*_session.json` from the pipeline
- Populates the stem selector dropdown
- Displays grid data directly -- no audio needed
- Uses the session's canonical timing (BPM, first beat, step duration)

### Stem Selector

After loading a session JSON, a dropdown appears showing all stems with their onset count and density. Select any stem to view its pattern grid.

### Grid Display

The grid shows 3 instrument rows per bar:

| Row | Label | Color |
|-----|-------|-------|
| Top | HH (hihat) | Blue |
| Middle | SN (snare) | Yellow |
| Bottom | KK (kick) | Orange |

Each cell represents one 16th note. Filled cells indicate hits, with opacity proportional to velocity.

**Multi-hits**: When multiple events land on the same step, the cell shows colored dots instead of a solid fill. Each dot represents one event.

**Rolls**: Three or more consecutive hits on the same instrument are visually connected with roll markers (start/mid/end styling).

### View Modes

| Mode | Description |
|------|-------------|
| Single bar | Shows one bar at a time |
| 4-bar | Shows 4 consecutive bars |
| All bars | Shows the entire pattern |

Navigate between bars with `<` and `>` buttons.

### Editing

Click any grid cell to toggle a hit on/off. When adding a hit, it uses the instrument for that row. Existing hits from other instruments on the same step are preserved.

### BPM Controls

- **Manual input**: Type a BPM value (20-400 range) and the grid re-quantizes
- **Halve** (`/2`): Cut BPM in half (useful for halftime correction)
- **Double** (`x2`): Double the BPM

### Sensitivity

The slider controls onset detection sensitivity (range 0.8 - 2.5, default 1.4). Lower values detect more onsets; higher values are more selective. Changing sensitivity re-runs onset detection and re-quantizes.

### Playback

- **Play/Pause**: Start or pause audio playback
- **Stop**: Stop and reset to beginning
- **Seek**: Click the progress bar to jump to a position
- **Playhead**: Green outline highlights the current step during playback

### Export

**Copy Mini-Notation**: Copies the grid as a text pattern to clipboard. Format: `x` for hits, `~` for rests, bars separated by `|`.

Example: `x~~~x~~~x~~~x~~~ | ~~~~x~~~~~~~x~~~`

**Clear Grid**: Removes all hits from the grid.

### Session Timing Integration

When a session JSON is loaded before audio, the session's BPM takes priority over auto-detection. The `quantizeToGrid` function uses `sessionTiming.step_duration_sec` and `sessionTiming.first_beat_sec` for grid alignment, ensuring the audio visualization matches the pipeline's quantization.

---

## Stem Player (`stem_player.html`)

Multi-stem audio mixer with per-stem controls and frequency visualization.

### Default Setup

Loads 4 stems from the Heart On Ice reference track: bass, drums, other, vocals. Audio files are fetched from `localhost:8081`.

### Per-Stem Controls

Each stem has:

| Control | Description |
|---------|-------------|
| **M** (Mute) | Toggle mute for this stem |
| **S** (Solo) | Solo this stem (mutes all others). Click again to unsolo |
| **Volume slider** | 0-100%, default 80% |
| **Visualizer** | 32-bar frequency spectrum |

### Transport

- **Play/Pause**: Toggle playback
- **Stop**: Stop and reset
- **Reset**: Clear all mutes, solos, and reset volumes to 80%
- **Seek**: Click the progress bar to jump

### Upload

Click `+ UPLOAD STEM` to add a new audio file as a stem. It automatically:
- Assigns a color from the cycling palette
- Creates gain node and analyser
- If currently playing, starts the new stem at the current offset
- Runs BPM detection on the uploaded audio

### Visualization

- **Master visualizer**: 64-bar frequency spectrum at the top with gradient coloring
- **Per-stem visualizers**: 32-bar frequency spectrum next to each stem control

### Audio Routing

```
Per-stem source -> stem gain node -> stem analyser
                                  -> master gain -> master analyser -> speakers
```

Mute sets gain to 0. Solo sets all other gains to 0 while keeping the soloed stem at its slider value.

### BPM Display

Auto-detects BPM from the drums stem on load. Displayed in the header area.

---

## StemAI.jsx (React Chat)

React component providing an AI-powered chat interface for pattern analysis.

### Features

- **Session upload**: File input or drag-and-drop a session JSON
- **Stem sidebar**: Lists all stems as clickable cards showing name, BPM, key, onset count, density
- **Pattern visualization**: Shows the selected stem's grid (up to 4 bars / 64 steps)
- **AI chat**: Conversational interface powered by Claude (claude-sonnet-4-20250514)
- **Strudel copy**: Button to copy pattern code to clipboard

### Session Context

When a session is loaded, the AI receives context including:
- Session metadata (name, stem count, timing)
- Per-stem summaries (BPM, key, onset count, density, dominant note)
- Pattern data format explanation
- Combined Strudel code

### Usage

StemAI.jsx is a React component that requires a build environment (e.g., Vite, Next.js) with the Anthropic SDK configured. It is not served directly by the dev server.

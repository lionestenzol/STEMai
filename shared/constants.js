// ─── SHARED CONSTANTS ────────────────────────────────────────────────────────
// Single source of truth for instrument definitions and theme colors.
// Used by beat_grid.html and stem_player.html.
// Python equivalent lives in stem_pipeline.py (get_instrument_from_name, DRUM_MAP).

const INSTRUMENTS = ['hihat', 'snare', 'kick'];

const INST_COLORS = {
  kick:  '#ff6644',
  snare: '#ffaa00',
  hihat: '#44aaff'
};

const INST_LABELS = {
  kick:  'KK',
  snare: 'SN',
  hihat: 'HH'
};

// Frequency band boundaries (Hz) for multi-band onset classification
const FREQ_BANDS = {
  kick:  { lo: 0,    hi: 250  },
  snare: { lo: 250,  hi: 4000 },
  hihat: { lo: 4000, hi: Infinity }
};

// UI theme palette
const THEME = {
  bg:      '#0a0a0f',
  surface: '#111118',
  border:  '#1e1e2e',
  border2: '#2a2a3e',
  text:    '#e0e0f0',
  muted:   '#555',
  accent:  '#ff6644',
  success: '#00ff9f',
  warning: '#ffaa00',
  error:   '#ff4444'
};

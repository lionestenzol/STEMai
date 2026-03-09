// ─── SHARED TIMING & DETECTION ───────────────────────────────────────────────
// Canonical audio analysis functions shared by beat_grid.html and stem_player.html.
// The canonical timing model (beatDur = 60/bpm) matches stem_pipeline.py.
// Requires shared/constants.js to be loaded first (for FREQ_BANDS).

// ─── FFT (Radix-2 Cooley-Tukey, in-place) ──────────────────────────────────

function fft(real, imag) {
  const n = real.length;
  let j = 0;
  for (let i = 0; i < n; i++) {
    if (i < j) {
      [real[i], real[j]] = [real[j], real[i]];
      [imag[i], imag[j]] = [imag[j], imag[i]];
    }
    let m = n >> 1;
    while (m >= 1 && j >= m) { j -= m; m >>= 1; }
    j += m;
  }
  for (let len = 2; len <= n; len *= 2) {
    const half = len >> 1;
    const angle = -2 * Math.PI / len;
    for (let i = 0; i < n; i += len) {
      for (let k = 0; k < half; k++) {
        const w = angle * k;
        const wr = Math.cos(w), wi = Math.sin(w);
        const tr = real[i + k + half] * wr - imag[i + k + half] * wi;
        const ti = real[i + k + half] * wi + imag[i + k + half] * wr;
        real[i + k + half] = real[i + k] - tr;
        imag[i + k + half] = imag[i + k] - ti;
        real[i + k] += tr;
        imag[i + k] += ti;
      }
    }
  }
}

// ─── MULTI-BAND SPECTRAL FLUX ONSET DETECTION ──────────────────────────────

function detectOnsets(buf, thresh = 1.4) {
  const sr = buf.sampleRate;
  const len = buf.length;
  const mono = new Float32Array(len);
  const numCh = buf.numberOfChannels;
  for (let ch = 0; ch < numCh; ch++) {
    const d = buf.getChannelData(ch);
    for (let i = 0; i < len; i++) mono[i] += d[i] / numCh;
  }

  const fftSize = 2048;
  const hop = 512;
  const halfFFT = fftSize / 2;
  const numFrames = Math.floor((len - fftSize) / hop) + 1;
  if (numFrames < 2) return { times: [], strengths: [], instruments: [] };

  // Hann window
  const hann = new Float32Array(fftSize);
  for (let i = 0; i < fftSize; i++) {
    hann[i] = 0.5 * (1 - Math.cos(2 * Math.PI * i / (fftSize - 1)));
  }

  // Frequency bin boundaries from FREQ_BANDS constants
  const binHz = sr / fftSize;
  const kickEnd = Math.ceil(FREQ_BANDS.kick.hi / binHz);
  const snareEnd = Math.ceil(FREQ_BANDS.snare.hi / binHz);

  // Per-band flux arrays
  const kickFlux = new Float32Array(numFrames);
  const snareFlux = new Float32Array(numFrames);
  const hihatFlux = new Float32Array(numFrames);
  const totalFlux = new Float32Array(numFrames);

  let prevKickAvg = 0, prevSnareAvg = 0, prevHihatAvg = 0;
  let prevTotalEnergy = 0;

  const real = new Float32Array(fftSize);
  const imag = new Float32Array(fftSize);
  const kickBins = kickEnd - 1;
  const snareBins = snareEnd - kickEnd;
  const hihatBins = halfFFT - snareEnd;

  for (let f = 0; f < numFrames; f++) {
    const offset = f * hop;

    for (let i = 0; i < fftSize; i++) {
      real[i] = mono[offset + i] * hann[i];
      imag[i] = 0;
    }
    fft(real, imag);

    let kickSum = 0, snareSum = 0, hihatSum = 0, totalEnergy = 0;
    for (let b = 1; b < halfFFT; b++) {
      const mag = Math.sqrt(real[b] * real[b] + imag[b] * imag[b]);
      totalEnergy += mag;
      if (b < kickEnd) {
        kickSum += mag;
      } else if (b < snareEnd) {
        snareSum += mag;
      } else {
        hihatSum += mag;
      }
    }

    const kickAvg = kickSum / kickBins;
    const snareAvg = snareSum / snareBins;
    const hihatAvg = hihatSum / hihatBins;

    kickFlux[f] = Math.max(0, kickAvg - prevKickAvg);
    snareFlux[f] = Math.max(0, snareAvg - prevSnareAvg);
    hihatFlux[f] = Math.max(0, hihatAvg - prevHihatAvg);
    totalFlux[f] = Math.max(0, totalEnergy - prevTotalEnergy);

    prevKickAvg = kickAvg;
    prevSnareAvg = snareAvg;
    prevHihatAvg = hihatAvg;
    prevTotalEnergy = totalEnergy;
  }

  let maxKick = 0, maxSnare = 0, maxHihat = 0, maxTotal = 0;
  for (let i = 0; i < numFrames; i++) {
    if (kickFlux[i] > maxKick) maxKick = kickFlux[i];
    if (snareFlux[i] > maxSnare) maxSnare = snareFlux[i];
    if (hihatFlux[i] > maxHihat) maxHihat = hihatFlux[i];
    if (totalFlux[i] > maxTotal) maxTotal = totalFlux[i];
  }
  if (maxTotal === 0) return { times: [], strengths: [], instruments: [] };

  // Onset picking with adaptive threshold
  const times = [];
  const strengths = [];
  const instruments = [];
  const avgWin = 10;
  const minInterval = 0.06;

  for (let i = avgWin; i < numFrames; i++) {
    let localAvg = 0;
    for (let j = i - avgWin; j < i; j++) localAvg += totalFlux[j];
    localAvg /= avgWin;

    if (totalFlux[i] > localAvg * thresh && totalFlux[i] > maxTotal * 0.02) {
      let refinedFrame = i;
      if (i > 0 && i < numFrames - 1) {
        const a = totalFlux[i - 1], b = totalFlux[i], c = totalFlux[i + 1];
        const denom = a - 2 * b + c;
        if (denom < 0) refinedFrame = i + 0.5 * (a - c) / denom;
      }
      const t = (refinedFrame * hop) / sr;
      if (times.length === 0 || t - times[times.length - 1] > minInterval) {
        times.push(t);
        strengths.push(totalFlux[i] / maxTotal);

        const kNorm = maxKick > 0 ? kickFlux[i] / maxKick : 0;
        const sNorm = maxSnare > 0 ? snareFlux[i] / maxSnare : 0;
        const hNorm = maxHihat > 0 ? hihatFlux[i] / maxHihat : 0;

        const instFlags = {
          kick: kNorm > 0.12,
          snare: sNorm > 0.12,
          hihat: hNorm > 0.12
        };
        if (!instFlags.kick && !instFlags.snare && !instFlags.hihat) {
          if (kNorm >= sNorm && kNorm >= hNorm) instFlags.kick = true;
          else if (sNorm >= kNorm && sNorm >= hNorm) instFlags.snare = true;
          else instFlags.hihat = true;
        }
        instruments.push(instFlags);
      }
    }
  }

  return { times, strengths, instruments, totalFlux, sr, hop };
}

// ─── BPM DETECTION FROM SPECTRAL FLUX ──────────────────────────────────────

function detectBPMFromFlux(onsetData) {
  const { totalFlux, sr, hop } = onsetData;
  if (!totalFlux || totalFlux.length < 100) return null;

  const fluxSorted = Array.from(totalFlux).sort((a, b) => a - b);
  const p80 = fluxSorted[Math.floor(fluxSorted.length * 0.8)] || 0;
  const peakThresh = Math.max(p80, 0.001);

  // Pick local peaks with parabolic interpolation
  const onsets = [];
  for (let i = 1; i < totalFlux.length - 1; i++) {
    if (totalFlux[i] > peakThresh &&
        totalFlux[i] >= totalFlux[i - 1] &&
        totalFlux[i] >= totalFlux[i + 1]) {
      let rf = i;
      const a = totalFlux[i - 1], b = totalFlux[i], c = totalFlux[i + 1];
      const denom = a - 2 * b + c;
      if (denom < 0) rf = i + 0.5 * (a - c) / denom;
      const t = (rf * hop) / sr;
      if (onsets.length === 0 || t - onsets[onsets.length - 1] > 0.08) {
        onsets.push(t);
      }
    }
  }
  if (onsets.length < 4) return null;

  // BPM histogram
  const bpmVotes = {};
  for (let i = 1; i < onsets.length; i++) {
    const interval = onsets[i] - onsets[i - 1];
    if (interval <= 0) continue;
    let bpm = 60 / interval;
    while (bpm < 60) bpm *= 2;
    while (bpm > 200) bpm /= 2;
    const rounded = Math.round(bpm);
    bpmVotes[rounded] = (bpmVotes[rounded] || 0) + 1;
  }

  // Find best cluster with weighted average
  const bpmKeys = Object.keys(bpmVotes).map(Number).sort((a, b) => a - b);
  if (bpmKeys.length === 0) return null;

  let bestCenter = 0, bestScore = 0;
  for (const bpm of bpmKeys) {
    let score = 0;
    for (const other of bpmKeys) {
      if (Math.abs(other - bpm) <= 2) score += bpmVotes[other];
    }
    if (score > bestScore) { bestScore = score; bestCenter = bpm; }
  }

  let weightedSum = 0, weightTotal = 0;
  for (const bpm of bpmKeys) {
    if (Math.abs(bpm - bestCenter) <= 2) {
      weightedSum += bpm * bpmVotes[bpm];
      weightTotal += bpmVotes[bpm];
    }
  }
  let best = weightTotal > 0 ? weightedSum / weightTotal : bestCenter;

  // Halftime correction: halve if above 120 BPM
  if (best > 120) best = best / 2;

  return Math.round(best) || null;
}

// ─── CANONICAL TIMING MODEL ─────────────────────────────────────────────────
// Matches stem_pipeline.py: beat_dur = 60.0 / bpm, step_dur = beat_dur / steps_per_beat

function canonicalTiming(bpm, stepsPerBeat = 4) {
  const beatDur = 60.0 / bpm;
  const stepDur = beatDur / stepsPerBeat;
  return { beatDur, stepDur };
}

// ─── UTILITIES ──────────────────────────────────────────────────────────────

function formatTime(sec) {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}

// Convenience wrapper: returns just the BPM number
function detectBPMQuick(buf, thresh = 1.4) {
  const onsetData = detectOnsets(buf, thresh);
  return detectBPMFromFlux(onsetData);
}

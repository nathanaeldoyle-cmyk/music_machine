const micBtn = document.getElementById('micBtn');
const sysBtn = document.getElementById('sysBtn');
const resetBtn = document.getElementById('resetBtn');
const halfBtn = document.getElementById('halfBtn');
const doubleBtn = document.getElementById('doubleBtn');

const gateSlider = document.getElementById('gateSlider');
const gainSlider = document.getElementById('gainSlider');
const oscSpeedSlider = document.getElementById('oscSpeedSlider');
const oscHeightSlider = document.getElementById('oscHeightSlider');

const gateVal = document.getElementById('gateVal');
const gainVal = document.getElementById('gainVal');
const oscSpeedVal = document.getElementById('oscSpeedVal');
const oscHeightVal = document.getElementById('oscHeightVal');

const tempDisplay = document.getElementById('tempDisplay');
const bpmConfidence = document.getElementById('bpmConfidence');
const keyDisplay = document.getElementById('keyDisplay');
const camelotDisplay = document.getElementById('camelotDisplay');
const keyConfidence = document.getElementById('keyConfidence');
const beatLed = document.getElementById('beatLed');
const statusBar = document.getElementById('statusBar');

const vizStage = document.getElementById('vizStage');
const fsKeyVal = document.getElementById('fsKeyVal');
const fsBpmVal = document.getElementById('fsBpmVal');
const fsExitBtn = document.getElementById('fsExitBtn');

const eqCanvas = document.getElementById('eqCanvas');
const eqCtx = eqCanvas.getContext('2d');

let audioCtx = null;
let analyser = null;
let gainNode = null;
let currentStream = null;
let isRunning = false;
let vizMode = 'banded';
let isVizFullscreen = false;

let noiseGatePct = 0.14;
let inputGain = 1.8;
let oscSpeed = 1.0;
let oscHeight = 1.0;
let oscPhase = 0;

let beatGlow = 0;
let prevSpectrum = null;
let fluxHistory = [];
let lastBeatTime = 0;
let beatTimes = [];
let rawBpm = 0;
let bpmMultiplier = 1;

const NOTES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const MAJOR_PROFILE = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
const MINOR_PROFILE = [6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];
const CAMELOT_MAP = {
  'B Major': '1B', 'G# Minor': '1A', 'F# Major': '2B', 'D# Minor': '2A',
  'C# Major': '3B', 'A# Minor': '3A', 'G# Major': '4B', 'F Minor': '4A',
  'D# Major': '5B', 'C Minor': '5A', 'A# Major': '6B', 'G Minor': '6A',
  'F Major': '7B', 'D Minor': '7A', 'C Major': '8B', 'A Minor': '8A',
  'G Major': '9B', 'E Minor': '9A', 'D Major': '10B', 'B Minor': '10A',
  'A Major': '11B', 'F# Minor': '11A', 'E Major': '12B', 'C# Minor': '12A'
};

const GRID_PALETTE = [
  '#ff007f', '#00f5d4', '#fee440', '#ffffff',
  '#38bdf8', '#ff8c00', '#00bbf9', '#172554'
];

const LAVA_COLORS = [
  { core: '#ff007f', edge: '#ff8c00' },
  { core: '#fee440', edge: '#ff8c00' },
  { core: '#00f5d4', edge: '#00bbf9' },
  { core: '#38bdf8', edge: '#00f5d4' },
  { core: '#ff8c00', edge: '#ff007f' }
];

let chromaAccumulator = new Array(12).fill(0);
let chromaFrames = 0;
let lockedKey = '';
let candidateKey = '';
let candidateStreak = 0;

let peakHeights = [];
let peakHoldTimers = [];
let prevActiveSegs = [];
let fallingBlocks = [];
let smoothedWave = null;
let smoothedEnv = null;
let smoothedTunnel = null;
let gridScroll = 0;
let lavaBlobs = [];

function initLavaBlobs() {
  lavaBlobs = [];
  for (let i = 0; i < 14; i++) {
    const pal = LAVA_COLORS[i % LAVA_COLORS.length];
    lavaBlobs.push({
      xNorm: 0.12 + ((i * 0.19) % 0.76),
      yNorm: (i / 14),
      baseR: 18 + (i % 5) * 9,
      vy: (i % 2 === 0 ? 1 : -1) * (0.0016 + (i % 4) * 0.0005),
      wobbleSeed: i * 1.37,
      bandIdx: i % 16,
      core: pal.core,
      edge: pal.edge
    });
  }
}
initLavaBlobs();

function enterVizFullscreen() {
  if (isVizFullscreen) return;
  isVizFullscreen = true;
  vizStage.classList.add('is-fullscreen');
  document.body.style.overflow = 'hidden';
  if (navigator.vibrate) navigator.vibrate(15);

  // Push history entry so Android back-swipe returns cleanly to main screen
  try {
    history.pushState({ vizFullscreen: true }, '');
  } catch (_) {}

  if (vizStage.requestFullscreen) {
    vizStage.requestFullscreen().catch(() => {});
  } else if (vizStage.webkitRequestFullscreen) {
    vizStage.webkitRequestFullscreen();
  }
  setTimeout(resizeCanvases, 60);
}

function exitVizFullscreen(fromPopState = false) {
  if (!isVizFullscreen) return;
  isVizFullscreen = false;
  vizStage.classList.remove('is-fullscreen');
  document.body.style.overflow = '';

  if (document.fullscreenElement) {
    document.exitFullscreen().catch(() => {});
  } else if (document.webkitFullscreenElement) {
    document.webkitExitFullscreen();
  }

  if (!fromPopState && history.state && history.state.vizFullscreen) {
    try { history.back(); } catch (_) {}
  }
  setTimeout(resizeCanvases, 60);
}

eqCanvas.addEventListener('click', () => {
  if (!isVizFullscreen) enterVizFullscreen();
});

fsExitBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  exitVizFullscreen(false);
});

window.addEventListener('popstate', () => {
  if (isVizFullscreen) exitVizFullscreen(true);
});

document.addEventListener('fullscreenchange', () => {
  if (!document.fullscreenElement && isVizFullscreen) {
    exitVizFullscreen(false);
  }
});

document.querySelectorAll('.mode-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.mode-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    vizMode = btn.dataset.mode;
    peakHeights = [];
    peakHoldTimers = [];
    prevActiveSegs = [];
    fallingBlocks = [];
    smoothedWave = null;
    smoothedEnv = null;
    smoothedTunnel = null;
    if (navigator.vibrate) navigator.vibrate(12);
  });
});

gateSlider.addEventListener('input', (e) => {
  noiseGatePct = Number(e.target.value) / 100;
  gateVal.textContent = `${e.target.value}%`;
});

gainSlider.addEventListener('input', (e) => {
  inputGain = Number(e.target.value) / 10;
  gainVal.textContent = `${inputGain.toFixed(1)}×`;
  if (gainNode && audioCtx) gainNode.gain.setTargetAtTime(inputGain, audioCtx.currentTime, 0.03);
});

oscSpeedSlider.addEventListener('input', (e) => {
  oscSpeed = Number(e.target.value) / 100;
  oscSpeedVal.textContent = `${oscSpeed.toFixed(2)}×`;
});

oscHeightSlider.addEventListener('input', (e) => {
  oscHeight = Number(e.target.value) / 10;
  oscHeightVal.textContent = `${oscHeight.toFixed(1)}×`;
});

function syncCanvasSize(canvas, fallbackW, fallbackH) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const rect = canvas.getBoundingClientRect();
  const targetW = Math.round((rect.width > 10 ? rect.width : fallbackW) * dpr);
  const targetH = Math.round((rect.height > 10 ? rect.height : fallbackH) * dpr);
  if (canvas.width !== targetW || canvas.height !== targetH) {
    canvas.width = targetW;
    canvas.height = targetH;
  }
}

function resizeCanvases() {
  syncCanvasSize(eqCanvas, isVizFullscreen ? window.innerWidth : 800, isVizFullscreen ? window.innerHeight : 280);
  if (!isRunning) {
    eqCtx.fillStyle = '#030407';
    eqCtx.fillRect(0, 0, eqCanvas.width, eqCanvas.height);
  }
}
window.addEventListener('resize', resizeCanvases);

function resetStats() {
  if (navigator.vibrate) navigator.vibrate(20);
  prevSpectrum = null;
  fluxHistory = [];
  beatTimes = [];
  lastBeatTime = 0;
  rawBpm = 0;
  bpmMultiplier = 1;
  beatGlow = 0;
  chromaAccumulator = new Array(12).fill(0);
  chromaFrames = 0;
  lockedKey = '';
  candidateKey = '';
  candidateStreak = 0;
  peakHeights = [];
  peakHoldTimers = [];
  prevActiveSegs = [];
  fallingBlocks = [];
  smoothedWave = null;
  smoothedEnv = null;
  smoothedTunnel = null;
  gridScroll = 0;
  initLavaBlobs();
  tempDisplay.textContent = '--.-';
  fsBpmVal.textContent = '--.- BPM';
  bpmConfidence.textContent = 'BPM WAITING';
  keyDisplay.textContent = '--';
  fsKeyVal.textContent = '--';
  camelotDisplay.textContent = 'CAMELOT --';
  keyConfidence.textContent = '--';
}

resetBtn.addEventListener('click', resetStats);
halfBtn.addEventListener('click', () => {
  bpmMultiplier *= 0.5;
  if (rawBpm > 0) {
    const val = (rawBpm * bpmMultiplier).toFixed(1);
    tempDisplay.textContent = val;
    fsBpmVal.textContent = `${val} BPM`;
  }
});
doubleBtn.addEventListener('click', () => {
  bpmMultiplier *= 2;
  if (rawBpm > 0) {
    const val = (rawBpm * bpmMultiplier).toFixed(1);
    tempDisplay.textContent = val;
    fsBpmVal.textContent = `${val} BPM`;
  }
});

function updateKeyFromSpectrum(freqData, sampleRate, fftSize) {
  const chroma = new Array(12).fill(0);
  const binHz = sampleRate / fftSize;
  const minBin = Math.max(1, Math.floor(65 / binHz));
  const maxBin = Math.min(freqData.length - 1, Math.ceil(520 / binHz));

  let totalEnergy = 0;
  for (let i = minBin; i <= maxBin; i++) {
    const val = freqData[i] / 255;
    if (val <= noiseGatePct + 0.04) continue;
    const mag = val * val;
    const freq = i * binHz;
    const midi = 69 + 12 * Math.log2(freq / 440);
    const pitchClass = ((Math.round(midi) % 12) + 12) % 12;
    chroma[pitchClass] += mag;
    totalEnergy += mag;
  }

  if (totalEnergy < 0.08) return;

  for (let i = 0; i < 12; i++) {
    chromaAccumulator[i] = chromaAccumulator[i] * 0.988 + (chroma[i] / totalEnergy) * 0.012;
  }
  chromaFrames++;

  if (chromaFrames % 30 === 0 && chromaFrames >= 60) {
    const scored = getAllKeyScores(chromaAccumulator);
    const top = scored[0];

    if (!lockedKey) {
      if (top.score > 0.52) applyLockedKey(top.key, top.score);
    } else if (top.key === lockedKey) {
      candidateKey = '';
      candidateStreak = 0;
      applyLockedKey(lockedKey, top.score);
    } else {
      const currentEntry = scored.find(s => s.key === lockedKey);
      const currentScore = currentEntry ? currentEntry.score : 0;
      if (top.score > currentScore + 0.065) {
        if (candidateKey === top.key) {
          candidateStreak++;
          if (candidateStreak >= 3) {
            applyLockedKey(top.key, top.score);
            candidateKey = '';
            candidateStreak = 0;
          }
        } else {
          candidateKey = top.key;
          candidateStreak = 1;
        }
      } else {
        candidateStreak = Math.max(0, candidateStreak - 1);
      }
    }
  }
}

function applyLockedKey(keyStr, score) {
  lockedKey = keyStr;
  const upperKey = keyStr.toUpperCase();
  const cam = CAMELOT_MAP[keyStr] || '--';
  keyDisplay.textContent = upperKey;
  camelotDisplay.textContent = `CAMELOT ${cam}`;
  fsKeyVal.textContent = `${upperKey} (${cam})`;
  const conf = Math.min(99, Math.max(25, Math.round(score * 100)));
  keyConfidence.textContent = `LOCKED ${conf}%`;
}

function correlate(arr1, arr2) {
  const n = arr1.length;
  const mean1 = arr1.reduce((a, b) => a + b, 0) / n;
  const mean2 = arr2.reduce((a, b) => a + b, 0) / n;
  let num = 0, den1 = 0, den2 = 0;
  for (let i = 0; i < n; i++) {
    const d1 = arr1[i] - mean1;
    const d2 = arr2[i] - mean2;
    num += d1 * d2;
    den1 += d1 * d1;
    den2 += d2 * d2;
  }
  return num / Math.sqrt(den1 * den2 || 1);
}

function getAllKeyScores(chroma) {
  const results = [];
  for (let shift = 0; shift < 12; shift++) {
    const rotated = chroma.map((_, i) => chroma[(i + shift) % 12]);
    results.push({ key: `${NOTES[shift]} Major`, score: correlate(rotated, MAJOR_PROFILE) });
    results.push({ key: `${NOTES[shift]} Minor`, score: correlate(rotated, MINOR_PROFILE) });
  }
  results.sort((a, b) => b.score - a.score);
  return results;
}

function detectBeat(freqData) {
  const lowBins = 28;
  if (!prevSpectrum) {
    prevSpectrum = new Float32Array(lowBins);
    for (let i = 0; i < lowBins; i++) prevSpectrum[i] = freqData[i] / 255;
    return;
  }

  let flux = 0;
  for (let i = 1; i < lowBins; i++) {
    const val = Math.max(0, (freqData[i] / 255) - noiseGatePct);
    const diff = val - prevSpectrum[i];
    if (diff > 0) flux += diff;
    prevSpectrum[i] = val;
  }

  fluxHistory.push(flux);
  if (fluxHistory.length > 48) fluxHistory.shift();

  const meanFlux = fluxHistory.reduce((a, b) => a + b, 0) / fluxHistory.length;
  const variance = fluxHistory.reduce((a, b) => a + Math.pow(b - meanFlux, 2), 0) / fluxHistory.length;
  const threshold = meanFlux + Math.sqrt(variance) * 1.35;

  const now = performance.now();
  if (flux > threshold && flux > 0.12 && (now - lastBeatTime) > 260) {
    lastBeatTime = now;
    beatGlow = 1.0;

    beatTimes.push(now);
    if (beatTimes.length > 28) beatTimes.shift();

    if (beatTimes.length >= 4) {
      const intervals = [];
      for (let i = 1; i < beatTimes.length; i++) {
        const dt = beatTimes[i] - beatTimes[i - 1];
        if (dt >= 260 && dt <= 1600) intervals.push(dt);
      }
      if (intervals.length >= 3) {
        intervals.sort((a, b) => a - b);
        const median = intervals[Math.floor(intervals.length / 2)];
        let bpm = 60000 / median;
        while (bpm < 65) bpm *= 2;
        while (bpm > 142) bpm /= 2;
        rawBpm = bpm;
        const formattedBpm = (rawBpm * bpmMultiplier).toFixed(1);
        tempDisplay.textContent = formattedBpm;
        fsBpmVal.textContent = `${formattedBpm} BPM`;
        bpmConfidence.textContent = `LOCKED (${intervals.length} BEATS)`;
      }
    }
  }
}

function updateBeatLedDecay() {
  if (beatGlow > 0.01) {
    beatGlow *= 0.88;
    const b = Math.round(36 + beatGlow * 213);
    const g = Math.round(28 + beatGlow * 159);
    beatLed.style.background = `rgb(0, ${g}, ${b})`;
    beatLed.style.boxShadow = `0 0 ${Math.round(beatGlow * 16)}px rgba(0, 187, 249, ${beatGlow.toFixed(2)})`;
  } else {
    beatGlow = 0;
    beatLed.style.background = '#141c24';
    beatLed.style.boxShadow = 'none';
  }
}

function getRetro90sBandColor(ratio) {
  if (ratio < 0.20) return '#ff007f';
  if (ratio < 0.40) return '#ff8c00';
  if (ratio < 0.60) return '#fee440';
  if (ratio < 0.80) return '#00bbf9';
  return '#00f5d4';
}

function drawMainVisualizer(freqData, timeData, bufferLength) {
  syncCanvasSize(eqCanvas, isVizFullscreen ? window.innerWidth : 800, isVizFullscreen ? window.innerHeight : 280);
  const w = eqCanvas.width;
  const h = eqCanvas.height;
  eqCtx.clearRect(0, 0, w, h);
  eqCtx.fillStyle = '#030407';
  eqCtx.fillRect(0, 0, w, h);

  const motionRate = Math.min(1, 0.02 + oscSpeed * 0.30);
  oscPhase += 0.05 * oscSpeed;

  const halfBars = eqCanvas.clientWidth < 520 ? 24 : 40;
  const totalBars = halfBars * 2;
  const step = Math.max(1, Math.floor((bufferLength * 0.55) / halfBars));

  if (peakHeights.length !== halfBars) {
    peakHeights = new Array(halfBars).fill(0);
    peakHoldTimers = new Array(halfBars).fill(0);
    prevActiveSegs = new Array(halfBars).fill(0);
  }

  const segHeight = 3;
  const segGap = 1;

  if (vizMode === 'banded' || vizMode === 'crumble' || vizMode === 'mirrored') {
    const gap = eqCanvas.clientWidth < 520 ? 2 : 3;
    const stride = (w - gap) / totalBars;
    const barWidth = Math.max(2.5, stride - gap);
    const centerX = w / 2;

    eqCtx.fillStyle = 'rgba(148, 163, 184, 0.14)';
    eqCtx.fillRect(centerX - 0.5, 6, 1, h - 12);

    for (let i = 0; i < halfBars; i++) {
      let sum = 0;
      for (let j = 0; j < step; j++) sum += freqData[i * step + j] || 0;
      let norm = (sum / step) / 255;
      norm = norm <= noiseGatePct ? 0 : (norm - noiseGatePct) / (1 - noiseGatePct);

      const mirrorPos = vizMode === 'banded' ? (halfBars - 1) - i : i;
      const xRight = centerX + (gap * 0.5) + mirrorPos * stride;
      const xLeft = centerX - (gap * 0.5) - (mirrorPos + 1) * stride + gap;

      if (vizMode === 'banded' || vizMode === 'crumble') {
        const maxBarH = h - 14;
        const barH = norm * maxBarH;
        const isCrumble = vizMode === 'crumble';

        const holdFrames = isCrumble ? 36 : 18;
        const dropRate = isCrumble ? 0.16 : 0.35;

        if (barH >= peakHeights[i]) {
          peakHeights[i] = barH;
          peakHoldTimers[i] = holdFrames;
        } else if (peakHoldTimers[i] > 0) {
          peakHoldTimers[i]--;
        } else {
          peakHeights[i] = Math.max(0, peakHeights[i] - dropRate);
        }

        const totalSegs = Math.floor(maxBarH / (segHeight + segGap));
        const activeSegs = Math.floor(barH / (segHeight + segGap));

        if (isCrumble && activeSegs < prevActiveSegs[i]) {
          const dropCount = prevActiveSegs[i] - activeSegs;
          for (let k = 0; k < dropCount; k++) {
            const segIdx = activeSegs + k;
            const blockY = h - (segIdx + 1) * (segHeight + segGap);
            const blockColor = getRetro90sBandColor(segIdx / totalSegs);
            const initVy = 0.20 + k * 0.08;

            fallingBlocks.push(
              { x: xRight, y: blockY, w: barWidth, vy: initVy, color: blockColor, alpha: 1.0 },
              { x: xLeft, y: blockY, w: barWidth, vy: initVy, color: blockColor, alpha: 1.0 }
            );
          }
          if (fallingBlocks.length > 1400) {
            fallingBlocks.splice(0, fallingBlocks.length - 1400);
          }
        }
        prevActiveSegs[i] = activeSegs;

        eqCtx.save();
        eqCtx.globalAlpha = isCrumble ? 0.26 : 1.0;
        for (let s = 0; s < activeSegs; s++) {
          eqCtx.fillStyle = getRetro90sBandColor(s / totalSegs);
          const yPos = h - (s + 1) * (segHeight + segGap);
          eqCtx.fillRect(xRight, yPos, barWidth, segHeight);
          eqCtx.fillRect(xLeft, yPos, barWidth, segHeight);
        }
        eqCtx.restore();

        if (peakHeights[i] > 3) {
          eqCtx.fillStyle = '#94a3b8';
          const peakY = h - peakHeights[i] - 2;
          eqCtx.fillRect(xRight, peakY, barWidth, 2);
          eqCtx.fillRect(xLeft, peakY, barWidth, 2);
        }
      } else {
        const halfH = (h - 14) / 2;
        const lineH = norm * halfH;
        const centerY = h / 2;
        const thinW = Math.max(1.5, Math.min(2.6, barWidth * 0.42));
        const offsetInBar = (barWidth - thinW) / 2;
        const freqRatio = i / (halfBars - 1);

        const grad = eqCtx.createLinearGradient(0, centerY - lineH, 0, centerY + lineH);
        if (freqRatio < 0.35) {
          grad.addColorStop(0.0, '#ff007f');
          grad.addColorStop(0.5, '#00f5d4');
          grad.addColorStop(1.0, '#ff007f');
        } else if (freqRatio < 0.72) {
          grad.addColorStop(0.0, '#ff8c00');
          grad.addColorStop(0.5, '#00bbf9');
          grad.addColorStop(1.0, '#ff8c00');
        } else {
          grad.addColorStop(0.0, '#fee440');
          grad.addColorStop(0.5, '#ff8c00');
          grad.addColorStop(1.0, '#fee440');
        }

        eqCtx.fillStyle = grad;
        eqCtx.fillRect(xRight + offsetInBar, centerY - lineH, thinW, lineH * 2);
        eqCtx.fillRect(xLeft + offsetInBar, centerY - lineH, thinW, lineH * 2);
      }
    }

    if (vizMode === 'crumble' && fallingBlocks.length > 0) {
      for (let b = fallingBlocks.length - 1; b >= 0; b--) {
        const blk = fallingBlocks[b];
        blk.y += blk.vy;
        blk.vy += 0.06;
        blk.alpha -= 0.011;

        if (blk.y >= h || blk.alpha <= 0.05) {
          fallingBlocks.splice(b, 1);
          continue;
        }

        eqCtx.save();
        eqCtx.globalAlpha = Math.min(1, Math.pow(blk.alpha, 0.55));
        eqCtx.fillStyle = blk.color;
        const shrink = (1 - blk.alpha) * (blk.w * 0.22);
        eqCtx.fillRect(blk.x + shrink * 0.5, blk.y, Math.max(2, blk.w - shrink), segHeight);
        eqCtx.restore();
      }
    }
  } else if (vizMode === 'waveform') {
    const wavePoints = 320;
    if (!smoothedWave || smoothedWave.length !== wavePoints) {
      smoothedWave = new Float32Array(wavePoints);
    }

    const sampleStride = Math.floor(timeData.length / wavePoints);
    const scrollOffset = Math.floor((oscPhase * 18) % wavePoints);

    for (let i = 0; i < wavePoints; i++) {
      const srcIdx = ((i + scrollOffset) % wavePoints) * sampleStride;
      let v = (timeData[srcIdx] - 128) / 128;
      if (Math.abs(v) < noiseGatePct * 0.4) v = 0;
      smoothedWave[i] += (v - smoothedWave[i]) * motionRate;
    }

    eqCtx.lineWidth = 2.5;
    const grad = eqCtx.createLinearGradient(0, 0, w, 0);
    grad.addColorStop(0.00, '#ff007f');
    grad.addColorStop(0.25, '#ff8c00');
    grad.addColorStop(0.50, '#fee440');
    grad.addColorStop(0.75, '#00bbf9');
    grad.addColorStop(1.00, '#00f5d4');
    eqCtx.strokeStyle = grad;

    eqCtx.beginPath();
    const sliceWidth = w / (wavePoints - 1);
    for (let i = 0; i < wavePoints; i++) {
      const y = (h / 2) + smoothedWave[i] * (h * 0.36 * oscHeight);
      const x = i * sliceWidth;
      if (i === 0) eqCtx.moveTo(x, y);
      else eqCtx.lineTo(x, y);
    }
    eqCtx.stroke();
  } else if (vizMode === 'radial') {
    const centerY = h * 0.56;
    const maxAmp = h * 0.34 * oscHeight;
    const strands = 9;
    const halfPoints = 36;
    const totalPoints = halfPoints * 2 - 1;

    if (!smoothedEnv || smoothedEnv.length !== halfPoints) {
      smoothedEnv = new Float32Array(halfPoints);
    }

    const baseGrad = eqCtx.createLinearGradient(0, 0, w, 0);
    baseGrad.addColorStop(0.0, 'rgba(0, 187, 249, 0.25)');
    baseGrad.addColorStop(0.5, 'rgba(255, 0, 127, 0.55)');
    baseGrad.addColorStop(1.0, 'rgba(0, 245, 212, 0.25)');
    eqCtx.strokeStyle = baseGrad;
    eqCtx.lineWidth = 1.2;
    eqCtx.beginPath();
    eqCtx.moveTo(0, centerY);
    eqCtx.lineTo(w, centerY);
    eqCtx.stroke();

    const binStep = Math.max(1, Math.floor((bufferLength * 0.45) / halfPoints));
    for (let p = 0; p < halfPoints; p++) {
      let sum = 0;
      for (let j = 0; j < binStep; j++) sum += freqData[p * binStep + j] || 0;
      let norm = (sum / binStep) / 255;
      norm = norm <= noiseGatePct ? 0 : (norm - noiseGatePct) / (1 - noiseGatePct);
      const edgeTaper = Math.cos((p / (halfPoints - 1)) * (Math.PI * 0.45));
      const targetVal = norm * Math.pow(edgeTaper, 0.45);
      smoothedEnv[p] += (targetVal - smoothedEnv[p]) * motionRate;
    }

    for (let s = strands - 1; s >= 0; s--) {
      const depthRatio = s / (strands - 1);
      const phaseOffset = s * 0.55 + oscPhase;
      const scale = 1 - depthRatio * 0.38;
      const xShift = (depthRatio - 0.5) * 18;
      const alpha = 0.88 - depthRatio * 0.62;

      const waveGrad = eqCtx.createLinearGradient(0, 0, w, 0);
      waveGrad.addColorStop(0.0, `rgba(255, 0, 127, ${alpha})`);
      waveGrad.addColorStop(0.30, `rgba(255, 140, 0, ${alpha})`);
      waveGrad.addColorStop(0.50, `rgba(0, 245, 212, ${alpha})`);
      waveGrad.addColorStop(0.70, `rgba(255, 140, 0, ${alpha})`);
      waveGrad.addColorStop(1.0, `rgba(255, 0, 127, ${alpha})`);

      eqCtx.strokeStyle = waveGrad;
      eqCtx.lineWidth = s === 0 ? 1.8 : 1.05;

      eqCtx.beginPath();
      for (let idx = 0; idx < totalPoints; idx++) {
        const distFromCenter = Math.abs(idx - (halfPoints - 1));
        const px = (idx / (totalPoints - 1)) * w + xShift;
        const harmonic = 0.72 + 0.28 * Math.sin(distFromCenter * 0.42 + phaseOffset);
        const py = centerY - smoothedEnv[distFromCenter] * maxAmp * scale * harmonic;
        if (idx === 0) eqCtx.moveTo(px, py);
        else eqCtx.lineTo(px, py);
      }
      eqCtx.stroke();

      eqCtx.save();
      eqCtx.globalAlpha = 0.42;
      eqCtx.beginPath();
      for (let idx = 0; idx < totalPoints; idx++) {
        const distFromCenter = Math.abs(idx - (halfPoints - 1));
        const px = (idx / (totalPoints - 1)) * w + xShift;
        const harmonic = 0.72 + 0.28 * Math.sin(distFromCenter * 0.42 + phaseOffset);
        const py = centerY + smoothedEnv[distFromCenter] * (maxAmp * 0.58) * scale * harmonic;
        if (idx === 0) eqCtx.moveTo(px, py);
        else eqCtx.lineTo(px, py);
      }
      eqCtx.stroke();
      eqCtx.restore();
    }
  } else if (vizMode === 'tunnel') {
    const ringCount = eqCanvas.clientWidth < 520 ? 44 : 68;
    if (!smoothedTunnel || smoothedTunnel.length !== ringCount) {
      smoothedTunnel = new Float32Array(ringCount);
    }

    const bgGlow = eqCtx.createRadialGradient(w * 0.5, h * 0.5, 10, w * 0.5, h * 0.5, w * 0.55);
    bgGlow.addColorStop(0, 'rgba(255, 0, 127, 0.16)');
    bgGlow.addColorStop(1, 'rgba(3, 4, 7, 0)');
    eqCtx.fillStyle = bgGlow;
    eqCtx.fillRect(0, 0, w, h);

    const sampleStride = Math.max(1, Math.floor(timeData.length / ringCount));
    const scrollOffset = Math.floor((oscPhase * 14) % ringCount);

    for (let i = 0; i < ringCount; i++) {
      const srcIdx = ((i + scrollOffset) % ringCount) * sampleStride;
      let rawV = Math.abs((timeData[srcIdx] - 128) / 128);
      if (rawV < noiseGatePct * 0.4) rawV = 0;
      smoothedTunnel[i] += (rawV - smoothedTunnel[i]) * motionRate;
    }

    eqCtx.save();
    eqCtx.globalCompositeOperation = 'lighter';

    const centerY = h / 2;
    const baseRadiusY = h * 0.22;

    for (let i = 0; i < ringCount; i++) {
      const posNorm = (i / (ringCount - 1)) * 2 - 1;
      const x = (i / (ringCount - 1)) * w;

      const energy = smoothedTunnel[i];
      const waveRipple = 0.85 + 0.15 * Math.sin(i * 0.35 + oscPhase);
      const radiusY = Math.min(h * 0.46, (baseRadiusY * 0.55 + energy * h * 0.42 * oscHeight) * waveRipple);

      const perspectiveFactor = Math.pow(Math.abs(posNorm), 1.15);
      const radiusX = Math.max(1.5, radiusY * 0.68 * perspectiveFactor);

      const colorWave = Math.sin(i * 0.48 - oscPhase * 1.4);
      const isCyan = colorWave > 0;
      const strokeColor = isCyan ? 'rgba(0, 245, 212, 0.72)' : 'rgba(255, 0, 127, 0.72)';
      const glowColor = isCyan ? '#00bbf9' : '#ff007f';

      eqCtx.strokeStyle = strokeColor;
      eqCtx.shadowColor = glowColor;
      eqCtx.shadowBlur = 10 + energy * 14;
      eqCtx.lineWidth = Math.abs(posNorm) < 0.08 ? 2.4 : 1.6;

      eqCtx.beginPath();
      eqCtx.ellipse(x, centerY, radiusX, Math.max(4, radiusY), 0, 0, Math.PI * 2);
      eqCtx.stroke();
    }

    eqCtx.restore();
  } else if (vizMode === 'grid3d') {
    const cols = eqCanvas.clientWidth < 520 ? 18 : 28;
    const rows = 28;
    gridScroll += 0.24 * oscSpeed;
    const rowShift = Math.floor(gridScroll);
    const subScroll = gridScroll - rowShift;

    const colEnergy = new Float32Array(cols);
    const halfCols = cols / 2;
    const binStep = Math.max(1, Math.floor((bufferLength * 0.45) / halfCols));
    for (let c = 0; c < cols; c++) {
      const distFromCenter = Math.min(halfCols - 1, Math.floor(Math.abs(c - (cols - 1) / 2)));
      let sum = 0;
      for (let j = 0; j < binStep; j++) sum += freqData[distFromCenter * binStep + j] || 0;
      let norm = (sum / binStep) / 255;
      norm = norm <= noiseGatePct ? 0 : (norm - noiseGatePct) / (1 - noiseGatePct);
      colEnergy[c] = Math.min(1, norm * (0.65 + 0.35 * oscHeight));
    }

    const horizonY = h * 0.14;
    const floorSpan = h - horizonY;
    const centerX = w / 2;

    function projectStarWarsRow(t) {
      const perspScale = 1 - t * 0.86;
      const y = horizonY + floorSpan * perspScale;
      const spread = 1.25 * perspScale;
      const fade = Math.pow(1 - t, 1.35);
      return { y, spread, fade };
    }

    for (let r = 0; r < rows; r++) {
      const t0 = Math.max(0, (r + subScroll) / rows);
      const t1 = Math.min(1, (r + 1 + subScroll) / rows);
      if (t0 >= 1) continue;

      const p0 = projectStarWarsRow(t0);
      const p1 = projectStarWarsRow(t1);
      const depthRow = r - rowShift;

      for (let c = 0; c < cols; c++) {
        const u0 = (c / cols) * 2 - 1;
        const u1 = ((c + 1) / cols) * 2 - 1;

        const x00 = centerX + u0 * (w * 0.5) * p0.spread;
        const x10 = centerX + u1 * (w * 0.5) * p0.spread;
        const x11 = centerX + u1 * (w * 0.5) * p1.spread;
        const x01 = centerX + u0 * (w * 0.5) * p1.spread;

        const hash = Math.abs(Math.sin(c * 12.9898 + depthRow * 78.233) * 43758.5453);
        const rand = hash - Math.floor(hash);
        const energy = colEnergy[c];

        const isLit = rand < (0.28 + energy * 0.68);
        const colorIdx = Math.floor(rand * GRID_PALETTE.length) % GRID_PALETTE.length;

        eqCtx.beginPath();
        eqCtx.moveTo(x00, p0.y);
        eqCtx.lineTo(x10, p0.y);
        eqCtx.lineTo(x11, p1.y);
        eqCtx.lineTo(x01, p1.y);
        eqCtx.closePath();

        if (isLit) {
          eqCtx.fillStyle = GRID_PALETTE[colorIdx];
          eqCtx.globalAlpha = (0.22 + energy * 0.78) * p0.fade;
          eqCtx.fill();
        } else {
          eqCtx.fillStyle = 'rgba(15, 23, 42, 0.45)';
          eqCtx.globalAlpha = 0.55 * p0.fade;
          eqCtx.fill();
        }

        eqCtx.globalAlpha = 0.85 * p0.fade;
        eqCtx.strokeStyle = '#030407';
        eqCtx.lineWidth = Math.max(0.6, p0.fade * 2.0);
        eqCtx.stroke();
      }
    }
    eqCtx.globalAlpha = 1.0;
  } else if (vizMode === 'lava') {
    let bassSum = 0;
    for (let i = 1; i <= 14; i++) bassSum += freqData[i] || 0;
    let bassNorm = (bassSum / 14) / 255;
    bassNorm = bassNorm <= noiseGatePct ? 0 : (bassNorm - noiseGatePct) / (1 - noiseGatePct);

    const baseHeat = eqCtx.createLinearGradient(0, h, 0, h * 0.45);
    baseHeat.addColorStop(0, `rgba(255, 0, 127, ${0.18 + bassNorm * 0.25})`);
    baseHeat.addColorStop(1, 'rgba(3, 4, 7, 0)');
    eqCtx.fillStyle = baseHeat;
    eqCtx.fillRect(0, 0, w, h);

    eqCtx.save();
    eqCtx.globalCompositeOperation = 'lighter';

    for (let i = 0; i < lavaBlobs.length; i++) {
      const b = lavaBlobs[i];
      const binVal = (freqData[2 + b.bandIdx * 3] || 0) / 255;
      const energy = binVal <= noiseGatePct ? 0 : (binVal - noiseGatePct) / (1 - noiseGatePct);

      b.yNorm += b.vy * (0.4 + oscSpeed * 0.85);
      if (b.yNorm > 0.94) {
        b.yNorm = 0.94;
        b.vy = -Math.abs(b.vy);
      } else if (b.yNorm < 0.06) {
        b.yNorm = 0.06;
        b.vy = Math.abs(b.vy);
      }

      const swayX = Math.sin(oscPhase * 0.55 + b.wobbleSeed) * 0.06;
const cx = (b.xNorm + swayX) * w;
const cy = h - b.yNorm * h;
const pulseR = (b.baseR + energy * 26 * oscHeight + bassNorm * 14) * (w / 700);
const rx = Math.max(12, pulseR * (1 + 0.18 * Math.sin(oscPhase + b.wobbleSeed)));
const ry = Math.max(12, pulseR * (1 + 0.22 * Math.cos(oscPhase * 0.8 + b.wobbleSeed)));
const blobGrad = eqCtx.createRadialGradient(cx, cy, rx * 0.12, cx, cy, Math.max(rx, ry));
blobGrad.addColorStop(0.0, b.core);
blobGrad.addColorStop(0.65, b.edge);
blobGrad.addColorStop(1.0, 'rgba(3, 4, 7, 0)');
eqCtx.fillStyle = blobGrad;
eqCtx.beginPath();
eqCtx.ellipse(cx, cy, rx, ry, Math.sin(oscPhase * 0.3 + b.wobbleSeed) * 0.4, 0, Math.PI * 2);
eqCtx.fill();
}
eqCtx.restore();
} else if (vizMode === 'sphere') {
const cx = w / 2;
const cy = h / 2;
const baseR = Math.min(w, h) * 0.24;
const spikes = 96;
const radialStep = Math.max(1, Math.floor((bufferLength * 0.45) / spikes));
for (let i = 0; i < spikes; i++) {
let sum = 0;
for (let j = 0; j < radialStep; j++) sum += freqData[i * radialStep + j] || 0;
let norm = (sum / radialStep) / 255;
norm = norm <= noiseGatePct ? 0 : (norm - noiseGatePct) / (1 - noiseGatePct);
const angle = (i / spikes) * Math.PI * 2 - Math.PI / 2 + oscPhase * 0.15;
const spikeLen = norm * (Math.min(w, h) * 0.23) * (0.65 + 0.35 * oscHeight);
eqCtx.strokeStyle = getRetro90sBandColor(norm);
eqCtx.lineWidth = 2.6;
eqCtx.beginPath();
eqCtx.moveTo(cx + Math.cos(angle) * baseR, cy + Math.sin(angle) * baseR);
eqCtx.lineTo(cx + Math.cos(angle) * (baseR + spikeLen), cy + Math.sin(angle) * (baseR + spikeLen));
eqCtx.stroke();
}}
}
function renderLoop() {
if (!isRunning) return;
requestAnimationFrame(renderLoop);
const bufferLength = analyser.frequencyBinCount;
const freqData = new Uint8Array(bufferLength);
const timeData = new Uint8Array(analyser.fftSize);
analyser.getByteFrequencyData(freqData);
analyser.getByteTimeDomainData(timeData);
detectBeat(freqData);
updateBeatLedDecay();
updateKeyFromSpectrum(freqData, audioCtx.sampleRate, analyser.fftSize);
drawMainVisualizer(freqData, timeData, bufferLength);
}
async function startStream(useSystemAudio) {
if (currentStream) currentStream.getTracks().forEach(t => t.stop());
try {
let stream;
if (useSystemAudio) {
stream = await navigator.mediaDevices.getDisplayMedia({
video: true,
audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false }
});
stream.getVideoTracks().forEach(t => t.stop());
if (stream.getAudioTracks().length === 0) throw new Error('No system audio shared.');
} else {
stream = await navigator.mediaDevices.getUserMedia({
audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 }
});
}
currentStream = stream;
if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
if (audioCtx.state === 'suspended') await audioCtx.resume();
const source = audioCtx.createMediaStreamSource(stream);
gainNode = audioCtx.createGain();
gainNode.gain.value = inputGain;
analyser = audioCtx.createAnalyser();
analyser.fftSize = 4096;
analyser.smoothingTimeConstant = 0.52;
source.connect(gainNode);
gainNode.connect(analyser);
if ('wakeLock' in navigator) {
try { await navigator.wakeLock.request('screen'); } catch (_) {}
}
resetStats();
isRunning = true;
micBtn.textContent = useSystemAudio ? 'Start Mic' : 'Mic Active';
micBtn.classList.toggle('listening', !useSystemAudio);
statusBar.textContent = useSystemAudio ? 'Active: Capturing direct computer audio.' : 'Active: Listening via microphone.';
renderLoop();} catch (err) {
statusBar.textContent = `Audio error: ${err.message}`;
}
}
micBtn.addEventListener('click', () => startStream(false));
sysBtn.addEventListener('click', () => startStream(true));
resizeCanvases();

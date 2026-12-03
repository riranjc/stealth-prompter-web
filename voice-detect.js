// Stealth Prompter — speech/pause detection from microphone level.
// Pure logic (no DOM, no audio APIs) so it can be tested on its own:
//   node scripts/test-voice.js
'use strict';

(function (root) {
  const FRAME_WINDOW = 8;   // frames looked at together (~240 ms at 30 ms per frame)
  const MIN_LOUD = 3;       // loud frames in that window needed to count as speech (~90 ms)
  const MIN_THRESHOLD = 0.004; // absolute floor so a very quiet room can't trigger on hiss

  function createDetector() {
    return { floor: 0.002, recent: [], lastVoice: -Infinity, speaking: false, threshold: MIN_THRESHOLD };
  }

  // Feed one frame. rms: loudness of the frame (0..1); now: ms timestamp;
  // sens: 1..10 (higher = reacts to quieter speech); holdMs: silence needed to count as a pause.
  function update(d, rms, now, sens, holdMs) {
    // Track the room's background level: drop fast in quiet moments, rise only slowly,
    // so steady noise (fan, air-con) is ignored but speech isn't mistaken for noise.
    d.floor = rms < d.floor ? d.floor * 0.9 + rms * 0.1 : d.floor * 0.999 + rms * 0.001;
    d.floor = Math.min(Math.max(d.floor, 0.0004), 0.05);
    // Sensitivity 1 → speech must be 6.25x the background, 10 → 2.2x (never so low that noise counts).
    const ratio = 6.7 - Math.min(10, Math.max(1, sens)) * 0.45;
    d.threshold = Math.max(d.floor * ratio, MIN_THRESHOLD);

    d.recent.push(rms > d.threshold);
    if (d.recent.length > FRAME_WINDOW) d.recent.shift();
    let loud = 0;
    for (const x of d.recent) if (x) loud++;
    // Sustained sound counts as speech; a single click, tap or cough-pop does not.
    if (loud >= MIN_LOUD) d.lastVoice = now;
    d.speaking = now - d.lastVoice < holdMs;
    return d.speaking;
  }

  // Speed multiplier easing: speed up gently, stop quickly, and land exactly on 0.
  function easeGate(gate, target, dt) {
    const rate = target > gate ? 6 : 12;
    gate += (target - gate) * Math.min(1, dt * rate);
    if (target === 0 && gate < 0.02) gate = 0;
    if (target === 1 && gate > 0.98) gate = 1;
    return gate;
  }

  const api = { createDetector, update, easeGate };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.VoiceDetect = api;
})(typeof window !== 'undefined' ? window : globalThis);

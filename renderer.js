// Stealth Prompter — renderer (UI, scrolling, settings, resize)
'use strict';

const $ = (s) => document.querySelector(s);
const api = window.tp || null; // null when running as the web app (iPad / browser)
const isWeb = !api;
const isTouch = matchMedia('(pointer: coarse)').matches;
if (isWeb) document.body.classList.add('web');
if (isTouch) document.body.classList.add('touch');
// "Follow my words" needs the browser's speech recognition (Safari on iPad/Mac, Chrome, Edge).
// Electron has the API but no working speech service, so the desktop app keeps talk-to-scroll.
const SpeechRec = isWeb ? (window.SpeechRecognition || window.webkitSpeechRecognition || null) : null;

const SAMPLE = `# Intro
Hi everyone, and welcome back to the channel.

Today I'm going to show you something practical that you can start using straight away.

# Main point
Write your script here. Press the pencil button to edit it, or open a .txt file.

Use the + and − buttons to change the scroll speed, and A+ / A− to change the text size.

# Wrap-up
Drag any edge or corner to resize the window, and pick a shape in Settings.

Thanks for watching — see you in the next one.`;

const DEFAULTS = {
  shape: 'rounded', radius: 24,
  bgColor: '#000000', bgAlpha: 0.72,
  textColor: '#ffffff', cueColor: '#ffd54a',
  fontFamily: 'system', fontWeight: 500, fontSize: 42, lineHeight: 1.45, padding: 32, align: 'left',
  speed: 5, countdown: 3,
  guide: true, guidePos: 33, fade: true, outline: false, mirror: false,
  autoHide: true, protect: true, skipTaskbar: false,
  voice: true, voiceMode: 'words', voiceSens: 6, voiceHold: 0.7,
  uiScale: 1,
  pipShape: 'classic', pipLines: 5, pipDelay: 10
};

// Fonts that ship with macOS and/or Windows, each with a sensible fallback on the other OS.
const FONTS = {
  system: 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
  rounded: 'ui-rounded, "SF Pro Rounded", "Segoe UI Variable Display", "Segoe UI", system-ui, sans-serif',
  humanist: '"Avenir Next", Avenir, "Segoe UI", "Trebuchet MS", sans-serif',
  helvetica: '"Helvetica Neue", Helvetica, Arial, sans-serif',
  verdana: 'Verdana, Geneva, sans-serif',
  trebuchet: '"Trebuchet MS", "Lucida Grande", sans-serif',
  serif: 'Georgia, "Times New Roman", serif',
  bookish: 'Charter, "Iowan Old Style", Palatino, "Palatino Linotype", "Book Antiqua", Georgia, serif',
  mono: 'ui-monospace, "SF Mono", Menlo, Consolas, "Courier New", monospace'
};

const FIELDS = [
  { k: 'shape', label: 'Shape', type: 'select', options: [['rect', 'Rectangle'], ['rounded', 'Rounded'], ['pill', 'Pill'], ['ellipse', 'Ellipse / bubble']] },
  { k: 'radius', label: 'Corner radius', type: 'range', min: 0, max: 120, step: 1 },
  { k: 'bgAlpha', label: 'Background opacity', type: 'range', min: 0, max: 1, step: 0.05 },
  { k: 'bgColor', label: 'Background colour', type: 'color' },
  { k: 'textColor', label: 'Text colour', type: 'color' },
  { k: 'cueColor', label: 'Cue (#) colour', type: 'color' },
  { k: 'fontFamily', label: 'Font', type: 'select', options: [['system', 'System'], ['rounded', 'Rounded'], ['humanist', 'Avenir / Segoe'], ['helvetica', 'Helvetica / Arial'], ['verdana', 'Verdana (very legible)'], ['trebuchet', 'Trebuchet'], ['serif', 'Georgia'], ['bookish', 'Charter / Palatino'], ['mono', 'Monospace']] },
  { k: 'fontWeight', label: 'Text weight', type: 'select', options: [['300', 'Light'], ['400', 'Regular'], ['500', 'Medium'], ['600', 'Semibold'], ['700', 'Bold']] },
  { k: 'fontSize', label: 'Text size', type: 'range', min: 14, max: 120, step: 1 },
  { k: 'lineHeight', label: 'Line spacing', type: 'range', min: 1, max: 2.2, step: 0.05 },
  { k: 'padding', label: 'Side margin', type: 'range', min: 0, max: 160, step: 2 },
  { k: 'align', label: 'Alignment', type: 'select', options: [['left', 'Left'], ['center', 'Centre']] },
  { k: 'speed', label: 'Scroll speed', type: 'range', min: 0.5, max: 20, step: 0.5 },
  { k: 'countdown', label: 'Countdown (s)', type: 'range', min: 0, max: 10, step: 1 },
  { k: 'voice', label: 'Voice-controlled scroll', type: 'checkbox' },
  { k: 'voiceMode', label: 'Voice scrolling', type: 'select', needsSpeech: true, options: [['words', 'Follow my words'], ['level', 'Scroll while I talk']] },
  { k: 'voiceSens', label: 'Mic sensitivity', type: 'range', min: 1, max: 10, step: 1 },
  { k: 'voiceHold', label: 'Pause after silence (s)', type: 'range', min: 0.2, max: 3, step: 0.1 },
  { k: 'guidePos', label: 'Reading line', type: 'range', min: 10, max: 80, step: 1 },
  { k: 'guide', label: 'Show reading line', type: 'checkbox' },
  { k: 'fade', label: 'Fade edges', type: 'checkbox' },
  { k: 'outline', label: 'Text outline', type: 'checkbox' },
  { k: 'mirror', label: 'Mirror (glass rig)', type: 'checkbox' },
  { k: 'pipShape', label: 'PiP window shape', type: 'select', pip: true, options: [['classic', '4:3 (balanced)'], ['wide', '16:9 (wide)'], ['tall', '3:4 (tall, for portrait)']] },
  { k: 'pipLines', label: 'PiP lines shown', type: 'range', min: 2, max: 8, step: 1, pip: true },
  { k: 'pipDelay', label: 'PiP countdown (s)', type: 'range', min: 3, max: 30, step: 1, pip: true },
  { k: 'uiScale', label: 'Controls size', type: 'range', min: 0.8, max: 1.6, step: 0.1 },
  { k: 'autoHide', label: 'Auto-hide controls', type: 'checkbox' },
  { k: 'skipTaskbar', label: 'Hide taskbar / Dock icon', type: 'checkbox' , desktop: true },
  { k: 'protect', label: 'Hide from screen share', type: 'checkbox', warn: true , desktop: true }
];

// ---------- State ----------
function loadJSON(key, fallback) {
  try { const v = localStorage.getItem(key); return v ? JSON.parse(v) : fallback; } catch { return fallback; }
}
let settings = { ...DEFAULTS, ...loadJSON('tp.settings', {}) };
let script = (() => { try { return localStorage.getItem('tp.script') ?? SAMPLE; } catch { return SAMPLE; } })();

let playing = false;
let pos = 0;              // fractional scroll position (px)
let lastT = 0;
let countdownTimer = null;
let clickThrough = false;
let gate = 1;             // 0..1 speed multiplier used by voice control
let muted = false;        // mic muted: text holds still until unmuted (not saved between sessions)

const shell = $('#shell'), scroller = $('#scroller'), content = $('#content');
const root = document.documentElement;

// ---------- Rendering ----------
const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// Each spoken word is wrapped in <span class="w"> so "Follow my words" can find it on screen.
// Cue lines (# …) are labels, not read aloud, so they're left out of the word list.
let wordEls = [], tracker = WordTracker.createTracker([]);
function renderScript() {
  const paras = script.replace(/\r\n/g, '\n').split(/\n\s*\n/);
  const norm = [];
  content.innerHTML = paras.map((p) => {
    const lines = p.split('\n').map((l) => {
      if (/^\s*#/.test(l)) return `<span class="cue">${esc(l.replace(/^\s*#+\s*/, ''))}</span>`;
      return l.split(/(\s+)/).map((tok) => {
        const n = tok.trim() ? WordTracker.normalizeToken(tok) : '';
        if (!n) return esc(tok);
        norm.push(n);
        return `<span class="w">${esc(tok)}</span>`;
      }).join('');
    });
    return `<p>${lines.join('<br>')}</p>`;
  }).join('');
  wordEls = [...content.querySelectorAll('.w')];
  tracker = WordTracker.createTracker(norm);
  saidUpTo = 0; stageA = null;
  clampPos(); applyPos();
  syncCursorFromPos();
}

// ---------- Follow my words ----------
const followingWords = () => !!(SpeechRec && settings.voice && settings.voiceMode === 'words');
const guideY = () => scroller.clientHeight * settings.guidePos / 100;
let saidUpTo = 0;
// Dim the words already said, so your eye lands on the next one.
function markSaid(n) {
  const a = Math.min(saidUpTo, n), b = Math.max(saidUpTo, n);
  for (let i = a; i < b && i < wordEls.length; i++) wordEls[i].classList.toggle('said', i < n);
  saidUpTo = n;
}
// Where the text should be scrolled so the next word to say sits on the reading line.
function wordTargetPos() {
  const el = wordEls[Math.min(tracker.cursor, wordEls.length - 1)];
  if (!el) return pos;
  return Math.min(maxPos(), Math.max(0, el.offsetTop - guideY() + 2));
}
// After a manual scroll, jump or resize: carry on from the word now on the reading line.
function syncCursorFromPos() {
  if (!wordEls.length) return;
  const y = pos + guideY() - linePx() / 2;
  let lo = 0, hi = wordEls.length;
  while (lo < hi) { const m = (lo + hi) >> 1; if (wordEls[m].offsetTop < y) lo = m + 1; else hi = m; }
  tracker.cursor = lo;
  markSaid(lo);
}

function hexToRgba(hex, a) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
}

function applySettings(save = true) {
  const s = settings;
  root.style.setProperty('--fs', s.fontSize + 'px');
  root.style.setProperty('--lh', s.lineHeight);
  root.style.setProperty('--pad', s.padding + 'px');
  root.style.setProperty('--radius', s.radius + 'px');
  root.style.setProperty('--bg', hexToRgba(s.bgColor, s.bgAlpha));
  root.style.setProperty('--text', s.textColor);
  root.style.setProperty('--cue', s.cueColor);
  root.style.setProperty('--guidePos', s.guidePos);
  root.style.setProperty('--font', FONTS[s.fontFamily] || FONTS.system);
  root.style.setProperty('--fw', s.fontWeight || 500);
  root.style.setProperty('--ui-scale', s.uiScale || 1);

  shell.classList.remove('shape-rect', 'shape-rounded', 'shape-pill', 'shape-ellipse');
  shell.classList.add('shape-' + s.shape);
  shell.classList.toggle('align-center', s.align === 'center');
  shell.classList.toggle('show-guide', !!s.guide);
  shell.classList.toggle('fade', !!s.fade);
  shell.classList.toggle('outline', !!s.outline);
  shell.classList.toggle('mirror', !!s.mirror);
  if (!s.autoHide) shell.classList.add('show-bar');
  stageA = null;

  $('#speedLabel').textContent = s.speed.toFixed(1);
  const badge = $('#shieldBadge');
  badge.classList.toggle('ok', !!s.protect); badge.classList.toggle('bad', !s.protect);
  badge.textContent = s.protect ? '● Hidden' : '● VISIBLE';
  badge.title = s.protect ? 'Excluded from screen sharing / recording' : 'Warning: this window WILL appear in screen shares';

  shell.classList.toggle('voice-on', !!s.voice);
  $('#btnVoice').classList.toggle('on', !!s.voice);
  $('#btnVoice').textContent = SpeechRec && s.voiceMode === 'words' ? 'Words' : 'Mic';
  $('#btnVoice').title = SpeechRec && s.voiceMode === 'words'
    ? 'Follow my words: scrolls to the word you are saying (V)' : 'Voice control: scroll only while you speak (V · Ctrl+Alt+V)';
  syncVoice();

  if (api) { api.setProtection(!!s.protect); api.setSkipTaskbar(!!s.skipTaskbar); }
  if (save) { try { localStorage.setItem('tp.settings', JSON.stringify(s)); } catch { /* ignore */ } }
  syncForm();
  requestAnimationFrame(() => { clampPos(); applyPos(); });
}

function set(key, value) { settings[key] = value; applySettings(); }

// ---------- Scrolling ----------
const maxPos = () => Math.max(0, scroller.scrollHeight - scroller.clientHeight);
const linePx = () => settings.fontSize * settings.lineHeight;
// ~5 → about 150 words per minute at default sizes; scales with text size.
const pxPerSec = () => settings.speed * linePx() * 0.07;

function clampPos() { pos = Math.min(Math.max(0, pos), maxPos()); }
function applyPos() {
  scroller.scrollTop = pos;
  const m = maxPos();
  $('#progressFill').style.width = (m ? (pos / m) * 100 : 0) + '%';
}

function tick(t) {
  if (!playing) return;
  const dt = lastT ? Math.min(0.1, (t - lastT) / 1000) : 0;
  lastT = t;
  // Voice mode: ease the speed toward 1 while speaking, toward 0 when silent.
  // Muted → always hold still. Voice control → move only while speech was heard recently
  // (and the mic analysis is actually running; stale data counts as silence).
  if (followingWords()) {
    // Glide toward the word you're on; hold still while muted or off-script.
    if (!muted && !drag) pos += (wordTargetPos() - pos) * Math.min(1, dt * 5);
    if (tracker.cursor >= tracker.words.length && tracker.words.length) {
      applyPos(); pause(); toast('End of script'); return;
    }
    applyPos();
    requestAnimationFrame(tick);
    return;
  }
  const fresh = performance.now() - voice.updatedAt < 400;
  const target = muted ? 0 : (!settings.voice ? 1 : (voice.speaking && fresh ? 1 : 0));
  gate = VoiceDetect.easeGate(gate, target, dt);
  pos += pxPerSec() * gate * dt;
  if (pos >= maxPos()) { pos = maxPos(); applyPos(); pause(); toast('End of script'); return; }
  applyPos();
  requestAnimationFrame(tick);
}

// ---------- Keep the screen on while playing (iPad / web) ----------
let wakeLock = null;
async function keepAwake(on) {
  if (!('wakeLock' in navigator)) return;
  try {
    if (on && !wakeLock) { wakeLock = await navigator.wakeLock.request('screen'); wakeLock.addEventListener('release', () => { wakeLock = null; }); }
    else if (!on && wakeLock) { await wakeLock.release(); wakeLock = null; }
  } catch { /* not allowed right now */ }
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && (playing || countdownTimer)) keepAwake(true);
  if (document.visibilityState === 'hidden' && playing) pause(); // don't scroll away while you're elsewhere
});
// Safari only lets audio analysis run after a tap, so wake it up on any touch or click.
function resumeAudio() { if (voice.ctx && voice.ctx.state === 'suspended') voice.ctx.resume().catch(() => {}); }
document.addEventListener('pointerdown', resumeAudio, true);
document.addEventListener('keydown', resumeAudio, true);

function startScrolling() {
  playing = true; lastT = 0; gate = settings.voice || muted ? 0 : 1;
  if (!settings.voice && !muted) toast('Fixed-speed scrolling — press V to scroll only while you talk', 2600);
  if (followingWords()) { syncCursorFromPos(); startListening(); toast('Following your words — just start reading', 2200); }
  $('#btnPlay').textContent = '❚❚';
  requestAnimationFrame(tick);
  scheduleBarHide();
}

function play() {
  if (playing || countdownTimer) return;
  resumeAudio(); keepAwake(true);
  if (pos >= maxPos() - 1) pos = 0;
  const n = settings.countdown | 0;
  if (n > 0 && pos < 2) {
    let left = n;
    const el = $('#countdown');
    el.textContent = left; el.classList.remove('hidden');
    $('#btnPlay').textContent = '❚❚';
    countdownTimer = setInterval(() => {
      left -= 1;
      if (left <= 0) {
        clearInterval(countdownTimer); countdownTimer = null;
        el.classList.add('hidden'); startScrolling();
      } else el.textContent = left;
    }, 1000);
  } else startScrolling();
}

function pause() {
  playing = false;
  keepAwake(false);
  stopListening();
  if (countdownTimer) { clearInterval(countdownTimer); countdownTimer = null; $('#countdown').classList.add('hidden'); }
  $('#btnPlay').textContent = '▶';
  showBar();
}

// While Picture-in-Picture is open, the controls here drive the floating video instead.
const toggle = () => (pip.active ? pipToggle() : (playing || countdownTimer ? pause() : play()));
const rewind = () => { pause(); pos = 0; applyPos(); syncCursorFromPos(); pipSeekToStage(); };
const jump = (lines) => { pos += lines * linePx(); clampPos(); applyPos(); syncCursorFromPos(); pipSeekToStage(); };
const changeSpeed = (d) => {
  set('speed', Math.min(20, Math.max(0.5, +(settings.speed + d).toFixed(1))));
  if (pip.url) pipVideo.playbackRate = pipRate();
  toast('Speed ' + settings.speed.toFixed(1));
};
const changeFont = (d) => {
  const ratio = pos / (maxPos() || 1);
  set('fontSize', Math.min(120, Math.max(14, settings.fontSize + d)));
  requestAnimationFrame(() => { pos = ratio * maxPos(); applyPos(); syncCursorFromPos(); });
};

function runCommand(c) {
  ({
    toggle, rewind,
    faster: () => changeSpeed(0.5),
    slower: () => changeSpeed(-0.5),
    back: () => jump(-3),
    forward: () => jump(3),
    fontUp: () => changeFont(2),
    fontDown: () => changeFont(-2),
    voice: () => { set('voice', !settings.voice); toast(settings.voice ? 'Voice control on' : 'Voice control off'); },
    mute: () => setMuted(!muted)
  }[c] || (() => {}))();
}

function setMuted(on) {
  muted = on;
  if (voice.stream) voice.stream.getAudioTracks().forEach((t) => { t.enabled = !on; });
  if (on) { const keep = playing; stopListening(); speech.want = keep; } else if (playing) startListening();
  shell.classList.toggle('muted', on);
  const b = $('#btnMute');
  b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on));
  toast(on ? 'Muted — text holds until you unmute (M · Ctrl+Alt+M)' : 'Unmuted', on ? 2200 : 1200);
}

const speech = { rec: null, want: false, lastHeard: 0, restartTimer: 0 };
function startListening() {
  speech.want = true;
  if (speech.rec || muted || !followingWords()) return;
  const rec = new SpeechRec();
  rec.continuous = true; rec.interimResults = true; rec.maxAlternatives = 1;
  rec.lang = settings.speechLang || navigator.language || 'en-US';
  rec.onresult = (e) => {
    // Use the most recent speech in this session (interim results arrive word by word).
    let text = '';
    for (let i = Math.max(0, e.results.length - 3); i < e.results.length; i++) text += ' ' + e.results[i][0].transcript;
    const before = tracker.cursor;
    WordTracker.update(tracker, text);
    if (tracker.cursor !== before) markSaid(tracker.cursor);
    speech.lastHeard = performance.now();
    shell.classList.add('voice-speaking');
  };
  rec.onerror = (e) => {
    if (e.error === 'not-allowed' || e.error === 'service-not-allowed') {
      speech.want = false;
      toast(isTouch ? 'Speech recognition is off. Allow Microphone and Speech Recognition for Safari in Settings, then reopen.' : 'Speech recognition was blocked. Allow the microphone for this site.', 5000);
      set('voiceMode', 'level');
    }
  };
  // Safari ends recognition after a pause or a minute; quietly restart while still playing.
  rec.onend = () => {
    speech.rec = null;
    if (speech.want && !muted && followingWords()) speech.restartTimer = setTimeout(startListening, 250);
  };
  try { rec.start(); speech.rec = rec; } catch { speech.rec = null; }
}
function stopListening() {
  speech.want = false;
  clearTimeout(speech.restartTimer);
  if (speech.rec) { const r = speech.rec; speech.rec = null; r.onend = null; try { r.abort(); } catch { /* ignore */ } }
  shell.classList.remove('voice-speaking');
}
setInterval(() => { // voice dot: green while words were heard in the last second
  if (followingWords() && performance.now() - speech.lastHeard > 1200) shell.classList.remove('voice-speaking');
}, 300);

// ---------- Voice control (local audio level detection, nothing recorded) ----------
const voice = { stream: null, ctx: null, analyser: null, buf: null, timer: 0, starting: false,
  det: VoiceDetect.createDetector(), speaking: false, updatedAt: 0 };

async function startVoice() {
  if (voice.stream || voice.starting) return;
  voice.starting = true;
  try {
    if (api && api.askMic && !(await api.askMic())) throw new Error('denied');
    voice.stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: false }
    });
  } catch (e) {
    voice.starting = false;
    toast(isWeb
      ? (isTouch ? 'No microphone access. Allow it in Settings › Apps › Safari › Microphone, then reopen.' : 'No microphone access. Allow it in your browser\'s site settings.')
      : 'No microphone access. Allow it in System Settings › Privacy & Security › Microphone.', 4500);
    settings.voice = false; applySettings();
    return;
  }
  const ctx = new AudioContext();
  const src = ctx.createMediaStreamSource(voice.stream);
  // Keep roughly the speech band so fans, hum and keyboard clicks matter less.
  const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 120;
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 3500;
  const an = ctx.createAnalyser(); an.fftSize = 1024;
  src.connect(hp); hp.connect(lp); lp.connect(an);
  Object.assign(voice, { ctx, analyser: an, buf: new Float32Array(an.fftSize), det: VoiceDetect.createDetector(), speaking: false, starting: false });
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  if (muted) voice.stream.getAudioTracks().forEach((t) => { t.enabled = false; });
  if (!settings.voice) return stopVoice(); // switched off while waiting for permission
  toast(playing ? 'Voice control on — just talk' : 'Voice control on — press Play, then just talk', 2500);
  clearInterval(voice.timer);
  // A timer, not requestAnimationFrame: keeps listening at a steady rate even while
  // another app (Zoom, Teams, OBS) has focus.
  voice.timer = setInterval(voiceLoop, 30);
}

function stopVoice() {
  clearInterval(voice.timer);
  if (voice.stream) voice.stream.getTracks().forEach((t) => t.stop());
  if (voice.ctx) voice.ctx.close().catch(() => {});
  Object.assign(voice, { stream: null, ctx: null, analyser: null, speaking: false, updatedAt: 0 });
  $('#vuFill').style.width = '0%';
  shell.classList.remove('voice-speaking');
}

function syncVoice() {
  const level = settings.voice && !followingWords();
  if (level && !voice.stream) startVoice();
  else if (!level && (voice.stream || voice.starting)) stopVoice();
  if (!followingWords()) stopListening();
  else if (playing) startListening();
  shell.classList.toggle('words-mode', followingWords());
}

function voiceLoop() {
  if (!voice.analyser) return;
  voice.analyser.getFloatTimeDomainData(voice.buf);
  let sum = 0;
  for (let i = 0; i < voice.buf.length; i++) sum += voice.buf[i] * voice.buf[i];
  // Muted: the mic track is disabled, and we treat it as silence regardless.
  const rms = muted ? 0 : Math.sqrt(sum / voice.buf.length);
  const now = performance.now();
  voice.speaking = VoiceDetect.update(voice.det, rms, now, settings.voiceSens, settings.voiceHold * 1000);
  voice.updatedAt = now;
  shell.classList.toggle('voice-speaking', voice.speaking);
  $('#vuFill').style.width = Math.min(100, (rms / (voice.det.threshold * 2.5)) * 100) + '%';
}

// ---------- Toast & control-bar auto-hide ----------
let toastTimer;
function toast(msg, ms = 1400) {
  const el = $('#toast');
  el.textContent = msg; el.classList.remove('hidden');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.add('hidden'), ms);
}

let barTimer;
const panelOpen = () => shell.classList.contains('panel-open');
function showBar() { shell.classList.add('show-bar'); scheduleBarHide(); }
function scheduleBarHide(delay) {
  clearTimeout(barTimer);
  if (!settings.autoHide) return;
  barTimer = setTimeout(() => { if (!panelOpen()) shell.classList.remove('show-bar'); }, delay ?? (playing ? 1500 : 3500));
}
document.addEventListener('mousemove', showBar);
document.addEventListener('mouseleave', () => scheduleBarHide(500));

// ---------- Panels ----------
function openPanel(id) {
  closePanels();
  pause();
  $(id).classList.remove('hidden');
  shell.classList.add('panel-open', 'show-bar');
}
function closePanels() {
  saveDraft();
  // Hand keyboard focus back to the prompter so shortcuts work right away.
  if (document.activeElement && document.activeElement.closest('.panel')) document.activeElement.blur();
  for (const id of ['#editor', '#settingsPanel', '#capPanel']) $(id).classList.add('hidden');
  shell.classList.remove('panel-open');
  $('#btnEdit').classList.remove('on'); $('#btnSettings').classList.remove('on');
  scheduleBarHide();
}

function updateWordCount() {
  const words = ($('#scriptInput').value.match(/[^\s#]+/g) || []).length;
  const mins = words / 150;
  $('#wordCount').textContent = `${words} words · ~${mins < 1 ? '<1' : Math.round(mins)} min at 150 wpm`;
}

function openEditor() {
  if (!$('#editor').classList.contains('hidden')) return commitEditor();
  openPanel('#editor');
  $('#btnEdit').classList.add('on');
  const ta = $('#scriptInput');
  ta.value = script; updateWordCount(); ta.focus();
}
function saveDraft() {
  if ($('#editor').classList.contains('hidden')) return;
  script = $('#scriptInput').value;
  try { localStorage.setItem('tp.script', script); } catch { /* ignore */ }
}
function commitEditor() {
  saveDraft();
  closePanels(); renderScript();
}
let draftTimer;
// Save as you type, and on quit, so an open editor never loses work.
window.addEventListener('beforeunload', saveDraft);

// ---------- Screen-share self-test ----------
async function runCaptureTest() {
  if (!api || !api.captureTest) return toast('The screen-share test needs the desktop app');
  openPanel('#capPanel');
  const verdict = $('#capVerdict'), img = $('#capImg'), box = $('#capBox');
  verdict.textContent = 'Capturing…'; img.removeAttribute('src'); box.style.display = 'none';
  const r = await api.captureTest();
  if (r.error === 'permission') {
    verdict.textContent = 'Needs permission: System Settings › Privacy & Security › Screen & System Audio Recording → allow Stealth Prompter, then restart it.';
    return;
  }
  if (r.error) { verdict.textContent = 'Could not capture: ' + r.error; return; }
  img.src = r.image;
  Object.assign(box.style, { display: 'block', left: r.rect.x * 100 + '%', top: r.rect.y * 100 + '%', width: r.rect.w * 100 + '%', height: r.rect.h * 100 + '%' });
  verdict.textContent = settings.protect
    ? 'Look inside the dashed box: you should see what is behind the prompter, not the prompter itself.'
    : 'Protection is OFF in Settings, so the prompter will appear in shares.';
}

// ---------- Settings form ----------
function buildForm() {
  const form = $('#settingsForm');
  form.innerHTML = '';
  for (const f of FIELDS) {
    if (f.desktop && isWeb) continue; // screen-share hiding etc. only exist in the desktop app
    if (f.needsSpeech && !SpeechRec) continue;
    if (f.pip && !pipSupported) continue;
    const row = document.createElement('label');
    row.className = 'field' + (f.warn ? ' warn' : '');
    const name = document.createElement('span'); name.textContent = f.label; row.appendChild(name);
    let input;
    if (f.type === 'select') {
      input = document.createElement('select');
      for (const [v, t] of f.options) { const o = document.createElement('option'); o.value = v; o.textContent = t; input.appendChild(o); }
      input.addEventListener('change', () => set(f.k, input.value));
    } else {
      input = document.createElement('input'); input.type = f.type;
      if (f.type === 'range') { input.min = f.min; input.max = f.max; input.step = f.step; input.addEventListener('input', () => set(f.k, parseFloat(input.value))); }
      if (f.type === 'color') input.addEventListener('input', () => set(f.k, input.value));
      if (f.type === 'checkbox') input.addEventListener('change', () => {
        if (f.k === 'protect' && !input.checked) toast('Warning: prompter will now be visible in screen shares', 2600);
        set(f.k, input.checked);
      });
    }
    input.dataset.key = f.k;
    row.appendChild(input);
    if (f.type === 'range') { const v = document.createElement('span'); v.className = 'val'; v.dataset.valFor = f.k; row.appendChild(v); }
    form.appendChild(row);
  }
  syncForm();
}

function syncForm() {
  document.querySelectorAll('#settingsForm [data-key]').forEach((el) => {
    const v = settings[el.dataset.key];
    if (el.type === 'checkbox') el.checked = !!v; else if (document.activeElement !== el) el.value = v;
  });
  document.querySelectorAll('[data-val-for]').forEach((el) => {
    const v = settings[el.dataset.valFor];
    el.textContent = Number.isInteger(v) ? v : (+v).toFixed(2).replace(/0$/, '');
  });
  const radiusRow = document.querySelector('[data-key="radius"]');
  if (radiusRow) radiusRow.closest('.field').style.opacity = settings.shape === 'rounded' ? 1 : 0.4;
}

async function buildShortcutList() {
  const el = $('#shortcutList');
  const names = { mute: 'Mute mic', toggle: 'Play/pause', faster: 'Faster', slower: 'Slower', back: 'Jump back', forward: 'Jump forward', rewind: 'Back to top', clickThrough: 'Click-through on/off', voice: 'Voice control on/off', showHide: 'Show/hide prompter' };
  let info = { shortcuts: {}, failedShortcuts: [], platform: '' };
  if (api) { try { info = await api.getInfo(); } catch { /* ignore */ } }
  if (isWeb) {
    el.innerHTML = `<div><b>Touch:</b> tap the text to play/pause · drag to scroll · double-tap to edit · tap near the top to show the controls</div>
      <div style="margin-top:4px"><b>Keyboard / page-turner pedal:</b> <kbd>Space</kbd> play/pause · <kbd>↑</kbd>/<kbd>↓</kbd> speed · <kbd>PgUp</kbd>/<kbd>PgDn</kbd> or <kbd>←</kbd>/<kbd>→</kbd> jump · <kbd>Home</kbd> top · <kbd>+</kbd>/<kbd>−</kbd> text size · <kbd>E</kbd> edit · <kbd>V</kbd> voice · <kbd>M</kbd> mute · <kbd>S</kbd> settings${pipSupported ? ' · <kbd>P</kbd> Picture-in-Picture' : ''}</div>
      ${pipSupported ? '<div style="margin-top:4px"><b>Picture-in-Picture:</b> put your starting line on the reading line and tap <b>PiP</b>. A countdown starts in the floating window: switch to your Camera (or Zoom, Teams…) before it ends and the script scrolls on top. Avoid pausing it while you are in the other app: iOS may then stop it until you come back here. Speed follows the speed set here; voice control can\'t run while you are in another app.</div>' : ''}`;
    return;
  }
  const global = Object.entries(info.shortcuts).map(([k, a]) =>
    `<kbd>${k.replace('Control', 'Ctrl').replace('Alt', info.platform === 'darwin' ? 'Option' : 'Alt')}</kbd> ${names[a] || a}${info.failedShortcuts.includes(k) ? ' <b style="color:#ff8a80">(in use by another app)</b>' : ''}`);
  el.innerHTML = `<div><b>Global hotkeys</b> (work while you're in Zoom/Teams/OBS): ${global.join(' · ') || 'n/a'}</div>
    <div style="margin-top:4px"><b>When focused:</b> <kbd>Space</kbd> play/pause · <kbd>↑</kbd>/<kbd>↓</kbd> speed · <kbd>PgUp</kbd>/<kbd>PgDn</kbd> jump · <kbd>Home</kbd> top · <kbd>+</kbd>/<kbd>−</kbd> text size · <kbd>E</kbd> edit · <kbd>V</kbd> voice control · <kbd>M</kbd> mute · <kbd>S</kbd> settings · <kbd>Esc</kbd> close · mouse wheel scrolls · double-click text to edit</div>`;
}

// ---------- Resize from any edge (works on transparent windows) ----------
const MIN_W = 220, MIN_H = 110;
document.querySelectorAll('.rh').forEach((h) => {
  h.addEventListener('pointerdown', async (e) => {
    if (!api) return;
    e.preventDefault();
    h.setPointerCapture(e.pointerId);
    const edge = h.dataset.edge, sx = e.screenX, sy = e.screenY;
    const start = await api.getBounds();
    if (!start) return;
    let pending = null, raf = 0;
    const onMove = (ev) => {
      const dx = ev.screenX - sx, dy = ev.screenY - sy;
      let { x, y, width, height } = start;
      if (edge.includes('e')) width = start.width + dx;
      if (edge.includes('s')) height = start.height + dy;
      if (edge.includes('w')) { width = start.width - dx; x = start.x + dx; }
      if (edge.includes('n')) { height = start.height - dy; y = start.y + dy; }
      if (width < MIN_W) { if (edge.includes('w')) x -= MIN_W - width; width = MIN_W; }
      if (height < MIN_H) { if (edge.includes('n')) y -= MIN_H - height; height = MIN_H; }
      pending = { x, y, width, height };
      if (!raf) raf = requestAnimationFrame(() => { raf = 0; if (pending) api.setBounds(pending); });
    };
    const onUp = () => {
      h.removeEventListener('pointermove', onMove);
      h.removeEventListener('pointerup', onUp);
      h.removeEventListener('pointercancel', onUp);
    };
    h.addEventListener('pointermove', onMove);
    h.addEventListener('pointerup', onUp);
    h.addEventListener('pointercancel', onUp);
  });
});
new ResizeObserver(() => { stageA = null; clampPos(); applyPos(); }).observe(scroller);

// ---------- Wiring ----------
$('#btnPlay').onclick = toggle;
$('#btnRewind').onclick = rewind;
$('#btnFaster').onclick = () => changeSpeed(0.5);
$('#btnSlower').onclick = () => changeSpeed(-0.5);
$('#btnFontUp').onclick = () => changeFont(2);
$('#btnFontDown').onclick = () => changeFont(-2);
$('#btnVoice').onclick = () => runCommand('voice');
$('#btnEdit').onclick = openEditor;
$('#btnEditDone').onclick = commitEditor;
$('#scriptInput').addEventListener('input', () => {
  updateWordCount();
  clearTimeout(draftTimer); draftTimer = setTimeout(saveDraft, 500);
});
$('#btnMute').onclick = () => runCommand('mute');
$('#btnCapTest').onclick = runCaptureTest;
$('#btnCapAgain').onclick = runCaptureTest;
$('#btnCapDone').onclick = closePanels;
$('#btnSettings').onclick = () => {
  if (!$('#settingsPanel').classList.contains('hidden')) return closePanels();
  openPanel('#settingsPanel'); $('#btnSettings').classList.add('on');
};
$('#btnSettingsDone').onclick = closePanels;
$('#btnReset').onclick = () => { settings = { ...DEFAULTS }; applySettings(); toast('Settings reset'); };
$('#stage').addEventListener('dblclick', (e) => { e.preventDefault(); if (playing || countdownTimer) pause(); openEditor(); });
$('#btnGhost').onclick = () => {
  if (!api) return toast('Click-through needs the desktop app');
  api.setClickThrough(true);
};
$('#btnMin').onclick = () => api && api.minimize();
$('#btnClose').onclick = () => api && api.quit();
$('#btnOpen').onclick = async () => {
  let text = null;
  if (api) text = await api.openFile();
  else {
    // Web/iPad: pick a file from Files, iCloud Drive, etc.
    text = await new Promise((resolve) => {
      const inp = document.createElement('input');
      inp.type = 'file'; inp.accept = '.txt,.md,text/plain,text/markdown';
      inp.onchange = () => { const f = inp.files && inp.files[0]; if (!f) return resolve(null); f.text().then(resolve, () => resolve(null)); };
      inp.click();
    });
  }
  if (text != null) { $('#scriptInput').value = text; updateWordCount(); saveDraft(); }
};
$('#btnSaveAs').onclick = async () => {
  const text = $('#scriptInput').value;
  if (api) { if (await api.saveFile(text)) toast('Saved'); return; }
  const file = new File([text], 'script.txt', { type: 'text/plain' });
  // iPad: the share sheet offers "Save to Files", AirDrop, Notes…
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file], title: 'Script' }); } catch { /* cancelled */ }
    return;
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file); a.download = 'script.txt'; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
};

// Drag the text with a finger (or mouse) to scroll by hand; a plain tap plays/pauses.
let drag = null, suppressClick = false;
$('#stage').addEventListener('pointerdown', (e) => {
  showBar();
  drag = { y: e.clientY, pos, moved: false, id: e.pointerId };
});
$('#stage').addEventListener('pointermove', (e) => {
  if (!drag || e.pointerId !== drag.id) return;
  const dy = e.clientY - drag.y;
  if (!drag.moved && Math.abs(dy) > 8) { drag.moved = true; $('#stage').setPointerCapture(e.pointerId); }
  if (drag.moved) { pos = drag.pos - dy; clampPos(); applyPos(); }
});
const endDrag = () => { if (drag && drag.moved) { suppressClick = true; syncCursorFromPos(); pipSeekToStage(); } drag = null; };
$('#stage').addEventListener('pointerup', endDrag);
$('#stage').addEventListener('pointercancel', endDrag);
$('#stage').addEventListener('click', () => { if (suppressClick) { suppressClick = false; return; } toggle(); });
$('#stage').addEventListener('wheel', (e) => {
  e.preventDefault();
  pos += e.deltaY; clampPos(); applyPos(); syncCursorFromPos(); pipSeekToStage();
}, { passive: false });

document.addEventListener('keydown', (e) => {
  const typing = /^(TEXTAREA|INPUT|SELECT)$/.test(document.activeElement?.tagName || '');
  if (e.key === 'Escape') { if (!$('#editor').classList.contains('hidden')) commitEditor(); else closePanels(); return; }
  if (typing) return;
  const k = e.key;
  if (k === ' ') { e.preventDefault(); toggle(); }
  else if (k === 'ArrowUp') changeSpeed(0.5);
  else if (k === 'ArrowDown') changeSpeed(-0.5);
  else if (k === 'PageUp' || k === 'ArrowLeft') jump(-3);
  else if (k === 'PageDown' || k === 'ArrowRight') jump(3);
  else if (k === 'Home') rewind();
  else if (k === '+' || k === '=') changeFont(2);
  else if (k === '-' || k === '_') changeFont(-2);
  else if (k === 'e' || k === 'E') openEditor();
  else if (k === 'v' || k === 'V') runCommand('voice');
  else if (k === 'm' || k === 'M') runCommand('mute');
  else if (k === 's' || k === 'S') $('#btnSettings').click();
  else if ((k === 'p' || k === 'P') && pipSupported) openPip();
});

if (api) {
  api.onCommand(runCommand);
  api.onState((s) => {
    if ('clickThrough' in s) {
      clickThrough = s.clickThrough;
      shell.classList.toggle('ghost', clickThrough);
      document.body.classList.toggle('ghost', clickThrough);
      if (clickThrough) { closePanels(); toast('Click-through on — Ctrl+Alt+T to exit', 2500); }
      else toast('Click-through off');
    }
  });
}

// ---------- Picture-in-Picture (iPhone / iPad, floats over the camera) ----------
// The script is turned into a scrolling video on the device (see pip.js), because iOS
// stops a page's own drawing once you switch to the Camera app; a real video keeps playing.
const PIP_SIZES = { classic: [768, 576], wide: [768, 432], tall: [576, 768] };
const pipVideo = $('#pipVideo');
const pipSupported = !!(isWeb && pipVideo && typeof VideoEncoder !== 'undefined' && typeof VideoFrame !== 'undefined' &&
  (document.pictureInPictureEnabled || typeof pipVideo.webkitSetPresentationMode === 'function'));
const pip = { url: null, key: '', layout: null, timeline: null, wps: 1, rendering: false, active: false, raf: 0 };
let stageA = null; // lines of the prompter that contain words: [{ start, top }]

function stageAnchors() {
  if (stageA) return stageA;
  stageA = [];
  let last = -1;
  for (let i = 0; i < wordEls.length; i++) {
    const t = wordEls[i].offsetTop;
    if (t !== last) { stageA.push({ start: i, top: t }); last = t; }
  }
  return stageA;
}
// Reading pace in words per second, from the speed setting (same pace as the prompter window).
function stageWps() {
  const A = stageAnchors();
  const perLine = A.length ? wordEls.length / A.length : 8;
  return settings.speed * 0.07 * perLine;
}
const pipRate = () => Math.min(4, Math.max(0.25, stageWps() / pip.wps));
function pipOptions() {
  const [W, H] = PIP_SIZES[settings.pipShape] || PIP_SIZES.classic;
  return {
    script, W, H, lines: settings.pipLines || 5, lineHeight: settings.lineHeight,
    font: FONTS[settings.fontFamily] || FONTS.system, weight: settings.fontWeight || 500,
    guidePos: settings.guidePos, align: settings.align, normalize: WordTracker.normalizeToken,
    bg: settings.bgColor, text: settings.textColor, cue: settings.cueColor, accent: '#4fc3f7',
    guide: !!settings.guide, mirror: !!settings.mirror, fade: !!settings.fade, outline: !!settings.outline
  };
}
// The floating video starts on the line that's on the reading line now (index of its first word).
function pipStartWord() {
  const A = stageAnchors();
  const p = PromptPip.yToP(A, wordEls.length, pos + guideY() + 1, linePx());
  if (p <= 0 || !A.length) return 0;
  let k = 0; while (k + 1 < A.length && A[k + 1].start <= p) k++;
  return A[k].start;
}
const pipKey = () => JSON.stringify([pipOptions(), pipStartWord(), settings.pipDelay || 10]);

// Prompter position ↔ time in the PiP video, matched word for word.
function posToPipTime(p0) {
  const L = pip.layout; if (!L) return 0;
  const p = PromptPip.yToP(stageAnchors(), wordEls.length, p0 + guideY(), linePx());
  const y = PromptPip.pToY(L.anchors, L.words, p, L.lh);
  return PromptPip.scrollToTime(y - L.gy, pip.timeline);
}
function pipTimeToPos(t) {
  const L = pip.layout; if (!L) return pos;
  const y = PromptPip.timeToScroll(t, pip.timeline) + L.gy;
  const p = PromptPip.yToP(L.anchors, L.words, y, L.lh);
  return PromptPip.pToY(stageAnchors(), wordEls.length, p, linePx()) - guideY();
}

function setPipButton(state, text) {
  const b = $('#btnPip');
  b.classList.toggle('busy', state === 'busy');
  b.classList.toggle('ready', state === 'ready');
  b.classList.toggle('on', state === 'on');
  b.textContent = text || 'PiP';
}

async function renderPip(key) {
  pip.rendering = true;
  setPipButton('busy', '0%');
  toast('Preparing the floating prompter…', 2500);
  try {
    const o = pipOptions();
    o.pxPerSec = (L) => { // same words-per-minute as the prompter window
      const perLine = L.anchors.length ? L.words / L.anchors.length : 8;
      return Math.max(4, (stageWps() / perLine) * L.lh);
    };
    const startWord = pipStartWord();
    o.startScroll = (L) => { // begin on the PiP line holding that word
      if (!startWord || !L.anchors.length) return 0;
      let k = 0; while (k + 1 < L.anchors.length && L.anchors[k + 1].start <= startWord) k++;
      return L.anchors[k].top - L.gy;
    };
    o.lead = settings.pipDelay || 10;
    const r = await PromptPip.encode(o, (f) => setPipButton('busy', Math.round(f * 100) + '%'));
    if (pip.url) URL.revokeObjectURL(pip.url);
    pip.url = URL.createObjectURL(r.blob);
    Object.assign(pip, { key, layout: r.layout, timeline: r.timeline, wps: stageWps() });
    pipVideo.src = pip.url;
    pipVideo.load();
    await new Promise((res) => {
      if (pipVideo.readyState >= 1) return res();
      const t = setTimeout(res, 4000);
      pipVideo.addEventListener('loadedmetadata', () => { clearTimeout(t); res(); }, { once: true });
    });
    return true;
  } catch (e) {
    setPipButton('', 'PiP');
    toast(e && e.message === 'unsupported'
      ? 'This browser can\'t make the floating prompter. Use Safari on iOS / iPadOS 16.4 or later, or Chrome / Edge.'
      : 'Could not prepare Picture-in-Picture: ' + ((e && e.message) || e), 5000);
    return false;
  } finally {
    pip.rendering = false;
  }
}

async function openPip() {
  if (!pipSupported) return toast('Picture-in-Picture needs Safari on iOS / iPadOS 16.4+, or Chrome / Edge');
  if (pip.active) return closePip();
  if (pip.rendering) return toast('Still preparing the floating prompter…');
  if (pip.url && pip.key === pipKey()) return enterPip();
  pause();
  if (!(await renderPip(pipKey()))) return;
  // Some browsers still count this as part of the tap; iPhone/iPad usually want a second tap.
  if (!(await enterPip(true))) {
    setPipButton('ready', 'PiP');
    shell.classList.add('show-bar'); scheduleBarHide(15000); // keep the button in reach
    toast('Ready — tap PiP again to float the prompter', 5000);
  }
}

// Must run straight from a tap. Returns false if the browser refused.
async function enterPip(quiet) {
  const v = pipVideo;
  pause();
  v.playbackRate = pipRate();
  try { v.currentTime = 0; } catch { /* not seekable yet */ } // the countdown on your starting line
  try {
    const playing = v.play(); // iOS only floats a video that has started
    if (playing && playing.catch) playing.catch(() => {});
    if (typeof v.webkitSetPresentationMode === 'function' && !document.pictureInPictureEnabled) {
      v.webkitSetPresentationMode('picture-in-picture');
      await new Promise((r) => setTimeout(r, 700));
      if (v.webkitPresentationMode !== 'picture-in-picture') throw new Error('refused');
    } else {
      await v.requestPictureInPicture();
    }
    return true;
  } catch (e) {
    v.pause();
    if (!quiet) toast(navigator.standalone ? 'Picture-in-Picture didn\'t open. Tap PiP again, or open this page in Safari and use PiP there.' : 'Picture-in-Picture didn\'t open. Tap PiP again.', 5000);
    return false;
  }
}

function closePip() {
  const v = pipVideo;
  try {
    if (document.pictureInPictureElement) document.exitPictureInPicture();
    else if (typeof v.webkitSetPresentationMode === 'function') v.webkitSetPresentationMode('inline');
  } catch { /* already closed */ }
}

function pipToggle() {
  const v = pipVideo;
  if (v.paused) { if (v.currentTime >= v.duration - 0.05) v.currentTime = 0; v.play().catch(() => {}); }
  else v.pause();
}
function pipSeekToStage() {
  if (!pip.active) return;
  try { pipVideo.currentTime = posToPipTime(pos); } catch { /* ignore */ }
}

// While the app is on screen, the prompter here follows the floating video.
function pipFollow() {
  pip.raf = 0;
  if (!pip.active) return;
  if (!pipVideo.paused && !drag && document.visibilityState === 'visible') {
    pos = pipTimeToPos(pipVideo.currentTime); clampPos(); applyPos(); syncCursorFromPos();
  }
  pip.raf = requestAnimationFrame(pipFollow);
}

function onPipEnter() {
  if (pip.active) return;
  pip.active = true;
  setPipButton('on', 'PiP');
  // Keep it playing: iOS suspends Safari in the background when nothing is playing, and then the
  // floating window can't be started again. The countdown gives time to switch to the camera.
  if (pipVideo.paused) pipVideo.play().catch(() => {});
  toast(`Starting in ${settings.pipDelay || 10} s — switch to your camera now`, 5000);
  if (!pip.raf) pip.raf = requestAnimationFrame(pipFollow);
}
function onPipLeave() {
  if (!pip.active) return;
  pip.active = false;
  pipVideo.pause();
  cancelAnimationFrame(pip.raf); pip.raf = 0;
  pos = pipTimeToPos(pipVideo.currentTime); clampPos(); applyPos(); syncCursorFromPos();
  setPipButton('', 'PiP');
  toast('Back from Picture-in-Picture');
}

if (pipSupported) {
  $('#btnPip').classList.remove('hidden');
  $('#btnPip').onclick = openPip;
  pipVideo.addEventListener('enterpictureinpicture', onPipEnter);
  pipVideo.addEventListener('leavepictureinpicture', onPipLeave);
  pipVideo.addEventListener('webkitpresentationmodechanged', () => {
    if (pipVideo.webkitPresentationMode === 'picture-in-picture') onPipEnter(); else onPipLeave();
  });
  pipVideo.addEventListener('ended', () => toast('End of script'));
  // Media keys / lock-screen controls act on the floating prompter too.
  if ('mediaSession' in navigator) {
    try {
      navigator.mediaSession.metadata = new MediaMetadata({ title: 'Stealth Prompter', artist: 'Script' });
    } catch { /* not supported */ }
  }
}

// ---------- Offline support for the web app ----------
if (isWeb && 'serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}

// ---------- Boot ----------
buildForm();
buildShortcutList();
applySettings(false);
renderScript();
scheduleBarHide(4000);

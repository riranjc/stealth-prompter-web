// Stealth Prompter — Picture-in-Picture prompter for iPhone / iPad.
//
// iOS stops a web page's timers once you switch to the Camera (or any other) app, so a
// live-drawn PiP window would freeze. Instead the script is turned into a real scrolling
// video on the device (WebCodecs H.264 → MP4, nothing uploaded). iOS plays that video in
// the floating PiP window on its own, over the camera, with its own play/pause and skip
// buttons.
//
// Pure helpers (layout maths, position mapping, MP4 writer) are also used by
// scripts/test-pip.js under Node.
'use strict';

(function (root) {
  // ---------- Position mapping ----------
  // "Anchors" are the lines that contain spoken words: { start: index of the line's first
  // word, top: y of the line }. A position is expressed as a continuous word index p, so the
  // prompter window and the PiP video (which wrap lines differently) stay on the same word.
  // p < 0 means "this many lines above the first word".
  function lastIndex(arr, pred) { // last i where pred(arr[i]) is true (arr sorted)
    let lo = 0, hi = arr.length - 1, ans = -1;
    while (lo <= hi) { const m = (lo + hi) >> 1; if (pred(arr[m])) { ans = m; lo = m + 1; } else hi = m - 1; }
    return ans;
  }
  function yToP(A, n, y, lh) {
    if (!A.length) return 0;
    if (y <= A[0].top) return (y - A[0].top) / lh;
    const k = lastIndex(A, (a) => a.top <= y);
    const a = A[k], b = A[k + 1];
    if (!b) return Math.min(n, a.start + Math.min(1, (y - a.top) / lh) * (n - a.start));
    return a.start + Math.min(1, (y - a.top) / (b.top - a.top)) * (b.start - a.start);
  }
  function pToY(A, n, p, lh) {
    if (!A.length) return 0;
    if (p <= 0) return A[0].top + p * lh;
    const k = Math.max(0, lastIndex(A, (a) => a.start <= p));
    const a = A[k], b = A[k + 1];
    if (!b) return a.top + (n > a.start ? Math.min(1, (p - a.start) / (n - a.start)) : 0) * lh;
    return a.top + ((p - a.start) / (b.start - a.start)) * (b.top - a.top);
  }

  // ---------- Text layout for the PiP picture ----------
  // Mirrors the prompter's own rendering: blank line = paragraph, "# …" = cue label.
  function layout(ctx, o) {
    const { script, W, H, lines, lineHeight, font, weight, guidePos, align, normalize } = o;
    const fs = H / (lines * lineHeight);
    const lh = fs * lineHeight;
    const pad = Math.round(W * 0.05);
    const maxW = W - pad * 2;
    const gy = H * Math.min(guidePos, 60) / 100;
    const out = []; // { y, h, size, bold, cue, segs: [{ x, text, word }] }
    const anchors = [];
    let y = gy, word = 0;

    const place = (tokens, size, cue) => { // greedy word wrap
      ctx.font = `${cue ? 700 : weight} ${size}px ${font}`;
      const space = ctx.measureText(' ').width;
      const h = size * lineHeight;
      let line = [], width = 0;
      const flush = () => {
        if (!line.length) return;
        const off = align === 'center' ? (maxW - width) / 2 : 0;
        let x = pad + off;
        const segs = line.map((t) => { const s = { x, text: t.text, word: t.word }; x += t.w + space; return s; });
        const first = line.find((t) => t.word >= 0);
        if (first) anchors.push({ start: first.word, top: y });
        out.push({ y, h, size, cue, segs });
        y += h; line = []; width = 0;
      };
      for (const t of tokens) {
        const w = ctx.measureText(t.text).width;
        if (line.length && width + space + w > maxW) flush();
        width += (line.length ? space : 0) + w;
        line.push({ ...t, w });
      }
      flush();
    };

    const paras = script.replace(/\r\n/g, '\n').split(/\n\s*\n/);
    for (const p of paras) {
      for (const l of p.split('\n')) {
        if (/^\s*#/.test(l)) {
          const text = l.replace(/^\s*#+\s*/, '').toUpperCase();
          place(text.split(/\s+/).filter(Boolean).map((t) => ({ text: t, word: -1 })), fs * 0.62, true);
          continue;
        }
        const toks = l.split(/\s+/).filter(Boolean).map((t) => ({ text: t, word: normalize(t) ? word++ : -1 }));
        if (toks.length) place(toks, fs, false);
      }
      y += fs * 0.7; // paragraph gap, like the prompter's CSS
    }
    const lastTop = out.length ? out[out.length - 1].y : gy;
    return { lines: out, anchors, words: word, fs, lh, gy, maxScroll: Math.max(0, lastTop - gy) };
  }

  function draw(ctx, L, o, scroll) {
    const { W, H, bg, text, cue, accent, font, weight, guide, mirror, fade, outline } = o;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
    if (guide) {
      ctx.fillStyle = 'rgba(255,255,255,0.08)'; ctx.fillRect(0, L.gy, W, L.lh);
      ctx.fillStyle = accent; ctx.fillRect(0, L.gy, Math.max(4, W * 0.007), L.lh);
    }
    if (mirror) ctx.setTransform(-1, 0, 0, 1, W, 0);
    ctx.textBaseline = 'middle';
    if (outline) { ctx.shadowColor = '#000'; ctx.shadowBlur = 4; }
    for (const ln of L.lines) {
      const top = ln.y - scroll;
      if (top > H || top + ln.h < 0) continue;
      ctx.font = `${ln.cue ? 700 : weight} ${ln.size}px ${font}`;
      ctx.fillStyle = ln.cue ? cue : text;
      for (const s of ln.segs) ctx.fillText(s.text, s.x, top + ln.h / 2);
    }
    ctx.shadowBlur = 0;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (fade) { // soften the top and bottom edges
      const e = H * 0.14;
      let g = ctx.createLinearGradient(0, 0, 0, e); g.addColorStop(0, bg); g.addColorStop(1, hexA(bg, 0));
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, e);
      g = ctx.createLinearGradient(0, H - e, 0, H); g.addColorStop(0, hexA(bg, 0)); g.addColorStop(1, bg);
      ctx.fillStyle = g; ctx.fillRect(0, H - e, W, e);
    }
  }
  function hexA(hex, a) {
    const n = parseInt(hex.slice(1), 16);
    return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
  }

  // ---------- Minimal MP4 writer (one H.264 track, all samples in one chunk) ----------
  function mp4({ width, height, timescale, sampleDelta, avcC, samples, keyframes }) {
    const enc = new TextEncoder();
    const u32 = (v) => [(v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255];
    const u16 = (v) => [(v >>> 8) & 255, v & 255];
    const bytes = (parts) => {
      let len = 0; for (const p of parts) len += p.length;
      const out = new Uint8Array(len); let o = 0;
      for (const p of parts) { out.set(p, o); o += p.length; }
      return out;
    };
    const box = (type, ...parts) => {
      const body = bytes(parts.map((p) => (p instanceof Uint8Array ? p : Uint8Array.from(p))));
      return bytes([Uint8Array.from(u32(body.length + 8)), enc.encode(type), body]);
    };
    const full = (type, version, flags, ...parts) => box(type, [version, (flags >> 16) & 255, (flags >> 8) & 255, flags & 255], ...parts);
    const matrix = [...u32(0x10000), ...u32(0), ...u32(0), ...u32(0), ...u32(0x10000), ...u32(0), ...u32(0), ...u32(0), ...u32(0x40000000)];
    const n = samples.length;
    const mediaDur = n * sampleDelta;
    const movieDur = Math.round((mediaDur / timescale) * 1000);

    const ftyp = box('ftyp', enc.encode('isom'), u32(0x200), enc.encode('isomiso2avc1mp41'));
    const stsd = full('stsd', 0, 0, u32(1), box('avc1',
      [0, 0, 0, 0, 0, 0], u16(1), // reserved, data_reference_index
      new Uint8Array(16), u16(width), u16(height),
      u32(0x480000), u32(0x480000), u32(0), u16(1),
      new Uint8Array(32), u16(0x18), u16(0xffff),
      box('avcC', avcC)));
    const stts = full('stts', 0, 0, u32(1), u32(n), u32(sampleDelta));
    const stss = full('stss', 0, 0, u32(keyframes.length), ...keyframes.map((k) => u32(k)));
    const stsc = full('stsc', 0, 0, u32(1), u32(1), u32(n), u32(1));
    const stsz = full('stsz', 0, 0, u32(0), u32(n), ...samples.map((s) => u32(s.length)));
    const build = (chunkOffset) => box('moov',
      full('mvhd', 0, 0, u32(0), u32(0), u32(1000), u32(movieDur), u32(0x10000), u16(0x100), new Uint8Array(10), matrix, new Uint8Array(24), u32(2)),
      box('trak',
        full('tkhd', 0, 3, u32(0), u32(0), u32(1), u32(0), u32(movieDur), new Uint8Array(8), u16(0), u16(0), u16(0), u16(0), matrix, u32(width << 16), u32(height << 16)),
        box('mdia',
          full('mdhd', 0, 0, u32(0), u32(0), u32(timescale), u32(mediaDur), u16(0x55c4), u16(0)),
          full('hdlr', 0, 0, u32(0), enc.encode('vide'), new Uint8Array(12), enc.encode('Prompter\0')),
          box('minf',
            full('vmhd', 0, 1, new Uint8Array(8)),
            box('dinf', full('dref', 0, 0, u32(1), full('url ', 0, 1))),
            box('stbl', stsd, stts, stss, stsc, stsz, full('stco', 0, 0, u32(1), u32(chunkOffset)))))));
    let dataLen = 0; for (const s of samples) dataLen += s.length;
    const moovLen = build(0).length;
    const moov = build(ftyp.length + moovLen + 8); // samples start right after the mdat header
    const mdatHead = bytes([Uint8Array.from(u32(dataLen + 8)), enc.encode('mdat')]);
    return [ftyp, moov, mdatHead, ...samples];
  }

  // ---------- Encode the scrolling script to an MP4 ----------
  const FPS = 24;
  const HOLD_START = 1.0, HOLD_END = 3.0; // seconds of still picture at the start / end
  const CODECS = ['avc1.42001f', 'avc1.4d001f', 'avc1.42e01f', 'avc1.640028'];

  async function pickCodec(W, H) {
    if (typeof VideoEncoder === 'undefined') return null;
    for (const codec of CODECS) {
      try {
        const r = await VideoEncoder.isConfigSupported({ codec, width: W, height: H, bitrate: 900000, framerate: FPS, avc: { format: 'avc' } });
        if (r.supported) return codec;
      } catch { /* try next */ }
    }
    return null;
  }

  // The video's timeline: it holds still on the starting line for `lead` seconds (a countdown,
  // so there's time to switch to the camera while it is already playing), then scrolls.
  const timeToScroll = (t, T) => Math.min(T.max, T.start + Math.max(0, t - T.lead) * T.px);
  const scrollToTime = (s, T) => (s <= T.start ? 0 : T.lead + (Math.min(T.max, s) - T.start) / T.px);

  function drawCountdown(ctx, W, H, secs) {
    const r = Math.round(H * 0.075), x = W - r * 1.5, y = r * 1.5;
    ctx.fillStyle = 'rgba(79,195,247,0.92)';
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#000'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = `700 ${Math.round(r * 1.1)}px system-ui, -apple-system, sans-serif`;
    ctx.fillText(String(secs), x, y + 1);
    ctx.textAlign = 'start';
  }

  // o: drawing options (see draw/layout) plus pxPerSec, startScroll (numbers, or functions of the
  // layout) and lead (seconds of countdown before scrolling starts).
  async function encode(o, onProgress, isCancelled) {
    const { W, H } = o;
    const canvas = document.createElement('canvas');
    canvas.width = W; canvas.height = H;
    const ctx = canvas.getContext('2d', { alpha: false });
    const L = layout(ctx, o);
    const pxPerSec = typeof o.pxPerSec === 'function' ? o.pxPerSec(L) : o.pxPerSec;
    const start = Math.min(L.maxScroll, Math.max(0, typeof o.startScroll === 'function' ? o.startScroll(L) : (o.startScroll || 0)));
    const T = { start, lead: Math.max(HOLD_START, o.lead || 0), px: pxPerSec, max: L.maxScroll };
    const duration = T.lead + (L.maxScroll - start) / pxPerSec + HOLD_END;
    const frames = Math.max(1, Math.ceil(duration * FPS));
    const codec = await pickCodec(W, H);
    if (!codec) throw new Error('unsupported');

    const samples = [], keyframes = [];
    let avcC = null, failure = null;
    const encoder = new VideoEncoder({
      output: (chunk, meta) => {
        if (meta && meta.decoderConfig && meta.decoderConfig.description && !avcC) {
          const d = meta.decoderConfig.description;
          avcC = new Uint8Array(d instanceof ArrayBuffer ? d : d.buffer.slice(d.byteOffset, d.byteOffset + d.byteLength));
        }
        const buf = new Uint8Array(chunk.byteLength); chunk.copyTo(buf);
        samples.push(buf);
        if (chunk.type === 'key') keyframes.push(samples.length);
      },
      error: (e) => { failure = e; }
    });
    encoder.configure({ codec, width: W, height: H, bitrate: 900000, framerate: FPS, avc: { format: 'avc' }, latencyMode: 'quality' });
    const us = 1e6 / FPS;
    for (let i = 0; i < frames; i++) {
      if (failure) throw failure;
      if (isCancelled && isCancelled()) { try { encoder.close(); } catch { /* ignore */ } throw new Error('cancelled'); }
      const t = i / FPS;
      draw(ctx, L, o, timeToScroll(t, T));
      if (t < T.lead - 0.05 && T.lead > HOLD_START) drawCountdown(ctx, W, H, Math.ceil(T.lead - t));
      const frame = new VideoFrame(canvas, { timestamp: Math.round(i * us), duration: Math.round(us) });
      encoder.encode(frame, { keyFrame: i % (FPS * 2) === 0 });
      frame.close();
      while (encoder.encodeQueueSize > 6) await new Promise((r) => setTimeout(r, 0));
      if (i % 24 === 0) { onProgress && onProgress(i / frames); await new Promise((r) => setTimeout(r, 0)); }
    }
    await encoder.flush();
    encoder.close();
    if (failure) throw failure;
    if (!avcC || !samples.length) throw new Error('encoder produced no data');
    const parts = mp4({ width: W, height: H, timescale: FPS * 1000, sampleDelta: 1000, avcC, samples, keyframes });
    onProgress && onProgress(1);
    return { blob: new Blob(parts, { type: 'video/mp4' }), duration: frames / FPS, layout: L, timeline: T, codec };
  }

  const api = { yToP, pToY, layout, draw, mp4, encode, pickCodec, timeToScroll, scrollToTime, FPS, HOLD_START, HOLD_END };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.PromptPip = api;
})(typeof window !== 'undefined' ? window : globalThis);

// Stealth Prompter — "Follow my words": works out where you are in the script from
// what speech recognition heard, so the prompter can keep that word on the reading line.
// Pure logic (no DOM, no speech APIs), tested by scripts/test-words.js.
'use strict';

(function (root) {
  const SMALL = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten',
    'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen', 'twenty'];

  // One display token ("Hello," / "don't" / "5") → comparable form ("hello" / "dont" / "five").
  function normalizeToken(raw) {
    const t = String(raw).toLowerCase()
      .replace(/[’‘`]/g, "'").replace(/&/g, 'and')
      .normalize('NFD').replace(/[̀-ͯ]/g, '') // é → e
      .replace(/[^a-z0-9]/g, '');
    if (/^\d+$/.test(t) && +t <= 20) return SMALL[+t];
    return t;
  }

  // Free text from the recogniser → list of comparable words.
  function normalizeText(text) {
    return String(text).split(/[\s\-–—/]+/).map(normalizeToken).filter(Boolean);
  }

  function editDistanceAtMost1(a, b) {
    if (Math.abs(a.length - b.length) > 1) return false;
    let i = 0, j = 0, edits = 0;
    while (i < a.length && j < b.length) {
      if (a[i] === b[j]) { i++; j++; continue; }
      if (++edits > 1) return false;
      if (a.length > b.length) i++; else if (b.length > a.length) j++; else { i++; j++; }
    }
    return edits + (a.length - i) + (b.length - j) <= 1;
  }

  // Same word, allowing small recognition slips ("colour"/"color", "prompter"/"prompters").
  function similar(a, b) {
    if (a === b) return true;
    const n = Math.min(a.length, b.length);
    if (n >= 4 && (a.startsWith(b) || b.startsWith(a))) return true;
    if (n >= 4 && editDistanceAtMost1(a, b)) return true;
    return false;
  }

  const LOOK_BACK = 8;     // how far behind the current spot a match may land
  const LOOK_AHEAD = 30;   // how far ahead (skipped a sentence, recogniser lagged)
  const HEARD = 8;         // recent words compared each time

  function createTracker(words) {
    return { words: words.slice(), cursor: 0 };
  }

  // Align the last few heard words against the script, ending at script word `end`.
  function alignScore(words, heard, end) {
    let i = heard.length - 1, j = end, score = 0, misses = 0;
    if (!similar(heard[i], words[j])) return null; // the newest word must anchor here
    while (i >= 0 && j >= 0 && misses <= 2) {
      if (similar(heard[i], words[j])) { score++; i--; j--; continue; }
      misses++;
      if (j > 0 && similar(heard[i], words[j - 1])) j--;        // you skipped a script word
      else if (i > 0 && similar(heard[i - 1], words[j])) i--;   // you added a word / mis-hearing
      else { i--; j--; }                                         // one word misheard
    }
    return score - misses * 0.5;
  }

  // Feed the latest recognised text (interim or final). Returns the new cursor:
  // the index of the next word you are about to say.
  function update(t, text) {
    const heard = normalizeText(text).slice(-HEARD);
    if (!heard.length || !t.words.length) return t.cursor;
    const lo = Math.max(0, t.cursor - LOOK_BACK);
    const hi = Math.min(t.words.length - 1, t.cursor + LOOK_AHEAD);
    let best = null;
    for (let end = lo; end <= hi; end++) {
      const s = alignScore(t.words, heard, end);
      if (s == null) continue;
      const d = end - (t.cursor - 1); // 0 = exactly where we expected the last word
      const final = s - (d >= 0 ? d * 0.03 : -d * 0.15); // prefer nearby, discourage going back
      if (!best || final > best.final) best = { end, s, final };
    }
    if (!best) return t.cursor; // ad-lib / off-script: wait where we are
    const next = best.end + 1;
    const needed = heard.length === 1 ? 1 : 2;
    if (best.s < needed) return t.cursor;
    if (heard.length === 1 && next - t.cursor > 2) return t.cursor; // a lone word can't jump far
    if (next < t.cursor && best.s < 4) return t.cursor;             // only re-reading moves back
    t.cursor = Math.min(next, t.words.length);
    return t.cursor;
  }

  const api = { normalizeToken, normalizeText, similar, createTracker, update };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.WordTracker = api;
})(typeof window !== 'undefined' ? window : globalThis);

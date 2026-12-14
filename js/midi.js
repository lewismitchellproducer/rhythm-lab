/* ==========================================================================
   midi.js — export and import Standard MIDI Files (.mid)
   --------------------------------------------------------------------------
   Export: the pattern's song order (chain) as one bar per variation, on MIDI
   channel 10 with General MIDI drum note numbers, so it drops straight onto
   a drum track in Pro Tools, Logic, Ableton, GarageBand, etc.
     - tempo and 4/4 time signature are written to the file
     - velocity, accent, swing and sub-steps (ratchets) are included
     - each bar gets a marker ("A", "B" ...) naming its variation, which
       lets Rhythm Lab rebuild the variations when the file is imported
   Import: any type 0 or type 1 MIDI file. Drum notes are quantised to the
   16-step grid; each 4/4 bar becomes a variation (identical bars share one).
   ========================================================================== */
(function (RL) {
  'use strict';

  var M = {};
  var PPQ = 480;                // ticks per quarter note (the usual DAW resolution)
  var STEP = PPQ / 4;           // ticks per 16th
  var BAR = STEP * 16;
  var CH = 9;                   // MIDI channel 10 (zero-based)

  /* General MIDI drum notes for each track (and its alternate sound). */
  M.NOTE = { BD: 36, SD: 38, CP: 39, CH: 42, OH: 46, LT: 43, MT: 47, HT: 50, RS: 37, CC: 49, RC: 51, CB: 56,
             MA: 70, CL: 75, LC: 64, MC: 63, HC: 62 };

  /* Per-sound note numbers chosen by the user (Instrument Edit > MIDI NOTE),
     so exports match any drum kit, e.g. a DAW drum rack. Saved in this browser. */
  var MAP_KEY = 'rhythmlab.midinotes.v1';
  var custom = {};
  try { custom = JSON.parse(localStorage.getItem(MAP_KEY)) || {}; } catch (e) { custom = {}; }
  M.noteFor = function (id) { return custom[id] !== undefined ? custom[id] : M.NOTE[id]; };
  M.isCustom = function (id) { return custom[id] !== undefined && custom[id] !== M.NOTE[id]; };
  M.setNote = function (id, n) {
    n = Math.round(RL.clamp(n, 0, 127));
    if (n === M.NOTE[id]) delete custom[id]; else custom[id] = n;
    try { localStorage.setItem(MAP_KEY, JSON.stringify(custom)); } catch (e) { /* ignore */ }
    return n;
  };
  /* Note name, C3 = 60 (the convention in Ableton, Pro Tools and Logic). */
  var NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  M.noteName = function (n) { return NAMES[n % 12] + (Math.floor(n / 12) - 2); };

  /* Notes understood on import: GM drum map, folded onto the 12 tracks. */
  var IMPORT = {
    35: 'BD', 36: 'BD',
    37: 'RS', 38: 'SD', 40: 'SD',
    39: 'CP',
    42: 'CH', 44: 'CH', 46: 'OH',
    41: 'LT', 43: 'LT', 45: 'MT', 47: 'MT', 48: 'HT', 50: 'HT',
    49: 'CC', 52: 'CC', 55: 'CC', 57: 'CC',
    51: 'RC', 53: 'RC', 59: 'RC',
    56: 'CB',
    70: 'MA', 69: 'MA', 82: 'MA',
    75: 'CL', 76: 'CL', 77: 'CL',
    64: 'LC', 63: 'MC', 62: 'HC'
  };

  /* ---------------- writing ---------------- */
  function vlq(n) {                         // variable-length quantity
    var bytes = [n & 0x7f];
    while ((n >>= 7)) bytes.unshift((n & 0x7f) | 0x80);
    return bytes;
  }
  function text(type, str) {
    var b = [];
    for (var i = 0; i < str.length; i++) b.push(str.charCodeAt(i) & 0x7f);
    return [0xff, type].concat(vlq(b.length), b);
  }
  function u32(n) { return [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255]; }

  M.encode = function (pattern, chain) {
    chain = chain && chain.length ? chain : [0];
    var ev = [];                            // { t, order, bytes }
    var usPerQ = Math.round(60000000 / pattern.bpm);
    ev.push({ t: 0, o: 0, b: text(0x03, pattern.name || 'Rhythm Lab') });
    ev.push({ t: 0, o: 0, b: [0xff, 0x51, 3, (usPerQ >> 16) & 255, (usPerQ >> 8) & 255, usPerQ & 255] });
    ev.push({ t: 0, o: 0, b: [0xff, 0x58, 4, 4, 2, 24, 8] });
    var swing = (pattern.swing / 100) * 0.5 * STEP;

    chain.forEach(function (v, bar) {
      var vari = pattern.variations[v];
      var t0 = bar * BAR;
      ev.push({ t: t0, o: 0, b: text(0x06, RL.VAR_NAMES[v]) });
      for (var tr = 0; tr < RL.NUM_TRACKS; tr++) {
        var k = pattern.kit[tr], inst = RL.INSTRUMENTS[tr];
        var note = M.noteFor(k.voice && k.voice === inst.alt ? k.voice : inst.id);
        for (var s = 0; s < RL.NUM_STEPS; s++) {
          var st = vari.steps[tr][s];
          if (!st.on) continue;
          var vel = st.vel * 127;
          if (vari.accent[s]) vel *= 1 + pattern.accent * 0.5;
          vel = Math.max(1, Math.min(127, Math.round(vel)));
          var start = t0 + s * STEP + (s % 2 ? Math.round(swing) : 0);
          var sub = st.sub || 1, len = Math.floor(STEP / sub);
          for (var r = 0; r < sub; r++) {
            var on = start + r * len;
            ev.push({ t: on, o: 2, b: [0x90 | CH, note, vel] });
            ev.push({ t: on + Math.max(2, len - 2), o: 1, b: [0x80 | CH, note, 0] });
          }
        }
      }
    });
    ev.push({ t: chain.length * BAR, o: 3, b: [0xff, 0x2f, 0] });
    ev.sort(function (a, b) { return a.t - b.t || a.o - b.o; });

    var trk = [], last = 0;
    ev.forEach(function (e) { trk = trk.concat(vlq(e.t - last), e.b); last = e.t; });
    var bytes = [0x4d, 0x54, 0x68, 0x64].concat(u32(6), [0, 0, 0, 1, (PPQ >> 8) & 255, PPQ & 255],
                [0x4d, 0x54, 0x72, 0x6b], u32(trk.length), trk);
    return new Uint8Array(bytes);
  };

  M.fileName = function (pattern) {
    return (pattern.name || 'pattern').replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '_') + '.mid';
  };

  M.download = function (pattern, chain) {
    var blob = new Blob([M.encode(pattern, chain)], { type: 'audio/midi' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = M.fileName(pattern);
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  };

  /* ---------------- reading ---------------- */
  function parse(buf) {
    var d = new Uint8Array(buf), p = 0;
    function str(n) { var s = ''; for (var i = 0; i < n; i++) s += String.fromCharCode(d[p + i]); return s; }
    function rd32() { var v = (d[p] << 24 | d[p + 1] << 16 | d[p + 2] << 8 | d[p + 3]) >>> 0; p += 4; return v; }
    function rd16() { var v = d[p] << 8 | d[p + 1]; p += 2; return v; }
    function rdv() { var v = 0, c; do { c = d[p++]; v = (v << 7) | (c & 0x7f); } while (c & 0x80 && p < d.length); return v; }
    if (str(4) !== 'MThd') throw new Error('not a MIDI file');
    p = 4;
    var hl = rd32(), end0 = p + hl;
    rd16(); var ntr = rd16(), div = rd16(); p = end0;
    if (div & 0x8000) throw new Error('SMPTE timing is not supported');
    var out = { ppq: div, notes: [], tempo: null, name: null, markers: [] };
    for (var t = 0; t < ntr && p < d.length; t++) {
      if (str(4) !== 'MTrk') break;
      p += 4;
      var len = rd32(), end = p + len, tick = 0, run = 0;
      while (p < end) {
        tick += rdv();
        var st = d[p];
        if (st & 0x80) p++; else st = run;
        if (st === 0xff) {
          var type = d[p++], l = rdv(), data = d.subarray(p, p + l);
          if (type === 0x51 && out.tempo === null && l === 3) out.tempo = 60000000 / (data[0] << 16 | data[1] << 8 | data[2]);
          if ((type === 0x03 || type === 0x01) && !out.name && l) out.name = String.fromCharCode.apply(null, data).trim();
          if (type === 0x06) out.markers.push({ t: tick, s: String.fromCharCode.apply(null, data).trim() });
          p += l;
        } else if (st === 0xf0 || st === 0xf7) {
          p += rdv();
        } else {
          run = st;
          var hi = st & 0xf0;
          var a = d[p++], b = (hi === 0xc0 || hi === 0xd0) ? 0 : d[p++];
          if (hi === 0x90 && b > 0) out.notes.push({ t: tick, n: a, v: b, ch: st & 15 });
        }
      }
      p = end;
    }
    return out;
  }

  function customFor(note) {                 // the user's own note choices win on import
    for (var id in custom) if (custom[id] === note) return id;
    return null;
  }

  /* Returns { pattern, chain, skipped } */
  M.decode = function (buf, fileName) {
    var f = parse(buf);
    var p = RL.newPattern();
    var step = f.ppq / 4;
    if (f.tempo) p.bpm = Math.round(RL.clamp(f.tempo, 40, 250) * 10) / 10;
    var base = (fileName || '').replace(/\.(mid|midi)$/i, '').replace(/_/g, ' ');
    p.name = (f.name || base || 'MIDI IMPORT').toUpperCase().slice(0, 24);

    // drum channel only, if the file has one
    var notes = f.notes;
    if (notes.some(function (n) { return n.ch === CH; })) notes = notes.filter(function (n) { return n.ch === CH; });
    var skipped = 0, bars = {};
    var hits = {};                    // "bar|track|step" -> { vel, count }
    var alts = {}, swingOffs = [];
    var tol = step * 0.2;             // a slightly early note still counts as on its step
    notes.forEach(function (n) {
      var id = customFor(n.n) || IMPORT[n.n];
      if (!id) { skipped++; return; }
      var alt = RL.ALT_VOICES[id];
      if (alt) { alts[alt.base] = id; id = alt.base; }
      var pos = Math.floor((n.t + tol) / step), bar = Math.floor(pos / 16), s = pos % 16;
      var key = bar + '|' + id + '|' + s;
      var h = hits[key] || (hits[key] = { vel: 0, count: 0, off: 0 });
      h.vel = Math.max(h.vel, n.v);
      if (!h.count) h.off = (n.t - pos * step) / step;
      h.count++;                      // several notes inside one 16th = sub-steps (ratchet)
      bars[bar] = true;
    });
    Object.keys(alts).forEach(function (b) { p.kit[RL.indexOf(b)].voice = alts[b]; });

    // swing: how late the single notes on the "e" and "a" 16ths are
    Object.keys(hits).forEach(function (key) {
      var h = hits[key];
      if (h.count === 1 && +key.split('|')[2] % 2 === 1) swingOffs.push(h.off);
    });
    if (swingOffs.length) {
      swingOffs.sort(function (a, b) { return a - b; });
      var med = swingOffs[Math.floor(swingOffs.length / 2)];
      var sw = Math.round(RL.clamp(med / 0.5 * 100, 0, 100));
      if (sw >= 3) p.swing = sw;
    }

    var barList = Object.keys(bars).map(Number);
    var nBars = barList.length ? Math.max.apply(null, barList) + 1 : 1;
    var grids = [];
    for (var b = 0; b < nBars; b++) grids.push(RL.newVariation());
    Object.keys(hits).forEach(function (key) {
      var parts = key.split('|'), h = hits[key];
      grids[+parts[0]].steps[RL.indexOf(parts[1])][+parts[2]] = {
        on: true, vel: RL.clamp(h.vel / 127, 0.05, 1), prob: 1, sub: Math.min(4, h.count)
      };
    });

    // markers written by Rhythm Lab name each bar's variation
    var named = {};
    f.markers.forEach(function (m) {
      var vi = RL.VAR_NAMES.indexOf(m.s);
      if (vi >= 0) named[Math.round(m.t / (f.ppq * 4))] = vi;
    });

    // identical bars share one variation; up to 8 different bars fit
    var slots = [null, null, null, null, null, null, null, null];
    var chain = [], dropped = 0;
    grids.forEach(function (g, b) {
      var sig = JSON.stringify(g.steps);
      var slot = slots.indexOf(sig);
      if (slot < 0) {
        slot = (named[b] !== undefined && slots[named[b]] === null) ? named[b] : slots.indexOf(null);
        if (slot < 0) { dropped++; return; }
        slots[slot] = sig;
        p.variations[slot] = g;
      }
      if (chain.length < 64) chain.push(slot);
    });
    if (!chain.length) chain = [0];
    p.chain = chain;
    return { pattern: p, chain: chain, skipped: skipped, dropped: dropped, bars: nBars };
  };

  M.importFile = function (file) {
    return file.arrayBuffer().then(function (buf) { return M.decode(buf, file.name); });
  };

  RL.Midi = M;
})(window.RL);

/* ==========================================================================
   voices.js — synthesised drum voices
   --------------------------------------------------------------------------
   Each voice is a function (ctx, out, t, amp, p, noise) that builds a small,
   short-lived Web Audio graph starting at time `t` and connects it to `out`.
     ctx   : AudioContext (or OfflineAudioContext)
     out   : destination node
     t     : start time in seconds (AudioContext clock)
     amp   : peak amplitude (velocity + accent already applied)
     p     : sound parameters { tune, decay, attack, tone }
     noise : a looping white-noise AudioBuffer
   It returns the total length of the sound in seconds.
   ========================================================================== */
(function (RL) {
  'use strict';

  var V = {};

  function ratio(semi) { return Math.pow(2, semi / 12); }
  function atkTime(p) { return 0.001 + p.attack * 0.079; }   // 1 – 80 ms

  /* Gain node with a linear attack and exponential decay: the basic
     "envelope" every drum sound uses. */
  function env(ctx, t, peak, atk, dec) {
    var g = ctx.createGain();
    var end = t + atk + dec;
    peak = Math.max(peak, 0.0002);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(peak, t + atk);
    g.gain.exponentialRampToValueAtTime(0.0001, end);
    g.gain.setValueAtTime(0, end + 0.002);
    return g;
  }

  function osc(ctx, type, freq, t, dur) {
    var o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    o.start(t);
    o.stop(t + dur);
    return o;
  }

  function noise(ctx, buf, t, dur) {
    var s = ctx.createBufferSource();
    s.buffer = buf;
    s.loop = true;
    s.start(t, Math.random() * (buf.duration - 0.1));
    s.stop(t + dur);
    return s;
  }

  function filter(ctx, type, freq, q) {
    var f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = Math.min(freq, ctx.sampleRate * 0.45);
    if (q !== undefined) f.Q.value = q;
    return f;
  }

  function chain() {
    for (var i = 0; i < arguments.length - 1; i++) arguments[i].connect(arguments[i + 1]);
    return arguments[arguments.length - 1];
  }

  /* Bank of six square waves at inharmonic frequencies — the classic analogue
     way of making a metallic, cymbal-like tone. */
  var METAL_808 = [205.3, 304.4, 369.6, 522.7, 540.0, 800.0];
  var METAL_RIDE = [287, 431, 523, 681, 791, 1053];
  function metal(ctx, freqs, r, t, dur, level) {
    var sum = ctx.createGain();
    sum.gain.value = level;
    for (var i = 0; i < freqs.length; i++) osc(ctx, 'square', freqs[i] * r, t, dur).connect(sum);
    return sum;
  }

  /* ---------------- BASS DRUM ---------------- */
  V.BD = function (ctx, out, t, amp, p, nb) {
    var r = ratio(p.tune), atk = atkTime(p);
    var dec = 0.12 + p.decay * 1.3;
    var fEnd = 48 * r;
    var fStart = fEnd * (2.5 + p.tone * 5);          // pitch-drop depth
    var sweep = 0.03 + (1 - p.tone) * 0.05;          // pitch-drop time
    var dur = atk + dec + 0.02;

    var o = osc(ctx, 'sine', fStart, t, dur);
    o.frequency.exponentialRampToValueAtTime(fEnd, t + sweep);
    o.frequency.exponentialRampToValueAtTime(fEnd * 0.9, t + dur);
    // body: short hold, then exponential decay
    var g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(amp, t + atk);
    g.gain.setValueAtTime(amp, t + atk + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + atk + dec);
    g.gain.setValueAtTime(0, t + atk + dec + 0.002);
    chain(o, g, out);

    // beater click
    if (p.tone > 0.02) {
      chain(noise(ctx, nb, t, 0.03), filter(ctx, 'highpass', 2500),
            env(ctx, t, amp * p.tone * 0.35, atk, 0.012), out);
    }
    return dur;
  };

  /* ---------------- SNARE ---------------- */
  V.SD = function (ctx, out, t, amp, p, nb) {
    var r = ratio(p.tune), atk = atkTime(p);
    var bodyDec = 0.05 + p.decay * 0.18;
    var noiseDec = 0.07 + p.decay * 0.4;
    var dur = atk + Math.max(bodyDec, noiseDec) + 0.02;

    var o1 = osc(ctx, 'triangle', 260 * r, t, dur);
    o1.frequency.exponentialRampToValueAtTime(185 * r, t + 0.03);
    var o2 = osc(ctx, 'sine', 330 * r, t, dur);
    var body = env(ctx, t, amp * 0.5, atk, bodyDec);
    o1.connect(body); o2.connect(body); body.connect(out);

    chain(noise(ctx, nb, t, dur),
          filter(ctx, 'highpass', 900 + p.tone * 1500),
          filter(ctx, 'lowpass', 4000 + p.tone * 9000),
          env(ctx, t, amp * (0.35 + p.tone * 0.3), atk, noiseDec), out);
    return dur;
  };

  /* ---------------- HAND CLAP ---------------- */
  V.CP = function (ctx, out, t, amp, p, nb) {
    var r = ratio(p.tune), atk = atkTime(p);
    var tail = 0.08 + p.decay * 0.5;
    var dur = 0.035 + atk + tail + 0.02;

    var bp = filter(ctx, 'bandpass', (900 + p.tone * 1500) * r, 1.4);
    var g = ctx.createGain();
    var pk = amp * 2.2;
    g.gain.setValueAtTime(0, t);
    for (var i = 0; i < 3; i++) {                    // three quick bursts
      var bt = t + i * 0.0105;
      g.gain.setValueAtTime(pk, bt);
      g.gain.exponentialRampToValueAtTime(pk * 0.08, bt + 0.0095);
    }
    var tt = t + 0.0315;                              // then the tail
    g.gain.setValueAtTime(pk, tt);
    g.gain.exponentialRampToValueAtTime(0.0001, tt + tail);
    g.gain.setValueAtTime(0, tt + tail + 0.002);

    var a = ctx.createGain();                         // attack (fade-in) stage
    a.gain.setValueAtTime(0, t);
    a.gain.linearRampToValueAtTime(1, t + atk);

    chain(noise(ctx, nb, t, dur), filter(ctx, 'highpass', 600), bp, g, a, out);
    return dur;
  };

  /* ---------------- HI-HATS ---------------- */
  function hat(ctx, out, t, amp, p, nb, dec) {
    var r = ratio(p.tune), atk = atkTime(p);
    var dur = atk + dec + 0.02;
    var m = metal(ctx, METAL_808, r * 1.0, t, dur, 0.25);
    var bp = filter(ctx, 'bandpass', 10000, 0.8);
    var hp = filter(ctx, 'highpass', 5500 + p.tone * 3500);
    var e = env(ctx, t, amp * 2.0, atk, dec);
    chain(m, bp, hp, e, out);
    chain(noise(ctx, nb, t, dur), filter(ctx, 'highpass', 7000 + p.tone * 2500),
          env(ctx, t, amp * 0.35, atk, dec * 0.8), out);
    return dur;
  }
  V.CH = function (ctx, out, t, amp, p, nb) { return hat(ctx, out, t, amp, p, nb, 0.025 + p.decay * 0.15); };
  V.OH = function (ctx, out, t, amp, p, nb) { return hat(ctx, out, t, amp, p, nb, 0.12 + p.decay * 0.9); };

  /* ---------------- TOMS ---------------- */
  function tom(base) {
    return function (ctx, out, t, amp, p, nb) {
      var r = ratio(p.tune), atk = atkTime(p);
      var f = base * r;
      var dec = 0.12 + p.decay * 0.75;
      var dur = atk + dec + 0.02;
      var o = osc(ctx, 'sine', f * (1.2 + p.tone * 0.8), t, dur);
      o.frequency.exponentialRampToValueAtTime(f, t + 0.08);
      chain(o, env(ctx, t, amp * 1.1, atk, dec), out);
      var o2 = osc(ctx, 'triangle', f * 1.5, t, dur);
      chain(o2, env(ctx, t, amp * 0.15, atk, dec * 0.4), out);
      if (p.tone > 0.02) {
        chain(noise(ctx, nb, t, 0.1), filter(ctx, 'lowpass', 1500 + f * 4),
              env(ctx, t, amp * p.tone * 0.35, atk, 0.04), out);
      }
      return dur;
    };
  }
  V.LT = tom(95);
  V.MT = tom(140);
  V.HT = tom(200);

  /* ---------------- RIM SHOT ---------------- */
  V.RS = function (ctx, out, t, amp, p, nb) {
    var r = ratio(p.tune), atk = atkTime(p);
    var dec = 0.015 + p.decay * 0.07;
    var dur = atk + dec + 0.02;
    var mix = ctx.createGain(); mix.gain.value = 1;
    osc(ctx, 'triangle', 1720 * r, t, dur).connect(mix);
    osc(ctx, 'square', 455 * r, t, dur).connect(mix);
    chain(mix, filter(ctx, 'highpass', 350),
          filter(ctx, 'bandpass', (900 + p.tone * 2600) * r, 1.2),
          env(ctx, t, amp * 1.6, atk, dec), out);
    return dur;
  };

  /* ---------------- 808 ALTERNATE SOUNDS ---------------- */
  /* Maracas: a very short burst of bright noise. */
  V.MA = function (ctx, out, t, amp, p, nb) {
    var r = ratio(p.tune), atk = atkTime(p);
    var dec = 0.018 + p.decay * 0.09;
    var dur = atk + dec + 0.02;
    chain(noise(ctx, nb, t, dur), filter(ctx, 'highpass', (5000 + p.tone * 3000) * r, 0.9),
          env(ctx, t, amp * 1.1, atk, dec), out);
    return dur;
  };

  /* Claves: a pure high tone with a fast decay. */
  V.CL = function (ctx, out, t, amp, p, nb) {
    var r = ratio(p.tune), atk = atkTime(p);
    var dec = 0.02 + p.decay * 0.08;
    var dur = atk + dec + 0.02;
    chain(osc(ctx, 'sine', 2500 * r, t, dur), env(ctx, t, amp * 1.3, atk, dec), out);
    if (p.tone > 0.02)
      chain(osc(ctx, 'triangle', 2500 * r * 2.6, t, dur), env(ctx, t, amp * p.tone * 0.25, atk, dec * 0.5), out);
    return dur;
  };

  /* Congas: higher, shorter "hand drum" versions of the toms. */
  function conga(base) {
    return function (ctx, out, t, amp, p, nb) {
      var r = ratio(p.tune), atk = atkTime(p);
      var f = base * r;
      var dec = 0.06 + p.decay * 0.4;
      var dur = atk + dec + 0.02;
      var o = osc(ctx, 'sine', f * 1.06, t, dur);
      o.frequency.exponentialRampToValueAtTime(f, t + 0.02);
      chain(o, env(ctx, t, amp * 1.15, atk, dec), out);
      chain(osc(ctx, 'sine', f * 2.02, t, dur), env(ctx, t, amp * (0.1 + p.tone * 0.3), atk, dec * 0.25), out);
      return dur;
    };
  }
  V.LC = conga(180);
  V.MC = conga(265);
  V.HC = conga(370);

  /* ---------------- CRASH ---------------- */
  V.CC = function (ctx, out, t, amp, p, nb) {
    var r = ratio(p.tune), atk = atkTime(p);
    var dec = 0.6 + p.decay * 2.8;
    var dur = atk + dec + 0.02;
    var m = metal(ctx, METAL_808, r * 1.45, t, dur, 0.2);
    var hp = filter(ctx, 'highpass', 3500 + p.tone * 3500);
    chain(m, hp, env(ctx, t, amp * 0.9, atk, dec), out);
    chain(noise(ctx, nb, t, dur), filter(ctx, 'highpass', 4000 + p.tone * 3000),
          env(ctx, t, amp * 0.55, atk, dec * 0.85), out);
    // bright initial splash
    chain(noise(ctx, nb, t, 0.2), filter(ctx, 'highpass', 6000),
          env(ctx, t, amp * 0.4, atk, 0.12), out);
    return dur;
  };

  /* ---------------- RIDE ---------------- */
  /* ---------------- COWBELL ---------------- */
  V.CB = function (ctx, out, t, amp, p, nb) {
    var r = ratio(p.tune), atk = atkTime(p);
    var dec = 0.06 + p.decay * 0.5;
    var dur = atk + dec + 0.02;
    var mix = ctx.createGain(); mix.gain.value = 0.5;
    osc(ctx, 'square', 540 * r, t, dur).connect(mix);
    osc(ctx, 'square', 800 * r, t, dur).connect(mix);
    var g = ctx.createGain();                         // sharp click, then a shorter ring
    var pk = amp * 3.4;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(pk, t + atk);
    g.gain.exponentialRampToValueAtTime(pk * 0.35, t + atk + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + atk + dec);
    g.gain.setValueAtTime(0, t + atk + dec + 0.002);
    chain(mix, filter(ctx, 'bandpass', (1100 + p.tone * 2400) * r, 1.4), g, out);
    return dur;
  };

  V.RC = function (ctx, out, t, amp, p, nb) {
    var r = ratio(p.tune), atk = atkTime(p);
    var dec = 0.5 + p.decay * 2.2;
    var dur = atk + dec + 0.02;
    var m = metal(ctx, METAL_RIDE, r * 1.6, t, dur, 0.25);
    chain(m, filter(ctx, 'bandpass', (3000 + p.tone * 4500) * r, 1.6),
          filter(ctx, 'highpass', 1800), env(ctx, t, amp * 1.9, atk, dec), out);
    chain(noise(ctx, nb, t, dur), filter(ctx, 'highpass', 7000),
          env(ctx, t, amp * 0.12, atk, dec * 0.5), out);
    return dur;
  };

  /* ---------------- SAMPLE PLAYBACK ----------------
     Used when a sample has been loaded onto a track. The same knobs apply:
     TUNE = playback speed, DECAY = how much of the sample plays,
     ATTACK = fade-in, TONE = low-pass filter. */
  V.sample = function (ctx, out, t, amp, p, buffer) {
    var rate = ratio(p.tune), atk = atkTime(p);
    var full = buffer.duration / rate;
    var len = Math.max(0.03, full * (0.05 + p.decay * 0.95));
    var src = ctx.createBufferSource();
    src.buffer = buffer;
    src.playbackRate.setValueAtTime(rate, t);
    // TONE fully up = filter bypassed, so the sample plays untouched
    var lp = p.tone < 0.99 ? filter(ctx, 'lowpass', 300 * Math.pow(2, p.tone * 6.2), 0.5) : null;
    var g = ctx.createGain();
    if (p.attack < 0.005) {
      g.gain.setValueAtTime(amp, t);                  // ATTACK 0: no fade-in, keep the sample's own transient
      atk = 0;
    } else {
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(amp, t + atk);
    }
    if (p.decay < 0.99) {
      g.gain.setValueAtTime(amp, t + Math.max(atk, len * 0.25));
      g.gain.exponentialRampToValueAtTime(0.0005, t + len);
    } else {
      g.gain.setValueAtTime(amp, t + Math.max(atk, len - 0.01));
      g.gain.linearRampToValueAtTime(0, t + len);
    }
    if (lp) chain(src, lp, g, out); else chain(src, g, out);
    src.start(t);
    src.stop(t + len + 0.01);
    return len + 0.01;
  };

  RL.Voices = V;
})(window.RL);

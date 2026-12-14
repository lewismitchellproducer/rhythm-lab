/* ==========================================================================
   core.js — shared namespace, instrument definitions and data model
   --------------------------------------------------------------------------
   Everything lives on window.RL so the app works from file:// with plain
   <script> tags (ES modules are blocked on file:// in Chrome).
   ========================================================================== */
window.RL = window.RL || {};

(function (RL) {
  'use strict';

  RL.NUM_STEPS = 16;
  RL.NUM_VARS = 8;
  RL.VAR_NAMES = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];

  /* Instrument list. `color` is the fader/LED colour family. `def` holds
     per-instrument default sound settings. `info` is shown in the
     instrument editor to explain how the sound is synthesised. */
  RL.INSTRUMENTS = [
    { id: 'BD', name: 'Bass Drum', color: 'red',
      def: { level: 0.9, tune: 0, decay: 0.45, attack: 0, tone: 0.45, pan: 0 },
      info: 'A sine-wave oscillator whose pitch falls quickly (a pitch envelope) from a high "punch" frequency down to a low boom around 48 Hz. A tiny burst of filtered noise adds the beater click.',
      ctrl: { tune: 'Base pitch of the boom', decay: 'How long the boom rings', attack: 'Fade-in time (softens the hit)', tone: 'Depth of the pitch drop and amount of click' } },
    { id: 'SD', name: 'Snare Drum', color: 'red',
      def: { level: 0.75, tune: 0, decay: 0.4, attack: 0, tone: 0.55, pan: 0 },
      info: 'Two oscillators (the drum "body") mixed with white noise passed through a high-pass filter (the rattling snare wires). The noise rings longer than the body.',
      ctrl: { tune: 'Pitch of the body oscillators', decay: 'Length of body and snare noise', attack: 'Fade-in time', tone: 'Brightness / snappiness of the noise' } },
    { id: 'CP', alt: 'MA', name: 'Hand Clap', color: 'red',
      def: { level: 0.7, tune: 0, decay: 0.4, attack: 0, tone: 0.5, pan: 0 },
      info: 'Band-pass filtered noise triggered as three rapid bursts about 10 ms apart, followed by a longer tail. The bursts imitate several people clapping not quite together.',
      ctrl: { tune: 'Moves the band-pass filter centre', decay: 'Length of the reverb-like tail', attack: 'Fade-in time', tone: 'Filter brightness' } },
    { id: 'CH', name: 'Closed Hi-Hat', color: 'yellow',
      def: { level: 0.55, tune: 0, decay: 0.3, attack: 0, tone: 0.5, pan: 0.15 },
      info: 'Six square-wave oscillators at clashing, non-harmonic frequencies create a metallic tone. It is high-pass filtered, mixed with noise and given a very short envelope. Playing it cuts off (chokes) the open hi-hat, just like a real hi-hat pedal.',
      ctrl: { tune: 'Pitch of the metallic oscillators', decay: 'Length of the hit', attack: 'Fade-in time', tone: 'High-pass filter: higher = thinner and brighter' } },
    { id: 'OH', name: 'Open Hi-Hat', color: 'yellow',
      def: { level: 0.5, tune: 0, decay: 0.4, attack: 0, tone: 0.5, pan: 0.15 },
      info: 'The same metallic oscillator bank as the closed hat but with a much longer decay. A closed hi-hat on a later step will choke (silence) it.',
      ctrl: { tune: 'Pitch of the metallic oscillators', decay: 'How long the hat stays open', attack: 'Fade-in time', tone: 'High-pass filter brightness' } },
    { id: 'LT', alt: 'LC', name: 'Low Tom', color: 'orange',
      def: { level: 0.7, tune: 0, decay: 0.5, attack: 0, tone: 0.4, pan: -0.35 },
      info: 'A sine oscillator with a gentle downward pitch bend and a little low-passed noise for the skin. Toms are tuned drums: try tuning them to musical intervals.',
      ctrl: { tune: 'Drum pitch', decay: 'Ring time', attack: 'Fade-in time', tone: 'Pitch-bend depth and skin noise' } },
    { id: 'MT', alt: 'MC', name: 'Mid Tom', color: 'orange',
      def: { level: 0.7, tune: 0, decay: 0.5, attack: 0, tone: 0.4, pan: 0 },
      info: 'Same design as the low tom, tuned higher.',
      ctrl: { tune: 'Drum pitch', decay: 'Ring time', attack: 'Fade-in time', tone: 'Pitch-bend depth and skin noise' } },
    { id: 'HT', alt: 'HC', name: 'High Tom', color: 'orange',
      def: { level: 0.7, tune: 0, decay: 0.5, attack: 0, tone: 0.4, pan: 0.35 },
      info: 'Same design as the low tom, tuned higher still.',
      ctrl: { tune: 'Drum pitch', decay: 'Ring time', attack: 'Fade-in time', tone: 'Pitch-bend depth and skin noise' } },
    { id: 'RS', alt: 'CL', name: 'Rim Shot', color: 'orange',
      def: { level: 0.6, tune: 0, decay: 0.3, attack: 0, tone: 0.5, pan: -0.1 },
      info: 'Two high-pitched oscillators with an extremely short envelope through a band-pass filter: a sharp "tick" like a stick hitting the rim of the drum.',
      ctrl: { tune: 'Pitch of the click', decay: 'Length of the click', attack: 'Fade-in time', tone: 'Band-pass filter centre' } },
    { id: 'CC', name: 'Crash Cymbal', color: 'white',
      def: { level: 0.45, tune: 0, decay: 0.6, attack: 0, tone: 0.5, pan: -0.2 },
      info: 'A metallic oscillator bank plus plenty of noise, high-pass filtered, with a long decay. Crashes usually mark the start of a new section.',
      ctrl: { tune: 'Pitch of the metallic partials', decay: 'Wash length', attack: 'Fade-in time (swell)', tone: 'High-pass filter brightness' } },
    { id: 'RC', name: 'Ride Cymbal', color: 'white',
      def: { level: 0.4, tune: 0, decay: 0.55, attack: 0, tone: 0.5, pan: 0.25 },
      info: 'A different set of metallic frequencies through a band-pass filter with less noise, giving a pingy, more defined cymbal for keeping time.',
      ctrl: { tune: 'Pitch of the ping', decay: 'Ring time', attack: 'Fade-in time', tone: 'Band-pass filter centre' } },
    { id: 'CB', name: 'Cowbell', color: 'yellow',
      def: { level: 0.45, tune: 0, decay: 0.35, attack: 0, tone: 0.5, pan: 0.1 },
      info: 'Two square-wave oscillators a little over a fifth apart (about 540 Hz and 800 Hz) through a band-pass filter, with a sharp click followed by a shorter ring. This is the classic analogue drum-machine cowbell heard all over electro, hip-hop and Latin-influenced music.',
      ctrl: { tune: 'Pitch of both oscillators', decay: 'Length of the ring', attack: 'Fade-in time', tone: 'Band-pass filter centre (darker / brighter)' } }
  ];
  RL.NUM_TRACKS = RL.INSTRUMENTS.length;

  /* Alternate sounds. Like the TR-808 (whose CP/MA, RS/CL and tom/conga
     switches share a track) and the TR-8S instrument select, these tracks can
     play a second sound. kit[i].voice = '' (main sound) or the alt id. */
  RL.ALT_VOICES = {
    MA: { base: 'CP', name: 'Maracas',
          info: 'Very short bursts of high-pass filtered white noise: the "shaker" sound of the 808. It shares a track with the hand clap, just like the CP/MA switch on the original machine.',
          ctrl: { tune: 'Moves the noise filter', decay: 'Length of the shake', attack: 'Fade-in time', tone: 'Brightness' } },
    CL: { base: 'RS', name: 'Claves',
          info: 'A single high, pure tone (about 2.5 kHz) with a very short decay: two wooden sticks struck together. It shares a track with the rim shot (the RS/CL switch on the 808).',
          ctrl: { tune: 'Pitch of the click', decay: 'Length of the click', attack: 'Fade-in time', tone: 'Adds a little woody overtone' } },
    LC: { base: 'LT', name: 'Low Conga',
          info: 'A higher, shorter sine-wave "drum" with almost no pitch bend: a hand drum rather than a tom. On the 808 the three toms switch to three congas.',
          ctrl: { tune: 'Drum pitch', decay: 'Ring time', attack: 'Fade-in time', tone: 'Slap (attack brightness)' } },
    MC: { base: 'MT', name: 'Mid Conga',
          info: 'Same design as the low conga, tuned higher.',
          ctrl: { tune: 'Drum pitch', decay: 'Ring time', attack: 'Fade-in time', tone: 'Slap (attack brightness)' } },
    HC: { base: 'HT', name: 'High Conga',
          info: 'Same design as the low conga, tuned higher still.',
          ctrl: { tune: 'Drum pitch', decay: 'Ring time', attack: 'Fade-in time', tone: 'Slap (attack brightness)' } }
  };

  /* What track i is currently playing: the instrument or its alternate. */
  RL.voiceOf = function (i) {
    var inst = RL.INSTRUMENTS[i], k = RL.state && RL.state.kit && RL.state.kit[i];
    if (k && k.voice && k.voice === inst.alt) {
      var a = RL.ALT_VOICES[inst.alt];
      return { id: inst.alt, name: a.name, info: a.info, ctrl: a.ctrl, alt: true };
    }
    return { id: inst.id, name: inst.name, info: inst.info, ctrl: inst.ctrl, alt: false };
  };
  RL.indexOf = function (id) {
    for (var i = 0; i < RL.INSTRUMENTS.length; i++) if (RL.INSTRUMENTS[i].id === id) return i;
    return -1;
  };

  function pct(v) { return Math.round(v * 100) + '%'; }

  /* Parameter definitions used by every knob / fader. */
  RL.PARAMS = {
    level:  { label: 'LEVEL',  min: 0,   max: 1,  step: 0.01,
              fmt: function (v) {
                if (v < 0.005) return '-\u221E dB';
                var db = 40 * Math.log10(v / RL.UNITY_LEVEL);
                return (db > 0.05 ? '+' : '') + db.toFixed(1) + ' dB';
              } },
    tune:   { label: 'TUNE',   min: -12, max: 12, step: 0.1,
              fmt: function (v) { return (v > 0.04 ? '+' : '') + v.toFixed(1) + ' st'; } },
    decay:  { label: 'DECAY',  min: 0,   max: 1,  step: 0.01, fmt: pct },
    attack: { label: 'ATTACK', min: 0,   max: 1,  step: 0.01,
              fmt: function (v) { return v < 0.005 ? '0 ms' : Math.round(1 + v * 79) + ' ms'; } },
    tone:   { label: 'TONE',   min: 0,   max: 1,  step: 0.01, fmt: pct },
    pan:    { label: 'PAN',    min: -1,  max: 1,  step: 0.01,
              fmt: function (v) { return Math.abs(v) < 0.02 ? 'C' : (v < 0 ? 'L' : 'R') + Math.round(Math.abs(v) * 100); } }
  };
  RL.SOUND_PARAMS = ['tune', 'decay', 'attack', 'tone', 'pan', 'level'];

  /* Fader position that passes audio at exactly 0 dB (unity gain). */
  RL.UNITY_LEVEL = 0.95;

  RL.clone = function (o) { return JSON.parse(JSON.stringify(o)); };
  RL.clamp = function (v, a, b) { return v < a ? a : v > b ? b : v; };

  /* ---------- data model ---------- */
  RL.DEFAULT_VEL = 0.8;   // ~ MIDI velocity 100 — leaves headroom for accents

  RL.newStep = function () { return { on: false, vel: RL.DEFAULT_VEL, prob: 1, sub: 1 }; };

  RL.newVariation = function () {
    var steps = [];
    for (var t = 0; t < RL.NUM_TRACKS; t++) {
      var row = [];
      for (var s = 0; s < RL.NUM_STEPS; s++) row.push(RL.newStep());
      steps.push(row);
    }
    var acc = [];
    for (var a = 0; a < RL.NUM_STEPS; a++) acc.push(false);
    return { steps: steps, accent: acc };
  };

  RL.defaultKit = function () {
    return RL.INSTRUMENTS.map(function (inst) {
      var k = RL.clone(inst.def);
      k.mute = false; k.solo = false; k.voice = '';
      return k;
    });
  };

  /* A "pattern" is everything that gets saved: timing, all 8 variations,
     the kit (sound settings) and the mixer. */
  RL.newPattern = function () {
    var vars = [];
    for (var v = 0; v < RL.NUM_VARS; v++) vars.push(RL.newVariation());
    return {
      version: 1,
      name: 'INIT PATTERN',
      bpm: 120,
      swing: 0,
      accent: 0.5,
      master: 0.8,
      variations: vars,
      kit: RL.defaultKit()
    };
  };

  RL.variationHasNotes = function (v) {
    for (var t = 0; t < v.steps.length; t++)
      for (var s = 0; s < v.steps[t].length; s++) if (v.steps[t][s].on) return true;
    for (var a = 0; a < v.accent.length; a++) if (v.accent[a]) return true;
    return false;
  };

  /* Make sure anything loaded from storage / file has every field. */
  RL.sanitizePattern = function (p) {
    var out = RL.newPattern();
    if (!p || typeof p !== 'object') return out;
    if (typeof p.name === 'string') out.name = p.name.slice(0, 24);
    if (isFinite(p.bpm)) out.bpm = RL.clamp(+p.bpm, 40, 250);
    if (isFinite(p.swing)) out.swing = RL.clamp(+p.swing, 0, 100);
    if (isFinite(p.accent)) out.accent = RL.clamp(+p.accent, 0, 1);
    if (isFinite(p.master)) out.master = RL.clamp(+p.master, 0, 1);
    if (Array.isArray(p.variations)) {
      for (var v = 0; v < RL.NUM_VARS && v < p.variations.length; v++) {
        var src = p.variations[v]; if (!src) continue;
        var dst = out.variations[v];
        for (var t = 0; t < RL.NUM_TRACKS; t++) {
          var row = src.steps && src.steps[t]; if (!row) continue;
          for (var s = 0; s < RL.NUM_STEPS; s++) {
            var st = row[s]; if (!st) continue;
            dst.steps[t][s] = {
              on: !!st.on,
              vel: isFinite(st.vel) ? RL.clamp(+st.vel, 0.05, 1) : RL.DEFAULT_VEL,
              prob: isFinite(st.prob) ? RL.clamp(+st.prob, 0, 1) : 1,
              sub: isFinite(st.sub) ? RL.clamp(Math.round(st.sub), 1, 4) : 1
            };
          }
        }
        if (Array.isArray(src.accent))
          for (var a = 0; a < RL.NUM_STEPS; a++) dst.accent[a] = !!src.accent[a];
      }
    }
    if (Array.isArray(p.chain)) {                      // song order of variations
      var ch = p.chain.filter(function (v) { return v === (v | 0) && v >= 0 && v < RL.NUM_VARS; }).slice(0, 64);
      if (ch.length) out.chain = ch;
    }
    if (Array.isArray(p.kit)) {
      for (var k = 0; k < RL.NUM_TRACKS; k++) {
        var ks = p.kit[k]; if (!ks) continue;
        RL.SOUND_PARAMS.forEach(function (name) {
          var def = RL.PARAMS[name];
          if (isFinite(ks[name])) out.kit[k][name] = RL.clamp(+ks[name], def.min, def.max);
        });
        out.kit[k].mute = !!ks.mute; out.kit[k].solo = !!ks.solo;
        out.kit[k].voice = (ks.voice && ks.voice === RL.INSTRUMENTS[k].alt) ? ks.voice : '';
      }
    }
    return out;
  };

  /* The pattern being edited (saved data) ... */
  RL.state = RL.newPattern();

  /* ... and session-only UI/transport state (never saved). */
  RL.session = {
    chain: [0],          // variations that play in sequence
    chainPos: 0,
    pendingChain: null,  // queued variation change, applied at the end of the bar
    playVar: 0,          // variation the sequencer is currently playing
    editVar: 0,          // variation shown on the grid
    selected: 0,         // instrument shown in the instrument editor
    stepMode: 'trig',    // trig | vel | prob | sub
    clipboard: null,
    savedAs: null        // name in browser storage, once saved or loaded
  };
})(window.RL);

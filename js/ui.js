/* ==========================================================================
   ui.js — builds the panel, handles user input and draws the playhead
   ========================================================================== */
(function (RL) {
  'use strict';

  var U = {};
  var C = RL.Controls, el = C.el;
  var ses = RL.session;
  var ACC = RL.NUM_TRACKS;                 // row index used for the accent row
  var $ = function (id) { return document.getElementById(id); };

  var stepEls = [];        // [row][step] -> button
  var rowEls = [];         // grid rows
  var rulerCells = [];
  var hitLeds = [];        // [track] -> [led elements] (grid + mixer + editor)
  var hitOff = [];         // [track] -> time (ms) to switch LED off
  var msBtns = [];         // [track] -> {m:[...], s:[...]}
  var stripEls = [];
  var varBtns = [];
  var curPlayStep = -1;
  var msgTimer = null;

  function curVar() { return RL.state.variations[ses.editVar]; }

  /* ===================================================================
     STATE CHANGES (everything that edits RL.state goes through here)
     =================================================================== */
  var dirtyTimer = null;
  function dirty() {
    RL.state.chain = ses.chain.slice();     // keep the song order with the pattern
    clearTimeout(dirtyTimer);
    dirtyTimer = setTimeout(RL.Patterns.autosave, 400);
  }

  function setGlobal(name, v) {
    RL.state[name] = v;
    if (name === 'master') RL.Audio.updateMaster();
    if (name === 'bpm') { renderBpm(); renderTempoCalc(); }
    renderLcd();
    dirty();
  }

  function setKit(i, p, v) {
    RL.state.kit[i][p] = v;
    RL.Audio.updateChannel(i);
    dirty();
  }

  function setBpm(v) {
    v = Math.round(RL.clamp(v, 40, 250) * 10) / 10;
    C.sync('g.bpm', v, null);     // move the knob
    setGlobal('bpm', v);
  }

  U.toggleMute = function (i) {
    RL.state.kit[i].mute = !RL.state.kit[i].mute;
    RL.Audio.init();
    RL.Audio.updateGates();
    renderMuteSolo();
    dirty();
  };
  U.toggleSolo = function (i) {
    RL.state.kit[i].solo = !RL.state.kit[i].solo;
    RL.Audio.init();
    RL.Audio.updateGates();
    renderMuteSolo();
    dirty();
  };

  /* Replace the whole pattern (load, example, reset, import). */
  U.loadPattern = function (p) {
    RL.state = p;
    ses.chain = p.chain && p.chain.length ? p.chain.slice() : [0];
    ses.pendingChain = null; ses.chainPos = 0;
    ses.playVar = ses.chain[0]; ses.editVar = ses.chain[0];
    RL.Audio.updateAll();
    refreshControls();
    renderAll();
    dirty();
  };

  /* Push values from RL.state into every knob/fader without triggering. */
  function refreshControls() {
    ['bpm', 'swing', 'accent', 'master'].forEach(function (g) {
      C.sync('g.' + g, RL.state[g], null);
    });
    RL.state.kit.forEach(function (k, i) {
      RL.SOUND_PARAMS.forEach(function (p) { C.sync('k.' + i + '.' + p, k[p], null); });
    });
  }

  /* ===================================================================
     LCD / DISPLAYS
     =================================================================== */
  U.msg = function (text, ms) {
    $('lcd1').textContent = text;
    $('lcd1').classList.add('flash');
    clearTimeout(msgTimer);
    msgTimer = setTimeout(function () {
      $('lcd1').classList.remove('flash');
      renderLcd();
    }, ms || 1600);
  };

  function renderLcd() {
    if (!$('lcd1').classList.contains('flash')) $('lcd1').textContent = RL.state.name;
    var chain = ses.chain.map(function (v) { return RL.VAR_NAMES[v]; }).join('');
    var seq = '';
    if (ses.chain.length > 1)
      seq = RL.Seq.playing && ses.viewPos !== undefined
        ? ' BAR ' + (ses.viewPos + 1) + '/' + ses.chain.length
        : ' [' + (chain.length > 8 ? chain.slice(0, 7) + '…' : chain) + ']';
    $('lcd2').textContent =
      'VAR ' + RL.VAR_NAMES[ses.editVar] + seq +
      '  ' + RL.state.bpm.toFixed(1) + 'BPM  SHUF ' + Math.round(RL.state.swing) + '%  ' +
      (RL.Seq.playing ? '▶ PLAY' : '■ STOP');
  }

  function renderBpm() {
    $('bpmSeg').textContent = RL.state.bpm.toFixed(1);
  }

  function renderTempoCalc() {
    var bpm = RL.state.bpm, beat = 60 / bpm;
    function ms(x) { return Math.round(x * 1000) + ' ms'; }
    $('tempoCalc').innerHTML =
      '<div class="calc-title">AT ' + bpm.toFixed(1) + ' BPM</div>' +
      '<div><span>Quarter note (1 beat)</span><b>' + ms(beat) + '</b></div>' +
      '<div><span>Eighth note</span><b>' + ms(beat / 2) + '</b></div>' +
      '<div><span>Sixteenth note (1 step)</span><b>' + ms(beat / 4) + '</b></div>' +
      '<div><span>One bar (16 steps)</span><b>' + (beat * 4).toFixed(2) + ' s</b></div>';
  }

  /* ===================================================================
     CONTROL STRIP
     =================================================================== */
  function buildControlStrip() {
    $('masterKnob').appendChild(C.Knob({
      key: 'g.master', label: 'MASTER', min: 0, max: 1, step: 0.01, value: RL.state.master, def: 0.8,
      param: 'level', size: 'lg', title: 'Master output volume',
      onInput: function (v) { setGlobal('master', v); }
    }).el);

    $('bpmKnob').appendChild(C.Knob({
      key: 'g.bpm', label: 'TEMPO', min: 40, max: 250, step: 1, value: RL.state.bpm, def: 120,
      size: 'lg', fmt: function () { return ''; }, title: 'Tempo in beats per minute (40–250)',
      onInput: function (v) { setGlobal('bpm', v); }
    }).el);

    $('swingKnob').appendChild(C.Knob({
      key: 'g.swing', label: 'SHUFFLE', min: 0, max: 100, step: 1, value: RL.state.swing, def: 0,
      size: 'lg', fmt: function (v) { return Math.round(v) + '%'; },
      title: 'Swing: delays every second 16th note. 0% = straight, ~66% = triplet shuffle',
      onInput: function (v) { setGlobal('swing', v); }
    }).el);

    $('accentKnob').appendChild(C.Knob({
      key: 'g.accent', label: 'ACCENT', min: 0, max: 1, step: 0.01, value: RL.state.accent, def: 0.5,
      size: 'lg', fmt: function (v) { return Math.round(v * 100) + '%'; },
      title: 'How much louder accented steps (AC row) play',
      onInput: function (v) { setGlobal('accent', v); }
    }).el);

    $('bpmDown').addEventListener('click', function () { setBpm(Math.round(RL.state.bpm) - 1); });
    $('bpmUp').addEventListener('click', function () { setBpm(Math.round(RL.state.bpm) + 1); });
    $('tapBtn').addEventListener('pointerdown', function (e) { e.preventDefault(); U.tap(); });
    $('playBtn').addEventListener('click', function () { RL.Seq.toggle(); });

    // variations
    RL.VAR_NAMES.forEach(function (n, i) {
      var b = el('button', 'hw-btn var-btn');
      b.innerHTML = '<span class="led green"></span>' + n;
      b.title = 'Variation ' + n + ' (Shift+click to chain)';
      b.addEventListener('click', function (e) { U.selectVariation(i, e.shiftKey); });
      $('varBtns').appendChild(b);
      varBtns.push(b);
    });

    $('copyBtn').addEventListener('click', function () {
      ses.clipboard = RL.clone(curVar());
      U.msg('COPIED VAR ' + RL.VAR_NAMES[ses.editVar]);
      $('pasteBtn').classList.add('armed');
    });
    $('pasteBtn').addEventListener('click', function () {
      if (!ses.clipboard) { U.msg('NOTHING TO PASTE'); return; }
      RL.state.variations[ses.editVar] = RL.clone(ses.clipboard);
      U.msg('PASTED TO VAR ' + RL.VAR_NAMES[ses.editVar]);
      renderGrid(); renderVars(); dirty();
    });
    $('clearBtn').addEventListener('click', function () {
      RL.state.variations[ses.editVar] = RL.newVariation();
      U.msg('CLEARED VAR ' + RL.VAR_NAMES[ses.editVar]);
      renderGrid(); renderVars(); dirty();
    });
    $('randomBtn').addEventListener('click', function () {
      RL.state.variations[ses.editVar] = RL.Patterns.randomVariation();
      U.msg('RANDOM VAR ' + RL.VAR_NAMES[ses.editVar]);
      renderGrid(); renderVars(); dirty();
    });
    $('resetBtn').addEventListener('click', function () {
      U.confirm('Reset everything? All 8 variations, tempo and sound settings return to defaults. (Saved patterns are not affected.)', 'RESET').then(function (ok) {
        if (!ok) return;
        U.loadPattern(RL.newPattern());
        ses.savedAs = null; setNotes(null);
        U.msg('PATTERN RESET');
      });
    });

    // step modes
    Array.prototype.forEach.call(document.querySelectorAll('#modeBtns .mode'), function (b) {
      b.addEventListener('click', function () { U.setMode(b.dataset.mode); });
    });
  }

  var MODE_HELP = {
    trig: 'Click a step to turn it on or off. Click and drag along a row to paint several steps.',
    vel: 'VELOCITY: drag a step up/down to set how hard it hits (1–127), or click to cycle levels.',
    prob: 'PROBABILITY: drag a step up/down to set its chance of playing, or click to cycle 100/75/50/25%.',
    sub: 'SUB STEP: click a step to cycle 1, 2, 3 or 4 rapid hits (ratchets) within that step.'
  };
  U.setMode = function (m) {
    ses.stepMode = m;
    Array.prototype.forEach.call(document.querySelectorAll('#modeBtns .mode'), function (b) {
      b.classList.toggle('on', b.dataset.mode === m);
    });
    $('grid').className = 'grid mode-' + m;
    $('modeHelp').textContent = MODE_HELP[m];
    renderGrid();
  };

  /* Tap tempo: average the gaps between the last few taps. */
  var taps = [];
  U.tap = function () {
    var t = performance.now();
    if (taps.length && t - taps[taps.length - 1] > 2000) taps = [];
    taps.push(t);
    if (taps.length > 5) taps.shift();
    var led = $('tapLed');
    led.classList.add('on');
    setTimeout(function () { led.classList.remove('on'); }, 90);
    if (taps.length >= 2) {
      var sum = 0;
      for (var i = 1; i < taps.length; i++) sum += taps[i] - taps[i - 1];
      setBpm(60000 / (sum / (taps.length - 1)));
      U.msg('TAP TEMPO ' + RL.state.bpm.toFixed(1), 900);
    } else {
      U.msg('TAP AGAIN...', 900);
    }
  };

  /* Variation select / chain. While playing, the change waits for the bar line. */
  U.selectVariation = function (i, chainMode) {
    var base = ses.pendingChain || ses.chain;
    var next;
    if (chainMode) {
      next = base.slice();
      var at = next.indexOf(i);
      if (at >= 0 && next.length > 1) next.splice(at, 1);
      else if (at < 0) next.push(i);
      next.sort();
    } else {
      next = [i];
    }
    if (RL.Seq.playing) {
      ses.pendingChain = next;
      U.msg('NEXT: VAR ' + next.map(function (v) { return RL.VAR_NAMES[v]; }).join('-'), 1200);
    } else {
      ses.chain = next;
      ses.playVar = next[0];
      ses.editVar = next.indexOf(i) >= 0 ? i : next[0];
      renderGrid();
    }
    renderVars();
    renderLcd();
  };

  function renderVars() {
    var playingNow = RL.Seq.playing;
    varBtns.forEach(function (b, i) {
      b.classList.toggle('current', i === ses.editVar);
      b.classList.toggle('chain', ses.chain.indexOf(i) >= 0);
      b.classList.toggle('pending', !!(playingNow && ses.pendingChain && ses.pendingChain.indexOf(i) >= 0));
      b.classList.toggle('has', RL.variationHasNotes(RL.state.variations[i]));
    });
  }

  /* ===================================================================
     SEQUENCER GRID
     =================================================================== */
  function buildGrid() {
    var grid = $('grid');
    grid.innerHTML = '';

    // counting ruler: 1 e & a 2 e & a ...
    var ruler = el('div', 'g-row ruler');
    ruler.appendChild(el('div', 'g-head silk', 'STEP / COUNT'));
    ruler.appendChild(el('div', 'g-ms'));
    var rs = el('div', 'g-steps');
    var sub = ['', 'e', '&', 'a'];
    for (var s = 0; s < RL.NUM_STEPS; s++) {
      var c = el('div', 'r-cell b' + Math.floor(s / 4));
      c.innerHTML = '<span class="r-num">' + (s + 1) + '</span><span class="r-cnt">' +
                    (s % 4 === 0 ? (s / 4 + 1) : sub[s % 4]) + '</span>';
      if (s % 4 === 0) c.classList.add('beat');
      rs.appendChild(c);
      rulerCells.push(c);
    }
    ruler.appendChild(rs);
    grid.appendChild(ruler);

    for (var tr = 0; tr <= ACC; tr++) grid.appendChild(buildRow(tr));
  }

  function buildRow(tr) {
    var isAcc = tr === ACC;
    var inst = RL.INSTRUMENTS[tr];
    var row = el('div', 'g-row' + (isAcc ? ' acc-row' : ' c-' + inst.color));
    var head;
    if (isAcc) {
      head = el('div', 'g-head inst-btn acc');
      head.innerHTML = '<span class="led red"></span><span class="abbr">AC</span><span class="nm">Accent</span>';
      head.title = 'Accent: makes every instrument on that step louder (see ACCENT knob)';
    } else {
      head = el('button', 'g-head inst-btn');
      head.innerHTML = '<span class="led ' + inst.color + '"></span><span class="abbr" data-vabbr="' + tr + '">' + inst.id +
                       '</span><span class="nm" data-vname="' + tr + '">' + inst.name + '</span>';
      head.setAttribute('data-vtitle', tr);
      head.title = inst.name + ' — click to select & hear it';
      head.addEventListener('click', function () { U.select(tr); RL.Audio.preview(tr); });
      addHitLed(tr, head.querySelector('.led'));
    }
    row.appendChild(head);

    var ms = el('div', 'g-ms');
    if (!isAcc) {
      var m = el('button', 'ms-btn m', 'M'); m.title = 'Mute ' + inst.name;
      var so = el('button', 'ms-btn s', 'S'); so.title = 'Solo ' + inst.name;
      m.addEventListener('click', function () { U.toggleMute(tr); });
      so.addEventListener('click', function () { U.toggleSolo(tr); });
      ms.appendChild(m); ms.appendChild(so);
      addMsBtns(tr, m, so);
    }
    row.appendChild(ms);

    var steps = el('div', 'g-steps');
    stepEls[tr] = [];
    for (var s = 0; s < RL.NUM_STEPS; s++) {
      var b = el('button', 'step b' + Math.floor(s / 4));
      b.dataset.tr = tr; b.dataset.s = s;
      b.setAttribute('aria-label', (isAcc ? 'Accent' : inst.name) + ' step ' + (s + 1));
      b.tabIndex = -1;
      b._fill = el('i', 'fill'); b._pips = el('i', 'pips'); b._val = el('i', 'val');
      b.appendChild(b._fill); b.appendChild(b._pips); b.appendChild(b._val);
      steps.appendChild(b);
      stepEls[tr].push(b);
    }
    row.appendChild(steps);
    rowEls[tr] = row;
    return row;
  }

  function addHitLed(tr, led) { (hitLeds[tr] = hitLeds[tr] || []).push(led); }
  function addMsBtns(tr, m, s) {
    msBtns[tr] = msBtns[tr] || { m: [], s: [] };
    msBtns[tr].m.push(m); msBtns[tr].s.push(s);
  }

  function renderStep(tr, s) {
    var b = stepEls[tr][s], v = curVar();
    if (tr === ACC) { b.classList.toggle('on', v.accent[s]); return; }
    var st = v.steps[tr][s];
    var mode = ses.stepMode;
    b.classList.toggle('on', st.on);
    b.classList.toggle('prob', st.on && st.prob < 1);
    b.style.setProperty('--vel', st.vel.toFixed(2));
    var fill = 0, txt = '';
    if (st.on) {
      if (mode === 'vel') { fill = st.vel; txt = Math.round(st.vel * 127); }
      else if (mode === 'prob') { fill = st.prob; txt = Math.round(st.prob * 100); }
      else if (mode === 'sub' && st.sub > 1) txt = '×' + st.sub;
    }
    b.style.setProperty('--fill', fill);
    b._val.textContent = txt;
    b._pips.textContent = st.on && st.sub > 1 ? new Array(st.sub + 1).join('•') : '';
  }

  function renderGrid() {
    for (var tr = 0; tr <= ACC; tr++)
      for (var s = 0; s < RL.NUM_STEPS; s++) renderStep(tr, s);
    renderLcd();
  }

  /* ---- step editing (pointer) ---- */
  var VEL_CYCLE = [1, 0.8, 0.6, 0.35, 0.15];
  var PROB_CYCLE = [1, 0.75, 0.5, 0.25];
  var drag = null;

  function stepFromPoint(x, y) {
    var t = document.elementFromPoint(x, y);
    return t && t.closest ? t.closest('.step') : null;
  }

  function stepInfo(tr, s) {
    var st = curVar().steps[tr][s];
    var name = RL.INSTRUMENTS[tr].id + ' STEP ' + (s + 1);
    if (ses.stepMode === 'vel') return name + '  VEL ' + Math.round(st.vel * 127);
    if (ses.stepMode === 'prob') return name + '  PROB ' + Math.round(st.prob * 100) + '%';
    if (ses.stepMode === 'sub') return name + '  SUB ×' + st.sub;
    return name;
  }

  function setOn(tr, s, on) {
    var v = curVar();
    if (tr === ACC) v.accent[s] = on;
    else v.steps[tr][s].on = on;
    renderStep(tr, s);
  }

  function onStepDown(e) {
    var b = e.target.closest('.step');
    if (!b || e.button > 0) return;
    e.preventDefault();
    RL.Audio.init();
    var tr = +b.dataset.tr, s = +b.dataset.s;
    var v = curVar();
    var mode = ses.stepMode;

    if (tr === ACC || mode === 'trig') {
      var val = tr === ACC ? !v.accent[s] : !v.steps[tr][s].on;
      setOn(tr, s, val);
      if (val && tr !== ACC && !RL.Seq.playing) RL.Audio.preview(tr, v.steps[tr][s].vel);
      drag = { type: 'paint', tr: tr, val: val, last: s };
    } else {
      var st = v.steps[tr][s];
      var wasOn = st.on;
      st.on = true;
      var start = mode === 'vel' ? st.vel : mode === 'prob' ? st.prob : st.sub;
      drag = { type: 'value', tr: tr, s: s, y: e.clientY, start: start, moved: false, wasOn: wasOn };
      renderStep(tr, s);
      U.msg(stepInfo(tr, s), 1400);
    }
    window.addEventListener('pointermove', onStepMove);
    window.addEventListener('pointerup', onStepUp);
    window.addEventListener('pointercancel', onStepUp);
  }

  function onStepMove(e) {
    if (!drag) return;
    if (drag.type === 'paint') {
      var b = stepFromPoint(e.clientX, e.clientY);
      if (!b || +b.dataset.tr !== drag.tr) return;
      var s = +b.dataset.s;
      if (s !== drag.last) { setOn(drag.tr, s, drag.val); drag.last = s; }
      return;
    }
    var dy = drag.y - e.clientY;
    if (Math.abs(dy) < 4 && !drag.moved) return;
    drag.moved = true;
    var st = curVar().steps[drag.tr][drag.s];
    var mode = ses.stepMode;
    if (mode === 'vel') st.vel = RL.clamp(Math.round((drag.start + dy / 120) * 127) / 127, 1 / 127, 1);
    else if (mode === 'prob') st.prob = RL.clamp(Math.round((drag.start + dy / 120) * 20) / 20, 0.05, 1);
    else if (mode === 'sub') st.sub = RL.clamp(Math.round(drag.start + dy / 25), 1, 4);
    renderStep(drag.tr, drag.s);
    U.msg(stepInfo(drag.tr, drag.s), 1400);
  }

  function cycle(list, cur) {
    var best = 0;
    for (var i = 0; i < list.length; i++) if (Math.abs(list[i] - cur) < Math.abs(list[best] - cur)) best = i;
    return list[(best + 1) % list.length];
  }

  function onStepUp() {
    window.removeEventListener('pointermove', onStepMove);
    window.removeEventListener('pointerup', onStepUp);
    window.removeEventListener('pointercancel', onStepUp);
    if (drag && drag.type === 'value') {
      var st = curVar().steps[drag.tr][drag.s];
      var mode = ses.stepMode;
      if (!drag.moved && drag.wasOn) {          // a simple click cycles values
        if (mode === 'vel') st.vel = cycle(VEL_CYCLE, st.vel);
        else if (mode === 'prob') st.prob = cycle(PROB_CYCLE, st.prob);
        else if (mode === 'sub') st.sub = st.sub % 4 + 1;
      }
      renderStep(drag.tr, drag.s);
      U.msg(stepInfo(drag.tr, drag.s), 1400);
      if (!RL.Seq.playing && mode === 'vel') RL.Audio.preview(drag.tr, st.vel);
    }
    drag = null;
    renderVars();
    dirty();
  }

  /* ===================================================================
     INSTRUMENT EDITOR (selected instrument)
     =================================================================== */
  U.select = function (i) {
    ses.selected = i;
    rowEls.forEach(function (r, k) { if (r) r.classList.toggle('selected', k === i); });
    stripEls.forEach(function (st, k) { st.classList.toggle('selected', k === i); });
    buildInstEdit();
  };

  /* Knob positions at which a loaded sample plays exactly as recorded. */
  var SAMPLE_NEUTRAL = { tune: 0, decay: 1, attack: 0, tone: 1, level: RL.UNITY_LEVEL, pan: 0 };
  var SAMPLE_NEUTRAL_KEYS = Object.keys(SAMPLE_NEUTRAL);
  U.lastSynth = [];

  function buildInstEdit() {
    var i = ses.selected, inst = RL.INSTRUMENTS[i], k = RL.state.kit[i];
    var vo = RL.voiceOf(i);
    var box = $('instEdit');
    box.innerHTML = '';
    box.className = 'inst-edit c-' + inst.color;
    $('ieSummary').innerHTML = '<span class="led ' + inst.color + '"></span>' + vo.id + ' · ' + vo.name;
    addHitLed(i, $('ieSummary').querySelector('.led'));
    // remove stale editor LEDs
    hitLeds[i] = (hitLeds[i] || []).filter(function (l) { return l.isConnected; });

    var head = el('div', 'ie-head');
    head.innerHTML = '<div class="ie-name"><span class="led ' + inst.color + '"></span><span class="abbr">' + vo.id +
      '</span><span class="nm">' + vo.name + '</span></div>';
    if (inst.alt) {                                   // 808-style sound switch (e.g. CP / MA)
      var sw = el('div', 'voice-sw');
      sw.title = 'This track can play two sounds, like the switches on the TR-808';
      [['', inst.id, inst.name], [inst.alt, inst.alt, RL.ALT_VOICES[inst.alt].name]].forEach(function (o) {
        var b = el('button', 'hw-btn sm' + ((k.voice || '') === o[0] ? ' on' : ''), o[1]);
        b.title = o[2];
        b.addEventListener('click', function () {
          if ((RL.state.kit[i].voice || '') === o[0]) return;
          RL.state.kit[i].voice = o[0];
          dirty(); renderNames(); buildInstEdit();
          RL.Audio.preview(i); U.msg(inst.id + ' TRACK: ' + o[2].toUpperCase());
        });
        sw.appendChild(b);
      });
      head.appendChild(sw);
    }
    box.appendChild(head);
    addHitLed(i, head.querySelector('.led'));

    var knobs = el('div', 'ie-knobs');
    RL.SOUND_PARAMS.forEach(function (p) {
      knobs.appendChild(C.Knob({
        key: 'k.' + i + '.' + p, param: p, value: k[p], def: inst.def[p], size: 'md',
        title: p === 'level' ? 'Channel volume (same as the mixer fader)' :
               p === 'pan' ? 'Position in the stereo field' : vo.ctrl[p],
        onInput: function (v) { setKit(i, p, v); }
      }).el);
    });
    box.appendChild(knobs);

    var src = el('div', 'ie-src');
    var smp = RL.Audio.samples[i];
    src.innerHTML = '<span class="silk">SOURCE</span><span class="src-name">' +
      (smp ? 'SAMPLE: ' + escapeHtml(smp.name) : 'SYNTHESISED') + '</span>';
    box.appendChild(src);

    // MIDI note this sound uses for EXPORT MIDI / IMPORT MIDI (match it to your DAW's drum kit)
    var mn = el('div', 'ie-midi');
    mn.innerHTML = '<span class="silk">MIDI NOTE</span>';
    var down = el('button', 'hw-btn sm', '\u2212'), up = el('button', 'hw-btn sm', '+');
    var val = el('span', 'midi-val'), gm = el('button', 'hw-btn sm', 'GM');
    down.title = 'One note lower'; up.title = 'One note higher';
    gm.title = 'Back to the General MIDI note';
    mn.title = 'The note this sound uses in exported MIDI files. If a DAW drum kit plays the wrong sound, set this to the note of the matching pad (C3 = 60).';
    function showNote() {
      var n = RL.Midi.noteFor(vo.id);
      val.textContent = n + ' \u00B7 ' + RL.Midi.noteName(n);
      val.classList.toggle('custom', RL.Midi.isCustom(vo.id));
      gm.disabled = !RL.Midi.isCustom(vo.id);
    }
    function setNote(n) { RL.Midi.setNote(vo.id, n); showNote(); U.msg(vo.id + ' MIDI NOTE ' + RL.Midi.noteFor(vo.id) + ' ' + RL.Midi.noteName(RL.Midi.noteFor(vo.id))); }
    down.addEventListener('click', function () { setNote(RL.Midi.noteFor(vo.id) - 1); });
    up.addEventListener('click', function () { setNote(RL.Midi.noteFor(vo.id) + 1); });
    gm.addEventListener('click', function () { setNote(RL.Midi.NOTE[vo.id]); });
    [down, val, up, gm].forEach(function (x) { mn.appendChild(x); });
    showNote();
    box.appendChild(mn);

    var btns = el('div', 'btn-row ie-btns');
    var prev = el('button', 'hw-btn', 'PREVIEW');
    prev.addEventListener('click', function () { RL.Audio.preview(i); });
    var load = el('button', 'hw-btn', 'LOAD SAMPLE');
    load.title = 'Replace this sound with an audio file (WAV, MP3, AIFF...)';
    load.addEventListener('click', function () { $('sampleFile').click(); });
    var synth = el('button', 'hw-btn', 'USE SYNTH');
    synth.disabled = !smp;
    synth.addEventListener('click', function () {
      var prev = U.lastSynth[i];
      RL.Audio.clearSample(i);
      if (prev) Object.keys(prev).forEach(function (p) {        // restore the synth's own settings
        setKit(i, p, prev[p]);
        C.sync('k.' + i + '.' + p, prev[p], null);
      });
      U.lastSynth[i] = null;
      buildInstEdit(); U.msg(inst.id + ' SYNTH VOICE');
    });
    var clr = el('button', 'hw-btn red', 'CLEAR ROW');
    clr.title = 'Clear this instrument in the current variation';
    clr.addEventListener('click', function () {
      curVar().steps[i] = curVar().steps[i].map(function () { return RL.newStep(); });
      renderGrid(); renderVars(); dirty();
    });
    [prev, load, synth, clr].forEach(function (b) { btns.appendChild(b); });
    box.appendChild(btns);

    var info = el('div', 'ie-info');
    var list = '<ul>';
    ['tune', 'decay', 'attack', 'tone'].forEach(function (p) {
      list += '<li><b>' + RL.PARAMS[p].label + '</b> ' + vo.ctrl[p] + '</li>';
    });
    list += '</ul>';
    info.innerHTML = '<div class="silk">HOW THIS SOUND IS MADE</div><p>' +
      (smp ? 'A sample (recording) is being played back. Loading it set the knobs to neutral, so it plays exactly as recorded: TUNE 0 (original speed), DECAY 100% (whole sample), ATTACK 0, TONE 100% (filter off), LEVEL 0 dB, PAN centre. Steps at velocity 127 play it at its original level; lower velocities and the master volume turn it down. Turn TUNE to change the playback speed, DECAY to shorten it, ATTACK to fade it in and TONE to darken it with a low-pass filter. USE SYNTH brings back the synth sound and its settings. ' : '') +
      vo.info + '</p>' + (smp ? '' : list);
    box.appendChild(info);
  }

  /* Track labels follow the sound each track plays (e.g. CP -> MA). */
  function renderNames() {
    document.querySelectorAll('[data-vabbr]').forEach(function (e) { e.textContent = RL.voiceOf(+e.getAttribute('data-vabbr')).id; });
    document.querySelectorAll('[data-vname]').forEach(function (e) { e.textContent = RL.voiceOf(+e.getAttribute('data-vname')).name; });
    document.querySelectorAll('[data-vtitle]').forEach(function (e) { e.title = RL.voiceOf(+e.getAttribute('data-vtitle')).name + ' \u2014 click to select & hear it'; });
  }
  U.renderNames = renderNames;

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  /* ===================================================================
     MIXER
     =================================================================== */
  function buildMixer() {
    var mix = $('mixer');
    RL.INSTRUMENTS.forEach(function (inst, i) {
      var k = RL.state.kit[i];
      var strip = el('div', 'strip c-' + inst.color);
      var knobs = el('div', 'strip-knobs');
      ['tune', 'decay', 'pan'].forEach(function (p) {
        knobs.appendChild(C.Knob({
          key: 'k.' + i + '.' + p, param: p, value: k[p], def: inst.def[p], size: 'sm',
          title: inst.name + ' ' + RL.PARAMS[p].label.toLowerCase(),
          onInput: function (v) { setKit(i, p, v); }
        }).el);
      });
      strip.appendChild(knobs);
      strip.appendChild(C.Fader({
        key: 'k.' + i + '.level', param: 'level', label: '', value: k.level, def: inst.def.level,
        color: inst.color, aria: inst.name + ' level', title: inst.name + ' level',
        onInput: function (v) { setKit(i, 'level', v); }
      }).el);
      var ms = el('div', 'ms-row');
      var m = el('button', 'ms-btn m', 'M'); m.title = 'Mute';
      var s = el('button', 'ms-btn s', 'S'); s.title = 'Solo';
      m.addEventListener('click', function () { U.toggleMute(i); });
      s.addEventListener('click', function () { U.toggleSolo(i); });
      ms.appendChild(m); ms.appendChild(s);
      addMsBtns(i, m, s);
      strip.appendChild(ms);
      var sel = el('button', 'inst-sel');
      sel.innerHTML = '<span class="led ' + inst.color + '"></span><span data-vabbr="' + i + '">' + inst.id + '</span>';
      sel.setAttribute('data-vtitle', i);
      sel.title = inst.name + ' — click to select & hear it';
      sel.addEventListener('click', function () { U.select(i); RL.Audio.preview(i); });
      addHitLed(i, sel.querySelector('.led'));
      strip.appendChild(sel);
      strip.appendChild(el('div', 'out-num', 'OUT ' + RL.Audio.outChannel(i)));
      mix.appendChild(strip);
      stripEls.push(strip);
    });

    // master section
    var ms2 = el('div', 'strip master-strip');
    ms2.appendChild(el('div', 'silk', 'MASTER'));
    var meterWrap = el('div', 'master-body');
    meterWrap.appendChild(C.Fader({
      key: 'g.master', param: 'level', label: '', value: RL.state.master, def: 0.8, color: 'white',
      aria: 'Master volume', title: 'Master output level',
      onInput: function (v) { setGlobal('master', v); }
    }).el);
    var meters = el('div', 'meters');
    ['L', 'R'].forEach(function (lr) {
      var col = el('div', 'meter');
      for (var j = 0; j < 14; j++) {
        var seg = el('i', 'seg-led ' + (j >= 12 ? 'red' : j >= 9 ? 'amber' : 'green'));
        col.appendChild(seg);
      }
      col.appendChild(el('span', 'silk', lr));
      meters.appendChild(col);
    });
    meterWrap.appendChild(meters);
    ms2.appendChild(meterWrap);
    ms2.appendChild(el('div', 'silk master-note', 'OUTPUT'));
    ms2.appendChild(el('div', 'out-num', 'OUT 1–2'));
    mix.appendChild(ms2);
  }

  /* ---- audio output: stereo / multi-out and device choice ---- */
  U.renderOutput = function () {
    var o = RL.Audio.output, ctx = RL.Audio.ctx;
    Array.prototype.forEach.call(document.querySelectorAll('.out-mode'), function (b) {
      b.classList.toggle('on', b.dataset.out === o.mode);
    });
    $('mixer').classList.toggle('multi', o.mode === 'multi');
    $('outTest').disabled = o.mode !== 'multi';
    var st = $('outStatus');
    st.classList.toggle('err', !!o.error);
    if (o.error) st.textContent = o.error;
    else if (!ctx) st.textContent = 'Stereo output. Audio starts on your first click.';
    else if (o.mode === 'multi')
      st.textContent = 'MULTI-OUT on a ' + o.deviceChannels + '-channel device: ch 1–2 stereo mix, ch 3–14 individual instruments (' +
        RL.Audio.OUT_ORDER.join(' ') + '). Individual outs are post-fader, pre-pan and pre-master.';
    else st.textContent = 'Stereo output' + (o.deviceChannels > 2 ? ' (this device has ' + o.deviceChannels + ' channels: MULTI-OUT available)' : '') + '.';
  };

  function fillDevices() {
    var sel = $('outDevice');
    if (!RL.Audio.canChooseDevice()) {
      sel.innerHTML = '<option>Device: set in system sound settings</option>';
      sel.disabled = true;
      $('outNames').hidden = true;
      return Promise.resolve();
    }
    return RL.Audio.listDevices().then(function (list) {
      var cur = RL.Audio.output.sinkId, named = false;
      sel.innerHTML = '';
      var def = el('option', '', 'System default output'); def.value = ''; sel.appendChild(def);
      list.forEach(function (d, k) {
        if (d.deviceId === 'default' || d.deviceId === '') return;
        if (d.label) named = true;
        var o = el('option', '', d.label || 'Output device ' + (k + 1)); o.value = d.deviceId;
        if (d.deviceId === cur) o.selected = true;
        sel.appendChild(o);
      });
      $('outNames').hidden = named;
    }).catch(function () { /* enumeration blocked */ });
  }

  function buildOutput() {
    Array.prototype.forEach.call(document.querySelectorAll('.out-mode'), function (b) {
      b.addEventListener('click', function () {
        RL.Audio.setOutputMode(b.dataset.out);
        U.msg(RL.Audio.output.mode === 'multi' ? 'MULTI-OUT ON' : 'STEREO OUT');
      });
    });
    $('outDevice').addEventListener('change', function () {
      var id = $('outDevice').value;
      RL.Audio.setDevice(id).then(function () {
        U.msg('OUTPUT DEVICE CHANGED');
      }).catch(function () {
        U.alert('That output device could not be selected. Check it is connected and try again.');
        fillDevices();
      });
    });
    $('outDevice').addEventListener('focus', fillDevices);
    $('outNames').addEventListener('click', function () {
      RL.Audio.unlockDeviceNames().then(fillDevices).catch(function () {
        U.alert('The browser did not allow access, so device names stay hidden. You can still pick devices from the list, or set the output in your system sound settings.');
      });
    });
    $('outTest').addEventListener('click', function () {
      if (RL.Seq.playing) RL.Seq.stop();
      var ok = RL.Audio.testChannels(function (n, lab) {
        if (n) U.msg('TEST CH ' + n + ' \u2192 ' + lab, 700); else U.msg('CHANNEL TEST DONE');
      });
      if (!ok) U.msg('SWITCH TO MULTI-OUT FIRST');
    });
    if (navigator.mediaDevices && navigator.mediaDevices.addEventListener)
      navigator.mediaDevices.addEventListener('devicechange', fillDevices);
    fillDevices();
    U.renderOutput();
  }

  function renderMuteSolo() {
    RL.state.kit.forEach(function (k, i) {
      msBtns[i].m.forEach(function (b) { b.classList.toggle('on', k.mute); });
      msBtns[i].s.forEach(function (b) { b.classList.toggle('on', k.solo); });
      var silent = !RL.Audio.audible(i);
      rowEls[i].classList.toggle('silent', silent);
      stripEls[i].classList.toggle('silent', silent);
    });
  }

  /* ===================================================================
     SCREEN MENUS (under the display): PATTERN · LOAD · GENRES · CLASSICS
     =================================================================== */
  var openMenu = null;
  var saveTipShown = false;

  function hasWork() { return RL.state.variations.some(RL.variationHasNotes); }
  function replaceOk(what) {
    return hasWork() ? U.confirm(what + ' The current pattern will be replaced, so save it first if you want to keep it.', 'LOAD')
                     : Promise.resolve(true);
  }

  /* The PATTERN NOTES panel describes whatever is loaded. */
  function setNotes(ex) {
    var box = $('exText');
    if (!ex) {
      box.innerHTML = hasWork()
        ? '<b>' + escapeHtml(RL.state.name) + '</b><br>Your own pattern. Use PATTERN \u25B8 SAVE on the screen to keep it in this browser, or EXPORT MIDI to take it to another computer or into your DAW.'
        : '<b>Blank pattern</b><br>Program your own beat: click the steps on the grid, then use PATTERN \u25B8 SAVE on the screen to keep it. Open GENRES or CLASSICS on the screen to load an example to study or remix.';
      return;
    }
    var order = exOrder(ex);
    box.innerHTML = '<b>' + ex.title + (ex.artist ? ' \u00B7 ' + ex.artist : '') + ' \u2014 ' + ex.bpm + ' BPM' +
      (ex.swing ? ', shuffle ' + ex.swing + '%' : '') +
      (order && order.length > 1 ? ', plays ' + order.join(' \u2192 ') : '') + '</b><br>' + ex.text +
      (ex.cat !== 'tracks' ? '' : '<br><span class="ex-note">Drum part programmed step-for-step from a drum programming reference, played with this machine\'s own sounds.</span>');
  }
  function exOrder(ex) { return ex.chain || (ex.cat === 'tracks' ? Object.keys(ex.vars) : null); }

  function loadExample(ex) {
    replaceOk('Load the "' + ex.title + '" example?').then(function (ok) {
      if (!ok) return;
      U.loadPattern(RL.Patterns.buildExample(ex));
      ses.savedAs = null;
      var order = exOrder(ex);       // classic tracks play every variation, in song order
      if (order && order.length > 1) {
        var chain = order.map(function (n) { return RL.VAR_NAMES.indexOf(n); });
        if (RL.Seq.playing) ses.pendingChain = chain;
        else { ses.chain = chain; ses.playVar = chain[0]; ses.editVar = chain[0]; }
        renderGrid(); renderVars();
      }
      setNotes(ex);
      U.msg('LOADED: ' + ex.title);
    });
  }

  function savePattern(askName) {
    var cur = ses.savedAs || (RL.state.name !== 'INIT PATTERN' ? RL.state.name : '');
    var named = (!askName && ses.savedAs) ? Promise.resolve(ses.savedAs)
      : U.prompt('Save this pattern in this browser. Give it a name:', cur, 'SAVE');
    named.then(function (name) {
      name = (name || '').trim().toUpperCase().slice(0, 24);
      if (!name) return;
      var exists = RL.Patterns.list().indexOf(name) >= 0 && name !== ses.savedAs;
      (exists ? U.confirm('A pattern called "' + name + '" is already saved. Replace it?', 'REPLACE') : Promise.resolve(true)).then(function (ok) {
        if (!ok) return;
        RL.state.name = name;
        RL.state.chain = ses.chain.slice();
        if (RL.Patterns.save(name, RL.state)) {
          ses.savedAs = name;
          renderLcd(); U.msg('SAVED: ' + name); dirty();
          if (!saveTipShown) {                        // once per visit: explain where saves live
            saveTipShown = true;
            U.confirm('Saved as "' + name + '". This pattern is saved in this browser on this computer only. ' +
              'To take it home or hand it in, use EXPORT MIDI to download it as a MIDI file, then IMPORT MIDI to open it again later. The MIDI file also opens in Pro Tools, Logic, Ableton and GarageBand.',
              'EXPORT MIDI', false, 'GOT IT').then(function (ok) {
              if (!ok) return;
              exportMidi();
            });
          }
        } else U.alert('Sorry, the pattern could not be saved (browser storage may be full or blocked).');
      });
    });
  }

  /* Download the song (every bar of the chain) as a Standard MIDI File. */
  function exportMidi() {
    RL.state.chain = ses.chain.slice();
    RL.Midi.download(RL.state, ses.chain);
    U.msg('EXPORTED ' + RL.Midi.fileName(RL.state));
  }

  function menuItem(label, sub, onClick, cls) {
    var b = el('button', 'sm-item' + (cls ? ' ' + cls : ''));
    b.setAttribute('role', 'menuitem');
    b.innerHTML = '<span class="sm-label">' + label + '</span>' + (sub ? '<span class="sm-sub">' + sub + '</span>' : '');
    b.addEventListener('click', function () { closeMenu(); onClick(); });
    return b;
  }

  function fillMenu(name) {
    var box = $('screenMenu');
    box.innerHTML = '';
    var head = el('div', 'sm-head');
    box.appendChild(head);
    if (name === 'pattern') {
      head.textContent = 'PATTERN';
      box.appendChild(menuItem('NEW PATTERN', 'blank slate', function () {
        (hasWork() ? U.confirm('Start a new blank pattern? The current one will be cleared, so save it first if you want to keep it.', 'NEW') : Promise.resolve(true)).then(function (ok) {
          if (!ok) return;
          U.loadPattern(RL.newPattern()); ses.savedAs = null; setNotes(null); U.msg('NEW PATTERN');
        });
      }));
      box.appendChild(menuItem('SAVE', ses.savedAs ? 'as ' + escapeHtml(ses.savedAs) : 'in this browser', function () { savePattern(false); }));
      box.appendChild(menuItem('SAVE AS\u2026', 'new name', function () { savePattern(true); }));
      if (RL.lastSession) box.appendChild(menuItem('RESUME LAST SESSION', escapeHtml(RL.lastSession.name), function () {
        replaceOk('Resume the pattern you were working on last time?').then(function (ok) {
          if (!ok) return;
          U.loadPattern(RL.sanitizePattern(RL.lastSession)); ses.savedAs = null; setNotes(null); U.msg('WELCOME BACK');
        });
      }));
      box.appendChild(menuItem('EXPORT MIDI', 'download a .mid file', exportMidi));
      box.appendChild(menuItem('IMPORT MIDI', 'open a .mid file', function () { $('importFile').click(); }));
    } else if (name === 'load') {
      head.textContent = 'LOAD \u00B7 SAVED IN THIS BROWSER';
      var names = RL.Patterns.list();
      if (!names.length) box.appendChild(el('div', 'sm-empty', 'No saved patterns yet. Use PATTERN \u25B8 SAVE to keep one.'));
      names.forEach(function (n) {
        var row = el('div', 'sm-row');
        row.appendChild(menuItem(escapeHtml(n), '', function () {
          replaceOk('Load "' + n + '"?').then(function (ok) {
            if (!ok) return;
            var p = RL.Patterns.load(n);
            if (p) { U.loadPattern(p); ses.savedAs = n; setNotes(null); U.msg('LOADED: ' + n); }
          });
        }));
        var del = el('button', 'sm-del', '\u00D7');
        del.title = 'Delete "' + n + '"'; del.setAttribute('aria-label', 'Delete ' + n);
        del.addEventListener('click', function (e) {
          e.stopPropagation(); closeMenu();
          U.confirm('Delete the saved pattern "' + n + '"?', 'DELETE').then(function (ok) {
            if (!ok) return;
            RL.Patterns.remove(n);
            if (ses.savedAs === n) ses.savedAs = null;
            U.msg('DELETED: ' + n);
          });
        });
        row.appendChild(del);
        box.appendChild(row);
      });
    } else {
      head.textContent = name === 'genres' ? 'GENRE BASICS \u00B7 learn a style' : 'CLASSIC TRACKS \u00B7 famous drum parts';
      RL.Patterns.EXAMPLES.filter(function (ex) { return (ex.cat || 'genres') === name; }).forEach(function (ex) {
        box.appendChild(menuItem(ex.title, (ex.artist ? ex.artist + ' \u00B7 ' : '') + ex.bpm + ' BPM', function () { loadExample(ex); }));
      });
    }
  }

  function showMenu(name) {
    if (openMenu === name) { closeMenu(); return; }
    openMenu = name;
    fillMenu(name);
    $('screenMenu').hidden = false;
    document.querySelectorAll('.menu-btn').forEach(function (b) {
      b.classList.toggle('on', b.dataset.menu === name);
      b.setAttribute('aria-expanded', b.dataset.menu === name);
    });
    var first = $('screenMenu').querySelector('.sm-item');
    if (first) first.focus({ preventScroll: true });
  }
  function closeMenu() {
    openMenu = null;
    $('screenMenu').hidden = true;
    document.querySelectorAll('.menu-btn').forEach(function (b) { b.classList.remove('on'); b.setAttribute('aria-expanded', 'false'); });
  }
  U.closeMenu = closeMenu;

  function buildMemory() {
    document.querySelectorAll('.menu-btn').forEach(function (b) {
      b.addEventListener('click', function (e) { e.stopPropagation(); showMenu(b.dataset.menu); });
    });
    document.addEventListener('pointerdown', function (e) {
      if (openMenu && !e.target.closest('#screenMenu') && !e.target.closest('.menu-btn')) closeMenu();
    });
    window.addEventListener('keydown', function (e) {
      if (!openMenu) return;
      if (e.key === 'Escape') { e.preventDefault(); var b = document.querySelector('.menu-btn[data-menu="' + openMenu + '"]'); closeMenu(); if (b) b.focus(); return; }
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        var items = Array.prototype.slice.call($('screenMenu').querySelectorAll('.sm-item'));
        var i = items.indexOf(document.activeElement);
        i = e.key === 'ArrowDown' ? Math.min(items.length - 1, i + 1) : Math.max(0, i - 1);
        if (items[i]) { e.preventDefault(); items[i].focus(); }
      }
    });
    $('importFile').addEventListener('change', function (e) {
      var f = e.target.files[0];
      e.target.value = '';
      if (!f) return;
      var isJson = /\.json$/i.test(f.name);           // older Rhythm Lab files still open
      replaceOk('Import "' + f.name + '"?').then(function (ok) {
        if (!ok) return;
        if (isJson) {
          RL.Patterns.importFile(f).then(function (p) {
            U.loadPattern(p); ses.savedAs = null; setNotes(null); U.msg('IMPORTED: ' + p.name);
          }).catch(function () { U.alert('That file is not a valid Rhythm Lab pattern.'); });
          return;
        }
        RL.Midi.importFile(f).then(function (r) {
          U.loadPattern(r.pattern); ses.savedAs = null; setNotes(null);
          U.msg('IMPORTED: ' + r.pattern.name);
          var notes = [];
          if (r.skipped) notes.push(r.skipped + ' note' + (r.skipped > 1 ? 's' : '') + ' did not match a drum sound and ' + (r.skipped > 1 ? 'were' : 'was') + ' left out.');
          if (r.dropped) notes.push('The file has more than 8 different bars, so ' + r.dropped + ' bar' + (r.dropped > 1 ? 's were' : ' was') + ' left out.');
          if (notes.length) U.alert('Imported "' + r.pattern.name + '". ' + notes.join(' '));
        }).catch(function () { U.alert('Sorry, that file could not be read as a MIDI file.'); });
      });
    });

    $('sampleFile').addEventListener('change', function (e) {
      var f = e.target.files[0];
      e.target.value = '';
      if (!f) return;
      var i = ses.selected;
      var hadSample = !!RL.Audio.samples[i];
      var synthSettings = {};
      SAMPLE_NEUTRAL_KEYS.forEach(function (p) { synthSettings[p] = RL.state.kit[i][p]; });
      RL.Audio.loadSample(i, f).then(function (smp) {
        // keep the synth settings so USE SYNTH can put them back
        smp.synthSettings = hadSample && U.lastSynth[i] ? U.lastSynth[i] : synthSettings;
        U.lastSynth[i] = smp.synthSettings;
        // neutral positions: original pitch, full length, no fade-in, filter off
        Object.keys(SAMPLE_NEUTRAL).forEach(function (p) {
          setKit(i, p, SAMPLE_NEUTRAL[p]);
          C.sync('k.' + i + '.' + p, SAMPLE_NEUTRAL[p], null);
        });
        buildInstEdit();
        U.msg(RL.INSTRUMENTS[i].id + ' SAMPLE LOADED');
        RL.Audio.preview(i);
      }).catch(function () { U.alert('Sorry, that audio file could not be decoded by this browser.'); });
    });

  }

  /* ===================================================================
     TRANSPORT CALLBACKS & ANIMATION
     =================================================================== */
  U.onTransport = function (playing) {
    $('playBtn').classList.toggle('on', playing);
    $('playLed').classList.toggle('on', playing);
    if (!playing) {
      setPlayhead(-1);
      $('pos').textContent = '-.-.-';
      ses.editVar = ses.chain.indexOf(ses.editVar) >= 0 ? ses.editVar : ses.chain[0];
      renderGrid();
    }
    renderVars();
    renderLcd();
    renderAudioState();
  };

  function setPlayhead(s) {
    if (curPlayStep >= 0) {
      for (var tr = 0; tr <= ACC; tr++) stepEls[tr][curPlayStep].classList.remove('ph');
      rulerCells[curPlayStep].classList.remove('ph');
    }
    curPlayStep = s;
    if (s >= 0) {
      for (var t2 = 0; t2 <= ACC; t2++) stepEls[t2][s].classList.add('ph');
      rulerCells[s].classList.add('ph');
    }
  }

  function flash(tr) {
    (hitLeds[tr] || []).forEach(function (l) { l.classList.add('on'); });
    hitOff[tr] = performance.now() + 90;
  }
  // also flash when auditioning
  var origTrigger = RL.Audio.trigger;
  RL.Audio.trigger = function (i, t, vel, acc) {
    origTrigger(i, t, vel, acc);
    if (!RL.Seq.playing) flash(i);
  };

  var meterSegs = null, peakHold = [0, 0];
  function drawMeters() {
    if (!meterSegs) meterSegs = Array.prototype.map.call(document.querySelectorAll('.meter'), function (m) {
      return m.querySelectorAll('.seg-led');
    });
    var pk = RL.Audio.peaks();
    for (var c = 0; c < 2; c++) {
      peakHold[c] = Math.max(pk[c], peakHold[c] * 0.9);
      // convert to dB: top segment = 0 dBFS, each segment = 3 dB
      var db = 20 * Math.log10(peakHold[c] + 1e-6);
      var lit = Math.round(14 + db / 3);
      var segs = meterSegs[c];
      for (var j = 0; j < segs.length; j++) segs[j].classList.toggle('on', j < lit);
    }
  }

  function frame() {
    var items = RL.Seq.drainVisual();
    if (items) {
      var last = items[items.length - 1];
      items.forEach(function (it) { it.hits.forEach(flash); });
      if (last.varIdx !== ses.editVar) {          // follow the playing variation
        ses.editVar = last.varIdx;
        renderGrid();
      }
      ses.viewPos = last.chainLen > 1 ? last.chainPos : undefined;
      if (items.some(function (it) { return it.step === 0; })) { renderVars(); renderLcd(); }
      setPlayhead(last.step);
      $('pos').textContent = (last.bar + 1) + '.' + (Math.floor(last.step / 4) + 1) + '.' + (last.step % 4 + 1);
    }
    var now = performance.now();
    for (var i = 0; i < hitOff.length; i++) {
      if (hitOff[i] && now > hitOff[i]) {
        (hitLeds[i] || []).forEach(function (l) { l.classList.remove('on'); });
        hitOff[i] = 0;
      }
    }
    drawMeters();
    requestAnimationFrame(frame);
  }

  function renderAudioState() {
    var ctx = RL.Audio.ctx;
    var ok = ctx && ctx.state === 'running';
    $('audioState').textContent = ok ? 'AUDIO ON · ' + Math.round(ctx.sampleRate / 100) / 10 + ' kHz' : 'CLICK TO START AUDIO';
    $('powerLed').classList.toggle('green', !!ok);
    $('powerLed').classList.toggle('red', !ok);
  }

  function renderAll() {
    renderGrid(); renderVars(); renderMuteSolo(); renderBpm(); renderLcd(); renderTempoCalc();
    buildInstEdit(); renderNames();
  }

  /* ===================================================================
     DIALOG (in-page replacement for confirm/alert)
     =================================================================== */
  var modalResolve = null;
  function closeModal(result) {
    $('modal').hidden = true;
    var r = modalResolve; modalResolve = null;
    if (r) r(result);
  }
  U.confirm = function (text, okLabel, alertOnly, cancelLabel) {
    if (modalResolve) closeModal(false);
    $('modalText').textContent = text;
    $('modalOk').textContent = okLabel || 'OK';
    $('modalCancel').textContent = cancelLabel || 'CANCEL';
    $('modalCancel').hidden = !!alertOnly;
    $('modal').hidden = false;
    $('modalOk').focus();
    return new Promise(function (res) { modalResolve = res; });
  };
  U.alert = function (text) { return U.confirm(text, 'OK', true); };
  /* Ask for a name. Resolves with the text, or null if cancelled. */
  U.prompt = function (text, value, okLabel) {
    var inp = $('modalInput');
    inp.hidden = false; inp.value = value || '';
    var pr = U.confirm(text, okLabel || 'OK');
    inp.focus(); inp.select();
    return pr.then(function (ok) { inp.hidden = true; return ok ? inp.value : null; });
  };
  function buildModal() {
    $('modalOk').addEventListener('click', function () { closeModal(true); });
    $('modalCancel').addEventListener('click', function () { closeModal(false); });
    $('modal').addEventListener('click', function (e) { if (e.target === $('modal')) closeModal(false); });
    window.addEventListener('keydown', function (e) {
      if ($('modal').hidden) return;
      if (e.key === 'Escape') { e.preventDefault(); closeModal(false); }
      else if (e.key === 'Enter' && e.target === $('modalInput')) { e.preventDefault(); closeModal(true); }
    }, true);
  }

  /* ===================================================================
     KEYBOARD
     =================================================================== */
  function isTyping(t) {
    return t && (t.tagName === 'INPUT' || t.tagName === 'SELECT' || t.tagName === 'TEXTAREA');
  }
  function buildKeyboard() {
    window.addEventListener('keydown', function (e) {
      if (isTyping(e.target) || e.metaKey || e.ctrlKey || e.altKey || !$('modal').hidden) return;
      if (e.code === 'Space') {
        e.preventDefault();
        if (!e.repeat) RL.Seq.toggle();
      } else if (e.key === 't' || e.key === 'T') {
        if (!e.repeat) U.tap();
      } else if (e.key >= '1' && e.key <= '4') {
        U.setMode(['trig', 'vel', 'prob', 'sub'][+e.key - 1]);
      }
    });
    // stop Space from also "clicking" a focused button
    window.addEventListener('keyup', function (e) {
      if (e.code === 'Space' && !isTyping(e.target)) e.preventDefault();
    });
    // start audio on the very first interaction anywhere
    var unlock = function () {
      RL.Audio.init();
      setTimeout(function () { renderAudioState(); U.renderOutput(); }, 50);
      window.removeEventListener('pointerdown', unlock, true);
      window.removeEventListener('keydown', unlock, true);
    };
    window.addEventListener('pointerdown', unlock, true);
    window.addEventListener('keydown', unlock, true);
  }

  /* ===================================================================
     BOOT
     =================================================================== */
  U.build = function () {
    buildControlStrip();
    buildGrid();
    $('grid').addEventListener('pointerdown', onStepDown);
    buildMixer();
    buildOutput();
    buildMemory();
    buildKeyboard();
    buildModal();
    U.setMode('trig');
    U.select(0);
    renderAll();
    setNotes(null);
    requestAnimationFrame(frame);
  };

  RL.UI = U;
})(window.RL);

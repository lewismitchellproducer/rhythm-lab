/* ==========================================================================
   controls.js — reusable hardware-style knob and fader widgets
   --------------------------------------------------------------------------
   Knob:  drag up/down, mouse wheel, arrow keys. Shift = fine.
          Double-click or Option/Alt-click resets to default.
   Fader: drag the cap, or click the slot to jump. Option/Alt-click sets a
          level fader to 0 dB (unity), like Pro Tools.
   Controls that share a `key` are kept in sync automatically (e.g. the PAN
   knob in the mixer and in the instrument editor).
   ========================================================================== */
(function (RL) {
  'use strict';

  var registry = {};

  function register(key, ctrl) {
    if (!key) return;
    (registry[key] = registry[key] || []).push(ctrl);
  }
  /* Push a value to every other control bound to the same key. Controls
     removed from the page are dropped from the registry here. */
  function sync(key, value, source) {
    var list = registry[key];
    if (!list) return;
    registry[key] = list.filter(function (c) { return c.el.isConnected || c === source; });
    registry[key].forEach(function (c) { if (c !== source) c.set(value, true); });
  }

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  }

  function quantize(v, o) {
    v = RL.clamp(v, o.min, o.max);
    if (o.step) v = Math.round(v / o.step) * o.step;
    return +v.toFixed(4);
  }

  function baseOpts(opts) {
    var def = opts.param ? RL.PARAMS[opts.param] : {};
    return {
      key: opts.key,
      param: opts.param,
      label: opts.label || def.label || '',
      min: opts.min !== undefined ? opts.min : def.min,
      max: opts.max !== undefined ? opts.max : def.max,
      step: opts.step !== undefined ? opts.step : def.step,
      fmt: opts.fmt || def.fmt || function (v) { return String(v); },
      def: opts.def !== undefined ? opts.def : opts.value,
      value: opts.value,
      onInput: opts.onInput || function () {},
      size: opts.size || 'md',
      title: opts.title || '',
      bipolar: opts.min !== undefined ? opts.min < 0 : (def.min < 0)
    };
  }

  /* ---------------- KNOB ---------------- */
  function Knob(options) {
    var o = baseOpts(options);
    var v = o.value;
    var root = el('div', 'knob-wrap knob-' + o.size);
    var lab = el('div', 'silk', o.label);
    var ring = el('div', 'knob-ring' + (o.bipolar ? ' bipolar' : ''));
    var knob = el('div', 'knob');
    knob.appendChild(el('div', 'knob-ind'));
    ring.appendChild(knob);
    var readout = el('div', 'knob-val');
    root.appendChild(lab); root.appendChild(ring); root.appendChild(readout);
    knob.tabIndex = 0;
    knob.setAttribute('role', 'slider');
    knob.setAttribute('aria-label', o.label);
    if (o.title) root.title = o.title + '\n(drag up/down · Shift = fine · Option-click or double-click = reset)';

    var ctrl = { el: root };

    function render() {
      var n = (v - o.min) / (o.max - o.min);
      ring.style.setProperty('--n', n);
      knob.style.transform = 'rotate(' + (-135 + 270 * n) + 'deg)';
      readout.textContent = o.fmt(v);
      knob.setAttribute('aria-valuenow', v);
      knob.setAttribute('aria-valuetext', o.fmt(v));
    }
    ctrl.set = function (nv, silent) {
      nv = quantize(nv, o);
      if (nv === v && silent) return;
      v = nv; render();
      if (!silent) { o.onInput(v); sync(o.key, v, ctrl); }
    };
    ctrl.get = function () { return v; };

    var drag = null;
    knob.addEventListener('pointerdown', function (e) {
      e.preventDefault();
      knob.focus();
      if (e.altKey) { ctrl.set(o.def); return; }  // Option-click = reset (as in most DAWs)
      knob.setPointerCapture(e.pointerId);
      drag = { y: e.clientY, v: v };
      root.classList.add('active');
    });
    knob.addEventListener('pointermove', function (e) {
      if (!drag) return;
      var sens = e.shiftKey ? 800 : 180;           // pixels for full range
      ctrl.set(drag.v + (drag.y - e.clientY) / sens * (o.max - o.min));
    });
    function end() { drag = null; root.classList.remove('active'); }
    knob.addEventListener('pointerup', end);
    knob.addEventListener('pointercancel', end);
    knob.addEventListener('dblclick', function () { ctrl.set(o.def); });
    knob.addEventListener('wheel', function (e) {
      e.preventDefault();
      var stepAmt = (o.max - o.min) / (e.shiftKey ? 400 : 60);
      ctrl.set(v - Math.sign(e.deltaY) * Math.max(stepAmt, o.step || 0));
    }, { passive: false });
    knob.addEventListener('keydown', function (e) {
      var amt = (o.max - o.min) / (e.shiftKey ? 200 : 40);
      amt = Math.max(amt, o.step || 0);
      if (e.key === 'ArrowUp' || e.key === 'ArrowRight') { ctrl.set(v + amt); e.preventDefault(); }
      else if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') { ctrl.set(v - amt); e.preventDefault(); }
    });

    register(o.key, ctrl);
    render();
    return ctrl;
  }

  /* ---------------- FADER ---------------- */
  function Fader(options) {
    var o = baseOpts(options);
    var v = o.value;
    var root = el('div', 'fader-wrap');
    var lab = el('div', 'silk', o.label);
    var body = el('div', 'fader-body');
    var scale = el('div', 'fader-scale');
    var slot = el('div', 'fader-slot');
    var cap = el('div', 'fader-cap ' + (options.color || ''));
    slot.appendChild(cap);
    body.appendChild(scale); body.appendChild(slot);
    var readout = el('div', 'knob-val');
    if (o.label) root.appendChild(lab);
    root.appendChild(body); root.appendChild(readout);
    cap.tabIndex = 0;
    cap.setAttribute('role', 'slider');
    cap.setAttribute('aria-label', o.label || options.aria || 'fader');
    if (o.title) root.title = o.title + (o.param === 'level' ? '\n(Option-click = 0 dB)' : '\n(Option-click = reset)');

    var ctrl = { el: root };
    function render() {
      var n = (v - o.min) / (o.max - o.min);
      slot.style.setProperty('--n', n);
      readout.textContent = o.fmt(v);
      cap.setAttribute('aria-valuenow', v);
    }
    ctrl.set = function (nv, silent) {
      nv = quantize(nv, o);
      if (nv === v && silent) return;
      v = nv; render();
      if (!silent) { o.onInput(v); sync(o.key, v, ctrl); }
    };
    ctrl.get = function () { return v; };

    function valueAt(clientY) {
      var r = slot.getBoundingClientRect();
      var capH = cap.offsetHeight;
      var n = 1 - (clientY - r.top - capH / 2) / (r.height - capH);
      return o.min + RL.clamp(n, 0, 1) * (o.max - o.min);
    }
    var drag = null;
    slot.addEventListener('pointerdown', function (e) {
      e.preventDefault();
      if (e.altKey) { ctrl.set(o.param === 'level' ? RL.UNITY_LEVEL : o.def); cap.focus(); return; }  // Option-click = 0 dB, as in Pro Tools
      slot.setPointerCapture(e.pointerId);
      if (e.target === cap) drag = { y: e.clientY, v: v };      // grab the cap: relative
      else { drag = { y: e.clientY, v: valueAt(e.clientY) }; ctrl.set(drag.v); } // jump
      cap.focus();
    });
    slot.addEventListener('pointermove', function (e) {
      if (!drag) return;
      var r = slot.getBoundingClientRect();
      var travel = r.height - cap.offsetHeight;
      var k = e.shiftKey ? 0.25 : 1;
      ctrl.set(drag.v + (drag.y - e.clientY) / travel * (o.max - o.min) * k);
    });
    slot.addEventListener('pointerup', function () { drag = null; });
    slot.addEventListener('pointercancel', function () { drag = null; });
    cap.addEventListener('dblclick', function () { ctrl.set(o.def); });
    slot.addEventListener('wheel', function (e) {
      e.preventDefault();
      ctrl.set(v - Math.sign(e.deltaY) * (o.max - o.min) / 50);
    }, { passive: false });
    cap.addEventListener('keydown', function (e) {
      var amt = (o.max - o.min) / (e.shiftKey ? 200 : 40);
      if (e.key === 'ArrowUp' || e.key === 'ArrowRight') { ctrl.set(v + amt); e.preventDefault(); }
      else if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') { ctrl.set(v - amt); e.preventDefault(); }
    });

    register(o.key, ctrl);
    render();
    return ctrl;
  }

  RL.Controls = { Knob: Knob, Fader: Fader, sync: sync, el: el };
})(window.RL);

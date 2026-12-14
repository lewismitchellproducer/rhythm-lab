/* ==========================================================================
   audio-engine.js — AudioContext, mixer channels, master section, triggering
   --------------------------------------------------------------------------
   Signal flow per instrument:
     voice -> choke -> input -> level(fader) -> mute/solo gate -> pan -> master
   Master:
     master gain -> limiter (compressor) -> speakers
                                         -> splitter -> L/R analysers (meters)
   ========================================================================== */
(function (RL) {
  'use strict';

  var A = { ctx: null, channels: [], samples: [], analysers: null };
  var master, limiter, noiseBuf, lastOH = null;
  var merger = null, mixSplit = null;
  var LIMITER_LOOKAHEAD = 0.006;   // DynamicsCompressorNode look-ahead in Chrome and Safari

  /* ---- Multi-out, following the TR-8S "INDIV" USB layout ----
     Ch 1–2 = stereo mix, then one mono channel per instrument from ch 3 in
     TR-8S panel order. The cowbell takes ch 14, the TR-8S EXT IN slot. */
  A.OUT_ORDER = ['BD', 'SD', 'LT', 'MT', 'HT', 'RS', 'CP', 'CH', 'OH', 'CC', 'RC', 'CB'];
  A.MULTI_CHANNELS = 2 + A.OUT_ORDER.length;        // 14
  A.outChannel = function (i) { return 3 + A.OUT_ORDER.indexOf(RL.INSTRUMENTS[i].id); };
  A.output = { mode: 'stereo', sinkId: '', channels: 2, error: '' };
  var PREFS = 'rhythmlab.output.v1';
  try {
    var saved = JSON.parse(localStorage.getItem(PREFS));
    if (saved) { A.output.mode = saved.mode === 'multi' ? 'multi' : 'stereo'; A.output.sinkId = saved.sinkId || ''; }
  } catch (e) { /* no storage */ }
  function savePrefs() {
    try { localStorage.setItem(PREFS, JSON.stringify({ mode: A.output.mode, sinkId: A.output.sinkId })); } catch (e) { /* ignore */ }
  }

  function now() { return A.ctx.currentTime; }
  // squared law feels natural; position RL.UNITY_LEVEL (0.95) = exactly 0 dB, top = +0.9 dB
  function faderGain(v) { var x = v / RL.UNITY_LEVEL; return x * x; }

  A.makeNoise = function (ctx) {
    var len = Math.floor(ctx.sampleRate * 2);
    var buf = ctx.createBuffer(1, len, ctx.sampleRate);
    var d = buf.getChannelData(0);
    for (var i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    return buf;
  };

  /* Create the AudioContext. Must be called from a user gesture
     (click / key) — browsers block audio until the user interacts. */
  A.init = function (testCtx) {
    if (A.ctx) {
      if (A.ctx.state !== 'running' && !A.offline) A.ctx.resume();
      return A.ctx;
    }
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) { var m = 'Sorry, this browser does not support the Web Audio API.'; if (RL.UI) RL.UI.alert(m); else alert(m); return null; }
    var ctx = testCtx;                 // an OfflineAudioContext can be passed in for testing
    if (!ctx) {
      try { ctx = new AC({ latencyHint: 'interactive' }); } catch (e) { ctx = new AC(); }
    }
    A.ctx = ctx;
    A.offline = !!testCtx;

    master = ctx.createGain();
    master.gain.value = faderGain(RL.state.master);
    limiter = ctx.createDynamicsCompressor();     // gentle safety limiter
    // Safety limiter that only acts above 0 dBFS. With threshold 0 and no knee
    // there is no automatic make-up gain, so anything below full scale passes
    // through unchanged; it only stops a loud mix from clipping.
    limiter.threshold.value = 0;
    limiter.knee.value = 0;
    limiter.ratio.value = 20;
    limiter.attack.value = 0.001;
    limiter.release.value = 0.1;
    master.connect(limiter);

    var split = ctx.createChannelSplitter(2);
    var aL = ctx.createAnalyser(), aR = ctx.createAnalyser();
    aL.fftSize = aR.fftSize = 512;
    limiter.connect(split);
    split.connect(aL, 0); split.connect(aR, 1);
    A.analysers = [aL, aR];

    noiseBuf = A.makeNoise(ctx);

    A.channels = RL.INSTRUMENTS.map(function () {
      var ch = {
        input: ctx.createGain(),
        level: ctx.createGain(),
        gate: ctx.createGain(),
        pan: ctx.createStereoPanner ? ctx.createStereoPanner() : null
      };
      // individual out: post-fader & mute/solo, pre-pan & pre-master. Delayed by
      // the limiter's 6 ms look-ahead so it stays sample-aligned with the mix on ch 1–2.
      ch.direct = ctx.createDelay(0.05);
      ch.direct.delayTime.value = LIMITER_LOOKAHEAD;
      ch.input.connect(ch.level);
      ch.level.connect(ch.gate);
      ch.gate.connect(ch.direct);
      if (ch.pan) { ch.gate.connect(ch.pan); ch.pan.connect(master); }
      else ch.gate.connect(master);
      return ch;
    });
    A.updateAll(true);
    applyRouting();
    if (A.output.sinkId && ctx.setSinkId && !A.offline) {
      ctx.setSinkId(A.output.sinkId).then(applyRouting, function () {
        A.output.sinkId = ''; savePrefs(); applyRouting();      // device no longer there
      });
    }

    // iOS / Safari unlock: play one silent sample inside the gesture
    var s = ctx.createBufferSource();
    s.buffer = ctx.createBuffer(1, 1, ctx.sampleRate);
    s.connect(ctx.destination); s.start(0);
    if (ctx.state !== 'running' && !A.offline) ctx.resume();
    return ctx;
  };

  /* (Re)build the output stage for the current mode and device. */
  function applyRouting() {
    var ctx = A.ctx, dest = ctx.destination;
    try { limiter.disconnect(dest); } catch (e) { /* not connected */ }
    if (merger) {
      try { mixSplit.disconnect(); } catch (e) { /* ignore */ }
      A.channels.forEach(function (ch) { try { ch.direct.disconnect(); } catch (e) { /* ignore */ } });
      try { limiter.disconnect(mixSplit); } catch (e) { /* ignore */ }
      try { merger.disconnect(); } catch (e) { /* ignore */ }
      merger = mixSplit = null;
    }
    A.output.error = '';
    var max = Math.min(dest.maxChannelCount || 2, 32);
    if (A.output.mode === 'multi' && max < A.MULTI_CHANNELS) {
      A.output.error = 'This output device has ' + max + ' channel' + (max === 1 ? '' : 's') +
        '. Multi-out needs at least ' + A.MULTI_CHANNELS + ' (e.g. Pro Tools Audio Bridge 16). Using stereo.';
      A.output.mode = 'stereo';
    }
    if (A.output.mode === 'multi') {
      dest.channelCount = max;
      dest.channelCountMode = 'explicit';
      dest.channelInterpretation = 'discrete';
      merger = ctx.createChannelMerger(max);
      mixSplit = ctx.createChannelSplitter(2);
      limiter.connect(mixSplit);
      mixSplit.connect(merger, 0, 0);                  // ch 1 = mix L
      mixSplit.connect(merger, 1, 1);                  // ch 2 = mix R
      A.channels.forEach(function (ch, i) { ch.direct.connect(merger, 0, A.outChannel(i) - 1); });
      merger.connect(dest);
      A.output.channels = max;
    } else {
      try {
        dest.channelCount = Math.min(2, max);
        dest.channelCountMode = 'explicit';
        dest.channelInterpretation = 'speakers';
      } catch (e) { /* some browsers fix the destination format */ }
      limiter.connect(dest);
      A.output.channels = Math.min(2, max);
    }
    A.output.deviceChannels = max;
    if (RL.UI && RL.UI.renderOutput) RL.UI.renderOutput();
  }

  A.setOutputMode = function (mode) {
    if (!A.init()) return;
    A.output.mode = mode === 'multi' ? 'multi' : 'stereo';
    applyRouting();
    savePrefs();
  };

  A.canChooseDevice = function () {
    var C = window.AudioContext || window.webkitAudioContext;
    return !!(C && C.prototype.setSinkId && navigator.mediaDevices && navigator.mediaDevices.enumerateDevices);
  };
  A.listDevices = function () {
    return navigator.mediaDevices.enumerateDevices().then(function (list) {
      return list.filter(function (d) { return d.kind === 'audiooutput'; });
    });
  };
  /* Browsers hide device names until the page has had microphone
     permission once. Nothing is recorded: the stream is stopped at once. */
  A.unlockDeviceNames = function () {
    return navigator.mediaDevices.getUserMedia({ audio: true }).then(function (s) {
      s.getTracks().forEach(function (t) { t.stop(); });
    });
  };
  A.setDevice = function (id) {
    if (!A.init()) return Promise.reject(new Error('no audio'));
    return A.ctx.setSinkId(id || '').then(function () {
      A.output.sinkId = id || '';
      savePrefs();
      applyRouting();
    });
  };

  /* Send a short beep to each output channel in turn so the routing can be
     checked in the DAW. onStep(channelNumber, label) is called as each plays. */
  A.testChannels = function (onStep) {
    if (!A.init() || !merger) return false;
    var ctx = A.ctx, t0 = ctx.currentTime + 0.1, gap = 0.6;
    var labels = ['MIX L', 'MIX R'].concat(A.OUT_ORDER);
    labels.forEach(function (lab, k) {
      var t = t0 + k * gap;
      var o = ctx.createOscillator(), g = ctx.createGain();
      o.frequency.value = 1000;
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(0.3, t + 0.01);
      g.gain.setValueAtTime(0.3, t + 0.35);
      g.gain.linearRampToValueAtTime(0, t + 0.36);
      o.connect(g); g.connect(merger, 0, k);
      o.start(t); o.stop(t + 0.4);
      if (onStep) setTimeout(function () { onStep(k + 1, lab); }, (t - ctx.currentTime) * 1000);
    });
    if (onStep) setTimeout(function () { onStep(0, ''); }, (t0 + labels.length * gap - ctx.currentTime) * 1000);
    return true;
  };

  function setParam(param, value, instant) {
    if (instant) { param.cancelScheduledValues(0); param.value = value; }
    else param.setTargetAtTime(value, now(), 0.012);   // smoothed = no zipper noise / clicks
  }

  A.audible = function (i) {
    var kit = RL.state.kit, anySolo = false;
    for (var k = 0; k < kit.length; k++) if (kit[k].solo) { anySolo = true; break; }
    if (kit[i].mute) return false;
    return anySolo ? kit[i].solo : true;
  };

  A.updateChannel = function (i, instant) {
    if (!A.ctx) return;
    var ch = A.channels[i], k = RL.state.kit[i];
    setParam(ch.level.gain, faderGain(k.level), instant);
    if (ch.pan) setParam(ch.pan.pan, k.pan, instant);
  };

  A.updateGates = function (instant) {
    if (!A.ctx) return;
    for (var i = 0; i < A.channels.length; i++)
      setParam(A.channels[i].gate.gain, A.audible(i) ? 1 : 0, instant);
  };

  A.updateMaster = function (instant) {
    if (!A.ctx) return;
    setParam(master.gain, faderGain(RL.state.master), instant);
  };

  A.updateAll = function (instant) {
    if (!A.ctx) return;
    for (var i = 0; i < A.channels.length; i++) A.updateChannel(i, instant);
    A.updateGates(instant);
    A.updateMaster(instant);
  };

  /* Velocity (0–1) -> amplitude. A slight curve makes low velocities
     noticeably quieter, like a real drum. Accent adds extra level. */
  A.amp = function (vel, accent) {
    var a = Math.pow(vel, 1.5);
    if (accent) a *= 1 + RL.state.accent * 0.9;
    return a;
  };

  /* Closed hat chokes an open hat that is still ringing. */
  function chokeOpenHat(t) {
    if (lastOH && lastOH.start < t && lastOH.end > t) {
      var g = lastOH.node.gain;
      g.setValueAtTime(1, t);
      g.setTargetAtTime(0, t, 0.006);
      lastOH.end = t;
    }
  }

  /* Play instrument i at AudioContext time t. */
  A.trigger = function (i, t, vel, accent) {
    var ctx = A.ctx;
    if (!ctx) return;
    if (t < ctx.currentTime) t = ctx.currentTime;
    var inst = RL.INSTRUMENTS[i];
    var p = RL.state.kit[i];
    var amp = A.amp(vel, accent);
    if (inst.id === 'CH') chokeOpenHat(t);

    var choke = ctx.createGain();
    choke.connect(A.channels[i].input);
    var smp = A.samples[i];
    var dur = smp ? RL.Voices.sample(ctx, choke, t, amp, p, smp.buffer)
                  : RL.Voices[RL.voiceOf(i).id](ctx, choke, t, amp, p, noiseBuf);
    if (inst.id === 'OH') lastOH = { node: choke, start: t, end: t + dur };

    // tidy up the per-hit node once the sound has finished
    var ms = (t + dur - ctx.currentTime) * 1000 + 250;
    setTimeout(function () { try { choke.disconnect(); } catch (e) { /* already gone */ } }, ms);
  };

  /* Audition a sound immediately (clicking an instrument name, etc). */
  A.preview = function (i, vel) {
    if (!A.init()) return;
    if (vel === undefined && A.samples[i]) vel = 1;   // audition samples at full velocity = as recorded
    A.trigger(i, A.ctx.currentTime + 0.005, vel === undefined ? RL.DEFAULT_VEL : vel, false);
  };

  /* ---- samples ---- */
  A.loadSample = function (i, file) {
    A.init();
    return file.arrayBuffer().then(function (data) {
      return new Promise(function (resolve, reject) {
        // callback form for older Safari
        var res = A.ctx.decodeAudioData(data, resolve, reject);
        if (res && res.then) res.then(resolve, reject);
      });
    }).then(function (buffer) {
      A.samples[i] = { buffer: buffer, name: file.name };
      return A.samples[i];
    });
  };
  A.clearSample = function (i) { A.samples[i] = null; };

  /* Peak level for the master meters (0..1+). */
  var meterBuf = null;
  A.peaks = function () {
    if (!A.analysers) return [0, 0];
    if (!meterBuf) meterBuf = new Uint8Array(A.analysers[0].fftSize);
    return A.analysers.map(function (an) {
      an.getByteTimeDomainData(meterBuf);
      var pk = 0;
      for (var i = 0; i < meterBuf.length; i++) {
        var v = Math.abs(meterBuf[i] - 128);
        if (v > pk) pk = v;
      }
      return pk / 128;
    });
  };

  RL.Audio = A;
})(window.RL);

/* ==========================================================================
   sequencer.js — sample-accurate step scheduler
   --------------------------------------------------------------------------
   Uses the "lookahead" technique: a timer wakes up every 25 ms and schedules
   any steps that fall inside the next 120 ms directly on the AudioContext
   clock. Audio timing therefore never depends on screen redraws or timers.
   The timer runs inside a Web Worker so it keeps going when the tab is in
   the background. The playhead is drawn separately with requestAnimationFrame,
   by reading a queue of (step, time) pairs and showing each step only when
   the audio clock reaches it — that keeps the lights in sync with the sound.
   ========================================================================== */
(function (RL) {
  'use strict';

  var S = { playing: false, step: 0, bar: 0 };
  var LOOKAHEAD = 0.12;   // seconds of audio scheduled ahead
  var TICK_MS = 25;       // how often the scheduler wakes up
  var nextTime = 0;       // AudioContext time of the next step (before swing)
  var worker = null, fallbackTimer = null;
  var visualQueue = [];

  /* Length of one 16th note in seconds: one beat (quarter note) = 60/BPM. */
  S.sixteenth = function () { return 60 / RL.state.bpm / 4; };

  /* Swing delays every second 16th note (the "e" and "a" of each beat).
     0% = straight; 100% = the off-16th is pushed halfway to the next 16th,
     i.e. a 75/25 long-short ratio. ~66% gives a triplet shuffle. */
  S.swingDelay = function (s) {
    return (s % 2 === 1) ? (RL.state.swing / 100) * 0.5 * S.sixteenth() : 0;
  };

  function startTimer() {
    if (worker || fallbackTimer) return;
    try {
      var src = 'var id=null;onmessage=function(e){if(e.data==="start"){clearInterval(id);' +
                'id=setInterval(function(){postMessage(0)},' + TICK_MS + ')}else{clearInterval(id);id=null}}';
      var url = URL.createObjectURL(new Blob([src], { type: 'text/javascript' }));
      worker = new Worker(url);
      worker.onmessage = tick;
      worker.postMessage('start');
    } catch (e) {
      worker = null;
      fallbackTimer = setInterval(tick, TICK_MS);
    }
  }
  function stopTimer() {
    if (worker) { worker.postMessage('stop'); worker.terminate(); worker = null; }
    if (fallbackTimer) { clearInterval(fallbackTimer); fallbackTimer = null; }
  }

  function tick() {
    if (!S.playing) return;
    var ctx = RL.Audio.ctx;
    // If the tab was suspended for a long time, skip ahead instead of
    // firing a burst of late notes.
    if (nextTime < ctx.currentTime - 0.2) nextTime = ctx.currentTime + 0.02;
    while (nextTime < ctx.currentTime + LOOKAHEAD) {
      scheduleStep(S.step, nextTime);
      advance();
    }
  }

  function scheduleStep(s, t) {
    var ses = RL.session;
    var vIdx = ses.playVar;
    var v = RL.state.variations[vIdx];
    var d = S.sixteenth();
    var t0 = t + S.swingDelay(s);
    var t1 = t + d + S.swingDelay((s + 1) % RL.NUM_STEPS);
    var stepDur = t1 - t0;
    var accent = v.accent[s];
    var hits = [];

    for (var tr = 0; tr < RL.NUM_TRACKS; tr++) {
      var st = v.steps[tr][s];
      if (!st.on) continue;
      if (st.prob < 1 && Math.random() >= st.prob) continue;   // probability
      var n = st.sub || 1;                                     // sub-steps / ratchets
      for (var k = 0; k < n; k++) RL.Audio.trigger(tr, t0 + k * stepDur / n, st.vel, accent);
      hits.push(tr);
    }
    visualQueue.push({ step: s, time: t0, varIdx: vIdx, bar: S.bar, hits: hits, accent: accent,
                       chainPos: ses.chainPos, chainLen: ses.chain.length });
  }

  function advance() {
    nextTime += S.sixteenth();
    S.step++;
    if (S.step >= RL.NUM_STEPS) {
      S.step = 0;
      S.bar++;
      barEnd();
    }
  }

  /* Variation changes happen only on the bar line so the groove never
     stumbles. A queued change wins; otherwise step through the chain. */
  function barEnd() {
    var ses = RL.session;
    if (ses.pendingChain) {
      ses.chain = ses.pendingChain;
      ses.pendingChain = null;
      ses.chainPos = 0;
    } else {
      ses.chainPos = (ses.chainPos + 1) % ses.chain.length;
    }
    ses.playVar = ses.chain[ses.chainPos];
  }

  S.start = function () {
    var ctx = RL.Audio.init();
    if (!ctx || S.playing) return;
    var ses = RL.session;
    if (ses.pendingChain) { ses.chain = ses.pendingChain; ses.pendingChain = null; }
    ses.chainPos = 0;
    ses.playVar = ses.chain[0];
    S.step = 0; S.bar = 0;
    visualQueue = [];
    nextTime = ctx.currentTime + 0.06;
    S.playing = true;
    startTimer();
    tick();
    if (RL.UI) RL.UI.onTransport(true);
  };

  S.stop = function () {
    if (!S.playing) return;
    S.playing = false;
    stopTimer();
    visualQueue = [];
    if (RL.session.pendingChain) {
      RL.session.chain = RL.session.pendingChain;
      RL.session.pendingChain = null;
    }
    if (RL.UI) RL.UI.onTransport(false);
  };

  S.toggle = function () { if (S.playing) S.stop(); else S.start(); };

  /* Called every animation frame by the UI. Returns the queue entries whose
     time has been reached (compensating for output latency). */
  S.drainVisual = function () {
    var ctx = RL.Audio.ctx;
    if (!ctx || !S.playing) return null;
    var lat = ctx.outputLatency || ctx.baseLatency || 0;
    var t = ctx.currentTime - lat;
    var out = null;
    while (visualQueue.length && visualQueue[0].time <= t) {
      (out = out || []).push(visualQueue.shift());
    }
    return out;
  };

  RL.Seq = S;
})(window.RL);

/* ==========================================================================
   app.js — start-up
   ========================================================================== */
(function (RL) {
  'use strict';

  function boot() {
    // Always start on a blank pattern so students program their own beat.
    // The last session is kept and offered under PATTERN > RESUME LAST SESSION.
    var last = RL.Patterns.restoreAutosave();
    RL.lastSession = last && last.variations.some(RL.variationHasNotes) ? last : null;
    RL.state = RL.newPattern();

    RL.UI.build();
    RL.UI.msg('NEW PATTERN \u00B7 PRESS START', 2500);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})(window.RL);

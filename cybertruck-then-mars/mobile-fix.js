/* mobile-fix.js for cybertruck-then-mars: generated from mobile-fix-work/src (core.js + mars.js). See NOTES.md "Mobile / touch fix". */
/* mobile-fix core: touch/viewport/audio hardening. Loaded as a classic <script> in <head>
   BEFORE the game's module bundle, so it can track AudioContexts the game creates.
   Desktop keyboard/mouse behaviour is untouched: everything touch-specific is gated on MFX.touch. */
(function () {
  'use strict';
  var W = window, D = document, MFX = (W.MFX = W.MFX || {});
  MFX.touch = !!((W.matchMedia && W.matchMedia('(pointer: coarse)').matches) || navigator.maxTouchPoints > 0 || 'ontouchstart' in W);
  D.documentElement.classList.add(MFX.touch ? 'mfx-touch' : 'mfx-no-touch');

  /* 1) Audio: remember every AudioContext and resume it on the first real user activation.
     Touch pointerdown is NOT a user activation per spec (iOS Safari is strict), so we also
     resume on touchend / pointerup / click / keydown, and play a 1-sample silent buffer (iOS unlock). */
  var AC = W.AudioContext || W.webkitAudioContext, ctxs = (MFX.audioContexts = []);
  if (AC) {
    var Wrapped = function (opts) { var c = opts === undefined ? new AC() : new AC(opts); ctxs.push(c); return c; };
    Wrapped.prototype = AC.prototype;
    try { Object.setPrototypeOf(Wrapped, AC); } catch (e) {}
    W.AudioContext = Wrapped; if (W.webkitAudioContext) W.webkitAudioContext = Wrapped;
  }
  function unlockAudio() {
    for (var i = 0; i < ctxs.length; i++) {
      var c = ctxs[i];
      if (c.state === 'suspended' || c.state === 'interrupted') {
        try { c.resume(); } catch (e) {}
        try { var b = c.createBuffer(1, 1, 22050), s = c.createBufferSource(); s.buffer = b; s.connect(c.destination); s.start(0); } catch (e) {}
      }
    }
  }
  MFX.unlockAudio = unlockAudio;
  ['touchend', 'pointerup', 'click', 'keydown'].forEach(function (t) { W.addEventListener(t, unlockAudio, { capture: true, passive: true }); });

  /* 2) No page scroll / pinch / double-tap zoom / long-press menu on the game surface.
     Real scrollable panels (overflow:auto with overflowing content) keep native scrolling. */
  function scrollableAncestor(el) {
    for (; el && el !== D.body && el.nodeType === 1; el = el.parentElement) {
      var cs = getComputedStyle(el);
      if ((cs.overflowY === 'auto' || cs.overflowY === 'scroll') && el.scrollHeight > el.clientHeight + 1) return el;
    }
    return null;
  }
  if (MFX.touch) {
    D.addEventListener('touchmove', function (e) {
      if (e.touches && e.touches.length > 1) { e.preventDefault(); return; }
      if (!scrollableAncestor(e.target)) e.preventDefault();
    }, { passive: false });
    ['gesturestart', 'gesturechange', 'gestureend'].forEach(function (t) { D.addEventListener(t, function (e) { e.preventDefault(); }, { passive: false }); });
    D.addEventListener('dblclick', function (e) { e.preventDefault(); }, { passive: false });
    D.addEventListener('contextmenu', function (e) { if (!(e.target.closest && e.target.closest('a[href],input,textarea'))) e.preventDefault(); });
    D.addEventListener('selectstart', function (e) { if (!(e.target.closest && e.target.closest('input,textarea'))) e.preventDefault(); });
  }

  /* 3) Rotation / browser-chrome resizes: iOS often fires 'resize' before layout settles.
     Re-fire resize a few times after orientationchange / visualViewport changes. */
  var nudgeT = [];
  function nudge() {
    nudgeT.forEach(clearTimeout);
    nudgeT = [60, 250, 600].map(function (ms) { return setTimeout(function () { W.dispatchEvent(new Event('resize')); }, ms); });
  }
  W.addEventListener('orientationchange', nudge);
  if (W.screen && screen.orientation && screen.orientation.addEventListener) screen.orientation.addEventListener('change', nudge);
  if (W.visualViewport) { var lastVV = ''; W.visualViewport.addEventListener('resize', function () { var k = Math.round(visualViewport.width) + 'x' + Math.round(visualViewport.height); if (k !== lastVV) { lastVV = k; nudge(); } }); }

  /* 3b) The game sizes its canvas from its parent only on window 'resize'. When the container changes size
     without a window resize (e.g. the "Created with Grok" bar appearing after load, or iframe/URL-bar changes),
     the canvas overflowed and the bottom of the playfield was cut off. Watch the canvas parent instead. */
  if (W.ResizeObserver) {
    var roT = 0, lastBox = '';
    var hook = function () {
      var cv = D.querySelector('canvas'); if (!cv || !cv.parentElement) return;
      new ResizeObserver(function () {
        var p = cv.parentElement, k = p.clientWidth + 'x' + p.clientHeight;
        if (k === lastBox) return; lastBox = k; clearTimeout(roT);
        roT = setTimeout(function () { W.dispatchEvent(new Event('resize')); }, 50);
      }).observe(cv.parentElement);
    };
    setTimeout(function () { MFX.onReady(hook); }, 0);
  }

  /* 4) Synthetic keyboard input for virtual controls (the game already listens for these codes). */
  var held = (MFX.held = {});
  var KEYMAP = { Space: ' ', ArrowLeft: 'ArrowLeft', ArrowRight: 'ArrowRight', ArrowUp: 'ArrowUp', ArrowDown: 'ArrowDown', KeyT: 't', KeyP: 'p', KeyR: 'r', Enter: 'Enter', Escape: 'Escape' };
  function fire(type, code) {
    var ev = new KeyboardEvent(type, { code: code, key: KEYMAP[code] || code, bubbles: true, cancelable: true });
    W.dispatchEvent(ev);
  }
  MFX.keyDown = function (code) { if (held[code]) return; held[code] = 1; fire('keydown', code); };
  MFX.keyUp = function (code) { if (!held[code]) return; delete held[code]; fire('keyup', code); };
  MFX.keyTap = function (code) { fire('keydown', code); setTimeout(function () { fire('keyup', code); }, 40); };
  MFX.releaseAll = function () { Object.keys(held).forEach(MFX.keyUp); };
  W.addEventListener('blur', function () { MFX.releaseAll(); });
  D.addEventListener('visibilitychange', function () { if (D.hidden) MFX.releaseAll(); });

  /* Bind a DOM element as a hold button: multi-touch safe (each element tracks its own pointers). */
  MFX.holdButton = function (el, onDown, onUp) {
    var ids = {};
    function count() { return Object.keys(ids).length; }
    el.addEventListener('pointerdown', function (e) {
      e.preventDefault(); e.stopPropagation();
      try { el.setPointerCapture(e.pointerId); } catch (x) {}
      var was = count(); ids[e.pointerId] = 1;
      if (!was) { el.classList.add('mfx-on'); onDown && onDown(e); }
    });
    function up(e) {
      if (!ids[e.pointerId]) return;
      delete ids[e.pointerId];
      if (!count()) { el.classList.remove('mfx-on'); onUp && onUp(e); }
    }
    el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up); el.addEventListener('lostpointercapture', up);
    el.addEventListener('contextmenu', function (e) { e.preventDefault(); });
  };

  /* 5) Touch-only how-to overlay (dismissal remembered in localStorage). */
  MFX.help = function (opts) {
    if (!MFX.touch) return;
    var key = opts.key;
    try { if (localStorage.getItem(key) === '1') return; } catch (e) {}
    function show() {
      if (D.getElementById('mfx-help')) return;
      var o = D.createElement('div');
      o.id = 'mfx-help'; o.setAttribute('role', 'dialog'); o.setAttribute('aria-modal', 'true'); o.setAttribute('aria-labelledby', 'mfx-help-title');
      o.innerHTML = '<div class="mfx-help-card"><p class="mfx-help-kicker">' + opts.kicker + '</p><h2 id="mfx-help-title">' + opts.title + '</h2><ul>' +
        opts.lines.map(function (l) { return '<li>' + l + '</li>'; }).join('') + '</ul><button type="button" id="mfx-help-ok">' + (opts.ok || 'Got it') + '</button></div>';
      D.body.appendChild(o);
      var btn = o.querySelector('#mfx-help-ok');
      function close(e) { if (e) { e.preventDefault(); e.stopPropagation(); } try { localStorage.setItem(key, '1'); } catch (x) {} o.remove(); }
      btn.addEventListener('click', close); // close on click only: closing on pointerup let the follow-up click "ghost" onto the game's Start button
      ['pointerdown', 'pointerup', 'touchstart', 'touchend'].forEach(function (t) { o.addEventListener(t, function (e) { e.stopPropagation(); }); });
      try { btn.focus({ preventScroll: true }); } catch (e) {}
    }
    MFX.onReady(function () { setTimeout(show, 300); });
  };

  /* Run fn once the game has hydrated (React owns <body>; adding nodes/classes before hydration risks a
     hydration mismatch). The game sets MFX.gameGlobal (e.g. window.__finalBite) in a post-hydration effect. */
  MFX.onReady = function (fn) {
    var t0 = Date.now();
    (function wait() {
      if ((MFX.gameGlobal && W[MFX.gameGlobal]) || Date.now() - t0 > 6000) { fn(); return; }
      setTimeout(wait, 100);
    })();
  };
})();

window.MFX = window.MFX || {}; window.MFX.gameGlobal = '__game';
/* Cybertruck then Mars: thumb-friendly flight controls + touch how-to.
   The original touch row (A | THROTTLE | D) was hidden at >=640px wide (sm:hidden), so landscape phones had
   NO controls, and it needed three thumbs to steer + burn. These controls send the same keys the game's
   keyboard handler already reads: ArrowLeft / ArrowRight (rotate), Space (hold = throttle), KeyT (lock toggle). */
(function () {
  var MFX = window.MFX, D = document;
  if (!MFX.touch) return;

  function build() {
    var wrap = D.createElement('div');
    wrap.className = 'mfx-ctl'; wrap.setAttribute('aria-label', 'Flight controls'); wrap.hidden = true;
    wrap.innerHTML =
      '<div class="mfx-steer">' +
        '<button type="button" class="mfx-btn mfx-left" aria-label="Rotate left"><span aria-hidden="true">\u25C0</span></button>' +
        '<button type="button" class="mfx-btn mfx-right" aria-label="Rotate right"><span aria-hidden="true">\u25B6</span></button>' +
      '</div>' +
      '<button type="button" class="mfx-btn mfx-thr" aria-label="Throttle: hold to burn, quick tap to lock"><b>THROTTLE</b><small>HOLD \u00B7 TAP = LOCK</small></button>';
    D.body.appendChild(wrap);
    MFX.holdButton(wrap.querySelector('.mfx-left'), function () { MFX.keyDown('ArrowLeft'); }, function () { MFX.keyUp('ArrowLeft'); });
    MFX.holdButton(wrap.querySelector('.mfx-right'), function () { MFX.keyDown('ArrowRight'); }, function () { MFX.keyUp('ArrowRight'); });
    var t0 = 0;
    MFX.holdButton(wrap.querySelector('.mfx-thr'),
      function () { t0 = performance.now(); MFX.keyDown('Space'); },
      function () { MFX.keyUp('Space'); if (performance.now() - t0 < 220) MFX.keyTap('KeyT'); }); // same tap-to-lock rule as the original button
    return wrap;
  }

  function visible(el) { if (!el) return false; var r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; }
  MFX.onReady(function () {
    var wrap = build();
    function tick() {
      // Hide the game's original touch row (we replace it) without touching the bundle.
      var orig = D.querySelectorAll('button[aria-label="Throttle"]');
      for (var i = 0; i < orig.length; i++) if (orig[i].parentElement && !orig[i].parentElement.classList.contains('mfx-hide')) orig[i].parentElement.classList.add('mfx-hide');
      // Title screen: tag it so CSS can make it fit short landscape screens.
      var lb = D.getElementById('launch-btn');
      var tr = lb && lb.closest('.absolute.inset-0');
      if (tr && !tr.classList.contains('mfx-title')) tr.classList.add('mfx-title');
      // Show flight controls only while flying (HUD pause button visible, not on the "Board Starship" card, not paused/ended).
      var flying = visible(D.querySelector('button[aria-label="Pause"]')) && !D.getElementById('board-btn');
      if (flying === wrap.hidden) { wrap.hidden = !flying; if (!flying) MFX.releaseAll(); }
    }
    setInterval(tick, 120); tick();
  });

  MFX.help({
    key: 'cybertruck-mars-touch-help-v1',
    kicker: 'Flight card \u00B7 touch',
    title: 'How to fly',
    lines: [
      '<b>THROTTLE</b> (right thumb): hold to burn. A quick tap locks it on, tap again to cut it.',
      '<b>\u25C0 \u25B6</b> (left thumb): rotate. Steer and burn at the same time.',
      'Burn against your fall to touch down slow. Moon first, then Starship to Mars.',
      '<b>\u275A\u275A</b> top right pauses.'
    ],
    ok: 'Launch ready'
  });
})();

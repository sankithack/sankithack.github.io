/* stepper.js - shared Play / Pause / Back / Step / Reset / speed controls.
 *
 *   var s = new Stepper(containerEl, {
 *     steps: [{ title: '...', text: '<p>html</p>', api: 'clFoo(...)' }, ...],
 *     render: function (index, step, stepper) { draw the scene for this step },
 *     interval: 1800            // ms per step at 1x
 *   });
 *
 * render() must draw the WHOLE scene for a given index (not just the change),
 * so Back and Reset work by simply re-rendering an earlier index. CSS
 * transitions on the SVG elements make the change between steps smooth.
 * Keyboard (when focus is inside the animation): → step, ← back, space play/pause, Home reset. */
(function () {
  'use strict';

  var SVGNS = 'http://www.w3.org/2000/svg';

  function Stepper(container, opts) {
    this.c = container;
    this.opts = opts;
    this.steps = opts.steps || [];
    this.i = 0;
    this.timer = null;
    this.speed = 1;
    this.baseInterval = opts.interval || 1900;
    this._build();
    this.go(0);
  }

  Stepper.prototype._build = function () {
    var self = this;
    var side = this.c.querySelector('.anim-side');
    if (!side) {
      side = document.createElement('div');
      side.className = 'anim-side';
      (this.c.querySelector('.anim-body') || this.c).appendChild(side);
    }
    side.innerHTML = '<p class="step-title"></p><div class="step-text"></div>';
    side.setAttribute('aria-live', 'polite');
    this.titleEl = side.querySelector('.step-title');
    this.textEl = side.querySelector('.step-text');

    var bar = document.createElement('div');
    bar.className = 'anim-controls';
    bar.innerHTML =
      '<button type="button" class="btn" data-act="reset" aria-label="Reset to first step" title="Reset (Home)">⏮</button>' +
      '<button type="button" class="btn" data-act="back" aria-label="Previous step" title="Back (←)">◀</button>' +
      '<button type="button" class="btn primary" data-act="play" aria-label="Play" title="Play / pause (space)">▶ Play</button>' +
      '<button type="button" class="btn" data-act="step" aria-label="Next step" title="Step (→)">Step ▶</button>' +
      '<span class="count" aria-live="off"></span>' +
      '<label>Speed <input type="range" min="0.25" max="3" step="0.25" value="1" aria-label="Animation speed"> <output>1×</output></label>' +
      '<div class="anim-dots" role="group" aria-label="Jump to step"></div>';
    this.c.appendChild(bar);
    this.bar = bar;
    this.countEl = bar.querySelector('.count');
    this.playBtn = bar.querySelector('[data-act="play"]');
    this.dots = bar.querySelector('.anim-dots');
    var range = bar.querySelector('input[type="range"]');
    var out = bar.querySelector('output');
    range.addEventListener('input', function () {
      self.speed = parseFloat(range.value);
      out.textContent = self.speed + '×';
      self.c.style.setProperty('--move-ms', Math.round(900 / self.speed) + 'ms');
      if (self.timer) { self.pause(); self.play(); }
    });
    bar.addEventListener('click', function (e) {
      var b = e.target.closest('[data-act]');
      if (!b) return;
      var act = b.getAttribute('data-act');
      if (act === 'reset') self.reset();
      else if (act === 'back') { self.pause(); self.go(self.i - 1); }
      else if (act === 'step') { self.pause(); self.go(self.i + 1); }
      else if (act === 'play') self.timer ? self.pause() : self.play();
    });
    this.c.setAttribute('tabindex', '-1');
    this.c.addEventListener('keydown', function (e) {
      var t = e.target;
      if (t && /^(INPUT|SELECT|TEXTAREA)$/.test(t.tagName)) return;
      if (t && t.tagName === 'BUTTON' && (e.key === ' ' || e.key === 'Enter')) return;
      if ((e.key === 'f' || e.key === 'F') && !e.ctrlKey && !e.metaKey && !e.altKey) { e.preventDefault(); self.toggleFull(); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); self.pause(); self.go(self.i + 1); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); self.pause(); self.go(self.i - 1); }
      else if (e.key === ' ') { e.preventDefault(); self.timer ? self.pause() : self.play(); }
      else if (e.key === 'Home') { e.preventDefault(); self.reset(); }
    });
    this._buildDots();
    var full = document.createElement('button');
    full.type = 'button';
    full.className = 'btn small anim-full-btn';
    full.title = 'Full screen (F)';
    full.textContent = 'Full screen';
    full.addEventListener('click', function () { self.toggleFull(); });
    (this.c.querySelector('.anim-head') || bar).appendChild(full);
    this.fullBtn = full;
  };

  /* ---- full screen ----
   * The animation is laid over the page with CSS, and the browser is asked for
   * real full screen as well. Where it refuses (iPhone), the overlay still
   * fills the window. Only one animation can be open at a time. */
  var open = null;
  function nativeFull() { return document.fullscreenElement || document.webkitFullscreenElement; }

  Stepper.prototype.toggleFull = function () { open === this ? this.exitFull() : this.enterFull(); };

  Stepper.prototype.enterFull = function () {
    if (open) open.exitFull();
    var r = this.c.getBoundingClientRect(), root = document.documentElement;
    open = this;
    this.top = r.top;                        /* where it was, to scroll back to */
    this.hole = document.createElement('div');   /* keeps the page from jumping */
    this.hole.className = 'anim-hole';
    this.hole.style.height = r.height + 'px';
    this.c.parentNode.insertBefore(this.hole, this.c);
    this.c.classList.add('full');
    root.classList.add('anim-open');
    this.fullBtn.textContent = 'Exit full screen';
    this.fullBtn.title = 'Exit full screen (Esc)';
    this.fullBtn.focus({ preventScroll: true });
    var ask = root.requestFullscreen || root.webkitRequestFullscreen;
    if (!ask) return;
    try {
      var p = ask.call(root);
      if (p && p.then) p.then(function () { if (!open) leaveNative(); }, function () {});
    } catch (e) { /* the overlay is enough */ }
  };

  function leaveNative() {
    var leave = document.exitFullscreen || document.webkitExitFullscreen;
    if (!leave || !nativeFull()) return;
    try { var p = leave.call(document); if (p && p.catch) p.catch(function () {}); } catch (e) { /* already closed */ }
  }

  Stepper.prototype.exitFull = function () {
    if (open !== this) return;
    var self = this, native = nativeFull();
    open = null;
    this.c.classList.remove('full');
    document.documentElement.classList.remove('anim-open');
    if (this.hole) { this.hole.parentNode.removeChild(this.hole); this.hole = null; }
    this.fullBtn.textContent = 'Full screen';
    this.fullBtn.title = 'Full screen (F)';
    this.fullBtn.focus({ preventScroll: true });
    function back() { window.scrollBy({ top: self.c.getBoundingClientRect().top - self.top, behavior: 'instant' }); }
    back();
    if (native) {
      var done = function () { document.removeEventListener('fullscreenchange', done); requestAnimationFrame(back); };
      document.addEventListener('fullscreenchange', done);
      leaveNative();
    }
  };

  function nativeChanged() {                 /* Esc or the phone's Back button */
    if (open && !nativeFull()) { var s = open; s.exitFull(); requestAnimationFrame(function () { window.scrollBy({ top: s.c.getBoundingClientRect().top - s.top, behavior: 'instant' }); }); }
  }
  document.addEventListener('fullscreenchange', nativeChanged);
  document.addEventListener('webkitfullscreenchange', nativeChanged);
  document.addEventListener('keydown', function (e) {
    if (!open || e.defaultPrevented || document.querySelector('.search-modal:not([hidden])')) return;
    if (e.key === 'Escape') { open.exitFull(); return; }
    if (e.key !== 'Tab') return;             /* keep Tab inside the animation */
    var f = Array.prototype.filter.call(open.c.querySelectorAll('button, input, select, a[href], [tabindex="0"]'), function (x) { return !x.disabled && x.getClientRects().length; });
    var first = f[0], last = f[f.length - 1], inside = open.c.contains(document.activeElement);
    if (e.shiftKey && (!inside || document.activeElement === first || document.activeElement === open.c)) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && (!inside || document.activeElement === last)) { e.preventDefault(); first.focus(); }
  });

  Stepper.prototype._buildDots = function () {
    var self = this;
    this.dots.innerHTML = '';
    if (this.steps.length > 60) { this.dots.style.display = 'none'; return; }
    this.dots.style.display = '';
    this.steps.forEach(function (s, i) {
      var b = document.createElement('button');
      b.type = 'button';
      b.setAttribute('aria-label', 'Step ' + (i + 1) + ': ' + (s.title || ''));
      b.title = (i + 1) + '. ' + (s.title || '');
      b.addEventListener('click', function () { self.pause(); self.go(i); });
      self.dots.appendChild(b);
    });
  };

  Stepper.prototype.setSteps = function (steps) {
    this.pause();
    this.steps = steps;
    this._buildDots();
    this.go(0);
  };

  Stepper.prototype.go = function (i) {
    if (!this.steps.length) return;
    i = Math.max(0, Math.min(this.steps.length - 1, i));
    this.i = i;
    var s = this.steps[i];
    this.titleEl.textContent = s.title || '';
    this.textEl.innerHTML = (s.api ? '<div class="api">' + s.api + '</div>' : '') + (s.text || '');
    this.countEl.textContent = 'Step ' + (i + 1) + ' / ' + this.steps.length;
    var dots = this.dots.children;
    for (var k = 0; k < dots.length; k++) {
      dots[k].className = k === i ? 'on' : (k < i ? 'past' : '');
      if (k === i) dots[k].setAttribute('aria-current', 'step'); else dots[k].removeAttribute('aria-current');
    }
    this.bar.querySelector('[data-act="back"]').disabled = i === 0;
    this.bar.querySelector('[data-act="step"]').disabled = i === this.steps.length - 1;
    try {
      this.opts.render(i, s, this);
    } catch (e) {
      if (window.console) console.error('animation render error', e);
    }
    if (i === this.steps.length - 1) this.pause();
  };

  Stepper.prototype.play = function () {
    var self = this;
    if (this.i >= this.steps.length - 1) this.go(0);
    this.playBtn.textContent = '⏸ Pause';
    this.playBtn.setAttribute('aria-label', 'Pause');
    var tick = function () {
      if (self.i >= self.steps.length - 1) { self.pause(); return; }
      self.go(self.i + 1);
      var mult = self.steps[self.i] && self.steps[self.i].hold ? self.steps[self.i].hold : 1;
      self.timer = setTimeout(tick, self.baseInterval * mult / self.speed);
    };
    this.timer = setTimeout(tick, this.baseInterval / this.speed / 2);
  };

  Stepper.prototype.pause = function () {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.playBtn.textContent = '▶ Play';
    this.playBtn.setAttribute('aria-label', 'Play');
  };

  Stepper.prototype.reset = function () { this.pause(); this.go(0); };

  /* ---- tiny SVG helpers shared by all animations ---- */
  function S(tag, attrs, parent, text) {
    var e = document.createElementNS(SVGNS, tag);
    if (attrs) for (var k in attrs) if (Object.prototype.hasOwnProperty.call(attrs, k) && attrs[k] != null) e.setAttribute(k, attrs[k]);
    if (text != null) e.textContent = text;
    if (parent) parent.appendChild(e);
    return e;
  }
  function svgRoot(stage, w, h, label) {
    var svg = S('svg', { viewBox: '0 0 ' + w + ' ' + h, role: 'img', 'aria-label': label || 'Animation' });
    stage.appendChild(svg);
    return svg;
  }
  /* show/hide/dim helpers */
  function vis(e, on) { e.classList.toggle('hidden-el', !on); }
  function dim(e, on) { e.classList.toggle('dim-el', !!on); }
  function moveTo(e, x, y) { e.style.transform = 'translate(' + x + 'px,' + y + 'px)'; }
  /* Restart a "flight": place at (x0,y0) instantly, then transition to (x1,y1). */
  function fly(e, x0, y0, x1, y1, delay) {
    e.style.transition = 'none';
    moveTo(e, x0, y0);
    e.getBoundingClientRect();
    e.style.transition = '';
    e.style.transitionDelay = (delay || 0) + 'ms';
    requestAnimationFrame(function () { moveTo(e, x1, y1); });
  }
  function cssVar(name) { return getComputedStyle(document.documentElement).getPropertyValue(name).trim(); }

  /* Build the standard animation frame inside a placeholder element:
   * <div class="anim" data-anim="name" data-title="..."></div> */
  function frame(node, title, opts) {
    opts = opts || {};
    node.classList.add('anim');
    node.setAttribute('role', 'group');
    node.setAttribute('aria-label', 'Animation: ' + title);
    node.innerHTML = '<div class="anim-head"><span class="tag">Animation</span><h3>' + title + '</h3></div>' +
      (opts.options ? '<div class="anim-options">' + opts.options + '</div>' : '') +
      '<div class="anim-body' + (opts.stack ? ' stack' : '') + '"><div class="anim-stage"></div><div class="anim-side"></div></div>';
    return { stage: node.querySelector('.anim-stage'), side: node.querySelector('.anim-side'), body: node.querySelector('.anim-body'), options: node.querySelector('.anim-options') };
  }

  window.Stepper = Stepper;
  window.AnimKit = { S: S, svgRoot: svgRoot, vis: vis, dim: dim, moveTo: moveTo, fly: fly, cssVar: cssVar, frame: frame, registry: {} };

  /* Animations register themselves as AnimKit.registry[name] = function (node) {...};
   * this runs them for every [data-anim] placeholder once the page is ready. */
  function initAll() {
    var nodes = document.querySelectorAll('[data-anim]');
    Array.prototype.forEach.call(nodes, function (node) {
      var name = node.getAttribute('data-anim');
      var fn = window.AnimKit.registry[name];
      if (!fn) { node.textContent = 'Missing animation: ' + name; return; }
      try { fn(node); } catch (e) { if (window.console) console.error('animation init error', name, e); }
    });
  }
  window.AnimKit.initAll = initAll;
})();

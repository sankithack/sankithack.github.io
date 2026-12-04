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
      if (e.key === 'ArrowRight') { e.preventDefault(); self.pause(); self.go(self.i + 1); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); self.pause(); self.go(self.i - 1); }
      else if (e.key === ' ') { e.preventDefault(); self.timer ? self.pause() : self.play(); }
      else if (e.key === 'Home') { e.preventDefault(); self.reset(); }
    });
    this._buildDots();
  };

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

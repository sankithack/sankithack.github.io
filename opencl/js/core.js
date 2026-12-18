/* core.js - navigation, theme, progress, glossary tooltips, quizzes, tabs.
 * Every page sets <body data-root="./" or "../" data-page="m05">. */
(function () {
  'use strict';

  var MODULES = [
    { id: 'm01', file: '01-why.html', title: 'Why parallel computing?', desc: 'CPU vs GPU, serial vs parallel, and when parallel hardware pays off.' },
    { id: 'm02', file: '02-what.html', title: 'What is OpenCL?', desc: 'History, vendors, where it runs, and how it compares to CUDA, Vulkan and SYCL.' },
    { id: 'm03', file: '03-setup.html', title: 'Setup', desc: 'Install a runtime and SDK on Linux, Windows or macOS and check it with clinfo.' },
    { id: 'm04', file: '04-platform.html', title: 'Platform model', desc: 'Host, platforms, devices, compute units and processing elements.' },
    { id: 'm05', file: '05-pipeline.html', title: 'The OpenCL pipeline', desc: 'The 13 host API calls, from platform to release, animated line by line.' },
    { id: 'm06', file: '06-execution.html', title: 'Execution model', desc: 'NDRange, work-items, work-groups and their IDs, in an interactive grid.' },
    { id: 'm07', file: '07-memory.html', title: 'Memory model', desc: 'Global, constant, local and private memory, and host-device transfers.' },
    { id: 'm08', file: '08-kernels.html', title: 'Writing kernels', desc: 'OpenCL C syntax, qualifiers, built-in functions and vector types.' },
    { id: 'm09', file: '09-sync.html', title: 'Synchronization', desc: 'Barriers, memory fences, events, and in-order vs out-of-order queues.' },
    { id: 'm10', file: '10-projects.html', title: 'Hands-on projects', desc: 'Vector add, matrix multiply (naive and tiled), reduction, image processing.' },
    { id: 'm11', file: '11-debugging.html', title: 'Errors and debugging', desc: 'Error codes, build logs and the mistakes everyone makes.' },
    { id: 'm12', file: '12-performance.html', title: 'Performance basics', desc: 'Coalescing, work-group sizes, divergence, and profiling with events.' },
    { id: 'm13', file: '13-modern.html', title: 'Modern OpenCL: 3.0 and 3.1', desc: 'Optional features and how to query them, what 3.1 made mandatory, sub-groups, and portable code.' },
    { id: 'm14', file: '14-next.html', title: 'Where to go next', desc: 'SYCL, CUDA, HIP, Vulkan compute, libraries, the official specs and project ideas.' }
  ];
  var DIVES = [
    { id: 'vkgraph', file: 'modules/vulkan-data-graph.html', title: 'AI models on the NPU with Vulkan' }
  ];
  var EXTRAS = [
    { id: 'cheatsheet', file: 'cheatsheet.html', title: 'API cheat sheet' },
    { id: 'glossary', file: 'glossary.html', title: 'Key terms glossary' },
    { id: 'review', file: 'review.html', title: 'Review questions' }
  ];

  var MINS = window.PAGE_MINS || {};
  var body = document.body;
  var ROOT = body.getAttribute('data-root') || './';
  var PAGE = body.getAttribute('data-page') || '';

  /* ---------- storage (localStorage can throw: private mode, file://, quotas) ---------- */
  var STORE_KEY = 'oclz-progress-v1';
  var memoryStore = {};
  function load() {
    try {
      var raw = window.localStorage.getItem(STORE_KEY);
      return raw ? JSON.parse(raw) : { done: {}, quiz: {}, visited: {} };
    } catch (e) {
      return memoryStore.data || { done: {}, quiz: {}, visited: {} };
    }
  }
  function save(data) {
    memoryStore.data = data;
    try { window.localStorage.setItem(STORE_KEY, JSON.stringify(data)); } catch (e) { /* not persisted */ }
  }
  function getPref(key) { try { return window.localStorage.getItem(key); } catch (e) { return null; } }
  function setPref(key, v) { try { window.localStorage.setItem(key, v); } catch (e) { /* ignore */ } }

  var progress = load();
  progress.done = progress.done || {};
  progress.quiz = progress.quiz || {};
  progress.visited = progress.visited || {};
  progress.qs = progress.qs || {};      // per question: { ok: last answer right?, t: when }
  progress.ex = progress.ex || {};      // practice exercises ticked off
  function missedCount() { return Object.keys(progress.qs).filter(function (k) { return progress.qs[k].ok === false; }).length; }
  function recordAnswer(key, ok) {
    var r = progress.qs[key] || { n: 0 };
    r.ok = ok; r.t = Date.now(); r.n = (r.n || 0) + 1;
    progress.qs[key] = r;
    save(progress);
  }

  /* ---------- theme ---------- */
  function applyTheme(t) {
    document.documentElement.setAttribute('data-theme', t);
    var btns = document.querySelectorAll('[data-theme-toggle]');
    for (var i = 0; i < btns.length; i++) {
      btns[i].textContent = t === 'dark' ? '☀️ Light' : '🌙 Dark';
      btns[i].setAttribute('aria-label', 'Switch to ' + (t === 'dark' ? 'light' : 'dark') + ' theme');
    }
    document.dispatchEvent(new CustomEvent('themechange'));
  }
  var savedTheme = getPref('oclz-theme');
  var prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
  document.documentElement.setAttribute('data-theme', savedTheme || (prefersDark ? 'dark' : 'light'));

  /* ---------- text size (the head script applies it before first paint) ---------- */
  var SIZES = [0.9, 1, 1.1, 1.22];
  var textSize = Math.max(0, SIZES.indexOf(parseFloat(getPref('oclz-size') || '1')));
  function updateSizeButtons() {
    var b = document.querySelectorAll('[data-size]');
    for (var i = 0; i < b.length; i++) b[i].disabled = (b[i].getAttribute('data-size') === '-1') ? textSize === 0 : textSize === SIZES.length - 1;
  }
  function setTextSize(i) {
    textSize = Math.max(0, Math.min(SIZES.length - 1, i));
    document.documentElement.style.setProperty('--text-scale', SIZES[textSize]);
    setPref('oclz-size', String(SIZES[textSize]));
    updateSizeButtons();
  }

  /* ---------- helpers ---------- */
  function el(tag, attrs, html) {
    var e = document.createElement(tag);
    if (attrs) for (var k in attrs) if (Object.prototype.hasOwnProperty.call(attrs, k)) e.setAttribute(k, attrs[k]);
    if (html != null) e.innerHTML = html;
    return e;
  }
  function moduleHref(m) { return ROOT + 'modules/' + m.file; }

  /* ---------- sidebar ---------- */
  function buildSidebar() {
    var side = document.getElementById('sidebar');
    if (!side) return;
    var doneCount = MODULES.filter(function (m) { return progress.done[m.id]; }).length;
    var h = '';
    h += '<a class="brand" href="' + ROOT + 'index.html"><span class="brand-logo" aria-hidden="true">CL</span>' +
         '<span class="brand-name">OpenCL from Zero<small>an interactive course</small></span></a>';
    h += '<button class="search-btn" type="button" data-search-open aria-haspopup="dialog">' +
         '<span aria-hidden="true">⌕</span><span class="search-btn-label">Search the course</span><kbd aria-hidden="true">/</kbd></button>';
    h += '<div class="progress-box"><span id="progress-label">' + doneCount + ' of ' + MODULES.length + ' modules complete</span>' +
         '<div class="progress-bar" role="progressbar" aria-label="Course progress" aria-valuemin="0" aria-valuemax="' + MODULES.length +
         '" aria-valuenow="' + doneCount + '"><span style="width:' + (100 * doneCount / MODULES.length) + '%"></span></div></div>';
    h += '<nav aria-label="Course modules"><div class="nav-group">Modules</div><ol class="nav-list">';
    MODULES.forEach(function (m, i) {
      var cur = m.id === PAGE ? ' aria-current="page"' : '';
      var done = progress.done[m.id] ? ' class="done"' : '';
      h += '<li' + (progress.done[m.id] ? ' class="done-li"' : '') + '><a href="' + moduleHref(m) + '"' + cur + done + '><span class="nav-num" aria-hidden="true">' +
           (progress.done[m.id] ? '✓' : (i + 1)) + '</span><span>' + m.title +
           (progress.done[m.id] ? '<span class="sr-only" style="position:absolute;left:-9999px"> (complete)</span>' : '') + '</span></a></li>';
    });
    h += '</ol><div class="nav-group">Deep dive</div><ul class="nav-list">';
    DIVES.forEach(function (x) {
      h += '<li><a href="' + ROOT + x.file + '"' + (x.id === PAGE ? ' aria-current="page"' : '') +
           '><span class="nav-num" aria-hidden="true">+</span><span>' + x.title + '</span></a></li>';
    });
    h += '</ul><div class="nav-group">Reference</div><ul class="nav-list">';
    EXTRAS.forEach(function (x) {
      var cur = x.id === PAGE ? ' aria-current="page"' : '';
      var miss = x.id === 'review' ? missedCount() : 0;
      h += '<li><a href="' + ROOT + x.file + '"' + cur + '><span class="nav-num" aria-hidden="true">' +
           (x.id === 'cheatsheet' ? '⚡' : x.id === 'review' ? '?' : 'Aa') + '</span><span>' + x.title +
           (miss ? ' <span class="nav-badge" title="Questions to review">' + miss + '<span class="sr-only"> to review</span></span>' : '') + '</span></a></li>';
    });
    h += '<li><a href="' + ROOT + 'examples/README.md"><span class="nav-num" aria-hidden="true">{}</span><span>Example code (examples/)</span></a></li>';
    h += '</ul></nav>';
    h += '<div class="sidebar-tools"><button class="btn small" type="button" data-theme-toggle></button>' +
         '<span class="size-tools" role="group" aria-label="Text size"><button class="btn small" type="button" data-size="-1" aria-label="Smaller text">A−</button>' +
         '<button class="btn small" type="button" data-size="1" aria-label="Larger text">A+</button></span>' +
         '<button class="btn small" type="button" data-shortcuts>Shortcuts</button>' +
         '<button class="btn small" type="button" id="reset-progress">Reset progress</button></div>';
    side.innerHTML = h;
    // keep the current module visible in a tall menu
    var curLink = side.querySelector('[aria-current="page"]');
    if (curLink && side.scrollHeight > side.clientHeight) {
      var top = curLink.getBoundingClientRect().top - side.getBoundingClientRect().top + side.scrollTop;
      if (top + curLink.offsetHeight > side.clientHeight - 40) side.scrollTop = top - side.clientHeight / 2;
    }
    Array.prototype.forEach.call(side.querySelectorAll('[data-size]'), function (b) {
      b.addEventListener('click', function () { setTextSize(textSize + parseInt(b.getAttribute('data-size'), 10)); });
    });
    updateSizeButtons();

    document.getElementById('reset-progress').addEventListener('click', function () {
      if (window.confirm('Clear all progress and quiz scores?')) {
        progress = { done: {}, quiz: {}, visited: {} };
        save(progress);
        window.location.reload();
      }
    });
  }

  function buildTopbar() {
    var top = document.querySelector('.topbar');
    if (!top) return;
    var cur = MODULES.filter(function (m) { return m.id === PAGE; })[0];
    top.innerHTML = '<button class="btn small" type="button" id="menu-btn" aria-controls="sidebar" aria-expanded="false">☰ Menu</button>' +
      '<span class="title">' + (cur ? (MODULES.indexOf(cur) + 1) + '. ' + cur.title : 'OpenCL from Zero') + '</span>' +
      '<button class="btn small" type="button" data-search-open aria-label="Search the course">⌕ Search</button>' +
      '<button class="btn small" type="button" data-theme-toggle></button>';
    var btn = document.getElementById('menu-btn');
    function setOpen(open) {
      body.classList.toggle('nav-open', open);
      btn.setAttribute('aria-expanded', open ? 'true' : 'false');
      if (open) { var a = document.querySelector('#sidebar a'); if (a) a.focus(); }
    }
    btn.addEventListener('click', function () { setOpen(!body.classList.contains('nav-open')); });
    var scrim = document.querySelector('.scrim');
    if (scrim) scrim.addEventListener('click', function () { setOpen(false); btn.focus(); });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && body.classList.contains('nav-open')) { setOpen(false); btn.focus(); }
    });
  }

  function bindThemeButtons() {
    var btns = document.querySelectorAll('[data-theme-toggle]');
    for (var i = 0; i < btns.length; i++) {
      btns[i].addEventListener('click', function () {
        var t = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
        setPref('oclz-theme', t);
        applyTheme(t);
      });
    }
    applyTheme(document.documentElement.getAttribute('data-theme'));
  }

  /* ---------- module footer: complete button + prev/next ---------- */
  function buildModuleEnd() {
    var idx = -1;
    for (var i = 0; i < MODULES.length; i++) if (MODULES[i].id === PAGE) idx = i;
    if (idx < 0) return;
    progress.visited[PAGE] = true;
    save(progress);
    var content = document.querySelector('.content');
    var end = el('div', { 'class': 'module-end' });
    var row = el('div', { 'class': 'complete-row' });
    var btn = el('button', { 'class': 'btn primary', type: 'button', id: 'complete-btn' });
    var status = el('span', { 'class': 'muted small', 'aria-live': 'polite' });
    function refresh() {
      var d = !!progress.done[PAGE];
      btn.textContent = d ? '✓ Completed (click to undo)' : 'Mark this module complete';
      btn.setAttribute('aria-pressed', d ? 'true' : 'false');
      var q = progress.quiz[PAGE];
      var exs = document.querySelectorAll('.exercise[data-ex]');
      var exDone = Array.prototype.filter.call(exs, function (e) { return progress.ex[e.getAttribute('data-ex')]; }).length;
      status.textContent = (q ? 'Best quiz score: ' + q.best + ' / ' + q.total + '.' : 'Take the quiz above to check your understanding.') +
        (exs.length ? ' Practice: ' + exDone + ' of ' + exs.length + ' done.' : '');
    }
    btn.addEventListener('click', function () {
      if (progress.done[PAGE]) delete progress.done[PAGE]; else progress.done[PAGE] = true;
      save(progress);
      refresh();
      buildSidebar();
      bindThemeButtons();
    });
    refresh();
    document.addEventListener('practicechange', refresh);
    row.appendChild(btn);
    row.appendChild(status);
    end.appendChild(row);
    var pager = el('nav', { 'class': 'pager', 'aria-label': 'Previous and next module' });
    if (idx > 0) pager.appendChild(el('a', { href: MODULES[idx - 1].file, 'class': 'prev' }, '<small>Previous</small>' + (idx) + '. ' + MODULES[idx - 1].title));
    else pager.appendChild(el('a', { href: ROOT + 'index.html', 'class': 'prev' }, '<small>Back to</small>Course home'));
    if (idx < MODULES.length - 1) pager.appendChild(el('a', { href: MODULES[idx + 1].file, 'class': 'next' }, '<small>Next</small>' + (idx + 2) + '. ' + MODULES[idx + 1].title));
    else pager.appendChild(el('a', { href: ROOT + 'cheatsheet.html', 'class': 'next' }, '<small>Next</small>API cheat sheet'));
    end.appendChild(pager);
    content.appendChild(end);
  }

  /* ---------- home page module grid ---------- */
  function buildHomeGrid() {
    var grid = document.getElementById('module-grid');
    if (!grid) return;
    var started = Object.keys(progress.done).length > 0;
    var next = MODULES.filter(function (m) { return !progress.done[m.id]; })[0];
    var h = '';
    MODULES.forEach(function (m, i) {
      var done = !!progress.done[m.id], isNext = started && next === m;
      h += '<li class="' + (done ? 'done' : '') + (isNext ? ' next' : '') + '"><a href="modules/' + m.file + '">' +
           '<span class="cm-num" aria-hidden="true">' + (done ? '✓' : (i + 1)) + '</span>' +
           '<span class="cm-body"><span class="cm-title">' + m.title + '</span><span class="cm-desc">' + m.desc + '</span></span>' +
           '<span class="cm-meta">' + (done ? 'Done' : isNext ? 'Up next' : (MINS[m.id] ? MINS[m.id] + ' min' : '')) + '</span>' +
           '<span class="sr-only"> (module ' + (i + 1) + (done ? ', complete' : '') + ')</span></a></li>';
    });
    grid.innerHTML = h;
    var cont = document.getElementById('continue-link');
    if (cont && next && started) {
      cont.href = 'modules/' + next.file;
      cont.textContent = 'Continue with module ' + (MODULES.indexOf(next) + 1);
    }
  }

  /* ---------- home hero: one kernel launch, dispatched a work-group at a time ---------- */
  function buildHeroGrid() {
    var fig = document.getElementById('hero-grid');
    if (!fig) return;
    var NS = 'http://www.w3.org/2000/svg', C = 16, R = 8, G = 4, S = 16, g1 = 3, g2 = 10, CUS = 4;
    function pos(i) { return i * (S + g1) + Math.floor(i / G) * (g2 - g1); }
    var W = pos(C - 1) + S, H = pos(R - 1) + S;
    var svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', 'A grid of 128 work-items in 8 work-groups of 16; groups light up four at a time as compute units run them.');
    var groups = [];
    for (var gy = 0; gy < R / G; gy++) for (var gx = 0; gx < C / G; gx++) groups.push([]);
    for (var y = 0; y < R; y++) for (var x = 0; x < C; x++) {
      var r = document.createElementNS(NS, 'rect');
      r.setAttribute('x', pos(x)); r.setAttribute('y', pos(y));
      r.setAttribute('width', S); r.setAttribute('height', S); r.setAttribute('rx', 2.5);
      r.setAttribute('class', 'wi');
      var t = document.createElementNS(NS, 'title');
      t.textContent = 'work-item (' + x + ', ' + y + '), group (' + Math.floor(x / G) + ', ' + Math.floor(y / G) + ')';
      r.appendChild(t);
      svg.appendChild(r);
      groups[Math.floor(y / G) * (C / G) + Math.floor(x / G)].push(r);
    }
    fig.insertBefore(svg, fig.firstChild);
    var timers = [];
    function setAll(cls) { groups.forEach(function (g) { g.forEach(function (r) { r.setAttribute('class', 'wi ' + cls); }); }); }
    function run() {
      timers.forEach(clearTimeout); timers = [];
      var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (reduce) { setAll('done'); return; }
      setAll('');
      var wave = 0;
      for (var start = 0; start < groups.length; start += CUS, wave++) {
        (function (w, first) {
          for (var k = first; k < Math.min(first + CUS, groups.length); k++) {
            (function (g, k) {
              timers.push(setTimeout(function () { g.forEach(function (r) { r.setAttribute('class', 'wi run'); }); }, 350 + w * 1100 + (k - first) * 90));
              timers.push(setTimeout(function () { g.forEach(function (r, j) { r.setAttribute('class', 'wi done'); }); }, 350 + w * 1100 + 750 + (k - first) * 90));
            })(groups[k], k);
          }
        })(wave, start);
      }
    }
    var btn = document.getElementById('hero-replay');
    if (btn) btn.addEventListener('click', run);
    run();
  }

  /* ---------- glossary tooltips ---------- */
  var tip = null;
  function showTip(target) {
    var key = target.getAttribute('data-term');
    var g = (window.GLOSSARY || {})[key];
    if (!g) return;
    if (!tip) { tip = el('div', { 'class': 'tooltip', role: 'tooltip', id: 'term-tooltip' }); document.body.appendChild(tip); }
    tip.innerHTML = '<strong>' + g.term + '</strong>' + g.def;
    tip.style.display = 'block';
    var r = target.getBoundingClientRect();
    var tw = tip.offsetWidth, th = tip.offsetHeight;
    var left = Math.min(Math.max(8, r.left + window.scrollX + r.width / 2 - tw / 2), window.scrollX + document.documentElement.clientWidth - tw - 8);
    var top = r.top + window.scrollY - th - 8;
    if (top < window.scrollY + 4) top = r.bottom + window.scrollY + 8;
    tip.style.left = left + 'px';
    tip.style.top = top + 'px';
    target.setAttribute('aria-describedby', 'term-tooltip');
  }
  function hideTip(target) {
    if (tip) tip.style.display = 'none';
    if (target) target.removeAttribute('aria-describedby');
  }
  function bindTerm(span) {
    span.setAttribute('tabindex', '0');
    span.addEventListener('mouseenter', function () { showTip(span); });
    span.addEventListener('mouseleave', function () { hideTip(span); });
    span.addEventListener('focus', function () { showTip(span); });
    span.addEventListener('blur', function () { hideTip(span); });
    span.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') hideTip(span);
      if (e.key === 'Enter') window.location.href = ROOT + 'glossary.html#' + span.getAttribute('data-term');
    });
    span.addEventListener('click', function () { showTip(span); });
  }

  /* Wrap the first plain-text mention of each glossary term on the page
   * (outside code, headings, links, animations and quizzes) in a .term span. */
  function autoTerms() {
    var G = window.GLOSSARY;
    var root = document.querySelector('.content');
    if (!G || !root || body.hasAttribute('data-no-autoterms')) return;
    var seen = {};
    var manual = root.querySelectorAll('.term[data-term]');
    for (var i = 0; i < manual.length; i++) seen[manual[i].getAttribute('data-term')] = true;
    var keys = Object.keys(G).filter(function (k) { return !seen[k]; });
    var pats = keys.map(function (k) {
      var words = [G[k].term].concat(G[k].aliases || []).map(function (w) { return w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); });
      return { key: k, re: new RegExp('(^|[^\\w-])(' + words.join('|') + ')(?![\\w-])', 'i') };
    });
    var SKIP = /^(PRE|CODE|H1|H2|H3|H4|A|BUTTON|LABEL|SCRIPT|STYLE|SVG|TEXT|KBD|SUMMARY|TH)$/;
    var walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode: function (n) {
        for (var p = n.parentNode; p && p !== root; p = p.parentNode) {
          if (SKIP.test(p.nodeName.toUpperCase()) || (p.classList && (p.classList.contains('term') || p.classList.contains('anim') ||
              p.classList.contains('quiz') || p.classList.contains('code') || p.classList.contains('goals') || p.classList.contains('callout-title') || p.classList.contains('no-terms')))) return NodeFilter.FILTER_REJECT;
        }
        return n.nodeValue.trim().length > 2 ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP;
      }
    });
    var nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    nodes.forEach(function (node) {
      var guard = 0;
      while (node && guard++ < 20) {
        var best = null;
        for (var j = 0; j < pats.length; j++) {
          if (seen[pats[j].key]) continue;
          var m = pats[j].re.exec(node.nodeValue);
          if (m && (!best || m.index + m[1].length < best.idx)) best = { idx: m.index + m[1].length, len: m[2].length, key: pats[j].key };
        }
        if (!best) break;
        seen[best.key] = true;
        var after = node.splitText(best.idx);
        var rest = after.splitText(best.len);
        var span = el('span', { 'class': 'term', 'data-term': best.key });
        span.textContent = after.nodeValue;
        after.parentNode.replaceChild(span, after);
        node = rest;
      }
    });
  }

  function initTerms() {
    autoTerms();
    var terms = document.querySelectorAll('.term[data-term]');
    for (var i = 0; i < terms.length; i++) bindTerm(terms[i]);
  }

  /* ---------- quizzes ----------
   * <div class="quiz" data-quiz="m05">
   *   <div class="q" data-answer="2"><p class="q-text">..</p>
   *     <ul><li>choice A</li><li>choice B</li><li>choice C</li></ul>
   *     <div class="why">explanation</div></div> ... </div> */
  function initQuizzes() {
    var quizzes = document.querySelectorAll('.quiz');
    Array.prototype.forEach.call(quizzes, function (quiz, qi) {
      var id = quiz.getAttribute('data-quiz') || PAGE || ('quiz' + qi);
      var qs = quiz.querySelectorAll('.q');
      Array.prototype.forEach.call(qs, function (q, n) {
        var answer = parseInt(q.getAttribute('data-answer'), 10);
        var list = q.querySelector('ul, ol');
        var items = list.querySelectorAll('li');
        var group = el('div', { 'class': 'choices', role: 'radiogroup', 'aria-label': 'Question ' + (n + 1) });
        Array.prototype.forEach.call(items, function (li, c) {
          var lab = el('label', { 'class': 'choice' });
          var inp = el('input', { type: 'radio', name: id + '-q' + n, value: String(c) });
          lab.appendChild(inp);
          var span = el('span', null, li.innerHTML);
          lab.appendChild(span);
          group.appendChild(lab);
          inp.addEventListener('change', function () {
            q.classList.add('answered');
            var labs = group.querySelectorAll('.choice');
            for (var k = 0; k < labs.length; k++) labs[k].classList.remove('correct', 'wrong');
            lab.classList.add(c === answer ? 'correct' : 'wrong');
            labs[answer].classList.add('correct');
            var why = q.querySelector('.why');
            if (why) {
              var verdict = why.querySelector('.verdict');
              if (!verdict) { verdict = el('strong', { 'class': 'verdict' }); why.insertBefore(verdict, why.firstChild); }
              verdict.textContent = (c === answer ? '✓ Correct. ' : '✗ Not quite. ');
            }
            q.setAttribute('data-picked', String(c));
            if (/^m\d\d$/.test(id)) recordAnswer(id + '-' + n, c === answer);
            updateScore();
          });
        });
        list.parentNode.replaceChild(group, list);
        var why = q.querySelector('.why');
        if (why) why.setAttribute('aria-live', 'polite');
      });
      var actions = el('div', { 'class': 'quiz-actions' });
      var score = el('div', { 'class': 'score', 'aria-live': 'polite' });
      var reset = el('button', { 'class': 'btn small', type: 'button' }, 'Try again');
      reset.addEventListener('click', function () {
        Array.prototype.forEach.call(qs, function (q) {
          q.classList.remove('answered');
          q.removeAttribute('data-picked');
          var ins = q.querySelectorAll('input');
          for (var k = 0; k < ins.length; k++) ins[k].checked = false;
          var labs = q.querySelectorAll('.choice');
          for (k = 0; k < labs.length; k++) labs[k].classList.remove('correct', 'wrong');
        });
        updateScore();
      });
      actions.appendChild(score);
      actions.appendChild(reset);
      quiz.appendChild(actions);
      function updateScore() {
        var answered = 0, right = 0;
        Array.prototype.forEach.call(qs, function (q) {
          var p = q.getAttribute('data-picked');
          if (p != null) { answered++; if (parseInt(p, 10) === parseInt(q.getAttribute('data-answer'), 10)) right++; }
        });
        score.textContent = answered ? ('Score: ' + right + ' / ' + qs.length + (answered < qs.length ? ' (' + (qs.length - answered) + ' left)' : '')) : (qs.length + ' questions. Pick an answer to see the explanation.');
        if (answered === qs.length) showQuizNext(quiz, right, qs.length);
        if (answered === qs.length) {
          var prev = progress.quiz[id];
          if (!prev || right > prev.best) { progress.quiz[id] = { best: right, total: qs.length }; save(progress); }
          var st = document.querySelector('.complete-row .muted');
          if (st) st.textContent = 'Best quiz score: ' + progress.quiz[id].best + ' / ' + qs.length;
        }
      }
      updateScore();
    });
  }

  /* ---------- tabs ----------
   * <div class="tabs"><div class="tab-panel" data-tab="Linux">..</div>...</div> */
  var tabCount = 0;
  function initTabs() {
    var sets = document.querySelectorAll('.tabs');
    Array.prototype.forEach.call(sets, function (set) {
      var panels = set.querySelectorAll(':scope > .tab-panel');
      var list = el('div', { 'class': 'tab-list', role: 'tablist' });
      var buttons = [];
      Array.prototype.forEach.call(panels, function (p, i) {
        var id = 'tab' + (++tabCount);
        p.id = id + '-panel';
        p.setAttribute('role', 'tabpanel');
        p.setAttribute('aria-labelledby', id);
        var b = el('button', { type: 'button', role: 'tab', id: id, 'aria-controls': p.id }, p.getAttribute('data-tab'));
        b.addEventListener('click', function () { select(i, false); });
        b.addEventListener('keydown', function (e) {
          if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
            e.preventDefault();
            select((i + (e.key === 'ArrowRight' ? 1 : -1) + panels.length) % panels.length, true);
          }
        });
        buttons.push(b);
        list.appendChild(b);
      });
      function select(i, focus) {
        buttons.forEach(function (b, j) {
          b.setAttribute('aria-selected', i === j ? 'true' : 'false');
          b.setAttribute('tabindex', i === j ? '0' : '-1');
          panels[j].hidden = i !== j;
        });
        if (focus) buttons[i].focus();
      }
      set.insertBefore(list, set.firstChild);
      var start = 0;
      var want = set.getAttribute('data-default-os');
      if (want === 'auto') {
        var ua = navigator.userAgent;
        var os = /Windows/.test(ua) ? 'Windows' : /Mac OS X/.test(ua) ? 'macOS' : 'Linux';
        Array.prototype.forEach.call(panels, function (p, i) { if (p.getAttribute('data-tab').indexOf(os) === 0) start = i; });
      }
      select(start, false);
    });
  }

  /* ---------- glossary page filter ---------- */
  function initGlossaryPage() {
    var list = document.getElementById('glossary-list');
    if (list && window.GLOSSARY) {
      var keys = Object.keys(window.GLOSSARY).sort(function (a, b) {
        return window.GLOSSARY[a].term.toLowerCase().localeCompare(window.GLOSSARY[b].term.toLowerCase());
      });
      list.innerHTML = keys.map(function (k) {
        var g = window.GLOSSARY[k];
        var norm = function (x) { return x.toLowerCase().replace(/[\u2018\u2019]/g, "'"); };
        var seen = {}; seen[norm(g.term)] = 1;
        var aka = (g.aliases || []).filter(function (a) { var n = norm(a); if (seen[n]) return false; seen[n] = 1; return true; });
        return '<dt id="' + k + '">' + g.term + '</dt><dd>' + g.def +
          (aka.length ? ' <span class="muted small">Also: ' + aka.join(', ') + '.</span>' : '') + '</dd>';
      }).join('');
      if (window.location.hash) { var t = document.getElementById(window.location.hash.slice(1)); if (t) t.scrollIntoView(); }
    }
    var input = document.getElementById('glossary-search');
    if (!input) return;
    input.addEventListener('input', function () {
      var q = input.value.trim().toLowerCase();
      var dts = document.querySelectorAll('.glossary dt');
      Array.prototype.forEach.call(dts, function (dt) {
        var dd = dt.nextElementSibling;
        var hit = !q || dt.textContent.toLowerCase().indexOf(q) >= 0 || dd.textContent.toLowerCase().indexOf(q) >= 0;
        dt.hidden = !hit;
        dd.hidden = !hit;
      });
    });
  }

  /* ---------- reading time under the module kicker ---------- */
  function addReadTime() {
    var mins = body.getAttribute('data-mins');
    var kicker = document.querySelector('.content > .kicker');
    if (!mins || !kicker || /^m\d\d$/.test(PAGE) === false) return;
    var idx = MODULES.map(function (m) { return m.id; }).indexOf(PAGE);
    if (idx >= 0 && /^Module \d+$/.test(kicker.textContent.trim())) kicker.textContent = 'Module ' + (idx + 1) + ' of ' + MODULES.length;
    kicker.appendChild(el('span', { 'class': 'read-time' }, mins + ' min read'));
  }

  /* ---------- heading links and the "On this page" contents ---------- */
  function contentHeadings() {
    var content = document.querySelector('.content');
    if (!content) return [];
    return Array.prototype.filter.call(content.querySelectorAll('h2[id], h3[id]'), function (h) {
      return !h.closest('.goals') && !h.closest('.anim') && !h.closest('.module-end');
    });
  }
  function addAnchors(heads) {
    heads.forEach(function (h) {
      if (h.querySelector('.anchor')) return;
      var a = el('a', { 'class': 'anchor', href: '#' + h.id, 'aria-label': 'Link to this section: ' + h.textContent.trim() }, '#');
      h.appendChild(a);
    });
  }
  function headingText(h) {
    var c = h.cloneNode(true);
    var a = c.querySelector('.anchor'); if (a) a.parentNode.removeChild(a);
    return c.textContent.trim();
  }
  function buildToc(heads) {
    if (heads.length < 3 || PAGE === 'glossary' || PAGE === 'home') return;
    var main = document.querySelector('.main');
    var content = document.querySelector('.content');
    function list() {
      var ol = el('ol', { 'class': 'toc-list' });
      heads.forEach(function (h) {
        var li = el('li', { 'class': h.tagName === 'H3' ? 'sub' : '' });
        var a = el('a', { href: '#' + h.id, 'data-for': h.id });
        a.textContent = headingText(h);
        li.appendChild(a); ol.appendChild(li);
      });
      return ol;
    }
    // wide screens: a sticky rail beside the content
    var rail = el('nav', { 'class': 'toc-rail', 'aria-label': 'On this page' });
    rail.appendChild(el('div', { 'class': 'toc-title' }, 'On this page'));
    rail.appendChild(list());
    main.appendChild(rail);
    main.classList.add('has-toc');
    if (content.classList.contains('wide')) main.classList.add('toc-wide');
    // narrower screens: a collapsible list near the top of the page
    var det = el('details', { 'class': 'toc-inline' });
    det.appendChild(el('summary', null, 'On this page'));
    det.appendChild(list());
    var after = content.querySelector('.goals') || content.querySelector('.lede') || content.querySelector('h1');
    if (after && after.parentNode === content) content.insertBefore(det, after.nextSibling);
    else content.insertBefore(det, content.firstChild);
    // highlight the section being read
    var links = rail.querySelectorAll('a');
    var ticking = false;
    function spy() {
      ticking = false;
      var cur = heads[0].id;
      for (var i = 0; i < heads.length; i++) {
        if (heads[i].getBoundingClientRect().top < 140) cur = heads[i].id; else break;
      }
      if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4) cur = heads[heads.length - 1].id;
      Array.prototype.forEach.call(links, function (a) {
        var on = a.getAttribute('data-for') === cur;
        a.classList.toggle('active', on);
        if (on) a.setAttribute('aria-current', 'location'); else a.removeAttribute('aria-current');
      });
    }
    window.addEventListener('scroll', function () { if (!ticking) { ticking = true; window.requestAnimationFrame(spy); } }, { passive: true });
    spy();
  }

  /* ---------- course search (index loaded on first use) ---------- */
  var searchUI = null, searchData = null;
  function loadIndex(cb) {
    if (searchData) return cb();
    if (window.SEARCH_INDEX) { prepIndex(); return cb(); }
    var sc = document.createElement('script');
    sc.src = ROOT + 'js/search-data.js';
    sc.onload = function () { prepIndex(); cb(); };
    sc.onerror = function () { searchData = []; cb(); };
    document.head.appendChild(sc);
  }
  function prepIndex() {
    searchData = (window.SEARCH_INDEX || []).map(function (e) {
      return { url: ROOT + e.u + (e.a ? '#' + e.a : ''), page: e.t, head: e.h, text: e.x, kind: 'page',
               lt: e.t.toLowerCase(), lh: e.h.toLowerCase(), lx: e.x.toLowerCase() };
    });
    var G = window.GLOSSARY || {};
    Object.keys(G).forEach(function (k) {
      var g = G[k], d = g.def.replace(/<[^>]+>/g, '');
      searchData.push({ url: ROOT + 'glossary.html#' + k, page: 'Glossary', head: g.term, text: d, kind: 'term',
                        lt: 'glossary', lh: [g.term].concat(g.aliases || []).join(' | ').toLowerCase(), lx: d.toLowerCase() });
    });
  }
  function esc(t) { return t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
  function mark(t, words) {
    var out = esc(t);
    words.forEach(function (w) {
      if (w.length < 2) return;
      out = out.replace(new RegExp('(' + esc(w).replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ')', 'ig'), '<mark>$1</mark>');
    });
    return out;
  }
  function snippet(e, words) {
    var i = -1;
    for (var k = 0; k < words.length && i < 0; k++) i = e.lx.indexOf(words[k]);
    if (i < 0) return e.text.slice(0, 140) + (e.text.length > 140 ? '…' : '');
    var s = Math.max(0, i - 50);
    while (s > 0 && e.text[s - 1] !== ' ') s--;
    return (s > 0 ? '…' : '') + e.text.slice(s, s + 160) + (s + 160 < e.text.length ? '…' : '');
  }
  function runSearch(q) {
    var phrase = q.toLowerCase().trim().replace(/\s+/g, ' ');
    var words = phrase.split(' ').filter(Boolean);
    if (!words.length) return [];
    var res = [];
    searchData.forEach(function (e) {
      var score = 0;
      for (var i = 0; i < words.length; i++) {
        var w = words[i], s = 0;
        var whole = new RegExp('(^|[^a-z0-9_])' + w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '($|[^a-z0-9_])');
        if (e.lh.indexOf(w) >= 0) s += whole.test(e.lh) ? 30 : 15;
        if (e.lt.indexOf(w) >= 0) s += 6;
        var n = 0, pos = e.lx.indexOf(w);
        while (pos >= 0 && n < 10) { n++; pos = e.lx.indexOf(w, pos + w.length); }
        s += n * (w.length > 8 ? 4 : 2);   // long words (API names) are specific
        if (!s) return;                   // every word must match somewhere
        score += s;
      }
      var head = e.head.toLowerCase();
      if (head === phrase || (e.kind === 'term' && e.lh.split(' | ').indexOf(phrase) >= 0)) score += 60;
      else if (words.length > 1 && e.lh.indexOf(phrase) >= 0) score += 25;
      else if (words.length > 1 && e.lx.indexOf(phrase) >= 0) score += 12;
      if (e.kind === 'term') score += 3;
      if (!e.head) score += 3;            // a whole page
      res.push({ e: e, score: score });
    });
    res.sort(function (a, b) { return b.score - a.score; });
    return res.slice(0, 30).map(function (r) { return r.e; });
  }
  function buildSearchUI() {
    var wrap = el('div', { 'class': 'search-modal', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Search the course', hidden: '' });
    wrap.innerHTML = '<div class="search-panel">' +
      '<div class="search-field"><span aria-hidden="true">⌕</span>' +
      '<input type="search" id="search-input" placeholder="Search modules, API calls, glossary…" autocomplete="off" spellcheck="false" ' +
      'role="combobox" aria-expanded="true" aria-controls="search-results" aria-autocomplete="list">' +
      '<button class="btn small" type="button" data-search-close>Esc</button></div>' +
      '<ul class="search-results" id="search-results" role="listbox" aria-label="Results"></ul>' +
      '<p class="search-foot muted small"><kbd>↑</kbd> <kbd>↓</kbd> to choose, <kbd>Enter</kbd> to open, <kbd>Esc</kbd> to close</p></div>';
    document.body.appendChild(wrap);
    var input = wrap.querySelector('input'), ul = wrap.querySelector('ul');
    var items = [], sel = 0, lastFocus = null;
    function render() {
      var q = input.value.trim();
      var words = q.toLowerCase().split(/\s+/).filter(Boolean);
      items = runSearch(q);
      sel = 0;
      if (!q) { ul.innerHTML = '<li class="search-empty">Try <b>barrier</b>, <b>clBuildProgram</b>, <b>local memory</b> or <b>sub-group</b>.</li>'; return; }
      if (!items.length) { ul.innerHTML = '<li class="search-empty">No matches for “' + esc(q) + '”.</li>'; return; }
      ul.innerHTML = items.map(function (e, i) {
        return '<li role="option" id="sr-' + i + '" aria-selected="' + (i === 0) + '"><a href="' + e.url + '" tabindex="-1">' +
          '<span class="sr-where">' + (e.kind === 'term' ? 'Glossary' : esc(e.page)) + '</span>' +
          '<span class="sr-head">' + mark(e.head || e.page, words) + '</span>' +
          '<span class="sr-text">' + mark(snippet(e, words), words) + '</span></a></li>';
      }).join('');
      input.setAttribute('aria-activedescendant', 'sr-0');
    }
    function move(d) {
      if (!items.length) return;
      var lis = ul.querySelectorAll('[role="option"]');
      lis[sel].setAttribute('aria-selected', 'false');
      sel = (sel + d + items.length) % items.length;
      lis[sel].setAttribute('aria-selected', 'true');
      lis[sel].scrollIntoView({ block: 'nearest' });
      input.setAttribute('aria-activedescendant', 'sr-' + sel);
    }
    function close() {
      input.blur();                       // hidden inputs keep focus until the next layout
      wrap.hidden = true;
      body.classList.remove('search-open');
      if (lastFocus && lastFocus.focus) lastFocus.focus();
    }
    function go(url) {
      close();
      var here = window.location.href.split('#')[0];
      var a = document.createElement('a'); a.href = url;
      window.location.href = a.href;
      if (a.href.split('#')[0] === here) {      // same page: jump without a reload
        var t = document.getElementById(a.hash.slice(1));
        if (t) t.scrollIntoView();
      }
    }
    input.addEventListener('input', render);
    input.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowDown') { e.preventDefault(); move(1); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); move(-1); }
      else if (e.key === 'Enter' && items[sel]) { e.preventDefault(); go(items[sel].url); }
      else if (e.key === 'Escape') { e.preventDefault(); close(); }
      else if (e.key === 'Tab') { e.preventDefault(); wrap.querySelector('[data-search-close]').focus(); }
    });
    wrap.querySelector('[data-search-close]').addEventListener('keydown', function (e) {
      if (e.key === 'Tab') { e.preventDefault(); input.focus(); }
      if (e.key === 'Escape') close();
    });
    ul.addEventListener('click', function (e) {
      var a = e.target.closest('a'); if (!a) return;
      e.preventDefault(); go(a.getAttribute('href'));
    });
    wrap.addEventListener('mousedown', function (e) { if (e.target === wrap) close(); });
    wrap.querySelector('[data-search-close]').addEventListener('click', close);
    searchUI = {
      open: function () {
        lastFocus = document.activeElement;
        wrap.hidden = false;
        body.classList.add('search-open');
        if (body.classList.contains('nav-open')) { body.classList.remove('nav-open'); var mb = document.getElementById('menu-btn'); if (mb) mb.setAttribute('aria-expanded', 'false'); }
        input.focus(); input.select();
        loadIndex(render);
      }
    };
  }
  function openSearch() { if (!searchUI) buildSearchUI(); searchUI.open(); }
  function initSearch() {
    document.addEventListener('click', function (e) {
      var b = e.target.closest && e.target.closest('[data-search-open]');
      if (b) { e.preventDefault(); openSearch(); }
    });
    document.addEventListener('keydown', function (e) {
      var t = e.target, typing = t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));
      if (((e.key === 'k' || e.key === 'K') && (e.ctrlKey || e.metaKey)) || (e.key === '/' && !typing && !e.ctrlKey && !e.metaKey && !e.altKey)) {
        if (searchUI && !document.querySelector('.search-modal').hidden) return;
        e.preventDefault(); openSearch();
      }
    });
  }

  /* ---------- practice exercises: tick off what you've done ---------- */
  function initPractice() {
    var exs = document.querySelectorAll('.exercise[data-ex]');
    if (!exs.length) return;
    var count = el('p', { 'class': 'practice-count', 'aria-live': 'polite' });
    var intro = document.querySelector('.practice-intro');
    if (intro) intro.parentNode.insertBefore(count, intro.nextSibling);
    function update() {
      var d = 0;
      Array.prototype.forEach.call(exs, function (e) {
        var on = !!progress.ex[e.getAttribute('data-ex')];
        e.classList.toggle('done', on);
        if (on) d++;
      });
      count.textContent = d + ' of ' + exs.length + ' done';
      document.dispatchEvent(new CustomEvent('practicechange'));
    }
    Array.prototype.forEach.call(exs, function (e) {
      var key = e.getAttribute('data-ex');
      var lab = el('label', { 'class': 'ex-done' });
      var box = el('input', { type: 'checkbox' });
      box.checked = !!progress.ex[key];
      lab.appendChild(box);
      lab.appendChild(document.createTextNode(' I’ve done this one'));
      box.addEventListener('change', function () {
        if (box.checked) progress.ex[key] = true; else delete progress.ex[key];
        save(progress);
        update();
      });
      e.appendChild(lab);
    });
    update();
  }

  /* ---------- review page: interleaved retrieval practice ---------- */
  function shuffle(a) {
    for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; }
    return a;
  }
  function initReview() {
    var app = document.getElementById('review-app');
    var BANK = window.QUIZ_BANK || [];
    if (!app || !BANK.length) return;
    var SET = 6;
    var mods = {};
    MODULES.forEach(function (m, i) { mods[m.id] = { num: i + 1, m: m }; });
    var anyVisited = MODULES.some(function (m) { return progress.visited[m.id] && m.id !== PAGE; });
    var scope = anyVisited ? 'visited' : 'all';

    function key(q) { return q.m + '-' + q.n; }
    function pickSet() {
      var pool = BANK.filter(function (q) { return scope === 'all' || progress.visited[q.m] || progress.done[q.m]; });
      if (!pool.length) pool = BANK.slice();
      var missed = [], fresh = [], known = [];
      shuffle(pool.slice()).forEach(function (q) {
        var r = progress.qs[key(q)];
        if (r && r.ok === false) missed.push(q); else if (!r) fresh.push(q); else known.push(q);
      });
      known.sort(function (a, b) { return progress.qs[key(a)].t - progress.qs[key(b)].t; });  // longest ago first
      // interleave: avoid two questions from the same module in a row where possible
      var chosen = missed.concat(fresh, known).slice(0, SET), out = [];
      while (chosen.length) {
        var k = 0;
        while (k < chosen.length && out.length && chosen[k].m === out[out.length - 1].m) k++;
        out.push(chosen.splice(k < chosen.length ? k : 0, 1)[0]);
      }
      return { set: out, pool: pool.length, missed: missed.length };
    }

    function render() {
      var pick = pickSet();
      var visitedN = MODULES.filter(function (m) { return progress.visited[m.id] || progress.done[m.id]; }).length;
      var h = '<div class="review-bar"><fieldset class="review-scope"><legend>Questions from</legend>' +
        '<label><input type="radio" name="scope" value="visited"' + (scope === 'visited' ? ' checked' : '') + (visitedN ? '' : ' disabled') + '> Modules you’ve opened (' + visitedN + ')</label>' +
        '<label><input type="radio" name="scope" value="all"' + (scope === 'all' ? ' checked' : '') + '> All 14 modules</label></fieldset>' +
        '<p class="review-stats">' + pick.pool + ' questions in the pool, ' +
        (pick.missed ? '<b>' + pick.missed + ' you missed last time</b>' : 'none waiting from a wrong answer') + '.</p></div>';
      h += '<div class="quiz review-set"><h2 class="sr-only">This set</h2>';
      pick.set.forEach(function (q, i) {
        var order = shuffle(q.c.map(function (_, j) { return j; }));
        var info = mods[q.m];
        h += '<div class="q" data-k="' + key(q) + '" data-answer="' + order.indexOf(q.a) + '">' +
          '<p class="q-from"><a href="' + q.u + '#quiz">Module ' + info.num + ': ' + info.m.title + '</a></p>' +
          '<p class="q-text">' + (i + 1) + '. ' + q.q + '</p><div class="choices" role="radiogroup" aria-label="Question ' + (i + 1) + '">' +
          order.map(function (j, c) {
            return '<label class="choice"><input type="radio" name="rv' + i + '" value="' + c + '"><span>' + q.c[j] + '</span></label>';
          }).join('') + '</div><div class="why" aria-live="polite">' + q.w + '</div></div>';
      });
      h += '<div class="quiz-actions"><div class="score" aria-live="polite"></div>' +
        '<button class="btn primary" type="button" id="review-next">New set</button></div></div>';
      app.innerHTML = h;

      var qs = app.querySelectorAll('.q'), score = app.querySelector('.score');
      function updateScore() {
        var a = 0, r = 0, wrongMods = {};
        Array.prototype.forEach.call(qs, function (q) {
          var p = q.getAttribute('data-picked');
          if (p == null) return;
          a++;
          if (p === q.getAttribute('data-answer')) r++; else wrongMods[q.getAttribute('data-k').split('-')[0]] = 1;
        });
        if (a < qs.length) { score.textContent = a ? r + ' of ' + a + ' right so far' : 'Pick an answer to see the explanation.'; return; }
        var w = Object.keys(wrongMods);
        score.innerHTML = r + ' of ' + qs.length + ' right.' + (w.length ? ' Worth a second look: ' + w.map(function (id) {
          return '<a href="modules/' + mods[id].m.file + '#key-ideas">module ' + mods[id].num + '</a>';
        }).join(', ') + '.' : ' Well remembered.');
        buildSidebar(); bindThemeButtons();
        drawTable();
      }
      Array.prototype.forEach.call(qs, function (q) {
        var ans = q.getAttribute('data-answer'), labs = q.querySelectorAll('.choice');
        Array.prototype.forEach.call(q.querySelectorAll('input'), function (inp, c) {
          inp.addEventListener('change', function () {
            if (q.hasAttribute('data-picked')) { inp.checked = false; q.querySelectorAll('input')[+q.getAttribute('data-picked')].checked = true; return; }
            var ok = String(c) === ans;
            q.setAttribute('data-picked', String(c));
            q.classList.add('answered');
            labs[c].classList.add(ok ? 'correct' : 'wrong');
            labs[+ans].classList.add('correct');
            var why = q.querySelector('.why');
            why.insertBefore(el('strong', { 'class': 'verdict' }, ok ? '✓ Correct. ' : '✗ Not quite. '), why.firstChild);
            recordAnswer(q.getAttribute('data-k'), ok);
            updateScore();
          });
        });
      });
      updateScore();
      app.querySelector('#review-next').addEventListener('click', function () { render(); app.scrollIntoView(); var f = app.querySelector('input[type=radio]:not([disabled])'); if (f) f.focus(); });
      Array.prototype.forEach.call(app.querySelectorAll('input[name=scope]'), function (r) {
        r.addEventListener('change', function () { scope = r.value; render(); });
      });
    }

    function drawTable() {
      var t = document.getElementById('review-table');
      if (!t) return;
      var h = '<tr><th>Module</th><th>Best quiz score</th><th>Missed, to review</th></tr>';
      MODULES.forEach(function (m, i) {
        var qz = progress.quiz[m.id];
        var miss = BANK.filter(function (q) { return q.m === m.id && progress.qs[key(q)] && progress.qs[key(q)].ok === false; }).length;
        h += '<tr><td><a href="modules/' + m.file + '">' + (i + 1) + '. ' + m.title + '</a></td><td>' +
          (qz ? qz.best + ' / ' + qz.total : '<span class="muted">not taken</span>') + '</td><td>' + (miss || '<span class="muted">0</span>') + '</td></tr>';
      });
      t.innerHTML = h;
    }
    render();
    drawTable();
  }

  /* ---------- after the quiz: one clear next step ---------- */
  function showQuizNext(quiz, right, total) {
    var idx = MODULES.map(function (m) { return m.id; }).indexOf(PAGE);
    if (idx < 0 || quiz.querySelector('.quiz-next')) return;
    var next = MODULES[idx + 1];
    var box = el('div', { 'class': 'quiz-next' });
    var msg = right === total ? 'All ' + total + ' right.' : right + ' of ' + total + ' right. The explanations above show what to revisit, or try again later from the Review page.';
    box.appendChild(el('p', null, msg));
    var go = el('button', { 'class': 'btn primary', type: 'button' },
      (progress.done[PAGE] ? '' : 'Mark complete and ') + (next ? (progress.done[PAGE] ? 'Go to module ' : 'go to module ') + (idx + 2) : (progress.done[PAGE] ? 'Open the cheat sheet' : 'open the cheat sheet')));
    go.addEventListener('click', function () {
      progress.done[PAGE] = true;
      save(progress);
      window.location.href = next ? next.file : ROOT + 'cheatsheet.html';
    });
    box.appendChild(go);
    quiz.appendChild(box);
  }

  /* ---------- reading position, progress bar, back to top ---------- */
  function initReading(heads) {
    var isModule = /^m\d\d$/.test(PAGE);
    var bar = null;
    if (isModule) {
      bar = el('div', { 'class': 'read-progress', 'aria-hidden': 'true' });
      bar.appendChild(el('span'));
      body.appendChild(bar);
    }
    var topBtn = el('button', { 'class': 'btn to-top', type: 'button', 'aria-label': 'Back to the top of the page', hidden: '' }, '↑ Top');
    topBtn.addEventListener('click', function () {
      window.scrollTo({ top: 0, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
      var h1 = document.querySelector('.content h1');
      if (h1) { h1.setAttribute('tabindex', '-1'); h1.focus({ preventScroll: true }); }
    });
    body.appendChild(topBtn);
    progress.pos = progress.pos || {};
    var saveTimer = null, ticking = false;
    function current() {
      var cur = null;
      for (var i = 0; i < heads.length; i++) { if (heads[i].getBoundingClientRect().top < 140) cur = heads[i]; else break; }
      return cur;
    }
    function onScroll() {
      ticking = false;
      var max = document.documentElement.scrollHeight - window.innerHeight;
      if (bar) bar.firstChild.style.transform = 'scaleX(' + (max > 0 ? Math.min(1, window.scrollY / max) : 0) + ')';
      topBtn.hidden = window.scrollY < window.innerHeight * 1.5;
      if (isModule) {
        clearTimeout(saveTimer);
        saveTimer = setTimeout(function () {
          var h = current();
          if (h && heads.indexOf(h) > 0) progress.pos[PAGE] = { id: h.id, t: Date.now() };
          else delete progress.pos[PAGE];
          save(progress);
        }, 400);
      }
    }
    window.addEventListener('scroll', function () { if (!ticking) { ticking = true; window.requestAnimationFrame(onScroll); } }, { passive: true });
    onScroll();
    // offer to jump back to where the reader stopped
    var saved = isModule && progress.pos[PAGE];
    var target = saved && document.getElementById(saved.id);
    if (target && !window.location.hash && window.scrollY < 50) {
      var t = target.cloneNode(true), a = t.querySelector('.anchor'); if (a) a.parentNode.removeChild(a);
      var note = el('div', { 'class': 'resume-note', role: 'status' });
      note.appendChild(el('span', null, 'You stopped at <b>' + t.textContent.trim().replace(/</g, '&lt;') + '</b>.'));
      var jump = el('button', { 'class': 'btn small primary', type: 'button' }, 'Jump there');
      var close = el('button', { 'class': 'btn small', type: 'button', 'aria-label': 'Dismiss' }, 'Start from the top');
      note.appendChild(jump); note.appendChild(close);
      var kicker = document.querySelector('.content > .kicker');
      var content = document.querySelector('.content');
      content.insertBefore(note, kicker || content.firstChild);
      jump.addEventListener('click', function () {
        note.parentNode.removeChild(note);
        target.scrollIntoView();
        target.setAttribute('tabindex', '-1'); target.focus({ preventScroll: true });
      });
      close.addEventListener('click', function () { note.parentNode.removeChild(note); delete progress.pos[PAGE]; save(progress); });
    }
  }

  /* ---------- keyboard shortcuts ---------- */
  var helpDlg = null;
  function showShortcuts() {
    if (!helpDlg) {
      helpDlg = el('div', { 'class': 'search-modal', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'kbd-title', hidden: '' });
      helpDlg.innerHTML = '<div class="search-panel kbd-panel"><h2 id="kbd-title">Keyboard shortcuts</h2><table>' +
        '<tr><td><kbd>/</kbd> or <kbd>Ctrl</kbd> <kbd>K</kbd></td><td>Search the course</td></tr>' +
        '<tr><td><kbd>[</kbd> and <kbd>]</kbd></td><td>Previous and next module</td></tr>' +
        '<tr><td><kbd>←</kbd> <kbd>→</kbd> <kbd>Space</kbd> <kbd>Home</kbd></td><td>Step, play and reset an animation, after clicking inside it</td></tr>' +
        '<tr><td><kbd>F</kbd> and <kbd>Esc</kbd></td><td>Open and leave full screen, after clicking inside an animation</td></tr>' +
        '<tr><td><kbd>Tab</kbd> then <kbd>Enter</kbd></td><td>Explain a code line marked with ●</td></tr>' +
        '<tr><td><kbd>?</kbd></td><td>Show this list</td></tr></table>' +
        '<p><button class="btn" type="button" data-close>Close</button></p></div>';
      body.appendChild(helpDlg);
      var closeBtn = helpDlg.querySelector('[data-close]');
      function close() { helpDlg.hidden = true; if (helpDlg._from && helpDlg._from.focus) helpDlg._from.focus(); }
      closeBtn.addEventListener('click', close);
      helpDlg.addEventListener('keydown', function (e) { if (e.key === 'Escape' || e.key === 'Tab') { e.preventDefault(); if (e.key === 'Escape') close(); } });
      helpDlg.addEventListener('mousedown', function (e) { if (e.target === helpDlg) close(); });
    }
    helpDlg._from = document.activeElement;
    helpDlg.hidden = false;
    helpDlg.querySelector('[data-close]').focus();
  }
  function initShortcuts() {
    document.addEventListener('click', function (e) {
      if (e.target.closest && e.target.closest('[data-shortcuts]')) showShortcuts();
    });
    document.addEventListener('keydown', function (e) {
      var t = e.target;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
      if (t && t.closest && t.closest('.anim, .search-modal')) return;
      if (e.key === '?') { e.preventDefault(); showShortcuts(); return; }
      var idx = MODULES.map(function (m) { return m.id; }).indexOf(PAGE);
      if (e.key === ']' || e.key === '[') {
        var dest = null;
        if (e.key === ']') dest = idx < 0 ? 'modules/' + MODULES[0].file : idx < MODULES.length - 1 ? MODULES[idx + 1].file : null;
        else dest = idx > 0 ? MODULES[idx - 1].file : idx === 0 ? ROOT + 'index.html' : null;
        if (dest) { e.preventDefault(); window.location.href = (idx < 0 && e.key === ']') ? ROOT + dest : dest; }
      }
    });
  }

  /* ---------- quick checks: one question at the end of a section ---------- */
  function initChecks() {
    Array.prototype.forEach.call(document.querySelectorAll('.check'), function (box, bi) {
      var answer = parseInt(box.getAttribute('data-answer'), 10);
      var list = box.querySelector('ul'), why = box.querySelector('.why');
      var items = Array.prototype.slice.call(list.querySelectorAll('li'));
      var order = shuffle(items.map(function (_, i) { return i; }));
      var label = el('p', { 'class': 'check-label' }, 'Quick check');
      box.insertBefore(label, box.firstChild);
      var group = el('div', { 'class': 'check-choices', role: 'group', 'aria-label': 'Answers' });
      var buttons = [];
      order.forEach(function (i) {
        var b = el('button', { type: 'button', 'class': 'check-choice' }, items[i].innerHTML);
        b.addEventListener('click', function () {
          var ok = i === answer;
          buttons.forEach(function (x) { x.classList.remove('picked', 'right', 'wrong'); x.removeAttribute('aria-pressed'); });
          b.classList.add('picked', ok ? 'right' : 'wrong');
          b.setAttribute('aria-pressed', 'true');
          buttons[order.indexOf(answer)].classList.add('right');
          var v = why.querySelector('.verdict') || why.insertBefore(el('strong', { 'class': 'verdict' }), why.firstChild);
          v.textContent = ok ? '✓ Right. ' : '✗ Not quite. ';
          box.classList.add('answered');
        });
        buttons.push(b);
        group.appendChild(b);
      });
      list.parentNode.replaceChild(group, list);
      why.setAttribute('aria-live', 'polite');
    });
  }

  /* ---------- export / import progress (review page) ---------- */
  function initProgressFile() {
    var host = document.getElementById('progress-file');
    if (!host) return;
    host.innerHTML = '<p>Progress lives in this browser only. To move it to another browser or computer, save it to a file here and load that file there.</p>' +
      '<p class="file-actions"><button class="btn" type="button" id="export-progress">Save progress to a file</button> ' +
      '<label class="btn" for="import-progress">Load progress from a file</label>' +
      '<input type="file" id="import-progress" accept=".json,application/json" class="sr-only"></p><p class="file-status" role="status"></p>';
    var status = host.querySelector('.file-status');
    document.getElementById('export-progress').addEventListener('click', function () {
      var data = { app: 'opencl-from-zero', version: 1, saved: new Date().toISOString(), progress: progress,
                   prefs: { theme: getPref('oclz-theme'), size: getPref('oclz-size') } };
      var blob = new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' });
      var a = el('a', { href: URL.createObjectURL(blob), download: 'opencl-from-zero-progress.json' });
      body.appendChild(a); a.click(); body.removeChild(a);
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
      var done = Object.keys(progress.done).length;
      status.textContent = 'Saved: ' + done + ' completed module' + (done === 1 ? '' : 's') + ', quiz results and practice ticks.';
    });
    var input = document.getElementById('import-progress');
    input.addEventListener('change', function () {
      var f = input.files && input.files[0];
      if (!f) return;
      var r = new FileReader();
      r.onload = function () {
        var d;
        try { d = JSON.parse(r.result); } catch (e) { d = null; }
        if (!d || d.app !== 'opencl-from-zero' || typeof d.progress !== 'object' || !d.progress) {
          status.textContent = 'That file isn’t a saved progress file from this course. Choose the .json file you saved with “Save progress to a file”.';
          input.value = '';
          return;
        }
        var n = Object.keys(d.progress.done || {}).length;
        if (!window.confirm('Replace the progress in this browser with the file’s (' + n + ' completed module' + (n === 1 ? '' : 's') + ')?')) { input.value = ''; return; }
        progress = d.progress;
        ['done', 'quiz', 'visited', 'qs', 'ex', 'pos'].forEach(function (k) { if (typeof progress[k] !== 'object' || !progress[k]) progress[k] = {}; });
        save(progress);
        if (d.prefs && d.prefs.theme) setPref('oclz-theme', d.prefs.theme);
        if (d.prefs && d.prefs.size) setPref('oclz-size', d.prefs.size);
        status.textContent = 'Loaded. Reloading the page…';
        setTimeout(function () { window.location.reload(); }, 600);
      };
      r.readAsText(f);
    });
  }

  /* ---------- offline: install the service worker when served over http(s) ---------- */
  function initOffline() {
    if (!('serviceWorker' in navigator) || !/^https?:$/.test(window.location.protocol)) return;
    window.addEventListener('load', function () {
      navigator.serviceWorker.register(ROOT + 'sw.js').catch(function () { /* offline support is optional */ });
    });
  }

  window.OCLZ = { MODULES: MODULES, el: el, root: ROOT, page: PAGE };

  function init() {
    buildSidebar();
    buildTopbar();
    bindThemeButtons();
    buildHomeGrid();
    buildHeroGrid();
    buildModuleEnd();
    initTabs();
    if (window.AnimKit) window.AnimKit.initAll();
    initQuizzes();
    initTerms();
    initGlossaryPage();
    initPractice();
    initReview();
    initChecks();
    initProgressFile();
    initOffline();
    addReadTime();
    var heads = contentHeadings();
    addAnchors(heads);
    buildToc(heads);
    initSearch();
    initReading(heads);
    initShortcuts();
    if (window.location.hash) {           // re-apply the jump now the page has its final layout
      var t = document.getElementById(window.location.hash.slice(1));
      if (t) t.scrollIntoView();
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();

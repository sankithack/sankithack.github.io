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
  var EXTRAS = [
    { id: 'cheatsheet', file: 'cheatsheet.html', title: 'API cheat sheet' },
    { id: 'glossary', file: 'glossary.html', title: 'Key terms glossary' }
  ];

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
    h += '<div class="progress-box"><span id="progress-label">' + doneCount + ' of ' + MODULES.length + ' modules complete</span>' +
         '<div class="progress-bar" role="progressbar" aria-label="Course progress" aria-valuemin="0" aria-valuemax="' + MODULES.length +
         '" aria-valuenow="' + doneCount + '"><span style="width:' + (100 * doneCount / MODULES.length) + '%"></span></div></div>';
    h += '<nav aria-label="Course modules"><div class="nav-group">Modules</div><ol class="nav-list">';
    MODULES.forEach(function (m, i) {
      var cur = m.id === PAGE ? ' aria-current="page"' : '';
      var done = progress.done[m.id] ? ' class="done"' : '';
      h += '<li><a href="' + moduleHref(m) + '"' + cur + done + '><span class="nav-num" aria-hidden="true">' +
           (progress.done[m.id] ? '✓' : (i + 1)) + '</span><span>' + m.title +
           (progress.done[m.id] ? '<span class="sr-only" style="position:absolute;left:-9999px"> (complete)</span>' : '') + '</span></a></li>';
    });
    h += '</ol><div class="nav-group">Reference</div><ul class="nav-list">';
    EXTRAS.forEach(function (x) {
      var cur = x.id === PAGE ? ' aria-current="page"' : '';
      h += '<li><a href="' + ROOT + x.file + '"' + cur + '><span class="nav-num" aria-hidden="true">' +
           (x.id === 'cheatsheet' ? '⚡' : 'Aa') + '</span><span>' + x.title + '</span></a></li>';
    });
    h += '<li><a href="' + ROOT + 'examples/README.md"><span class="nav-num" aria-hidden="true">{}</span><span>Example code (examples/)</span></a></li>';
    h += '</ul></nav>';
    h += '<div class="sidebar-tools"><button class="btn small" type="button" data-theme-toggle></button>' +
         '<button class="btn small" type="button" id="reset-progress">Reset progress</button></div>';
    side.innerHTML = h;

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
      status.textContent = q ? 'Best quiz score: ' + q.best + ' / ' + q.total : 'Take the quiz above to check your understanding.';
    }
    btn.addEventListener('click', function () {
      if (progress.done[PAGE]) delete progress.done[PAGE]; else progress.done[PAGE] = true;
      save(progress);
      refresh();
      buildSidebar();
      bindThemeButtons();
    });
    refresh();
    row.appendChild(btn);
    row.appendChild(status);
    end.appendChild(row);
    var pager = el('nav', { 'class': 'pager', 'aria-label': 'Previous and next module' });
    if (idx > 0) pager.appendChild(el('a', { href: MODULES[idx - 1].file, 'class': 'prev' }, '<small>← Previous</small>' + (idx) + '. ' + MODULES[idx - 1].title));
    else pager.appendChild(el('a', { href: ROOT + 'index.html', 'class': 'prev' }, '<small>← Back to</small>Course home'));
    if (idx < MODULES.length - 1) pager.appendChild(el('a', { href: MODULES[idx + 1].file, 'class': 'next' }, '<small>Next →</small>' + (idx + 2) + '. ' + MODULES[idx + 1].title));
    else pager.appendChild(el('a', { href: ROOT + 'cheatsheet.html', 'class': 'next' }, '<small>Next →</small>API cheat sheet'));
    end.appendChild(pager);
    content.appendChild(end);
  }

  /* ---------- home page module grid ---------- */
  function buildHomeGrid() {
    var grid = document.getElementById('module-grid');
    if (!grid) return;
    var h = '';
    MODULES.forEach(function (m, i) {
      h += '<a class="module-card' + (progress.done[m.id] ? ' done' : '') + '" href="modules/' + m.file + '">' +
           '<span class="n">MODULE ' + (i + 1) + '</span><h3>' + m.title + '</h3><p>' + m.desc + '</p></a>';
    });
    grid.innerHTML = h;
    var cont = document.getElementById('continue-link');
    if (cont) {
      var next = MODULES.filter(function (m) { return !progress.done[m.id]; })[0];
      if (next && Object.keys(progress.done).length) {
        cont.href = 'modules/' + next.file;
        cont.textContent = 'Continue: ' + (MODULES.indexOf(next) + 1) + '. ' + next.title + ' →';
      }
    }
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

  window.OCLZ = { MODULES: MODULES, el: el, root: ROOT, page: PAGE };

  function init() {
    buildSidebar();
    buildTopbar();
    bindThemeButtons();
    buildHomeGrid();
    buildModuleEnd();
    initTabs();
    if (window.AnimKit) window.AnimKit.initAll();
    initQuizzes();
    initTerms();
    initGlossaryPage();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();

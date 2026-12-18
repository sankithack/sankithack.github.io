/* code.js - a small, local syntax highlighter for C / OpenCL C / shell /
 * make / cmake, plus copy buttons, download links and click-a-line notes.
 *
 * Markup:
 *   <div data-code data-file="01_vector_add/vector_add.c" [data-lines="10-40"]
 *        [data-notes="key"] [data-hl="5,7-9"] [data-title="..."] [data-class="tall"]></div>
 *   <pre data-code data-lang="c" [data-notes="key"] [data-title="..."]>inline code</pre>
 * File text comes from window.CODE (js/code-data.js, generated from examples/).
 * Notes come from window.NOTES[key] = [[substring, html], ...]. */
(function () {
  'use strict';

  var C_KW = 'auto break case char const continue default do double else enum extern float for goto if inline int long register restrict return short signed sizeof static struct switch typedef union unsigned void volatile while bool true false half';
  var CL_QUAL = '__kernel kernel __global global __local local __constant constant __private private __read_only __write_only read_only write_only __attribute__ reqd_work_group_size';
  var C_TYPES = 'size_t ptrdiff_t uchar ushort uint ulong FILE image2d_t image3d_t sampler_t event_t intptr_t uintptr_t';
  var CL_FN = 'get_global_id get_local_id get_group_id get_global_size get_local_size get_num_groups get_work_dim get_global_offset barrier mem_fence read_mem_fence write_mem_fence clamp min max mad fma sqrt native_sqrt exp log pow dot cross length normalize vload4 vstore4 vload2 vstore2 async_work_group_copy wait_group_events atomic_add atomic_inc atom_add printf';
  function set(s) { var o = {}; s.split(/\s+/).forEach(function (w) { o[w] = true; }); return o; }
  var KW = set(C_KW), QUAL = set(CL_QUAL), TYPES = set(C_TYPES), FN = set(CL_FN);

  function esc(s) { return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }

  /* Tokenize into [type, text] pairs; type '' = plain. */
  function tokC(src) {
    var out = [];
    var re = /(\/\*[\s\S]*?\*\/|\/\/[^\n]*)|("(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*')|(^[ \t]*#[^\n]*)|(\b(?:0[xX][0-9a-fA-F]+|\d+\.?\d*(?:[eE][+-]?\d+)?[fFuUlL]*|\.\d+[fF]?)\b)|([A-Za-z_]\w*)|(\s+)|([^\sA-Za-z_0-9"'\/#]+|\/|#)/gm;
    var m;
    while ((m = re.exec(src))) {
      if (m[1]) out.push(['com', m[1]]);
      else if (m[2]) out.push(['str', m[2]]);
      else if (m[3]) {
        // preprocessor line: keep trailing comments as comments
        var line = m[3], ci = line.search(/\/\*|\/\//);
        if (ci > 0) { out.push(['pre', line.slice(0, ci)]); out.push(['com', line.slice(ci)]); }
        else out.push(['pre', line]);
      }
      else if (m[4]) out.push(['num', m[4]]);
      else if (m[5]) {
        var w = m[5];
        var next = src.slice(re.lastIndex).match(/^\s*\(/);
        if (QUAL[w]) out.push(['cl', w]);
        else if (KW[w]) out.push(['kw', w]);
        else if (TYPES[w] || /^cl_[a-z]\w*$/.test(w) || /^(u?char|u?short|u?int|u?long|float|double|half)(2|3|4|8|16)$/.test(w)) out.push(['type', w]);
        else if (FN[w] || /^convert_\w+$/.test(w)) out.push(['fn', w]);
        else if (/^CL_[A-Z0-9_]+$/.test(w) || /^[A-Z][A-Z0-9_]{2,}$/.test(w)) out.push(['num', w]);
        else if (next) out.push(['fn', w]);
        else out.push(['', w]);
      }
      else out.push(['', m[0]]);
    }
    return out;
  }

  function tokHash(src, lang) {
    // shell / make / cmake / bat: comments, strings, variables, flags
    var out = [];
    var comment = lang === 'bat' ? /(^[ \t]*(?:::|REM\b)[^\n]*)/ : /((?:^|[ \t])#[^\n]*)/;
    var re = new RegExp(comment.source + '|("(?:[^"\\\\\\n]|\\\\.)*"|\'[^\'\\n]*\')|(\\$\\([^)\\n]*\\)|\\$\\{[^}\\n]*\\}|\\$\\$?\\w+|%\\w+%)|((?:^|[ \\t])--?[A-Za-z][\\w=.-]*)|(^[ \\t]*[A-Za-z_][\\w.-]*(?=\\s*[:(=]|\\s))|([\\s\\S])', 'gm');
    var m;
    while ((m = re.exec(src))) {
      if (m[1]) out.push(['com', m[1]]);
      else if (m[2]) out.push(['str', m[2]]);
      else if (m[3]) out.push(['type', m[3]]);
      else if (m[4]) out.push(['kw', m[4]]);
      else if (m[5]) out.push(['fn', m[5]]);
      else out.push(['', m[6]]);
    }
    return out;
  }

  function tokPy(src) {
    var out = [], m;
    var re = /("""[\s\S]*?""")|(#[^\n]*)|("(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*')|\b(def|return|for|in|if|not|import|from|as|with|raise|and|or)\b|\b(\d[\d.]*)\b|([A-Za-z_]\w*)(?=\()|([A-Za-z_]\w*|[\s\S])/g;
    while ((m = re.exec(src))) {
      var k = m[1] || m[2] ? 'com' : m[3] ? 'str' : m[4] ? 'kw' : m[5] ? 'num' : m[6] ? 'fn' : '';
      out.push([k, m[0]]);
    }
    return out;
  }

  /* Returns an array of HTML strings, one per line. */
  function highlightLines(src, lang) {
    var toks = (lang === 'text') ? [['', src]] : lang === 'py' ? tokPy(src) :
      (lang === 'sh' || lang === 'make' || lang === 'cmake' || lang === 'bat') ? tokHash(src, lang) : tokC(src);
    var lines = [''];
    toks.forEach(function (t) {
      var parts = t[1].split('\n');
      parts.forEach(function (p, i) {
        if (i > 0) lines.push('');
        if (p) lines[lines.length - 1] += t[0] ? '<span class="tok-' + t[0] + '">' + esc(p) + '</span>' : esc(p);
      });
    });
    return lines;
  }

  function langOf(file) {
    if (/\.(c|h)$/.test(file)) return 'c';
    if (/\.cl$/.test(file)) return 'cl';
    if (/Makefile$/.test(file)) return 'make';
    if (/CMakeLists\.txt$/.test(file)) return 'cmake';
    if (/\.sh$/.test(file)) return 'sh';
    if (/\.py$/.test(file)) return 'py';
    return 'text';
  }
  var LANG_LABEL = { c: 'C (host)', cl: 'OpenCL C (kernel)', sh: 'shell', py: 'Python', make: 'Makefile', cmake: 'CMake', bat: 'Windows cmd', text: 'output' };

  function parseRanges(spec) {
    var res = {};
    if (!spec) return res;
    spec.split(',').forEach(function (part) {
      var ab = part.split('-').map(function (x) { return parseInt(x, 10); });
      for (var i = ab[0]; i <= (ab[1] || ab[0]); i++) res[i] = true;
    });
    return res;
  }

  function copyText(text, btn) {
    function done(ok) {
      var old = btn.getAttribute('data-label') || btn.textContent;
      btn.setAttribute('data-label', old);
      btn.textContent = ok ? 'Copied ✓' : 'Press Ctrl+C';
      setTimeout(function () { btn.textContent = old; }, 1400);
    }
    function fallback() {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed'; ta.style.left = '-9999px';
      document.body.appendChild(ta);
      ta.select();
      var ok = false;
      try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
      document.body.removeChild(ta);
      done(ok);
    }
    try {
      if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(text).then(function () { done(true); }, fallback);
      else fallback();
    } catch (e) { fallback(); }
  }

  var uid = 0;
  /* Build a code view. opts: {text, lang, file, title, first, last, notes, hl, cls}
   * Returns {root, lineEl(n), highlight(arrayOfLineNumbers, scroll), findLine(substr, from)} */
  function render(opts) {
    var root = document.createElement('div');
    root.className = 'code' + (opts.cls ? ' ' + opts.cls : '');
    var allLines = opts.text.replace(/\r\n/g, '\n').replace(/\n$/, '').split('\n');
    var first = opts.first || 1, last = Math.min(opts.last || allLines.length, allLines.length);
    var shown = allLines.slice(first - 1, last).join('\n');
    var htmlLines = highlightLines(allLines.join('\n'), opts.lang);
    var hl = parseRanges(opts.hl);

    var head = document.createElement('div');
    head.className = 'code-head';
    var name = opts.title || opts.file || 'snippet';
    head.innerHTML = '<span class="fname" title="' + esc(name) + '">' + esc(name) +
      (opts.first ? ' <span class="muted">(lines ' + first + '–' + last + ')</span>' : '') + '</span>' +
      '<span class="lang">' + (LANG_LABEL[opts.lang] || opts.lang) + '</span>';
    var copy = document.createElement('button');
    copy.type = 'button'; copy.className = 'btn small'; copy.textContent = 'Copy';
    copy.setAttribute('aria-label', 'Copy code: ' + name);
    copy.addEventListener('click', function () { copyText(shown + '\n', copy); });
    head.appendChild(copy);
    if (opts.file) {
      var dl = document.createElement('a');
      dl.className = 'btn small';
      dl.href = (document.body.getAttribute('data-root') || '') + 'examples/' + opts.file;
      dl.setAttribute('download', opts.file.split('/').pop());
      dl.textContent = 'Download';
      dl.setAttribute('aria-label', 'Download ' + opts.file);
      head.appendChild(dl);
    }
    root.appendChild(head);

    var pre = document.createElement('pre');
    var codeEl = document.createElement('code');
    pre.appendChild(codeEl);
    pre.setAttribute('tabindex', '0');
    pre.setAttribute('aria-label', 'Code: ' + name);
    var lineEls = {};
    for (var n = first; n <= last; n++) {
      var span = document.createElement('span');
      span.className = 'line' + (hl[n] ? ' hl' : '');
      span.setAttribute('data-n', n);
      span.innerHTML = '<span class="ln">' + n + '</span>' + (htmlLines[n - 1] || '');
      codeEl.appendChild(span);
      lineEls[n] = span;
    }
    root.appendChild(pre);

    function findLine(sub, from) {
      for (var i = Math.max(from || first, first); i <= last; i++) if (allLines[i - 1].indexOf(sub) >= 0) return i;
      for (i = first; i <= last; i++) if (allLines[i - 1].indexOf(sub) >= 0) return i;
      return -1;
    }

    var notes = opts.notes && window.NOTES && window.NOTES[opts.notes];
    if (notes && notes.length) {
      var panel = document.createElement('div');
      panel.className = 'note-panel';
      panel.setAttribute('aria-live', 'polite');
      panel.id = 'notes-' + (++uid);
      panel.innerHTML = '<span class="hint">Click (or Tab to and press Enter on) a line with a ● to see what it does. ' +
        notes.length + ' lines explained.</span>';
      var from = first;
      var active = null;
      notes.forEach(function (nt) {
        var ln = findLine(nt[0], from);
        if (ln < 0) { if (!opts.first && window.console) console.warn('note not matched:', opts.notes, nt[0]); return; }
        from = ln + 1;
        var line = lineEls[ln];
        if (line.classList.contains('has-note')) { line._notes.push(nt[1]); return; }
        line.classList.add('has-note');
        line._notes = [nt[1]];
        line.setAttribute('tabindex', '0');
        line.setAttribute('role', 'button');
        line.setAttribute('aria-controls', panel.id);
        line.setAttribute('aria-label', 'Explain line ' + ln);
        function show() {
          if (active) active.classList.remove('active');
          active = line;
          line.classList.add('active');
          panel.innerHTML = '<b>Line ' + ln + '</b> ' + line._notes.join(' ');
        }
        line.addEventListener('click', show);
        line.addEventListener('keydown', function (e) {
          if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); show(); }
        });
      });
      root.appendChild(panel);
    }

    var current = [];
    function highlight(nums, scroll) {
      current.forEach(function (n) { if (lineEls[n]) lineEls[n].classList.remove('active'); });
      current = nums || [];
      current.forEach(function (n) { if (lineEls[n]) lineEls[n].classList.add('active'); });
      if (scroll && current.length && lineEls[current[0]]) {
        var target = lineEls[current[0]];
        var top = target.offsetTop - pre.clientHeight / 3;
        pre.scrollTo ? pre.scrollTo({ top: Math.max(0, top), behavior: 'smooth' }) : (pre.scrollTop = top);
      }
    }
    return { root: root, pre: pre, highlight: highlight, findLine: findLine, lineEl: function (n) { return lineEls[n]; } };
  }

  function dedent(text) {
    var lines = text.replace(/^\n+/, '').replace(/\s+$/, '').split('\n');
    var min = Infinity;
    lines.forEach(function (l) { if (l.trim()) min = Math.min(min, l.match(/^ */)[0].length); });
    return lines.map(function (l) { return l.slice(min === Infinity ? 0 : min); }).join('\n');
  }

  function initAll() {
    var nodes = document.querySelectorAll('[data-code]');
    Array.prototype.forEach.call(nodes, function (node) {
      var file = node.getAttribute('data-file');
      var text;
      if (file) {
        text = window.CODE && window.CODE[file];
        if (text == null) { node.textContent = 'Missing example file: ' + file; return; }
      } else {
        text = dedent(node.textContent);
      }
      var range = (node.getAttribute('data-lines') || '').split('-');
      var view = render({
        text: text,
        lang: node.getAttribute('data-lang') || (file ? langOf(file) : 'c'),
        file: file,
        title: node.getAttribute('data-title'),
        first: range[0] ? parseInt(range[0], 10) : 0,
        last: range[1] ? parseInt(range[1], 10) : 0,
        notes: node.getAttribute('data-notes') || (file && window.NOTES && window.NOTES[file] ? file : null),
        hl: node.getAttribute('data-hl'),
        cls: node.getAttribute('data-class')
      });
      if (node.id) view.root.id = node.id;
      node.parentNode.replaceChild(view.root, node);
    });
  }

  window.CodeView = { render: render, highlightLines: highlightLines, langOf: langOf };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initAll);
  else initAll();
})();

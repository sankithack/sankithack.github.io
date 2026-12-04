/* perfviz.js - two Module 12 animations:
 *   coalesce:   how access patterns map to memory transactions
 *   divergence: a SIMD group executing both sides of an if/else */
(function () {
  'use strict';
  var K = window.AnimKit, S = K.S;

  K.registry.coalesce = function (node) {
    var f = K.frame(node, 'Memory coalescing: 16 work-items reading floats');
    var svg = K.svgRoot(f.stage, 640, 300, 'Work-items mapped to memory addresses and transactions');
    var NW = 16, SLOTS = 64, SEG = 8, SW = 9.6, X0 = 12;
    var wis = [];
    for (var k = 0; k < NW; k++) {
      var x = X0 + 8 + k * 38;
      S('rect', { x: x - 14, y: 20, width: 28, height: 22, rx: 5, style: 'fill:var(--a-dev)' }, svg);
      S('text', { x: x, y: 35, 'text-anchor': 'middle', style: 'font-size:10px;fill:#fff;font-weight:700' }, svg, k);
      wis.push(x);
    }
    S('text', { x: X0, y: 14, 'class': 'svg-muted', style: 'font-size:10px' }, svg, 'work-items of one SIMD group (warp)');
    var segs = [], slots = [];
    for (var s = 0; s < SLOTS / SEG; s++) {
      segs.push(S('rect', { x: X0 + s * SEG * SW - 1, y: 196, width: SEG * SW, height: 34, rx: 4, 'class': 'fade', style: 'fill:none;stroke:var(--border);stroke-width:2' }, svg));
    }
    for (var a = 0; a < SLOTS; a++) {
      slots.push(S('rect', { x: X0 + a * SW, y: 200, width: SW - 1.5, height: 26, rx: 1.5, 'class': 'fade', style: 'fill:var(--surface-2)' }, svg));
      if (a % 8 === 0) S('text', { x: X0 + a * SW, y: 244, 'class': 'svg-muted', style: 'font-size:9px' }, svg, a);
    }
    S('text', { x: X0, y: 262, 'class': 'svg-muted', style: 'font-size:10px' }, svg, 'global memory addresses (floats); each box outline = one memory transaction (segment)');
    var lineG = S('g', null, svg);
    var stat = S('text', { x: 628, y: 288, 'text-anchor': 'end', style: 'font-size:13px;font-weight:700;fill:var(--text)' }, svg, '');
    var PATTERNS = [
      { title: 'The question', f: null, text: '<p>Memory is fetched in whole <b>segments</b> (here 8 floats, on real GPUs 32 to 128 bytes). When a SIMD group of work-items loads, the hardware merges their addresses into as few segments as possible.</p>' },
      { title: 'Coalesced: data[gid]', code: 'x = data[get_global_id(0)];', f: function (k) { return k; }, text: '<p>Neighbouring work-items read neighbouring floats: 16 loads become <b>2 transactions</b>, and every byte fetched is used. This is the pattern to aim for.</p>' },
      { title: 'Stride 2: data[2*gid]', code: 'x = data[2 * get_global_id(0)];', f: function (k) { return 2 * k; }, text: '<p>Every other float: the same 16 values now span <b>4 segments</b>. Half of every transaction is wasted, so bandwidth is effectively halved.</p>' },
      { title: 'Stride 4: data[4*gid]', code: 'x = data[4 * get_global_id(0)];', f: function (k) { return 4 * k; }, text: '<p>Only 1 useful float per 4: <b>8 transactions</b>, 25% efficiency. Large strides (like walking down a column of a row-major matrix) are the classic cause of slow kernels.</p>' },
      { title: 'Misaligned: data[gid + 3]', code: 'x = data[get_global_id(0) + 3];', f: function (k) { return k + 3; }, text: '<p>Contiguous but shifted: it straddles <b>3 segments</b> instead of 2. Modern GPUs handle this fairly well; it costs much less than strides.</p>' },
      { title: 'Fixes', f: function (k) { return k; }, text: '<ul><li>Make <code>get_global_id(0)</code> index the <b>fastest-changing</b> (innermost) dimension of your array.</li><li>Prefer “structure of arrays” (<code>x[], y[], z[]</code>) over arrays of structs when work-items read one field.</li><li>If you must read with a stride, load a tile <b>coalesced</b> into <code>__local</code> memory and read it with the stride from there.</li></ul>' }
    ];
    function render(i, p) {
      lineG.innerHTML = '';
      var used = {};
      slots.forEach(function (r) { r.style.fill = 'var(--surface-2)'; });
      if (p.f) {
        wis.forEach(function (x, k) {
          var addr = p.f(k);
          S('path', { d: 'M' + x + ' 42 L' + (X0 + addr * SW + SW / 2) + ' 200', style: 'stroke:var(--a-dev);stroke-width:1.4;opacity:.8' }, lineG);
          slots[addr].style.fill = 'var(--a-dev)';
          used[Math.floor(addr / SEG)] = true;
        });
      }
      var n = Object.keys(used).length;
      segs.forEach(function (r, s) { r.style.stroke = used[s] ? 'var(--a-mem)' : 'var(--border)'; r.style.strokeWidth = used[s] ? '3' : '1.5'; });
      stat.textContent = p.f ? n + ' transaction' + (n > 1 ? 's' : '') + ' · ' + Math.round(100 * 16 / (n * SEG)) + '% of fetched bytes used' : '';
    }
    var steps = PATTERNS.map(function (p) { return { title: p.title, api: p.code, text: p.text, f: p.f }; });
    new window.Stepper(node, { steps: steps, render: function (i, s) { render(i, s); }, interval: 2600 });
  };

  K.registry.divergence = function (node) {
    var f = K.frame(node, 'Branch divergence inside one SIMD group');
    var svg = K.svgRoot(f.stage, 640, 270, 'Lanes of a SIMD group executing an if/else');
    var LANES = 8;
    var code = ['if (condition)', '    a = slow_path();   // 4 cycles', 'else', '    a = other_path();  // 4 cycles', 'b = a * 2;              // reconverged'];
    var codeEls = code.map(function (c, k) {
      var bg = S('rect', { x: 8, y: 12 + k * 22, width: 270, height: 20, rx: 3, 'class': 'fade', style: 'fill:transparent' }, svg);
      S('text', { x: 14, y: 26 + k * 22, 'class': 'svg-mono', style: 'font-size:11.5px;fill:var(--text);white-space:pre' }, svg, c);
      return bg;
    });
    var lanes = [];
    for (var k = 0; k < LANES; k++) {
      var x = 310 + k * 40;
      var r = S('rect', { x: x, y: 20, width: 32, height: 90, rx: 6, 'class': 'fade', style: 'fill:var(--a-idle)' }, svg);
      S('text', { x: x + 16, y: 128, 'text-anchor': 'middle', 'class': 'svg-muted', style: 'font-size:10px' }, svg, 'lane ' + k);
      var t = S('text', { x: x + 16, y: 70, 'text-anchor': 'middle', style: 'font-size:10px;font-weight:700;fill:#fff' }, svg, '');
      lanes.push({ r: r, t: t });
    }
    S('text', { x: 310, y: 150, 'class': 'svg-muted', style: 'font-size:9.5px' }, svg, 'one SIMD group (warp): all lanes share ONE instruction stream');
    var clock = S('text', { x: 310, y: 190, style: 'font-size:14px;font-weight:700;fill:var(--text)' }, svg, '');
    var timeline = S('g', null, svg);

    var steps = [
      { div: true, phase: 'start', line: -1, title: 'Divergent condition: if (gid % 2 == 0)', text: '<p>The 8 lanes execute the <b>same instruction at the same time</b>. Now they hit an <code>if</code> whose answer differs from lane to lane: even lanes say yes, odd lanes say no.</p>' },
      { div: true, phase: 'eval', line: 0, title: 'Evaluate the condition', text: '<p>Each lane computes its condition. Green lanes take the <i>then</i> side, purple lanes the <i>else</i> side.</p>' },
      { div: true, phase: 'then', line: 1, title: 'Run the then-branch (odd lanes masked off)', text: '<p>The hardware can only issue one instruction stream, so it runs the <i>then</i> side with the odd lanes <b>switched off</b>. They sit idle.</p>' },
      { div: true, phase: 'else', line: 3, title: 'Run the else-branch (even lanes masked off)', text: '<p>Then it runs the <i>else</i> side with the even lanes idle. Total: <b>4 + 4 = 8 cycles</b>, and each lane was busy only half the time.</p>' },
      { div: true, phase: 'join', line: 4, title: 'Reconverge', text: '<p>After the <code>if</code>, all lanes run together again. Divergence cost us the <b>sum</b> of both branches instead of just one.</p>' },
      { div: false, phase: 'eval', line: 0, title: 'Uniform condition: if ((gid / 64) % 2 == 0)', text: '<p>Same amount of work, but now the condition is the <b>same for all lanes</b> of a group (it only changes every 64 work-items).</p>' },
      { div: false, phase: 'then', line: 1, title: 'Only one branch runs', text: '<p>All 8 lanes take the <i>then</i> side together; the <i>else</i> side is skipped entirely for this group: <b>4 cycles</b> instead of 8.</p><p><b>Tip:</b> arrange data so neighbouring work-items make the same decision. Short branches are cheap; GPUs may also turn them into <code>select()</code>s.</p>' }
    ];
    function render(i, s) {
      codeEls.forEach(function (e, k) { e.style.fill = k === s.line ? 'var(--hl-line)' : 'transparent'; });
      var cycles = 0;
      lanes.forEach(function (l, k) {
        var takesThen = s.div ? k % 2 === 0 : true;
        var color = 'var(--a-idle)', label = '';
        if (s.phase === 'eval' || s.phase === 'start') { color = s.phase === 'start' ? 'var(--a-dev)' : (takesThen ? 'var(--good)' : 'var(--violet)'); label = s.phase === 'eval' ? (takesThen ? 'then' : 'else') : ''; }
        if (s.phase === 'then') { color = takesThen ? 'var(--good)' : 'var(--a-idle)'; label = takesThen ? 'busy' : 'idle'; }
        if (s.phase === 'else') { color = !takesThen ? 'var(--violet)' : 'var(--a-idle)'; label = !takesThen ? 'busy' : 'idle'; }
        if (s.phase === 'join') { color = 'var(--a-dev)'; label = 'run'; }
        l.r.style.fill = color;
        l.t.textContent = label;
        l.t.style.fill = color === 'var(--a-idle)' ? 'var(--muted)' : '#fff';
      });
      if (s.div) cycles = { start: 0, eval: 0, then: 4, 'else': 8, join: 8 }[s.phase];
      else cycles = s.phase === 'then' ? 4 : 0;
      clock.textContent = 'branch cycles so far: ' + cycles;
      timeline.innerHTML = '';
      var segs = s.div ? [['then', 4, 'var(--good)'], ['else', 4, 'var(--violet)']] : [['then', 4, 'var(--good)']];
      var x = 310, shown = cycles;
      segs.forEach(function (sg) {
        var w = Math.min(sg[1], shown) * 36;
        if (w > 0) {
          S('rect', { x: x, y: 205, width: w - 2, height: 26, rx: 4, style: 'fill:' + sg[2] }, timeline);
          S('text', { x: x + 8, y: 222, style: 'font-size:11px;fill:#fff;font-weight:700' }, timeline, sg[0] + ' (' + sg[1] + ')');
        }
        x += sg[1] * 36; shown -= sg[1];
      });
    }
    new window.Stepper(node, { steps: steps, render: render, interval: 2400 });
  };
})();

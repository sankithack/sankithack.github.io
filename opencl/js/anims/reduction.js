/* reduction.js - the tree-shaped parallel sum from reduction.cl, step by step:
 * load into local memory, then halve the stride each step with a barrier
 * between steps, until work-item 0 holds the total. */
(function () {
  'use strict';
  var K = window.AnimKit, S = K.S;
  var VALS = [3, 1, 4, 1, 5, 9, 2, 6, 5, 3, 5, 8, 9, 7, 9, 3];
  var N = VALS.length, W = 37, X0 = 22, CW = 32;

  K.registry.reduction = function (node) {
    var f = K.frame(node, 'Parallel reduction: summing 16 numbers in 4 steps');
    var svg = K.svgRoot(f.stage, 640, 440, 'Tree-shaped parallel reduction');
    var strides = [8, 4, 2, 1];
    // level values (in-place scratch contents after each level)
    var levels = [VALS.slice()];
    strides.forEach(function (s) {
      var prev = levels[levels.length - 1], next = prev.slice();
      for (var i = 0; i < s; i++) next[i] = prev[i] + prev[i + s];
      levels.push(next);
    });
    var Y = [34, 104, 178, 252, 326, 400];
    S('text', { x: 8, y: Y[0] - 10, 'class': 'svg-muted' }, svg, '__global input (one work-group’s slice)');
    S('text', { x: 8, y: Y[1] - 10, 'class': 'svg-muted' }, svg, '__local scratch[] after loading');

    var lines = S('g', null, svg);
    var rows = [];
    function row(y, vals, level) {
      var cells = [];
      for (var i = 0; i < N; i++) {
        var g = S('g', { 'class': 'fade' }, svg);
        var r = S('rect', { x: X0 + i * W, y: y, width: CW, height: 26, rx: 4, 'class': 'fade', style: 'fill:var(--surface-2);stroke:var(--border)' }, g);
        var t = S('text', { x: X0 + i * W + CW / 2, y: y + 18, 'text-anchor': 'middle', 'class': 'svg-mono', style: 'font-size:12px;font-weight:700;fill:var(--text)' }, g, vals[i]);
        cells.push({ g: g, r: r, t: t, level: level });
      }
      return cells;
    }
    var input = row(Y[0], VALS, -1);
    for (var i = 0; i < N; i++) S('text', { x: X0 + i * W + CW / 2, y: Y[0] + 40, 'text-anchor': 'middle', 'class': 'svg-muted', style: 'font-size:9px' }, svg, 'wi' + i);
    for (var L = 0; L <= strides.length; L++) rows.push(row(Y[L + 1], levels[L], L));
    // connector lines for each stride level
    var conns = strides.map(function (s, li) {
      var g = S('g', { 'class': 'fade' }, lines);
      for (var i = 0; i < s; i++) {
        var x1 = X0 + i * W + CW / 2, x2 = X0 + (i + s) * W + CW / 2, y1 = Y[li + 1] + 26, y2 = Y[li + 2];
        S('path', { d: 'M' + x1 + ' ' + y1 + ' L' + x1 + ' ' + y2, style: 'stroke:var(--a-local);stroke-width:2;fill:none' }, g);
        S('path', { d: 'M' + x2 + ' ' + y1 + ' L' + x1 + ' ' + y2, style: 'stroke:var(--a-local);stroke-width:1.6;fill:none;opacity:.75' }, g);
      }
      S('text', { x: 632, y: Y[li + 2] - 12, 'text-anchor': 'end', 'class': 'svg-mono', style: 'font-size:11px;fill:var(--a-local);font-weight:700' }, g, 'stride ' + s + ': ' + s + ' items add');
      return g;
    });
    var barriers = strides.map(function (s, li) {
      var g = S('g', { 'class': 'fade' }, svg);
      S('path', { d: 'M' + X0 + ' ' + (Y[li + 1] + 34) + ' H' + (X0 + N * W - 5), style: 'stroke:var(--bad);stroke-width:2.5;stroke-dasharray:6 4' }, g);
      S('text', { x: 632, y: Y[li + 1] + 38, 'text-anchor': 'end', 'class': 'svg-mono', style: 'font-size:10px;fill:var(--bad);font-weight:700' }, g, 'barrier');
      return g;
    });
    var lastBarrier = S('g', { 'class': 'fade' }, svg);
    S('path', { d: 'M' + X0 + ' ' + (Y[5] + 34) + ' H' + (X0 + N * W - 5), style: 'stroke:var(--bad);stroke-width:2.5;stroke-dasharray:6 4' }, lastBarrier);
    var out = S('g', { 'class': 'fade' }, svg);
    S('text', { x: X0 + CW + 12, y: Y[5] + 18, style: 'font-size:13px;font-weight:700;fill:var(--good)' }, out, '← work-item 0 writes partial_sums[group] = ' + levels[4][0]);

    var steps = [
      { lv: -1, title: 'Input: 16 numbers in global memory', text: '<p>We want <code>3+1+4+1+5+9+2+6+5+3+5+8+9+7+9+3</code>. A loop needs <b>15 additions one after another</b>.</p><p>One work-group of <b>16 work-items</b> will do it in <b>4 parallel steps</b>, because log₂16 = 4.</p>' },
      { lv: 0, title: 'Load: each work-item copies one value', api: 'scratch[lid] = (gid < n) ? input[gid] : 0;', text: '<p>Each work-item copies one element from global memory into the group’s <code>__local</code> scratch array. Out-of-range work-items store 0, which doesn’t change a sum.</p>' },
      { lv: 0, barrier: 0, title: 'Barrier', api: 'barrier(CLK_LOCAL_MEM_FENCE);', text: '<p>Wait until <b>all 16</b> values are in local memory before anyone reads a neighbour’s slot.</p>' }
    ];
    strides.forEach(function (s, li) {
      steps.push({ lv: li + 1, title: 'Stride ' + s + ': ' + s + ' work-items add pairs', api: 'if (lid < ' + s + ') scratch[lid] += scratch[lid + ' + s + '];',
        text: '<p>Work-items 0–' + (s - 1) + ' each add the value <b>' + s + ' slots to their right</b> into their own slot. The other ' + (N - s) + ' are idle for this step, but they must still reach the barrier.</p><p>' + (s * 2) + ' values became ' + s + '.</p>' });
      steps.push({ lv: li + 1, barrier: li + 1, title: 'Barrier', api: 'barrier(CLK_LOCAL_MEM_FENCE);', text: '<p>Every work-item, including the idle ones, waits here. A <code>barrier</code> inside an <code>if</code> that only some work-items enter is a classic bug: the group would hang.</p>' });
    });
    steps.push({ lv: 4, done: true, title: 'Work-item 0 writes the group’s result', api: 'if (lid == 0) partial_sums[get_group_id(0)] = scratch[0];', text: '<p>The total, <b>' + levels[4][0] + '</b>, is in <code>scratch[0]</code>. 4 parallel steps instead of 15 serial ones.</p><p>With many work-groups, each writes one partial sum; the host launches the kernel again on those partial sums until one number is left (see <code>reduction.c</code>).</p>' });

    function render(i, s) {
      input.forEach(function (c) { c.r.style.fill = 'color-mix(in srgb, var(--a-mem) 30%, var(--surface))'; });
      rows.forEach(function (cells, L) {
        var shown = L <= s.lv;
        var stride = L === 0 ? N : strides[L - 1];
        cells.forEach(function (c, k) {
          K.vis(c.g, shown);
          var active = k < stride;
          var fresh = L === s.lv && !s.barrier && L > 0 && active;
          c.r.style.fill = !active ? 'var(--surface)' : fresh ? 'var(--a-local)' : (L === 4 && s.done ? 'var(--good)' : 'color-mix(in srgb, var(--a-local) 22%, var(--surface))');
          c.t.style.fill = fresh || (L === 4 && s.done) ? '#fff' : 'var(--text)';
          c.g.style.opacity = shown ? (active ? '1' : '.28') : '0';
          c.g.style.transitionDelay = (L === s.lv && L === 0 && !s.barrier ? k * 35 : 0) + 'ms';
        });
      });
      conns.forEach(function (g, li) { K.vis(g, s.lv >= li + 1); g.style.opacity = s.lv >= li + 1 ? (s.lv === li + 1 && !s.barrier ? '1' : '.12') : '0'; });
      barriers.forEach(function (g, li) { K.vis(g, s.barrier != null ? s.barrier >= li : s.lv > li); });
      K.vis(lastBarrier, s.barrier === 4 || s.done);
      K.vis(out, !!s.done);
    }
    new window.Stepper(node, { steps: steps, render: render, interval: 2000 });
  };
})();

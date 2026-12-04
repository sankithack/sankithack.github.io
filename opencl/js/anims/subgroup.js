/* subgroup.js - sub-groups (OpenCL 2.1+, optional in 3.0, required in 3.1):
 * a work-group of 16 split into two sub-groups of 8 lanes, then
 * sub_group_shuffle / sub_group_rotate (exchange without local memory) and
 * sub_group_reduce_add (a whole sub-group sums in one call). */
(function () {
  'use strict';
  var K = window.AnimKit, S = K.S;
  var VALS = [3, 1, 4, 1, 5, 9, 2, 6, 5, 3, 5, 8, 9, 7, 9, 3];
  var N = 16, SG = 8, W = 38, X0 = 16, CW = 33;
  var SUMS = [VALS.slice(0, 8).reduce(function (a, b) { return a + b; }, 0),
              VALS.slice(8).reduce(function (a, b) { return a + b; }, 0)];

  K.registry.subgroup = function (node) {
    var f = K.frame(node, 'Sub-groups: shuffle, rotate and reduce without local memory');
    var svg = K.svgRoot(f.stage, 640, 420, 'Sub-group operations on a work-group of 16 split into two sub-groups of 8');
    function cx(i) { return X0 + i * W + CW / 2; }
    function cells(y, vals, label) {
      var g = S('g', { 'class': 'fade' }, svg);
      if (label) S('text', { x: 8, y: y - 8, 'class': 'svg-muted' }, g, label);
      var list = [];
      for (var i = 0; i < vals.length; i++) {
        var r = S('rect', { x: X0 + i * W, y: y, width: CW, height: 26, rx: 4, style: 'fill:var(--surface-2);stroke:var(--border)' }, g);
        var t = S('text', { x: cx(i), y: y + 18, 'text-anchor': 'middle', 'class': 'svg-mono', style: 'font-size:12px;font-weight:700;fill:var(--text)' }, g, vals[i]);
        list.push({ r: r, t: t });
      }
      return { g: g, list: list };
    }
    var input = cells(36, VALS, 'one work-group: 16 work-items, x = in[gid]');
    var lids = S('g', null, svg);
    for (var i = 0; i < N; i++) S('text', { x: cx(i), y: 76, 'text-anchor': 'middle', 'class': 'svg-muted', style: 'font-size:9px' }, lids, 'lid ' + i);

    // sub-group brackets
    var groups = S('g', { 'class': 'fade' }, svg);
    [0, 1].forEach(function (s) {
      var x1 = X0 + s * SG * W, x2 = x1 + SG * W - 5;
      S('path', { d: 'M' + x1 + ' 84 V92 H' + x2 + ' V84', style: 'fill:none;stroke:var(--violet);stroke-width:2' }, groups);
      S('text', { x: (x1 + x2) / 2, y: 108, 'text-anchor': 'middle', 'class': 'svg-mono', style: 'font-size:11px;font-weight:700;fill:var(--violet)' }, groups, 'sub-group ' + s + '   (lanes 0–7)');
    });

    // shuffle / rotate result row
    var shifted = VALS.map(function (v, i) { var base = i - i % SG; return VALS[base + (i % SG + 1) % SG]; });
    var arrows = S('g', { 'class': 'fade' }, svg);
    for (i = 0; i < N; i++) {
      var lane = i % SG, src = i - lane + (lane + 1) % SG;
      var d = src > i ? 'M' + cx(src) + ' 118 L' + cx(i) + ' 152' : 'M' + cx(src) + ' 118 C' + cx(src) + ' 140 ' + cx(i) + ' 128 ' + cx(i) + ' 152';
      S('path', { d: d, style: 'fill:none;stroke:var(--a-dev);stroke-width:1.6;opacity:.85' }, arrows);
    }
    var shuf = cells(158, shifted, null);
    var shufLabel = S('text', { x: 8, y: 204, 'class': 'svg-mono', style: 'font-size:11px;fill:var(--a-dev);font-weight:700' }, svg, '');

    // reduce
    var red = S('g', { 'class': 'fade' }, svg);
    var redBoxes = [0, 1].map(function (s) {
      var x1 = X0 + s * SG * W, w = SG * W - 5;
      S('rect', { x: x1, y: 232, width: w, height: 40, rx: 8, style: 'fill:color-mix(in srgb, var(--violet) 14%, var(--surface));stroke:var(--violet);stroke-width:2' }, red);
      return S('text', { x: x1 + w / 2, y: 257, 'text-anchor': 'middle', 'class': 'svg-mono', style: 'font-size:13px;font-weight:700;fill:var(--text)' }, red,
        'sub_group_reduce_add = ' + SUMS[s]);
    });

    // combine through local memory
    var comb = S('g', { 'class': 'fade' }, svg);
    S('text', { x: 8, y: 302, 'class': 'svg-muted' }, comb, '__local scratch[get_sub_group_id()] (written by lane 0 of each sub-group)');
    [0, 1].forEach(function (s) {
      S('rect', { x: 16 + s * 60, y: 310, width: 52, height: 28, rx: 4, style: 'fill:color-mix(in srgb, var(--a-local) 25%, var(--surface));stroke:var(--a-local)' }, comb);
      S('text', { x: 42 + s * 60, y: 329, 'text-anchor': 'middle', 'class': 'svg-mono', style: 'font-size:12px;font-weight:700;fill:var(--text)' }, comb, SUMS[s]);
    });
    S('path', { d: 'M16 350 H608', style: 'stroke:var(--bad);stroke-width:2.5;stroke-dasharray:6 4' }, comb);
    S('text', { x: 608, y: 346, 'text-anchor': 'end', 'class': 'svg-mono', style: 'font-size:10px;fill:var(--bad);font-weight:700' }, comb, 'one barrier');
    var total = S('g', { 'class': 'fade' }, svg);
    S('rect', { x: 16, y: 362, width: 112, height: 32, rx: 6, style: 'fill:var(--good)' }, total);
    S('text', { x: 72, y: 383, 'text-anchor': 'middle', 'class': 'svg-mono', style: 'font-size:13px;font-weight:700;fill:#fff' }, total, 'total = ' + (SUMS[0] + SUMS[1]));
    S('text', { x: 140, y: 383, style: 'font-size:12px;fill:var(--text)' }, total, 'lid 0 adds 2 partials: 1 barrier instead of the tree’s 5');

    var steps = [
      { title: 'A work-group of 16 work-items', text: '<p>Each work-item holds one value <code>x</code>. So far, sharing data between work-items meant writing to <code>__local</code> memory and calling <code>barrier()</code>.</p><p>But the hardware doesn’t run 16 independent threads: it runs <b>SIMD groups</b> of lanes in lock-step (a warp on NVIDIA, a wavefront on AMD).</p>' },
      { sg: true, title: 'Sub-groups: the SIMD groups, made visible', api: 'get_sub_group_id()  get_sub_group_local_id()  get_sub_group_size()', text: '<p>A <b>sub-group</b> is OpenCL’s name for those hardware groups. Here the device made <b>two sub-groups of 8 lanes</b>. Real sizes are typically 8–64, chosen by the device.</p><p>Work-items in a sub-group can exchange values <b>directly through registers</b>: no local memory, no barrier.</p><p>Sub-groups are optional in OpenCL 3.0 (feature <code>__opencl_c_subgroups</code>) and <b>required in OpenCL 3.1</b>.</p>' },
      { sg: true, shuffle: true, title: 'sub_group_shuffle: read another lane’s value', api: 'int y = sub_group_shuffle(x, (lane + 1) % size);', text: '<p>Each lane asks for the value held by lane <code>(lane+1) % 8</code>, its right-hand neighbour, wrapping around inside its own sub-group.</p><p>This is the <code>cl_khr_subgroup_shuffle</code> extension, which is <b>core in OpenCL C 3.1</b>. The index can be different for every lane.</p>' },
      { sg: true, shuffle: true, rotate: true, title: 'sub_group_rotate (OpenCL C 3.1)', api: 'int y = sub_group_rotate(x, 1);', text: '<p>Rotating everyone by the same amount is so common that 3.1 gives it its own function (from <code>cl_khr_subgroup_rotate</code>). Same result, and the hardware can do it faster because the shift is the same for every lane.</p><p>3.1 also adds <code>sub_group_shuffle_up</code>/<code>_down</code>/<code>_xor</code> (relative shuffles).</p>' },
      { sg: true, reduce: true, title: 'sub_group_reduce_add: a whole sub-group in one call', api: 'int s = sub_group_reduce_add(x);', text: '<p>Every lane gets the sum of all 8 values in its sub-group: <b>' + SUMS[0] + '</b> and <b>' + SUMS[1] + '</b>. The hardware does it with shuffles internally, with no local memory and no barrier.</p><p>Also available: <code>_min</code>, <code>_max</code>, and prefix sums with <code>sub_group_scan_inclusive_add</code>.</p>' },
      { sg: true, reduce: true, combine: true, title: 'Combine the sub-group results', api: 'if (get_sub_group_local_id() == 0) scratch[get_sub_group_id()] = s;\nbarrier(CLK_LOCAL_MEM_FENCE);', text: '<p>Only <b>one value per sub-group</b> goes through local memory, followed by a single barrier.</p>' },
      { sg: true, reduce: true, combine: true, done: true, title: 'Work-item 0 finishes', api: 'if (lid == 0) out[get_group_id(0)] = scratch[0] + scratch[1];', text: '<p>The group total is <b>' + (SUMS[0] + SUMS[1]) + '</b>. The local-memory tree in Module 10 needed 16 local writes and 5 barriers; this needs 2 writes and 1 barrier.</p><p>This is the <code>group_sum</code> kernel in <code>09_modern/modern.cl</code>.</p>' }
    ];

    function render(i, s) {
      input.list.forEach(function (c, k) {
        var sg = Math.floor(k / SG);
        c.r.style.fill = s.sg ? 'color-mix(in srgb, var(--violet) ' + (sg ? 26 : 14) + '%, var(--surface))' : 'var(--surface-2)';
      });
      K.vis(groups, !!s.sg);
      K.vis(arrows, !!s.shuffle && !s.reduce);
      K.vis(shuf.g, !!s.shuffle && !s.reduce);
      shuf.list.forEach(function (c) { c.r.style.fill = 'color-mix(in srgb, var(--a-dev) 22%, var(--surface))'; });
      shufLabel.textContent = s.shuffle && !s.reduce ? (s.rotate ? 'y = sub_group_rotate(x, 1)   same result' : 'y = sub_group_shuffle(x, (lane + 1) % 8)') : '';
      K.vis(red, !!s.reduce);
      K.vis(comb, !!s.combine);
      K.vis(total, !!s.done);
    }
    new window.Stepper(node, { steps: steps, render: render, interval: 2400 });
  };
})();

/* dataflow.js - arrays travel host RAM -> PCIe bus -> device global memory,
 * get added by the compute units, and travel back. Ends with a time budget
 * that shows why transfers dominate simple kernels. */
(function () {
  'use strict';
  var K = window.AnimKit, S = K.S;
  var N = 8;
  var A = [1, 2, 3, 4, 5, 6, 7, 8], B = [10, 20, 30, 40, 50, 60, 70, 80];

  var STEPS = [
    { title: 'Data starts in host RAM', text: '<p>Your arrays <code>a</code> and <code>b</code> were filled by ordinary C code, so they live in the <b>host’s RAM</b>, attached to the CPU.</p><p>A discrete GPU has its <b>own separate memory</b> and can’t read host RAM directly at full speed. Data must be copied across.</p>' },
    { title: 'clCreateBuffer: reserve device memory', api: 'clCreateBuffer(ctx, CL_MEM_READ_ONLY, bytes, NULL, &err)', text: '<p>Creating buffers reserves space in the device’s <b>global memory</b>. The buffers are empty: nothing has been copied yet.</p>' },
    { title: 'Write a: host → device', api: 'clEnqueueWriteBuffer(q, buf_a, CL_TRUE, 0, bytes, a, 0, NULL, NULL)', text: '<p>The values of <code>a</code> cross the <b>PCIe bus</b>. It is the narrowest pipe in the system: typically <b>16 to 32 GB/s</b>.</p><p>Watch them go one after another: the bus moves data in sequence.</p>', hold: 1.4 },
    { title: 'Write b: host → device', api: 'clEnqueueWriteBuffer(q, buf_b, CL_TRUE, 0, bytes, b, 0, NULL, NULL)', text: '<p>Same for <code>b</code>. For 1 million floats (4 MB per array), the two writes take about <b>0.25 ms each</b> on a 16 GB/s link.</p>', hold: 1.4 },
    { title: 'The kernel runs entirely on the device', api: 'clEnqueueNDRangeKernel(q, kernel, 1, NULL, &global, NULL, 0, NULL, NULL)', text: '<p>The compute units read <code>a</code> and <code>b</code> from global memory and write <code>c</code>, all <b>inside the device</b>. GPU memory is far faster than the bus: typically <b>300 to 1000+ GB/s</b>.</p><p>All 8 elements are computed at once.</p>' },
    { title: 'Read c: device → host', api: 'clEnqueueReadBuffer(q, buf_c, CL_TRUE, 0, bytes, c, 0, NULL, NULL)', text: '<p>The result has to cross the bus again to reach host RAM before your C code can print it.</p>', hold: 1.4 },
    { title: 'Where did the time go?', text: '<p>For vector addition of 1M floats on a typical discrete GPU, the kernel itself is tiny (≈0.03 ms). The <b>copies take about 25× longer</b> (≈0.75 ms).</p><p><b>Lesson:</b> move data to the device once, run <i>many</i> kernels on it, and copy back only the final result. Simple one-shot kernels often aren’t worth a GPU at all.</p>' }
  ];

  K.registry.dataflow = function (node) {
    var f = K.frame(node, 'Data flow: host RAM → device memory → back');
    var svg = K.svgRoot(f.stage, 640, 340, 'Arrays moving between host and device memory');

    function panel(x, y, w, h, title, sub, color) {
      var g = S('g', null, svg);
      S('rect', { x: x, y: y, width: w, height: h, rx: 10, 'class': 'svg-box', style: 'stroke:' + color + ';stroke-width:2' }, g);
      S('text', { x: x + 10, y: y + 20, style: 'font-weight:700;font-size:13px;fill:' + color }, g, title);
      S('text', { x: x + 10, y: y + 36, 'class': 'svg-muted' }, g, sub);
      return g;
    }
    panel(8, 8, 190, 222, 'HOST RAM', 'next to the CPU', 'var(--a-host)');
    panel(338, 8, 180, 222, 'DEVICE MEMORY', 'global memory (VRAM)', 'var(--a-dev)');
    var cu = panel(530, 8, 102, 222, 'COMPUTE', 'units', 'var(--a-local)');
    var cuBoxes = [];
    for (var i = 0; i < 4; i++) cuBoxes.push(S('rect', { x: 544, y: 54 + i * 40, width: 74, height: 30, rx: 6, 'class': 'fade', style: 'fill:var(--surface-2);stroke:var(--a-local)' }, cu));
    // bus
    S('rect', { x: 198, y: 104, width: 140, height: 30, style: 'fill:var(--surface-2);stroke:var(--a-mem);stroke-width:2' }, svg);
    S('text', { x: 268, y: 96, 'text-anchor': 'middle', style: 'font-weight:700;font-size:12px;fill:var(--a-mem)' }, svg, 'PCIe bus');
    S('text', { x: 268, y: 152, 'text-anchor': 'middle', 'class': 'svg-muted' }, svg, '≈16–32 GB/s (slow)');
    S('text', { x: 524, y: 246, 'text-anchor': 'middle', 'class': 'svg-muted' }, svg, '≈500 GB/s (fast)');
    S('path', { d: 'M518 130 h12', style: 'stroke:var(--a-dev);stroke-width:6' }, svg);

    var rows = { a: 60, b: 110, c: 160 };
    var host = {}, dev = {}, devOutline = [];
    ['a', 'b', 'c'].forEach(function (n) {
      S('text', { x: 18, y: rows[n] + 30, 'class': 'svg-text svg-mono' }, svg, n);
      S('text', { x: 348, y: rows[n] + 30, 'class': 'svg-text svg-mono' }, svg, n);
      host[n] = []; dev[n] = [];
      for (var k = 0; k < N; k++) {
        var hg = S('g', null, svg);
        var hr = S('rect', { x: 34 + k * 20, y: rows[n] + 16, width: 18, height: 20, rx: 3, 'class': 'fade', style: 'fill:var(--a-idle)' }, hg);
        var ht = S('text', { x: 43 + k * 20, y: rows[n] + 30, 'text-anchor': 'middle', style: 'font-size:9px;fill:#fff;font-weight:700' }, hg, '');
        host[n].push({ r: hr, t: ht });
        var dg = S('g', { 'class': 'fade' }, svg);
        var dr = S('rect', { x: 364 + k * 19, y: rows[n] + 16, width: 17, height: 20, rx: 3, 'class': 'fade', style: 'fill:var(--a-idle)' }, dg);
        var dt = S('text', { x: 372.5 + k * 19, y: rows[n] + 30, 'text-anchor': 'middle', 'class': 'fade', style: 'font-size:9px;fill:#fff;font-weight:700' }, dg, '');
        dev[n].push({ r: dr, t: dt });
        devOutline.push(dg);
      }
    });
    // flying packets (one set reused per transfer)
    var packets = [];
    for (var p = 0; p < N; p++) {
      var g = S('g', { 'class': 'mover', style: 'opacity:0' }, svg);
      S('rect', { x: 0, y: 0, width: 18, height: 20, rx: 3, style: 'fill:var(--a-mem)' }, g);
      var t = S('text', { x: 9, y: 14, 'text-anchor': 'middle', style: 'font-size:9px;fill:#fff;font-weight:700' }, g, '');
      packets.push({ g: g, t: t });
    }
    // time budget chart
    var chart = S('g', { 'class': 'fade' }, svg);
    S('text', { x: 8, y: 256, style: 'font-weight:700;font-size:12px;fill:var(--text)' }, chart, 'Time budget, 1M floats (typical discrete GPU)');
    var bars = [['copy a, b in', 0.5, 'var(--a-mem)'], ['kernel', 0.03, 'var(--a-dev)'], ['copy c out', 0.25, 'var(--a-mem)']];
    var x0 = 110, scale = 600;
    bars.forEach(function (b, k) {
      S('text', { x: 8, y: 280 + k * 20, 'class': 'svg-muted', style: 'font-size:11px' }, chart, b[0]);
      S('rect', { x: x0, y: 269 + k * 20, width: Math.max(3, b[1] * scale), height: 14, rx: 3, style: 'fill:' + b[2] }, chart);
      S('text', { x: x0 + Math.max(3, b[1] * scale) + 6, y: 280 + k * 20, 'class': 'svg-muted', style: 'font-size:11px' }, chart, b[1] + ' ms');
    });

    function setCell(c, color, label, delay) {
      c.r.style.transitionDelay = (delay || 0) + 'ms';
      c.t.style.transitionDelay = (delay || 0) + 'ms';
      c.r.style.fill = color;
      c.t.textContent = label;
    }
    function transfer(fromArr, toArr, values, color, ms) {
      packets.forEach(function (pk, k) {
        var fr = fromArr[k].r, to = toArr[k].r;
        pk.t.textContent = values[k];
        pk.g.querySelector('rect').style.fill = color;
        pk.g.style.opacity = '1';
        K.fly(pk.g, +fr.getAttribute('x'), +fr.getAttribute('y'), +to.getAttribute('x'), +to.getAttribute('y'), k * ms);
      });
    }

    var stepper;
    function render(i) {
      var spd = stepper ? stepper.speed : 1;
      var stagger = 150 / spd, move = 900 / spd;
      var C = A.map(function (v, k) { return v + B[k]; });
      host.a.forEach(function (c, k) { setCell(c, 'var(--a-host)', A[k]); });
      host.b.forEach(function (c, k) { setCell(c, 'var(--a-host)', B[k]); });
      devOutline.forEach(function (g) { K.vis(g, i >= 1); });
      dev.a.forEach(function (c, k) { setCell(c, i >= 2 ? 'var(--a-mem)' : 'var(--a-idle)', i >= 2 ? A[k] : '', i === 2 ? k * stagger + move : 0); });
      dev.b.forEach(function (c, k) { setCell(c, i >= 3 ? 'var(--a-mem)' : 'var(--a-idle)', i >= 3 ? B[k] : '', i === 3 ? k * stagger + move : 0); });
      dev.c.forEach(function (c) { setCell(c, i >= 4 ? 'var(--a-dev)' : 'var(--a-idle)', ''); });
      dev.c.forEach(function (c, k) { c.t.textContent = i >= 4 ? C[k] : ''; });
      host.c.forEach(function (c, k) { setCell(c, i >= 5 ? 'var(--good)' : 'var(--a-idle)', i >= 5 ? C[k] : '', i === 5 ? k * stagger + move : 0); });
      cuBoxes.forEach(function (b) { b.style.fill = i === 4 ? 'var(--a-local)' : 'var(--surface-2)'; });
      packets.forEach(function (pk) { pk.g.style.opacity = '0'; });
      if (i === 2) transfer(host.a, dev.a, A, 'var(--a-mem)', stagger);
      if (i === 3) transfer(host.b, dev.b, B, 'var(--a-mem)', stagger);
      if (i === 5) transfer(dev.c, host.c, C, 'var(--good)', stagger);
      if (i === 2 || i === 3 || i === 5) {
        setTimeout(function () { if (stepper && stepper.i === i) packets.forEach(function (pk) { pk.g.style.opacity = '0'; }); }, N * stagger + move + 50);
      }
      K.vis(chart, i >= 6);
    }
    stepper = new window.Stepper(node, { steps: STEPS, render: render, interval: 2600 });
  };
})();

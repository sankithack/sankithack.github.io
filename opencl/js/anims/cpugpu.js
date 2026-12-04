/* cpugpu.js - vector addition: a CPU loop doing one element per tick versus
 * GPU work-items lighting up many at a time. Lanes are configurable. */
(function () {
  'use strict';
  var K = window.AnimKit, S = K.S;
  var N = 32;

  K.registry.cpugpu = function (node) {
    var title = node.getAttribute('data-title') || 'Kernel execution: CPU loop vs GPU work-items (c[i] = a[i] + b[i])';
    var f = K.frame(node, title, {
      options: '<label>GPU processing elements working at once <select data-k="lanes"><option>4</option><option selected>8</option><option>16</option><option>32</option></select></label>' +
               '<span class="muted small">32 elements to add. One addition = one time step, on either side.</span>'
    });
    var lanesSel = f.options.querySelector('select');
    var svg = K.svgRoot(f.stage, 640, 300, 'CPU computes one element at a time while GPU work-items compute many at once');
    var cw = 18.5, x0 = 22;

    S('text', { x: 8, y: 22, style: 'font-weight:700;font-size:13px;fill:var(--a-host)' }, svg, 'CPU: one core runs a loop');
    S('text', { x: 8, y: 40, 'class': 'svg-muted svg-mono' }, svg, 'for (int i = 0; i < 32; i++) c[i] = a[i] + b[i];');
    var cpuCells = [], gpuCells = [];
    for (var k = 0; k < N; k++) {
      cpuCells.push(S('rect', { x: x0 + k * cw, y: 70, width: cw - 3, height: 26, rx: 3, 'class': 'fade', style: 'fill:var(--a-idle)' }, svg));
      S('text', { x: x0 + k * cw + (cw - 3) / 2, y: 110, 'text-anchor': 'middle', 'class': 'svg-muted', style: 'font-size:8px' }, svg, k);
    }
    var cpuPtr = S('g', { 'class': 'mover' }, svg);
    S('path', { d: 'M0 0 l6 -10 h-12 z', style: 'fill:var(--a-host)' }, cpuPtr);
    S('text', { x: 0, y: -14, 'text-anchor': 'middle', 'class': 'svg-mono', style: 'font-size:10px;fill:var(--a-host);font-weight:700' }, cpuPtr, 'i');
    var cpuStat = S('text', { x: 632, y: 22, 'text-anchor': 'end', 'class': 'svg-text', style: 'font-weight:700' }, svg, '');

    S('text', { x: 8, y: 150, style: 'font-weight:700;font-size:13px;fill:var(--a-dev)' }, svg, 'GPU: 32 work-items, each runs the kernel once');
    S('text', { x: 8, y: 168, 'class': 'svg-muted svg-mono' }, svg, 'size_t i = get_global_id(0);  c[i] = a[i] + b[i];');
    for (k = 0; k < N; k++) {
      gpuCells.push(S('rect', { x: x0 + k * cw, y: 190, width: cw - 3, height: 26, rx: 3, 'class': 'fade', style: 'fill:var(--a-idle)' }, svg));
      S('text', { x: x0 + k * cw + (cw - 3) / 2, y: 230, 'text-anchor': 'middle', 'class': 'svg-muted', style: 'font-size:8px' }, svg, k);
    }
    var laneBox = S('rect', { x: x0 - 3, y: 185, width: 0, height: 36, rx: 5, 'class': 'fade', style: 'fill:none;stroke:var(--a-dev);stroke-width:2.5' }, svg);
    var gpuStat = S('text', { x: 632, y: 150, 'text-anchor': 'end', 'class': 'svg-text', style: 'font-weight:700' }, svg, '');
    var legend = S('g', null, svg);
    [['var(--a-idle)', 'waiting'], ['var(--a-mem)', 'computing now'], ['var(--good)', 'done']].forEach(function (l, j) {
      S('rect', { x: 8 + j * 140, y: 262, width: 14, height: 14, rx: 3, style: 'fill:' + l[0] }, legend);
      S('text', { x: 28 + j * 140, y: 274, 'class': 'svg-muted', style: 'font-size:12px' }, legend, l[1]);
    });
    var verdict = S('text', { x: 632, y: 274, 'text-anchor': 'end', 'class': 'svg-text fade', style: 'font-weight:700;fill:var(--good)' }, svg, '');

    function makeSteps(P) {
      var gpuTicks = Math.ceil(N / P);
      var steps = [{ t: 0, title: 'Two ways to add 32 pairs of numbers', text: '<p>Top: a normal C <code>for</code> loop on one CPU core. It must do element 0, then 1, then 2… <b>serially</b>.</p><p>Bottom: an OpenCL kernel launched with 32 <b>work-items</b>. Each work-item handles one element, and the GPU runs <b>' + P + '</b> of them at the same moment.</p>' }];
      var ts = [], t;
      for (t = 1; t <= Math.min(N - 1, gpuTicks + 1); t++) ts.push(t);
      for (t = ts[ts.length - 1] + 4; t < N; t += 4) ts.push(t);   // jump ahead once the GPU is done
      ts.forEach(function (t) {
        var text = t <= gpuTicks
          ? '<p>The CPU finishes element ' + (t - 1) + '. In the same step, GPU work-items ' + ((t - 1) * P) + '–' + (Math.min(N, t * P) - 1) +
            ' all compute their element <b>simultaneously</b>.</p><p>They all run the <i>same</i> instruction on <i>different</i> data: <b>data parallelism</b>.</p>'
          : '<p>The GPU finished after ' + gpuTicks + ' steps. The CPU is still looping: it has just done element ' + (t - 1) + ' of ' + (N - 1) + '.</p>';
        steps.push({ t: t, title: 'Time step ' + t, text: text });
      });
      steps.push({ t: N, title: 'Done: ' + N + ' steps vs ' + gpuTicks, text: '<p>The CPU loop needed <b>' + N + ' steps</b>; the GPU needed <b>' + gpuTicks + '</b>: a ' + Math.round(N / gpuTicks) + '× speedup with ' + P + ' lanes.</p><p>Real GPUs have <b>thousands</b> of lanes, so for millions of elements the gap is huge. (A real CPU core is faster per step and has SIMD too, but it can’t match thousands of lanes on data-parallel work.)</p>' });
      return steps;
    }

    function render(i, step) {
      var P = +lanesSel.value, t = step.t, gpuTicks = Math.ceil(N / P);
      cpuCells.forEach(function (c, k) { c.style.fill = k < t - 1 ? 'var(--good)' : (k === t - 1 ? 'var(--a-mem)' : 'var(--a-idle)'); });
      if (t >= N) cpuCells.forEach(function (c) { c.style.fill = 'var(--good)'; });
      K.moveTo(cpuPtr, x0 + Math.max(0, Math.min(N - 1, t - 1)) * cw + (cw - 3) / 2, 66);
      cpuPtr.style.opacity = t === 0 || t >= N ? '0' : '1';
      gpuCells.forEach(function (c, k) {
        var tick = Math.floor(k / P) + 1;
        c.style.fill = tick < t || t > gpuTicks ? 'var(--good)' : (tick === t ? 'var(--a-mem)' : 'var(--a-idle)');
      });
      if (t >= 1 && t <= gpuTicks) {
        laneBox.setAttribute('x', x0 - 3 + (t - 1) * P * cw);
        laneBox.setAttribute('width', Math.min(P, N - (t - 1) * P) * cw + 3);
        laneBox.style.opacity = '1';
      } else laneBox.style.opacity = '0';
      cpuStat.textContent = t === 0 ? 'step 0' : 'step ' + Math.min(t, N) + (t >= N ? ' ✓ done' : '');
      gpuStat.textContent = t === 0 ? 'step 0' : 'step ' + Math.min(t, gpuTicks) + (t >= gpuTicks ? ' ✓ done' : '');
      verdict.textContent = t >= N ? 'GPU: ' + gpuTicks + ' steps, CPU: ' + N + ' steps' : '';
    }

    var stepper = new window.Stepper(node, { steps: makeSteps(+lanesSel.value), render: render, interval: 900 });
    lanesSel.addEventListener('change', function () { stepper.setSteps(makeSteps(+lanesSel.value)); });
  };
})();

/* sync.js - two Module 9 animations:
 *   barrier: work-items run at different speeds and wait at a barrier
 *   queues:  the same command graph in an in-order vs an out-of-order queue */
(function () {
  'use strict';
  var K = window.AnimKit, S = K.S;

  K.registry.barrier = function (node) {
    var f = K.frame(node, 'barrier(): every work-item in the group waits for the slowest');
    var svg = K.svgRoot(f.stage, 640, 300, 'Work-items arriving at a barrier');
    var D = [2, 5, 3, 4, 2, 3]; // ticks each work-item needs for phase 1
    var BX = 310, SX = 60, EX = 556;
    S('text', { x: SX, y: 20, 'class': 'svg-muted' }, svg, 'phase 1: write my value to __local memory');
    S('text', { x: BX + 20, y: 20, 'class': 'svg-muted' }, svg, 'phase 2: read a neighbour’s value');
    var bar = S('rect', { x: BX - 4, y: 28, width: 8, height: 250, rx: 3, 'class': 'fade', style: 'fill:var(--bad)' }, svg);
    var barLabel = S('text', { x: BX, y: 294, 'text-anchor': 'middle', 'class': 'svg-mono', style: 'font-size:11px;font-weight:700;fill:var(--bad)' }, svg, 'barrier(CLK_LOCAL_MEM_FENCE)');
    var runners = D.map(function (d, k) {
      var y = 50 + k * 40;
      S('text', { x: 8, y: y + 5, 'class': 'svg-mono', style: 'font-size:11px;fill:var(--text)' }, svg, 'wi ' + k);
      S('path', { d: 'M' + SX + ' ' + y + ' H' + EX, style: 'stroke:var(--border);stroke-width:2' }, svg);
      var g = S('g', { 'class': 'mover' }, svg);
      var c = S('circle', { r: 11, 'class': 'fade', style: 'fill:var(--a-dev)' }, g);
      var t = S('text', { y: 4, 'text-anchor': 'middle', style: 'font-size:10px;fill:#fff;font-weight:700' }, g, k);
      var st = S('text', { x: EX + 8, y: y + 4, 'class': 'svg-muted', style: 'font-size:10px' }, svg, '');
      return { g: g, c: c, t: t, y: y, d: d, st: st };
    });
    var maxD = Math.max.apply(null, D);
    var steps = [{ t: 0, title: 'Six work-items in one work-group', text: '<p>Each work-item first writes a value into <code>__local</code> memory (phase 1), then reads a <b>neighbour’s</b> value (phase 2).</p><p>Work-items do <b>not</b> run in lock-step: some get delayed (cache misses, longer loops, scheduling), so they arrive at different times.</p>' }];
    for (var t = 1; t <= maxD; t++) steps.push({ t: t, title: 'Time ' + t, text: '<p>' + (D.filter(function (d) { return d <= t; }).length) + ' of 6 work-items have reached the barrier and are <b>waiting</b> (red). The rest are still in phase 1.</p>' + (t === 2 ? '<p>Without the barrier, work-item 0 would now read work-item 1’s slot, which hasn’t been written yet. That is a <b>race condition</b>, and it gives garbage.</p>' : '') });
    steps[steps.length - 1].text = '<p>The slowest work-item (wi 1) finally arrives. Now <b>all</b> six are at the barrier, and every local-memory write before it is guaranteed visible to the whole group.</p>';
    steps.push({ t: maxD, open: true, title: 'Barrier opens', text: '<p>All work-items in the group passed the barrier together. Phase 2 can safely read any neighbour’s value.</p>' });
    steps.push({ t: maxD + 2, open: true, title: 'Phase 2 done', text: '<p><b>Rules:</b> a barrier synchronizes only the work-items of <b>one work-group</b>, never the whole NDRange. And <b>every</b> work-item in the group must reach the same barrier: never put one inside an <code>if</code> that only some take, or the group hangs.</p>' });

    function render(i, s) {
      runners.forEach(function (r) {
        var x;
        if (!s.open) x = SX + (BX - 14 - SX) * Math.min(s.t, r.d) / r.d;
        else x = s.t > maxD ? EX : BX + 16;
        K.moveTo(r.g, x, r.y);
        var waiting = !s.open && s.t >= r.d;
        r.c.style.fill = waiting ? 'var(--bad)' : (s.t > maxD ? 'var(--good)' : 'var(--a-dev)');
        r.st.textContent = s.t > maxD ? 'done' : waiting ? 'waiting' : s.open ? 'released' : '';
      });
      bar.style.fill = s.open ? 'var(--good)' : 'var(--bad)';
      bar.style.opacity = s.open ? '.35' : '1';
      barLabel.style.fill = s.open ? 'var(--good)' : 'var(--bad)';
    }
    new window.Stepper(node, { steps: steps, render: render, interval: 1300 });
  };

  K.registry.queues = function (node) {
    var f = K.frame(node, 'In-order vs out-of-order queue (events.c)');
    var svg = K.svgRoot(f.stage, 640, 330, 'Timelines for in-order and out-of-order queues');
    var CMDS = [
      { n: 'write A', d: 2, deps: [], c: 'var(--a-mem)' },
      { n: 'write B', d: 2, deps: [], c: 'var(--a-mem)' },
      { n: 'scale A', d: 3, deps: [0], c: 'var(--a-dev)' },
      { n: 'scale B', d: 3, deps: [1], c: 'var(--a-dev)' },
      { n: 'add', d: 2, deps: [2, 3], c: 'var(--a-local)' },
      { n: 'read C', d: 2, deps: [4], c: 'var(--a-mem)' }
    ];
    // in-order: one after another
    var t = 0, inorder = CMDS.map(function (c) { var s = t; t += c.d; return { s: s, e: t }; });
    // out-of-order: start as soon as dependencies finish (assume 2 engines)
    var ooo = [];
    CMDS.forEach(function (c, k) {
      var s = 0;
      c.deps.forEach(function (d) { s = Math.max(s, ooo[d].e); });
      ooo.push({ s: s, e: s + c.d });
    });
    var TU = 30, X0 = 90;
    function lane(y, label, sched, rows) {
      S('text', { x: 8, y: y - 8, style: 'font-weight:700;font-size:12px;fill:var(--text)' }, svg, label);
      var bars = [];
      CMDS.forEach(function (c, k) {
        var row = rows ? rows[k] : 0;
        var g = S('g', { 'class': 'fade' }, svg);
        S('rect', { x: X0 + sched[k].s * TU, y: y + row * 26, width: c.d * TU - 3, height: 22, rx: 5, style: 'fill:' + c.c }, g);
        S('text', { x: X0 + sched[k].s * TU + 6, y: y + row * 26 + 15, style: 'font-size:10.5px;fill:#fff;font-weight:700' }, g, c.n);
        bars.push(g);
      });
      return bars;
    }
    var axis = S('g', null, svg);
    for (var k = 0; k <= 14; k++) {
      S('path', { d: 'M' + (X0 + k * TU) + ' 40 V300', style: 'stroke:var(--border);stroke-width:1' }, axis);
      S('text', { x: X0 + k * TU, y: 318, 'text-anchor': 'middle', 'class': 'svg-muted', style: 'font-size:10px' }, axis, k);
    }
    S('text', { x: 8, y: 318, 'class': 'svg-muted', style: 'font-size:10px' }, axis, 'time →');
    var A = lane(60, 'In-order', inorder, null);
    var B = lane(170, 'Out-of-order + events', ooo, [0, 1, 0, 1, 0, 0]);
    var endA = S('text', { x: X0 + 14 * TU, y: 100, 'text-anchor': 'end', 'class': 'fade', style: 'font-size:12px;font-weight:700;fill:var(--text)' }, svg, 'total 14');
    var endB = S('text', { x: X0 + 9 * TU + 8, y: 186, 'class': 'fade', style: 'font-size:12px;font-weight:700;fill:var(--good)' }, svg, 'total 9');

    var steps = [
      { show: 0, title: 'Six commands, with dependencies', text: '<p>From <code>events.c</code>: write A and B, scale each, add them, read the result. <b>scale A</b> only needs <b>write A</b>; <b>add</b> needs both scales; <b>read</b> needs <b>add</b>.</p><p>Each <code>clEnqueue…</code> call can return a <code>cl_event</code>, and accept a <b>wait list</b> of events it must wait for.</p>' },
      { show: 1, title: 'In-order queue', api: 'clCreateCommandQueue(ctx, dev, 0, &err)', text: '<p>In the default <b>in-order</b> queue every command waits for the previous one, even when it doesn’t need to. Simple and safe: no events required.</p>' },
      { show: 2, title: 'Out-of-order queue + event wait lists', api: 'clCreateCommandQueue(ctx, dev, CL_QUEUE_OUT_OF_ORDER_EXEC_MODE_ENABLE, &err)', text: '<p>With an <b>out-of-order</b> queue the runtime may start any command whose wait list is satisfied, so independent work (the two writes, the two scales) can <b>overlap</b>.</p><p>The catch: <b>you</b> must express every dependency with events, or commands may run in the wrong order.</p>' },
      { show: 2, title: 'Same result, less time', text: '<p>Here: 14 time units in order vs 9 out of order. In practice the overlap depends on the device. Many devices don’t support out-of-order queues at all (query <code>CL_DEVICE_QUEUE_PROPERTIES</code>). An alternative is <b>two in-order queues</b> plus events.</p>' }
    ];
    function render(i, s) {
      A.forEach(function (g, k) { g.style.transitionDelay = (s.show === 1 && i === 1 ? k * 180 : 0) + 'ms'; K.vis(g, s.show >= 1); });
      B.forEach(function (g, k) { g.style.transitionDelay = (s.show === 2 && i === 2 ? k * 180 : 0) + 'ms'; K.vis(g, s.show >= 2); });
      K.vis(endA, s.show >= 1);
      K.vis(endB, s.show >= 2);
    }
    new window.Stepper(node, { steps: steps, render: render, interval: 3000 });
  };
})();

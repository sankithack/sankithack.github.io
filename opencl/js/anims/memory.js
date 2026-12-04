/* memory.js - interactive memory hierarchy: click (or step to) private, local,
 * constant, global and host memory; a "ping" travels from a processing
 * element to that memory with a duration proportional to its latency. */
(function () {
  'use strict';
  var K = window.AnimKit, S = K.S;

  var LEVELS = [
    { key: 'private', name: 'Private memory', q: '__private (the default for kernel variables)', color: 'var(--a-priv)', ms: 140,
      scope: 'one work-item only', size: 'a few hundred bytes per work-item (registers)', lat: '≈1 cycle', speed: 5,
      text: 'Every ordinary variable inside a kernel (<code>float sum = 0;</code>, <code>size_t i</code>) is <b>private</b>. It normally lives in <b>registers</b> right next to the processing element: the fastest storage there is. Using too many registers lowers how many work-items fit on a compute unit.' },
    { key: 'local', name: 'Local memory', q: '__local', color: 'var(--a-local)', ms: 380,
      scope: 'all work-items in one work-group', size: '32–64 KiB per compute unit (CL_DEVICE_LOCAL_MEM_SIZE)', lat: '≈20–30 cycles', speed: 4,
      text: 'A small scratchpad <b>on the chip</b>, shared by the work-items of one work-group. You fill it yourself (usually from global memory), put a <code>barrier()</code>, then everyone reuses the data many times. This is the key to tiled matrix multiply and reductions. (CUDA calls it <i>shared memory</i>.)' },
    { key: 'constant', name: 'Constant memory', q: '__constant', color: 'var(--a-const)', ms: 520,
      scope: 'all work-items, read-only', size: '≥64 KiB (CL_DEVICE_MAX_CONSTANT_BUFFER_SIZE)', lat: 'fast when cached and all read the same address', speed: 3.5,
      text: 'A read-only region of global memory with its own cache. Ideal for small tables that <b>every</b> work-item reads, like filter weights: one read is <b>broadcast</b> to the whole group. If work-items read <i>different</i> constant addresses at once, the reads are serialized.' },
    { key: 'global', name: 'Global memory', q: '__global', color: 'var(--a-mem)', ms: 1500,
      scope: 'all work-items in all groups + the host (via buffers)', size: 'GBs (CL_DEVICE_GLOBAL_MEM_SIZE)', lat: '≈400–800 cycles', speed: 2,
      text: 'The device’s main memory (VRAM on a discrete GPU): huge, and with high <b>bandwidth</b> (hundreds of GB/s), but each access has a long <b>latency</b>. Buffers live here. GPUs hide the latency by switching to other work-items while one waits, so launch plenty of them.' },
    { key: 'host', name: 'Host memory', q: '(not visible to kernels)', color: 'var(--a-host)', ms: 2600,
      scope: 'the CPU; reached only through clEnqueueRead/WriteBuffer', size: 'GBs of system RAM', lat: 'microseconds per transfer, ≈16–32 GB/s over PCIe', speed: 1,
      text: 'Kernels <b>cannot</b> dereference host pointers. Data moves between host RAM and global memory only through commands like <code>clEnqueueWriteBuffer</code>, across the slowest link in the system. (Integrated GPUs share RAM with the CPU, and <code>CL_MEM_USE_HOST_PTR</code> / mapping can avoid copies there.)' }
  ];

  K.registry.memory = function (node) {
    var f = K.frame(node, 'Memory hierarchy: who can see what, and how fast');
    var svg = K.svgRoot(f.stage, 640, 400, 'OpenCL memory hierarchy diagram');
    var groups = {};
    function level(key) { var g = S('g', { 'class': 'fade', tabindex: 0, role: 'button', 'aria-label': key + ' memory: show details', style: 'cursor:pointer' }, svg); groups[key] = g; return g; }

    // host
    var gh = level('host');
    S('rect', { x: 6, y: 250, width: 112, height: 120, rx: 10, 'class': 'svg-box', style: 'stroke:var(--a-host);stroke-width:2.5' }, gh);
    S('text', { x: 62, y: 290, 'text-anchor': 'middle', style: 'font-weight:700;font-size:13px;fill:var(--a-host)' }, gh, 'HOST RAM');
    S('text', { x: 62, y: 308, 'text-anchor': 'middle', 'class': 'svg-muted' }, gh, 'CPU side');
    S('text', { x: 62, y: 340, 'text-anchor': 'middle', 'class': 'svg-muted' }, gh, 'PCIe →');
    S('path', { d: 'M118 320 H140', style: 'stroke:var(--a-host);stroke-width:5' }, svg);

    // device frame
    S('rect', { x: 140, y: 4, width: 496, height: 392, rx: 12, style: 'fill:none;stroke:var(--border);stroke-width:1.5;stroke-dasharray:6 4' }, svg);
    S('text', { x: 628, y: 20, 'text-anchor': 'end', 'class': 'svg-muted' }, svg, 'DEVICE');

    var pes = [];
    [150, 395].forEach(function (cx, c) {
      S('rect', { x: cx, y: 26, width: 232, height: 196, rx: 10, 'class': 'svg-panel' }, svg);
      S('text', { x: cx + 10, y: 44, style: 'font-weight:700;font-size:12px;fill:var(--text)' }, svg, 'Compute unit ' + c + ' (one work-group)');
      for (var p = 0; p < 4; p++) {
        var px = cx + 10 + p * 55;
        var pe = S('rect', { x: px, y: 54, width: 48, height: 70, rx: 6, 'class': 'svg-box' }, svg);
        S('text', { x: px + 24, y: 70, 'text-anchor': 'middle', 'class': 'svg-muted', style: 'font-size:10px' }, svg, 'work-item');
        pes.push({ x: px + 24, y: 90, el: pe });
        var gp = level('private');
        if (c + p > 0) gp.removeAttribute('tabindex');
        S('rect', { x: px + 6, y: 80, width: 36, height: 36, rx: 4, style: 'fill:var(--a-priv);opacity:.85' }, gp);
        S('text', { x: px + 24, y: 96, 'text-anchor': 'middle', style: 'font-size:9px;fill:#fff;font-weight:700' }, gp, 'private');
        S('text', { x: px + 24, y: 108, 'text-anchor': 'middle', style: 'font-size:8px;fill:#fff' }, gp, 'regs');
        (groups.privateAll = groups.privateAll || []).push(gp);
      }
      var gl = level('local');
      if (c > 0) gl.removeAttribute('tabindex');
      S('rect', { x: cx + 10, y: 140, width: 212, height: 66, rx: 8, style: 'fill:var(--a-local);opacity:.85' }, gl);
      S('text', { x: cx + 116, y: 170, 'text-anchor': 'middle', style: 'font-size:13px;fill:#fff;font-weight:700' }, gl, '__local memory');
      S('text', { x: cx + 116, y: 188, 'text-anchor': 'middle', style: 'font-size:10px;fill:#fff' }, gl, 'shared by this group, ~64 KiB');
      (groups.localAll = groups.localAll || []).push(gl);
    });
    var gc = level('constant');
    S('rect', { x: 150, y: 236, width: 477, height: 38, rx: 8, style: 'fill:var(--a-const);opacity:.85' }, gc);
    S('text', { x: 388, y: 260, 'text-anchor': 'middle', style: 'font-size:12px;fill:#fff;font-weight:700' }, gc, '__constant memory (cached, read-only, ≥64 KiB)');
    var gg = level('global');
    S('rect', { x: 150, y: 286, width: 477, height: 100, rx: 8, style: 'fill:var(--a-mem);opacity:.85' }, gg);
    S('text', { x: 388, y: 330, 'text-anchor': 'middle', style: 'font-size:15px;fill:#fff;font-weight:700' }, gg, '__global memory (VRAM)');
    S('text', { x: 388, y: 350, 'text-anchor': 'middle', style: 'font-size:11px;fill:#fff' }, gg, 'GBs · visible to every work-item and to the host via buffers');

    var ping = S('circle', { r: 8, 'class': 'mover', style: 'fill:var(--text);opacity:0;stroke:var(--surface);stroke-width:2' }, svg);
    var target = { 'private': [174, 98], local: [266, 172], constant: [266, 255], global: [266, 330], host: [62, 320] };

    var steps = [{ title: 'Four kinds of device memory', key: null, text: '<p>OpenCL gives you <b>four address spaces</b> on the device, plus the host’s own RAM. The closer a memory is to the processing element, the <b>faster and smaller</b> it is.</p><p>Step through, or click any part of the diagram (or Tab to it and press Enter).</p>' }];
    LEVELS.forEach(function (L) {
      steps.push({ title: L.name, key: L.key, api: L.q, hold: 1.5,
        text: '<p>' + L.text + '</p><table><tr><th>Visible to</th><td>' + L.scope + '</td></tr><tr><th>Typical size</th><td>' + L.size + '</td></tr><tr><th>Access time</th><td>' + L.lat + '</td></tr></table><p class="muted small">Watch the dot: its round trip time is proportional to latency (not to scale for host).</p>' });
    });
    steps.push({ title: 'Summary: speed vs size', key: 'all', text: '<table><tr><th>Memory</th><th>Speed</th><th>Size</th></tr>' + LEVELS.map(function (L) {
      return '<tr><td><span style="color:' + L.color + ';font-weight:700">' + L.name.replace(' memory', '') + '</span></td><td>' + '●'.repeat(L.speed) + '</td><td>' + L.size.split('(')[0] + '</td></tr>';
    }).join('') + '</table><p><b>Rule of thumb:</b> read from global memory once, keep reusing the data from private or local memory, and cross PCIe as rarely as possible.</p>' });

    var stepper;
    var pingTimer = null;
    function render(i, step) {
      var key = step.key;
      Object.keys(groups).forEach(function (k) {
        if (/All$/.test(k)) return;
        var list = k === 'private' ? groups.privateAll : k === 'local' ? groups.localAll : [groups[k]];
        list.forEach(function (g) { K.dim(g, key && key !== 'all' && key !== k); });
      });
      pes.forEach(function (p) { p.el.style.stroke = key === 'private' || !key ? '' : 'var(--border)'; });
      clearTimeout(pingTimer);
      ping.style.opacity = '0';
      if (key && key !== 'all') {
        var L = LEVELS.filter(function (l) { return l.key === key; })[0];
        var spd = stepper ? stepper.speed : 1;
        var ms = L.ms / spd;
        var from = [pes[0].x, pes[0].y];
        var to = target[key];
        ping.style.setProperty('--move-ms', ms + 'ms');
        ping.style.opacity = '1';
        K.fly(ping, from[0], from[1], to[0], to[1]);
        pingTimer = setTimeout(function () { K.fly(ping, to[0], to[1], from[0], from[1]); pingTimer = setTimeout(function () { ping.style.opacity = '0'; }, ms); }, ms + 60);
      }
    }
    stepper = new window.Stepper(node, { steps: steps, render: render, interval: 3600 });
    Object.keys(groups).forEach(function (k) {
      if (/All$/.test(k)) return;
      var list = k === 'private' ? groups.privateAll : k === 'local' ? groups.localAll : [groups[k]];
      var idx = 1 + LEVELS.map(function (l) { return l.key; }).indexOf(k);
      list.forEach(function (g) {
        g.addEventListener('click', function () { stepper.pause(); stepper.go(idx); });
        g.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); stepper.pause(); stepper.go(idx); } });
      });
    });
  };
})();

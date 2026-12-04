/* matmul.js - tiled matrix multiplication: one work-group computes one 4x4
 * tile of C. For each tile step it loads a tile of A and B into local memory,
 * waits at a barrier, accumulates 4 products per work-item, waits again. */
(function () {
  'use strict';
  var K = window.AnimKit, S = K.S;
  var N = 8, T = 4, CS = 19;
  var ROW0 = 0, COL0 = 4; // the work-group's output tile: rows 0-3, cols 4-7
  function a(r, k) { return (r + k) % 3; }
  function b(k, c) { return (2 * k + c) % 3; }

  K.registry.matmul = function (node) {
    var f = K.frame(node, 'Tiled matrix multiplication with local memory (8×8, TILE = 4)');
    var svg = K.svgRoot(f.stage, 640, 400, 'Tiled matrix multiplication');
    var AX = 14, AY = 214, BX = 196, BY = 34, CX = 196, CY = 214;

    function matrix(x, y, name, val, color) {
      var cells = [];
      S('text', { x: x, y: y - 8, style: 'font-weight:700;font-size:13px;fill:' + color }, svg, name);
      for (var r = 0; r < N; r++) for (var c = 0; c < N; c++) {
        var g = S('g', null, svg);
        var rect = S('rect', { x: x + c * CS, y: y + r * CS, width: CS - 2, height: CS - 2, rx: 2, 'class': 'fade', style: 'fill:var(--surface-2);stroke:var(--border)' }, g);
        var t = S('text', { x: x + c * CS + (CS - 2) / 2, y: y + r * CS + 13, 'text-anchor': 'middle', 'class': 'svg-mono', style: 'font-size:10px;fill:var(--text)' }, g, val ? val(r, c) : '');
        cells.push({ r: rect, t: t });
      }
      return cells;
    }
    var A = matrix(AX, AY, 'A', a, 'var(--a-host)');
    var B = matrix(BX, BY, 'B', b, 'var(--a-dev)');
    var C = matrix(CX, CY, 'C = A × B', null, 'var(--a-mem)');
    // the work-group's tile of C
    S('rect', { x: CX + COL0 * CS - 2, y: CY + ROW0 * CS - 2, width: T * CS + 2, height: T * CS + 2, rx: 4, style: 'fill:none;stroke:var(--a-mem);stroke-width:3' }, svg);
    S('text', { x: CX + COL0 * CS, y: CY + T * CS + 14, 'class': 'svg-muted', style: 'font-size:10px' }, svg, '↑ our group’s tile');
    // moving tile outlines
    var aOut = S('rect', { x: 0, y: 0, width: T * CS + 2, height: T * CS + 2, rx: 4, 'class': 'mover', style: 'fill:none;stroke:var(--a-host);stroke-width:3;opacity:0' }, svg);
    var bOut = S('rect', { x: 0, y: 0, width: T * CS + 2, height: T * CS + 2, rx: 4, 'class': 'mover', style: 'fill:none;stroke:var(--a-dev);stroke-width:3;opacity:0' }, svg);

    // local memory panel
    var LX = 384, LY = 34;
    S('rect', { x: LX, y: LY - 22, width: 250, height: 160, rx: 10, style: 'fill:var(--surface-2);stroke:var(--a-local);stroke-width:2' }, svg);
    S('text', { x: LX + 10, y: LY - 6, style: 'font-weight:700;font-size:12px;fill:var(--a-local)' }, svg, '__local memory (this work-group)');
    function tile(x, y, label) {
      S('text', { x: x, y: y + 6, 'class': 'svg-mono', style: 'font-size:11px;fill:var(--text)' }, svg, label);
      var cells = [];
      for (var r = 0; r < T; r++) for (var c = 0; c < T; c++) {
        var g = S('g', null, svg);
        var rect = S('rect', { x: x + c * 24, y: y + 14 + r * 24, width: 22, height: 22, rx: 3, 'class': 'fade', style: 'fill:var(--surface)' }, g);
        var t = S('text', { x: x + c * 24 + 11, y: y + 29 + r * 24, 'text-anchor': 'middle', 'class': 'svg-mono', style: 'font-size:11px;fill:var(--text)' }, g, '');
        cells.push({ r: rect, t: t });
      }
      return cells;
    }
    var TA = tile(LX + 12, LY + 2, 'tileA[4][4]');
    var TB = tile(LX + 130, LY + 2, 'tileB[4][4]');

    // work-group / barrier panel
    var WX = 384, WY = 214;
    S('rect', { x: WX, y: WY - 8, width: 250, height: 182, rx: 10, 'class': 'svg-panel' }, svg);
    S('text', { x: WX + 10, y: WY + 10, style: 'font-weight:700;font-size:12px;fill:var(--text)' }, svg, 'work-group: 16 work-items');
    var dots = [];
    for (var r = 0; r < T; r++) for (var c = 0; c < T; c++) dots.push(S('circle', { cx: WX + 30 + c * 26, cy: WY + 36 + r * 24, r: 9, 'class': 'fade', style: 'fill:var(--a-idle)' }, svg));
    var barrier = S('g', { 'class': 'fade' }, svg);
    S('rect', { x: WX + 136, y: WY + 22, width: 10, height: 96, rx: 3, style: 'fill:var(--bad)' }, barrier);
    S('text', { x: WX + 154, y: WY + 60, 'class': 'svg-mono', style: 'font-size:10px;fill:var(--bad);font-weight:700' }, barrier, 'barrier(');
    S('text', { x: WX + 154, y: WY + 74, 'class': 'svg-mono', style: 'font-size:10px;fill:var(--bad);font-weight:700' }, barrier, ' CLK_LOCAL_');
    S('text', { x: WX + 154, y: WY + 88, 'class': 'svg-mono', style: 'font-size:10px;fill:var(--bad);font-weight:700' }, barrier, ' MEM_FENCE)');
    var reads = S('text', { x: WX + 10, y: WY + 146, 'class': 'svg-text', style: 'font-size:12px' }, svg, '');
    var reads2 = S('text', { x: WX + 10, y: WY + 164, 'class': 'svg-muted', style: 'font-size:11px' }, svg, '');

    // steps
    var steps = [{ phase: 'intro', t: -1, title: 'One work-group = one tile of C', text: '<p>Each work-item computes one element of <code>C</code>: <code>C[r][c] = Σ<sub>k</sub> A[r][k] × B[k][c]</code>. A 4×4 <b>work-group</b> computes the orange 4×4 tile.</p><p>Naively, each work-item reads a whole row of A and column of B from slow <b>global memory</b>, and its neighbours read the very same values again. Tiling fixes that.</p>' }];
    for (var t = 0; t < N / T; t++) {
      steps.push({ phase: 'load', t: t, title: 'Tile step ' + (t + 1) + ': load tiles into local memory', text: '<p>Each of the 16 work-items copies <b>one</b> element of A and <b>one</b> of B into local memory:</p><p><code>tileA[ly][lx] = A[row*N + t*TILE + lx];<br>tileB[ly][lx] = B[(t*TILE + ly)*N + col];</code></p><p>That is 32 global reads for the whole group.</p>' });
      steps.push({ phase: 'barrier', t: t, title: 'barrier: wait until both tiles are loaded', text: '<p>No work-item may start multiplying until <b>all 16</b> have finished writing their element: otherwise it might read a slot a neighbour hasn’t filled yet.</p><p><code>barrier(CLK_LOCAL_MEM_FENCE)</code> stops everyone until the whole group arrives.</p>' });
      for (var k = 0; k < T; k++) {
        steps.push({ phase: 'compute', t: t, k: k, title: 'Compute k = ' + k + ' (from local memory)', text: '<p>Every work-item does <code>sum += tileA[ly][' + k + '] * tileB[' + k + '][lx];</code></p><p>Column ' + k + ' of tileA and row ' + k + ' of tileB are each used by 4 different work-items. That data <b>reuse</b> comes from fast local memory, not global.</p>' });
      }
      steps.push({ phase: 'barrier2', t: t, title: 'barrier: done with these tiles', text: '<p>A second barrier makes sure nobody overwrites the tiles with the <i>next</i> tile’s data while a slower work-item is still reading the current one.</p>' + (t === 0 ? '<p>Then the tiles slide one step: A’s tile moves right, B’s tile moves down.</p>' : '') });
    }
    steps.push({ phase: 'done', t: 1, title: 'Write the result: C tile complete', text: '<p>Each work-item writes its <code>sum</code> to <code>C</code> once. ✓</p><p><b>Global reads for this tile:</b> naive = 16 items × 16 reads = <b>256</b>; tiled = 2 tile steps × 32 = <b>64</b>, i.e. <b>4× fewer</b> (that factor equals TILE). With TILE = 16 on a real GPU, that’s 16× less global traffic.</p>' });

    function render(i, s) {
      var t = s.t;
      // tile outlines
      if (t >= 0) {
        K.moveTo(aOut, AX - 2 + t * T * CS, AY + ROW0 * CS - 2);
        K.moveTo(bOut, BX + COL0 * CS - 2, BY - 2 + t * T * CS);
        aOut.style.opacity = bOut.style.opacity = s.phase === 'done' ? '0' : '1';
      } else { aOut.style.opacity = bOut.style.opacity = '0'; K.moveTo(aOut, AX - 2, AY - 2); K.moveTo(bOut, BX + COL0 * CS - 2, BY - 2); }
      // highlight source cells
      A.forEach(function (cell, idx) {
        var r = Math.floor(idx / N), c = idx % N;
        var inTile = t >= 0 && s.phase !== 'done' && r >= ROW0 && r < ROW0 + T && c >= t * T && c < (t + 1) * T;
        cell.r.style.fill = inTile ? 'color-mix(in srgb, var(--a-host) 30%, var(--surface))' : (r < T && s.phase === 'intro' ? 'color-mix(in srgb, var(--a-host) 12%, var(--surface))' : 'var(--surface-2)');
      });
      B.forEach(function (cell, idx) {
        var r = Math.floor(idx / N), c = idx % N;
        var inTile = t >= 0 && s.phase !== 'done' && c >= COL0 && c < COL0 + T && r >= t * T && r < (t + 1) * T;
        cell.r.style.fill = inTile ? 'color-mix(in srgb, var(--a-dev) 30%, var(--surface))' : (c >= COL0 && s.phase === 'intro' ? 'color-mix(in srgb, var(--a-dev) 12%, var(--surface))' : 'var(--surface-2)');
      });
      // local tiles
      var showTile = t >= 0 && s.phase !== 'intro';
      TA.forEach(function (cell, idx) {
        var r = Math.floor(idx / T), c = idx % T;
        cell.t.textContent = showTile ? a(ROW0 + r, t * T + c) : '';
        var hot = s.phase === 'compute' && c === s.k;
        cell.r.style.transitionDelay = s.phase === 'load' ? (idx * 40) + 'ms' : '0ms';
        cell.r.style.fill = hot ? 'var(--a-host)' : (showTile ? 'color-mix(in srgb, var(--a-host) 25%, var(--surface))' : 'var(--surface)');
        cell.t.style.fill = hot ? '#fff' : 'var(--text)';
      });
      TB.forEach(function (cell, idx) {
        var r = Math.floor(idx / T), c = idx % T;
        cell.t.textContent = showTile ? b(t * T + r, COL0 + c) : '';
        var hot = s.phase === 'compute' && r === s.k;
        cell.r.style.transitionDelay = s.phase === 'load' ? (idx * 40) + 'ms' : '0ms';
        cell.r.style.fill = hot ? 'var(--a-dev)' : (showTile ? 'color-mix(in srgb, var(--a-dev) 25%, var(--surface))' : 'var(--surface)');
        cell.t.style.fill = hot ? '#fff' : 'var(--text)';
      });
      // partial sums in C
      var terms = s.phase === 'compute' ? t * T + s.k + 1 : s.phase === 'barrier2' || s.phase === 'done' ? (t + 1) * T : Math.max(0, t) * T;
      C.forEach(function (cell, idx) {
        var r = Math.floor(idx / N), c = idx % N;
        var mine = r >= ROW0 && r < ROW0 + T && c >= COL0 && c < COL0 + T;
        if (!mine) { cell.t.textContent = ''; return; }
        var sum = 0;
        for (var kk = 0; kk < terms; kk++) sum += a(r, kk) * b(kk, c);
        cell.t.textContent = terms ? sum : '';
        cell.r.style.fill = s.phase === 'done' ? 'color-mix(in srgb, var(--good) 35%, var(--surface))' : (s.phase === 'compute' ? 'color-mix(in srgb, var(--a-mem) 30%, var(--surface))' : 'var(--surface-2)');
      });
      // work-item dots + barrier
      var waiting = s.phase === 'barrier' || s.phase === 'barrier2';
      dots.forEach(function (d, idx) {
        d.style.transitionDelay = waiting ? (idx * 45) + 'ms' : '0ms';
        d.style.fill = waiting ? 'var(--bad)' : s.phase === 'load' ? 'var(--a-host)' : s.phase === 'compute' ? 'var(--a-mem)' : s.phase === 'done' ? 'var(--good)' : 'var(--a-idle)';
      });
      K.vis(barrier, waiting);
      var tilesDone = s.phase === 'intro' ? 0 : t + 1;
      reads.textContent = 'global reads so far (tiled): ' + (tilesDone * 32);
      reads2.textContent = 'naive kernel would need 256 for this tile';
    }
    new window.Stepper(node, { steps: steps, render: render, interval: 2200 });
  };
})();

/* ndrange.js - interactive NDRange: choose global and local sizes, see every
 * work-item's global ID and local ID, coloured by work-group, then step
 * through how the work-groups are handed to compute units. */
(function () {
  'use strict';
  var K = window.AnimKit;
  var HUES = ['#9cc7ff', '#ffc98f', '#a8e6a1', '#f6a8c8', '#c9b5ff', '#8fe0dc', '#ffe08a', '#ffb0a3', '#b9d98a', '#a7c4e8', '#e5b8f2', '#9fd9b5'];

  K.registry.ndrange = function (node) {
    var opts =
      '<label>Dimensions <select data-k="dims"><option value="1">1D</option><option value="2" selected>2D</option></select></label>' +
      '<label>Global size X <input type="number" data-k="gx" min="1" max="32" value="8"></label>' +
      '<label class="dim2">Global size Y <input type="number" data-k="gy" min="1" max="16" value="4"></label>' +
      '<label>Local size X <input type="number" data-k="lx" min="1" max="32" value="4"></label>' +
      '<label class="dim2">Local size Y <input type="number" data-k="ly" min="1" max="16" value="2"></label>' +
      '<label>Compute units <select data-k="cu"><option>1</option><option selected>2</option><option>4</option></select></label>' +
      '<span class="anim-msg" aria-live="polite"></span>';
    var f = K.frame(node, 'NDRange visualizer: work-items, work-groups and their IDs', { options: opts });
    var stage = f.stage;
    stage.innerHTML = '<div class="nd-grid" role="grid" aria-label="Work-items"></div>' +
      '<div class="nd-legend"></div>' +
      '<div class="cu-row" aria-label="Compute units"></div>' +
      '<div class="diagram nd-info" style="margin-top:10px" aria-live="polite"></div>';
    var grid = stage.querySelector('.nd-grid'), info = stage.querySelector('.nd-info');
    var legend = stage.querySelector('.nd-legend'), cuRow = stage.querySelector('.cu-row');
    var msg = f.options.querySelector('.anim-msg');
    var inputs = {};
    Array.prototype.forEach.call(f.options.querySelectorAll('[data-k]'), function (e) { inputs[e.getAttribute('data-k')] = e; });

    var cfg = null, cells = [], selected = null, stepper = null;

    function read() {
      var d = +inputs.dims.value;
      var c = {
        dims: d,
        gx: Math.max(1, Math.min(32, Math.floor(+inputs.gx.value) || 1)),
        gy: d === 2 ? Math.max(1, Math.min(16, Math.floor(+inputs.gy.value) || 1)) : 1,
        lx: Math.max(1, Math.floor(+inputs.lx.value) || 1),
        ly: d === 2 ? Math.max(1, Math.floor(+inputs.ly.value) || 1) : 1,
        cu: +inputs.cu.value
      };
      Array.prototype.forEach.call(f.options.querySelectorAll('.dim2'), function (l) { l.style.display = d === 2 ? '' : 'none'; });
      return c;
    }

    function validate(c) {
      if (c.gx % c.lx || c.gy % c.ly) {
        return 'Global size must be a multiple of local size in OpenCL 1.2 (' + c.gx + (c.dims === 2 ? '×' + c.gy : '') + ' vs ' +
          c.lx + (c.dims === 2 ? '×' + c.ly : '') + '). clEnqueueNDRangeKernel would return CL_INVALID_WORK_GROUP_SIZE (-54). Tip: round the global size up and add an if (id < n) check in the kernel.';
      }
      if (c.lx * c.ly > 256) return 'A work-group of ' + (c.lx * c.ly) + ' work-items is bigger than many devices allow (CL_DEVICE_MAX_WORK_GROUP_SIZE is often 256).';
      return '';
    }

    function build() {
      cfg = read();
      var err = validate(cfg);
      msg.textContent = err || ('✓ ' + (cfg.gx * cfg.gy) + ' work-items in ' + (cfg.gx / cfg.lx) * (cfg.gy / cfg.ly) + ' work-groups of ' + (cfg.lx * cfg.ly));
      msg.className = 'anim-msg ' + (err ? 'err' : 'ok');
      grid.innerHTML = '';
      cells = [];
      selected = null;
      if (err) { info.textContent = ''; legend.innerHTML = ''; cuRow.innerHTML = ''; if (stepper) stepper.setSteps([{ title: 'Invalid sizes', text: '<p>' + err + '</p>' }]); return; }
      var ngx = cfg.gx / cfg.lx, ngy = cfg.gy / cfg.ly;
      grid.style.gridTemplateColumns = 'repeat(' + cfg.gx + ', minmax(0, 1fr))';
      grid.style.maxWidth = Math.min(100, cfg.gx * 9) + '%';
      for (var y = 0; y < cfg.gy; y++) {
        for (var x = 0; x < cfg.gx; x++) {
          var gidx = Math.floor(x / cfg.lx), gidy = Math.floor(y / cfg.ly);
          var group = gidy * ngx + gidx;
          var cell = document.createElement('button');
          cell.type = 'button';
          cell.className = 'nd-cell';
          cell.style.background = HUES[group % HUES.length];
          // visible gap between work-groups
          cell.style.marginLeft = (x % cfg.lx === 0 && x) ? '5px' : '0';
          cell.style.marginTop = (y % cfg.ly === 0 && y) ? '5px' : '0';
          var w = { x: x, y: y, lx: x % cfg.lx, ly: y % cfg.ly, gxid: gidx, gyid: gidy, group: group };
          cell._w = w;
          cell.innerHTML = cfg.dims === 2 ? '<b>' + x + ',' + y + '</b>' + w.lx + ',' + w.ly : '<b>' + x + '</b>' + w.lx;
          cell.setAttribute('aria-label', 'Work-item global (' + x + (cfg.dims === 2 ? ', ' + y : '') + '), local (' + w.lx + (cfg.dims === 2 ? ', ' + w.ly : '') + '), group ' + group);
          cell.addEventListener('click', select.bind(null, cell));
          cell.addEventListener('focus', select.bind(null, cell));
          grid.appendChild(cell);
          cells.push(cell);
        }
      }
      legend.innerHTML = '<span>Each cell: <b style="font-family:var(--mono)">global ID</b> on top, local ID below. Colour = work-group.</span>';
      cuRow.innerHTML = '';
      for (var c = 0; c < cfg.cu; c++) cuRow.innerHTML += '<div class="cu"><b>Compute unit ' + c + '</b><span>idle</span></div>';
      select(cells[Math.min(cells.length - 1, cfg.lx + 1 + (cfg.dims === 2 ? cfg.gx * Math.min(cfg.gy - 1, cfg.ly) : 0))], true);
      if (stepper) stepper.setSteps(makeSteps());
    }

    function select(cell, quiet) {
      if (selected) selected.classList.remove('sel');
      selected = cell;
      cell.classList.add('sel');
      var w = cell._w, d2 = cfg.dims === 2;
      var ngx = cfg.gx / cfg.lx, ngy = cfg.gy / cfg.ly;
      function row(fn, a, b) { return '<span class="k">' + fn + '</span>(0) = ' + a + (d2 ? '   <span class="k">' + fn + '</span>(1) = ' + b : '') + '<br>'; }
      info.innerHTML = '<b>Selected work-item</b><br>' +
        row('get_global_id', w.x, w.y) + row('get_local_id', w.lx, w.ly) + row('get_group_id', w.gxid, w.gyid) +
        row('get_global_size', cfg.gx, cfg.gy) + row('get_local_size', cfg.lx, cfg.ly) + row('get_num_groups', ngx, ngy) +
        (d2 ? 'flat index = y × width + x = ' + w.y + ' × ' + cfg.gx + ' + ' + w.x + ' = <b>' + (w.y * cfg.gx + w.x) + '</b><br>' : '') +
        'check: group_id × local_size + local_id = ' + w.gxid + '×' + cfg.lx + '+' + w.lx + ' = ' + (w.gxid * cfg.lx + w.lx) + ' = global_id(0) ✓';
      if (quiet !== true) cell.focus({ preventScroll: true });
    }

    function makeSteps() {
      var ng = (cfg.gx / cfg.lx) * (cfg.gy / cfg.ly);
      var steps = [{ title: 'The whole NDRange', text: '<p>You launched <b>' + (cfg.gx * cfg.gy) + ' work-items</b> (global size ' + cfg.gx + (cfg.dims === 2 ? ' × ' + cfg.gy : '') + ') split into <b>' + ng + ' work-groups</b> of ' + cfg.lx + (cfg.dims === 2 ? ' × ' + cfg.ly : '') + '.</p><p>Click any cell to see what the ID functions return for it. Press Step to see how the device schedules the groups.</p>', run: [] }];
      for (var w = 0; w * cfg.cu < ng; w++) {
        var run = [];
        for (var c = 0; c < cfg.cu && w * cfg.cu + c < ng; c++) run.push(w * cfg.cu + c);
        steps.push({ title: 'Wave ' + (w + 1) + ': groups ' + run.join(', ') + ' run', run: run, wave: w,
          text: '<p>Each <b>compute unit</b> takes a whole work-group. The work-items <b>inside</b> a group run together on that compute unit and may share <code>__local</code> memory and meet at barriers.</p><p>' +
            (w === 0 ? 'Groups can run in <b>any order</b>, and work-items in <i>different</i> groups can’t synchronize with each other.' : 'Finished groups are done for good. A real device may also run more than one group per compute unit at once.') + '</p>' });
      }
      steps.push({ title: 'All work-groups finished', run: [], done: true, text: '<p>With ' + cfg.cu + ' compute unit(s) this launch took <b>' + Math.ceil(ng / cfg.cu) + ' waves</b>. Real GPUs have dozens of compute units and keep many groups in flight at once.</p><p>Try 4 compute units, or a different local size, and step again.</p>' });
      return steps;
    }

    function render(i, step) {
      if (!step || !step.run) return;
      var cuEls = cuRow.querySelectorAll('.cu span');
      cells.forEach(function (c) {
        var g = c._w.group;
        var running = step.run.indexOf(g) >= 0;
        var finished = step.done || (step.wave != null && g < step.wave * cfg.cu);
        c.classList.toggle('running', running);
        c.classList.toggle('idle', i > 0 && !running && !finished);
        c.style.opacity = finished && !step.done ? '.55' : '';
      });
      Array.prototype.forEach.call(cuEls, function (s, k) {
        s.textContent = step.run[k] != null ? 'running group ' + step.run[k] : (step.done ? 'done' : 'idle');
      });
    }

    Object.keys(inputs).forEach(function (k) { inputs[k].addEventListener('change', build); });
    build();
    stepper = new window.Stepper(node, { steps: makeSteps(), render: render, interval: 1600 });
  };
})();

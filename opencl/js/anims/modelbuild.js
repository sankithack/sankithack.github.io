/* modelbuild.js - four animations about making a model for the NPU:
 *   dgtools   the files each Qualcomm tool reads and writes
 *   dgconv    the example network: a 5 x 5 filter and a pixel shuffle
 *   dgquant   weights snapping to an 8-bit and a 4-bit grid
 *   dgphone   copying files to a phone, running, and fetching the result
 * Needs datagraph.js for the shared drawing helpers (K.dg). */
(function () {
  'use strict';
  var K = window.AnimKit, S = K.S, D = K.dg;
  var tint = D.tint, label = D.label, box = D.box, hot = D.hot, marker = D.marker, arrow = D.arrow;

  /* The same four numbers as cubic_weights() in the examples. */
  function cubic(t) { return [t * (-0.5 + t * (1 - 0.5 * t)), 1 + t * t * (-2.5 + 1.5 * t), t * (0.5 + t * (2 - 1.5 * t)), t * t * (-0.5 + 0.5 * t)]; }
  var LINE = [cubic(0.75).concat(0), [0].concat(cubic(0.25))];
  function weight(f, i) { return LINE[f >> 1][Math.floor(i / 5)] * LINE[f % 2][i % 5]; }
  var ROW = [10, 11, 12, 13, 14].map(function (i) { return weight(0, i); });   /* middle row of the first filter */
  function fix(v, n) { return (v < 0 ? '−' : '') + Math.abs(v).toFixed(n); }

  /* ---------- 1. the tool chain ---------- */
  K.registry.dgtools = function (node) {
    var f = K.frame(node, 'From ONNX file to phone: what each tool does');
    var svg = K.svgRoot(f.stage, 640, 372, 'Five files made one after another by the converter, the quantizer, the context binary generator and a packing step');
    var id = marker(svg);
    var b = [
      box(svg, 16, 20, 172, 58, '--a-host', 'upscaler.onnx', ['the trained network'], true),
      box(svg, 234, 20, 172, 58, '--a-host', 'upscaler.dlc', ['Qualcomm’s format'], true),
      box(svg, 452, 20, 172, 58, '--warn', 'upscaler_int8.dlc', ['8-bit weights'], true),
      box(svg, 452, 130, 172, 58, '--accent', 'upscaler.bin', ['context binary'], true),
      box(svg, 234, 130, 172, 58, '--a-mem', 'PipelineCache.bin', ['+ PipelineIdentifier.bin'], true),
      box(svg, 16, 130, 172, 58, '--violet', 'Your app', ['on the phone'])
    ];
    b[4].rect.style.strokeDasharray = '6 4';
    var a = [arrow(svg, id, 'M188 49 H230'), arrow(svg, id, 'M406 49 H448'), arrow(svg, id, 'M538 78 V126'), arrow(svg, id, 'M452 159 H410', '--warn', true), arrow(svg, id, 'M234 159 H192')];
    label(svg, 16, 222, 'Inside the file: five weights from one filter', { anchor: 'start', size: 12, fill: 'var(--muted)' });
    var cells = ROW.map(function (v, i) {
      var r = S('rect', { x: 16 + i * 122, y: 234, width: 116, height: 46, rx: 6, 'class': 'fade', style: 'stroke-width:1.5' }, svg);
      return { r: r, t: label(svg, 74 + i * 122, 262, '', { mono: true, size: 14, bold: true }) };
    });
    var how = label(svg, 16, 306, '', { anchor: 'start', size: 13, bold: true });
    var how2 = label(svg, 16, 328, '', { anchor: 'start', size: 12, fill: 'var(--muted)' });
    var code = ['3A 91', 'C0 07', '5E F2', '18 B4', '6D 2F'];
    var steps = [
      { n: 1, m: 'f', title: 'Start with the ONNX file', api: 'python3 make_model.py', text: '<p>The weights are 32-bit floats. The picture is stored as <b>batch, channels, height, width</b> (NCHW), the order PyTorch uses.</p>', a: '4 bytes per weight', b: 'Any machine can run this file, slowly' },
      { n: 2, m: 'f', title: 'Convert it', api: 'qairt-converter --input_network upscaler.onnx …', text: '<p>The converter reads the ONNX nodes and writes the same network in Qualcomm’s <b>DLC</b> format. The numbers don’t change.</p><p>Here you also ask for <b>batch, height, width, channels</b> (NHWC). That’s how pixels already sit in memory: R, G, B, R, G, B.</p>', a: 'Same numbers, new container', b: 'If the converter doesn’t know a node type, it stops here' },
      { n: 3, m: 'q', title: 'Quantize it', api: 'qairt-quantizer --input_list input_list.txt …', text: '<p>The quantizer runs your <b>calibration</b> frames, notes the smallest and largest value of every tensor, and picks a scale for each. Then it stores the weights as 8-bit integers.</p>', a: 'weight ≈ integer × 0.005921', b: '1 byte per weight' },
      { n: 4, m: 'x', title: 'Compile it for one chip', api: 'qnn-context-binary-generator …', text: '<p>This is the real compiler. It schedules the work for one NPU generation and writes a <b>context binary</b>.</p><p>You can’t read the weights any more, and a phone with another chip may refuse the file.</p>', a: 'NPU program for the chip you named', b: 'The bytes shown here are only an illustration' },
      { n: 5, m: 'x', pack: 1, title: 'Pack it for Vulkan', text: '<p>The context binary has to be wrapped in the 28-byte header and given an identifier.</p><p>Qualcomm’s public documentation <b>doesn’t name the tool</b> for this step. Ask Qualcomm, or whoever gives you the model, for these two files.</p>', a: '28-byte header + NPU program', b: 'The dashed step is the one without a public command' },
      { n: 6, m: 'x', title: 'Ship it', api: 'vkCreatePipelineCache(device, &info, NULL, &cache);', text: '<p>The app loads the two files. All the slow work is done, and the phone never sees the ONNX file.</p>', a: 'Ready to run', b: 'Make one pack for each chip you support' }
    ];
    function render(i, s) {
      b.forEach(function (g, k) { K.vis(g, k < s.n); hot(g, k === s.n - 1); });
      a.forEach(function (g, k) { K.vis(g, k < s.n - 1); });
      cells.forEach(function (c, k) {
        c.t.textContent = s.m === 'f' ? fix(ROW[k], 5) : s.m === 'q' ? String(Math.round(ROW[k] / (weight(0, 12) / 127))).replace('-', '−') : code[k];
        var col = s.m === 'f' ? '--a-host' : s.m === 'q' ? '--warn' : '--muted';
        c.r.style.fill = tint(col, 14); c.r.style.stroke = 'var(' + col + ')';
        c.t.style.fill = s.m === 'x' ? 'var(--muted)' : 'var(--text)';
      });
      how.textContent = s.a; how2.textContent = s.b;
      how.style.fill = s.pack ? 'var(--warn)' : 'var(--text)';
    }
    new window.Stepper(node, { steps: steps, render: render, interval: 3600 });
  };

  /* ---------- 2. the example network at work ---------- */
  K.registry.dgconv = function (node) {
    var f = K.frame(node, 'How the example network makes four pixels from one');
    var svg = K.svgRoot(f.stage, 640, 350, 'A five by five window over the small image, the filter weights, and the enlarged output');
    /* A 7 x 7 piece of one colour: bright on the left, dark on the right, with a slanted edge. */
    var src = [];
    for (var y = 0; y < 7; y++) for (var x = 0; x < 7; x++) src.push(x < 3.6 - (y - 3) * 0.5 ? 220 : 40);
    function grey(v) { return 'rgb(' + v + ',' + v + ',' + v + ')'; }
    function ink(v) { return v > 128 ? '#111' : '#fff'; }
    function out(px, py, fl) {
      var sum = 0;
      for (var i = 0; i < 25; i++) sum += weight(fl, i) * src[(py + Math.floor(i / 5) - 2) * 7 + px + i % 5 - 2];
      return Math.max(0, Math.min(255, Math.round(sum)));
    }
    var C = 28;
    label(svg, 16, 26, 'Small image', { anchor: 'start', size: 12, bold: true });
    src.forEach(function (v, i) {
      var cx = 16 + (i % 7) * C, cy = 38 + Math.floor(i / 7) * C;
      S('rect', { x: cx, y: cy, width: C - 1, height: C - 1, style: 'fill:' + grey(v) }, svg);
      S('text', { x: cx + C / 2, y: cy + C / 2 + 3.5, 'text-anchor': 'middle', 'class': 'svg-mono', style: 'font-size:11px;fill:' + ink(v) }, svg, String(v));
    });
    var win = S('rect', { x: 16 + C - 1, y: 38 + C - 1, width: 5 * C + 1, height: 5 * C + 1, rx: 3, 'class': 'mover', style: 'fill:none;stroke:var(--warn);stroke-width:3.5' }, svg);
    var mid = S('rect', { x: 16 + 3 * C, y: 38 + 3 * C, width: C - 1, height: C - 1, 'class': 'mover', style: 'fill:none;stroke:var(--good);stroke-width:3' }, svg);

    var filt = S('g', { 'class': 'fade' }, svg), FX = 234, W = 34;
    var fname = label(filt, FX, 26, '', { anchor: 'start', size: 12, bold: true });
    var wc = [];
    for (var i = 0; i < 25; i++) {
      var wx = FX + (i % 5) * W, wy = 38 + Math.floor(i / 5) * W;
      wc.push({ r: S('rect', { x: wx, y: wy, width: W - 1, height: W - 1, style: 'stroke:var(--border)' }, filt), t: label(filt, wx + W / 2, wy + W / 2 + 4, '', { mono: true, size: 11 }) });
    }
    label(filt, FX, 224, 'blue adds, red subtracts', { anchor: 'start', size: 11, fill: 'var(--muted)' });

    var OX = 448, O = 28;
    label(svg, OX, 26, 'Big image', { anchor: 'start', size: 12, bold: true });
    S('rect', { x: OX - 1, y: 37, width: 6 * O + 1, height: 6 * O + 1, style: 'fill:none;stroke:var(--border)' }, svg);
    var big = [];
    for (var j = 0; j < 36; j++) {
      var ox = j % 6, oy = Math.floor(j / 6), v = out(2 + (ox >> 1), 2 + (oy >> 1), (oy % 2) * 2 + ox % 2);
      var g = S('g', { 'class': 'fade' }, svg);
      S('rect', { x: OX + ox * O, y: 38 + oy * O, width: O - 1, height: O - 1, style: 'fill:' + grey(v) }, g);
      S('text', { x: OX + ox * O + O / 2, y: 38 + oy * O + O / 2 + 3.5, 'text-anchor': 'middle', 'class': 'svg-mono', style: 'font-size:11px;fill:' + ink(v) }, g, String(v));
      big.push(g);
    }
    var bwin = S('rect', { x: OX - 1, y: 37, width: 2 * O + 1, height: 2 * O + 1, rx: 3, 'class': 'mover', style: 'fill:none;stroke:var(--good);stroke-width:3' }, svg);
    var sum = label(svg, 16, 272, '', { anchor: 'start', size: 14, bold: true });
    var sum2 = label(svg, 16, 296, '', { anchor: 'start', size: 12, fill: 'var(--muted)' });
    var count = label(svg, 16, 330, '', { anchor: 'start', size: 12, fill: 'var(--muted)' });
    var names = ['top left', 'top right', 'bottom left', 'bottom right'];
    var steps = [
      { px: 3, py: 3, fl: -1, n: 0, title: 'One colour of a small image', text: '<p>Here’s a 7 × 7 corner with a slanted edge between bright (220) and dark (40). The network turns every pixel into a 2 × 2 block.</p>' },
      { px: 3, py: 3, w: 1, fl: -1, n: 0, title: 'Put a 5 × 5 window around a pixel', text: '<p>A <b>convolution</b> looks at a small window around each pixel. The <code>Pad</code> node repeats the border, so the window never falls off the image.</p>' },
      { px: 3, py: 3, w: 1, fl: 0, n: 1, title: 'Filter 1 makes the top-left pixel', text: '<p>Multiply each of the 25 pixels by the weight in the same place, and add everything up. That’s one output pixel.</p><p>The weights lean to the top left, because that’s where the new pixel sits.</p>' },
      { px: 3, py: 3, w: 1, fl: 1, n: 2, title: 'Filter 2 makes the top-right pixel', text: '<p>Same window, other weights. Now they lean to the right.</p><p>Negative weights make edges crisper. They can also push a result below 0 or above 255, so the <code>Clip</code> node cuts it off.</p>' },
      { px: 3, py: 3, w: 1, fl: 3, n: 4, title: 'Filters 3 and 4 finish the block', text: '<p>With three colours there are 4 × 3 = <b>12 filters</b>, so each input pixel gives 12 numbers.</p><p><code>DepthToSpace</code> then lays them out as 2 × 2 pixels. It only moves numbers.</p>' },
      { px: 4, py: 3, w: 1, fl: 3, n: 4, title: 'Slide the window and repeat', text: '<p>The same 12 filters are used for every pixel, which is why 900 weights are enough for a whole picture.</p><p>In OpenCL this would be an NDRange with one work-item per pixel.</p>' },
      { px: 4, py: 4, w: 0, fl: -1, all: 1, n: 0, title: 'The whole picture at once', text: '<p>The NPU does this for all 518,400 pixels in one dispatch. A trained upscaler has many such layers with a simple non-linear step between them, so it can learn far more than this formula.</p>' }
    ];
    function render(k, s) {
      K.vis(win, !!s.w); K.vis(mid, !s.all); K.vis(filt, s.fl >= 0); K.vis(bwin, s.fl >= 0);
      K.moveTo(win, (s.px - 3) * C, (s.py - 3) * C); K.moveTo(mid, (s.px - 3) * C, (s.py - 3) * C);
      K.moveTo(bwin, (s.px - 2) * 2 * O, (s.py - 2) * 2 * O);
      if (s.fl >= 0) {
        fname.textContent = 'Filter ' + (s.fl + 1) + ': ' + names[s.fl];
        wc.forEach(function (c, q) {
          var v = weight(s.fl, q);
          c.t.textContent = Math.abs(v) < 0.005 ? '0' : fix(v, 2).replace('0.', '.');
          c.r.style.fill = tint(v < 0 ? '--bad' : '--a-host', Math.min(70, Math.round(Math.abs(v) * (v < 0 ? 350 : 85)) + (Math.abs(v) < 0.005 ? 0 : 6)));
        });
      }
      big.forEach(function (g, q) {
        var ox = q % 6, oy = Math.floor(q / 6), fl = (oy % 2) * 2 + ox % 2, bx = ox >> 1, by = oy >> 1;
        var here = bx === s.px - 2 && by === s.py - 2, before = k === 5 && bx === 1 && by === 1;
        K.vis(g, !!s.all || before || (here && fl < s.n));
      });
      sum.textContent = s.fl >= 0 ? '25 multiplications, 1 sum = ' + out(s.px, s.py, s.fl) : s.all ? 'Pad, Conv, DepthToSpace, Clip' : '';
      sum2.textContent = s.fl >= 0 ? 'for the ' + names[s.fl] + ' pixel of the green block' : s.all ? 'four nodes, 900 weights, 4 KB' : '';
      count.textContent = s.all ? 'Within 1 of 255 of the OpenCL bicubic kernel on the whole test picture' : '';
    }
    new window.Stepper(node, { steps: steps, render: render, interval: 3400 });
  };

  /* ---------- 3. quantizing ---------- */
  K.registry.dgquant = function (node) {
    var f = K.frame(node, 'What 8 bits and 4 bits do to the weights');
    var svg = K.svgRoot(f.stage, 640, 360, 'Four weights on a number line, rounded to a fine grid and then to a coarse grid');
    var X0 = 84, PX = 600;   /* position of weight 0, pixels per 1.0 */
    var w = ROW.slice(0, 4), cols = ['--a-host', '--a-mem', '--accent', '--bad'], top = w[2];
    var Y = 96;
    label(svg, 16, 24, 'Four weights on a number line', { anchor: 'start', size: 12, bold: true });
    S('path', { d: 'M24 ' + Y + ' H616', style: 'stroke:var(--muted);stroke-width:1.5' }, svg);
    [0, 0.2, 0.4, 0.6, 0.8].forEach(function (t) { label(svg, X0 + t * PX, Y + 34, t.toFixed(1), { size: 11, fill: 'var(--muted)' }); });
    function grid(bits, h) {
      var n = (1 << (bits - 1)) - 1, s = top / n, d = '';
      for (var q = Math.ceil(-0.09 / s); q * s <= 0.87; q++) d += 'M' + (X0 + q * s * PX).toFixed(1) + ' ' + (Y - h) + ' V' + (Y + h) + ' ';
      return S('path', { d: d, 'class': 'fade', style: 'stroke:var(--warn);stroke-width:' + (bits === 8 ? 1 : 2) }, svg);
    }
    var g8 = grid(8, 8), g4 = grid(4, 16);
    var ghosts = w.map(function (v, i) { return S('circle', { cx: X0 + v * PX, cy: Y, r: 8, 'class': 'fade', style: 'fill:none;stroke:var(' + cols[i] + ');stroke-width:1.5;stroke-dasharray:3 2' }, svg); });
    var dots = w.map(function (v, i) { return S('circle', { cx: 0, cy: 0, r: 7, 'class': 'mover', style: 'fill:var(' + cols[i] + ');stroke:var(--surface);stroke-width:1.5' }, svg); });
    var rows = ['Float', 'Stored integer', 'Back to a weight', 'Error'], cell = [];
    rows.forEach(function (r, ri) {
      var ry = 172 + ri * 28;
      var rowLab = label(svg, 16, ry, r, { anchor: 'start', size: 12, fill: 'var(--muted)' });
      cell.push({ lab: rowLab, c: w.map(function (v, i) { return label(svg, 250 + i * 112, ry, '', { mono: true, size: 13, bold: ri === 1, fill: ri === 0 ? 'var(' + cols[i] + ')' : 'var(--text)' }); }) });
    });
    var line1 = label(svg, 16, 306, '', { anchor: 'start', size: 14, bold: true }), line2 = label(svg, 16, 332, '', { anchor: 'start', size: 12, fill: 'var(--muted)' });
    var steps = [
      { bits: 0, title: 'Weights are floats', text: '<p>These four come from the middle row of the first filter. Each takes 4 bytes, and multiplying floats costs the chip more area and energy than multiplying small integers.</p>', a: '32-bit floats: 3600 bytes, 28.58 dB' },
      { bits: 8, stay: 1, title: 'Pick a scale', text: '<p>An 8-bit signed integer reaches 127. So divide the largest weight by 127, and that’s the size of one step: the <b>scale</b>.</p><p>The thin lines are all the values that 8 bits can store.</p>', a: 'scale = 0.75201 / 127 = 0.005921' },
      { bits: 8, ints: 1, title: 'Round each weight to a step', text: '<p>Each dot moves to the nearest line, and only the integer is kept. The grid is so fine that you can hardly see the movement.</p>', a: '8 bits: 900 bytes, 28.58 dB', b: 'a quarter of the size, and no loss you can measure here' },
      { bits: 4, ints: 1, title: 'Now try only 4 bits', text: '<p>A 4-bit integer reaches 7, so one step is 18 times as big. The dots jump, and the smallest weight becomes <b>0</b>: the network forgets it.</p>', a: '4 bits: 450 bytes, 27.41 dB', b: 'half the size again, but 1.18 dB worse' },
      { bits: 8, ints: 1, title: 'Then run with integers only', text: '<p>The NPU multiplies 8-bit pixels by 8-bit weights, adds them in 32 bits, and scales the total once at the end.</p><p>The same thing happens to the values <i>between</i> layers. Their range depends on the pictures, which is why the quantizer needs calibration frames.</p>', a: 'sum of (integer × pixel), then × 0.005921', b: 'one scaling per output, not one per weight' }
    ];
    function render(i, s) {
      var n = s.bits ? (1 << (s.bits - 1)) - 1 : 0, sc = n ? top / n : 0;
      K.vis(g8, s.bits === 8); K.vis(g4, s.bits === 4);
      w.forEach(function (v, k) {
        var q = n ? Math.round(v / sc) : 0, back = s.ints ? q * sc : v;
        K.moveTo(dots[k], X0 + back * PX, Y); K.vis(ghosts[k], !!s.ints);
        cell[0].c[k].textContent = fix(v, 5);
        cell[1].c[k].textContent = s.ints ? fix(q, 0) : '';
        cell[2].c[k].textContent = s.ints ? fix(back, 5) : '';
        cell[3].c[k].textContent = s.ints ? Math.abs(back - v).toFixed(5) : '';
      });
      for (var r = 1; r < 4; r++) K.vis(cell[r].lab, !!s.ints);
      line1.textContent = s.a; line2.textContent = s.b || '';
      line1.style.fill = s.bits === 4 ? 'var(--bad)' : 'var(--text)';
    }
    new window.Stepper(node, { steps: steps, render: render, interval: 3400 });
  };

  /* ---------- 4. running on a phone ---------- */
  K.registry.dgphone = function (node) {
    var f = K.frame(node, 'Running it on a phone, step by step');
    var svg = K.svgRoot(f.stage, 640, 390, 'Files move from the PC to the phone over USB, run there, and the result comes back');
    var id = marker(svg);
    S('rect', { x: 10, y: 12, width: 236, height: 250, rx: 10, style: 'fill:' + tint('--a-host', 6) + ';stroke:var(--a-host);stroke-width:1.6' }, svg);
    label(svg, 128, 34, 'Your PC', { bold: true, size: 13 });
    S('rect', { x: 394, y: 12, width: 236, height: 250, rx: 22, style: 'fill:' + tint('--violet', 6) + ';stroke:var(--violet);stroke-width:1.6' }, svg);
    label(svg, 512, 34, 'Phone: /data/local/tmp', { bold: true, size: 13 });
    var usb = S('g', { 'class': 'fade' }, svg);
    var go = arrow(usb, id, 'M256 140 H384', '--good'), back = arrow(usb, id, 'M384 140 H256', '--good');
    var verb = label(usb, 320, 130, '', { mono: true, size: 12, bold: true });
    /* name, row, colour. Files on the phone use the same row, 384 pixels further right. */
    var defs = [['dg_probe', 0, '--accent'], ['dg_run', 1, '--accent'], ['PipelineCache.bin', 2, '--a-mem'], ['PipelineIdentifier.bin', 3, '--a-mem'], ['small.ppm', 4, '--a-dev'], ['big.ppm', 5, '--good']];
    function chip(d) {
      var g = S('g', { 'class': 'mover' }, svg), y = 48 + d[1] * 34;
      S('rect', { x: 28, y: y, width: 200, height: 28, rx: 6, style: 'fill:' + tint(d[2], 18) + ';stroke:var(' + d[2] + ');stroke-width:1.4' }, g);
      label(g, 128, y + 18.5, d[0], { mono: true, size: 12 });
      return g;
    }
    var pc = defs.map(chip), ph = defs.map(chip);
    S('rect', { x: 10, y: 276, width: 620, height: 104, rx: 8, style: 'fill:var(--surface-2);stroke:var(--border)' }, svg);
    var term = [0, 1, 2, 3].map(function (i) { return label(svg, 24, 300 + i * 22, '', { anchor: 'start', mono: true, size: 12 }); });
    var steps = [
      { pc: [0, 1], title: '1. Build for Android', text: '<p>The Android NDK contains a C compiler that runs on your PC and makes programs for the phone’s Arm processor.</p>', t: ['$ make android NDK=… VULKAN_INCLUDE=…'] },
      { pc: [0, 1], ph: [0], move: 1, verb: 'adb push', title: '2. Copy the probe over', text: '<p><code>adb</code> talks to the phone over USB. The folder <code>/data/local/tmp</code> is one where you may run your own programs, so no app is needed.</p>', t: ['$ adb push …/dg_probe /data/local/tmp/', '$ adb shell chmod +x /data/local/tmp/dg_probe'] },
      { pc: [0, 1], ph: [0], run: 0, title: '3. Ask the phone what it has', text: '<p>Look for the engine <b>neural (NPU)</b> with the operation <b>“Generic QNN”</b>.</p><p>If it isn’t listed, stop here and use the OpenCL fallback. A model file won’t help.</p>', t: ['$ adb shell /data/local/tmp/dg_probe', 'look for:  VK_QCOM_data_graph_model yes', '           engine neural (NPU) … "Generic QNN"'] },
      { pc: [0, 1, 2, 3, 4], title: '4. Get the model files', text: '<p>Build the model as shown above, or get the two files from your model supplier. They must be made for <b>this phone’s chip</b>.</p><p>The picture comes from the <code>upscale</code> example.</p>', t: ['PipelineCache.bin       the compiled network', 'PipelineIdentifier.bin  which network in the file', 'small.ppm               960 x 540 picture'] },
      { pc: [0, 1, 2, 3, 4], ph: [0, 1, 2, 3, 4], move: 1, verb: 'adb push', title: '5. Copy everything over', text: '<p>One command can push several files. The last argument is the folder on the phone.</p>', t: ['$ adb push …/dg_run PipelineCache.bin', '    PipelineIdentifier.bin small.ppm', '    /data/local/tmp/'] },
      { pc: [0, 1, 2, 3, 4], ph: [0, 1, 2, 3, 4, 5], run: 1, title: '6. Run the model', text: '<p>The GPU copies the picture in, the NPU enlarges it, and the GPU copies the result out.</p><p>If the driver rejects the model, the program says so and exits with code 2.</p>', t: ['$ chmod +x dg_run && ./dg_run PipelineCache.bin', '    PipelineIdentifier.bin small.ppm big.ppm', 'The model ran on the NPU. Wrote big.ppm'] },
      { pc: [0, 1, 2, 3, 4, 5], ph: [0, 1, 2, 3, 4, 5], home: 1, verb: 'adb pull', title: '7. Bring the picture back', text: '<p>Open <code>big.ppm</code> next to <code>bicubic.ppm</code>. With the example model they should look the same, because it uses the same formula. A trained model should look better.</p>', t: ['$ adb pull /data/local/tmp/big.ppm'] }
    ];
    var RIGHT = 384, was = [];
    function render(i, s) {
      var on = s.ph || [];
      defs.forEach(function (d, k) {
        K.vis(pc[k], s.pc.indexOf(k) >= 0);
        var here = on.indexOf(k) >= 0;
        K.vis(ph[k], here);
        if (!here) K.moveTo(ph[k], d[0] === 'big.ppm' ? RIGHT : 0, 0);
        else if (s.move && was.indexOf(k) < 0) K.fly(ph[k], 0, 0, RIGHT, 0);
        else K.moveTo(ph[k], RIGHT, 0);
        ph[k].firstChild.style.strokeWidth = s.run === k ? '3.5' : '1.4';
      });
      if (s.home) K.fly(pc[5], RIGHT, 0, 0, 0); else K.moveTo(pc[5], 0, 0);
      was = on;
      K.vis(usb, !!s.verb); K.vis(go, !!s.move); K.vis(back, !!s.home);
      verb.textContent = s.verb || '';
      term.forEach(function (t, k) { t.textContent = s.t[k] || ''; t.style.whiteSpace = 'pre'; });
    }
    new window.Stepper(node, { steps: steps, render: render, interval: 3600 });
  };
})();

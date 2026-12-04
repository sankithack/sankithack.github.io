/* imageproc.js - runs the same grayscale and box-blur maths as image.cl in
 * JavaScript, revealing the output one 16x16 work-group at a time, and shows
 * the blur's (2R+1)x(2R+1) neighbourhood for one work-item. */
(function () {
  'use strict';
  var K = window.AnimKit;
  var W = 160, H = 160, G = 16;

  function testPattern() {
    var px = new Uint8ClampedArray(W * H * 4);
    for (var y = 0; y < H; y++) for (var x = 0; x < W; x++) {
      var i = (y * W + x) * 4, checker = ((x >> 4) + (y >> 4)) & 1;
      px[i] = x * 255 / W; px[i + 1] = y * 255 / H; px[i + 2] = checker ? 220 : 40; px[i + 3] = 255;
      // a small white circle for fine detail
      var dx = x - 110, dy = y - 50;
      if (dx * dx + dy * dy < 220) { px[i] = px[i + 1] = px[i + 2] = 250; }
    }
    return px;
  }
  function grayscale(rgba) {
    var g = new Uint8ClampedArray(W * H);
    for (var i = 0; i < W * H; i++) g[i] = Math.round(0.299 * rgba[i * 4] + 0.587 * rgba[i * 4 + 1] + 0.114 * rgba[i * 4 + 2]);
    return g;
  }
  function boxBlur(src, R) {
    var out = new Uint8ClampedArray(W * H), side = 2 * R + 1;
    for (var y = 0; y < H; y++) for (var x = 0; x < W; x++) {
      var sum = 0;
      for (var dy = -R; dy <= R; dy++) {
        var yy = Math.min(H - 1, Math.max(0, y + dy));
        for (var dx = -R; dx <= R; dx++) sum += src[yy * W + Math.min(W - 1, Math.max(0, x + dx))];
      }
      out[y * W + x] = Math.floor(sum / (side * side));
    }
    return out;
  }
  function grayToRGBA(g) {
    var px = new Uint8ClampedArray(W * H * 4);
    for (var i = 0; i < W * H; i++) { px[i * 4] = px[i * 4 + 1] = px[i * 4 + 2] = g[i]; px[i * 4 + 3] = 255; }
    return px;
  }

  K.registry.imageproc = function (node) {
    var f = K.frame(node, 'Image kernels: grayscale, then box blur (one work-item per pixel)', {
      options: '<label>Blur radius R <input type="range" min="0" max="6" value="3" data-k="r" aria-label="Blur radius"> <output>3</output></label><span class="muted small">2D NDRange of 160 × 160 work-items in 16 × 16 work-groups</span>'
    });
    f.stage.innerHTML = '<div style="display:flex;gap:12px;flex-wrap:wrap;justify-content:center">' +
      ['input (RGBA)', 'grayscale kernel', 'box_blur kernel'].map(function (t, k) {
        return '<figure style="margin:0;text-align:center"><canvas width="' + W + '" height="' + H + '" style="width:180px;height:180px;image-rendering:pixelated;border:1px solid var(--border);border-radius:6px;background:var(--surface-2)" aria-label="' + t + '"></canvas><figcaption>' + t + '</figcaption></figure>';
      }).join('') + '</div>';
    var cv = f.stage.querySelectorAll('canvas');
    var ctx = Array.prototype.map.call(cv, function (c) { return c.getContext('2d'); });
    var range = f.options.querySelector('input'), outEl = f.options.querySelector('output');
    var rgba = testPattern(), gray = grayscale(rgba), blur = boxBlur(gray, 3);
    var full = [new ImageData(rgba, W, H), new ImageData(grayToRGBA(gray), W, H), new ImageData(grayToRGBA(blur), W, H)];
    var anim = null, stepper;

    function clear(k) { ctx[k].clearRect(0, 0, W, H); }
    function reveal(k, done) {
      // draw work-group tiles one wave at a time (4 compute units)
      var tiles = [], n = 0;
      for (var gy = 0; gy < H / G; gy++) for (var gx = 0; gx < W / G; gx++) tiles.push([gx, gy]);
      cancelAnimationFrame(anim);
      var per = 4 * (stepper ? stepper.speed : 1);
      (function frame() {
        for (var j = 0; j < per && n < tiles.length; j++, n++) {
          var t = tiles[n];
          ctx[k].putImageData(full[k], 0, 0, t[0] * G, t[1] * G, G, G);
        }
        if (n < tiles.length) anim = requestAnimationFrame(frame); else if (done) done();
      })();
    }
    function drawWindow(k, x, y, R, color) {
      var c = ctx[k];
      c.save();
      c.strokeStyle = color; c.lineWidth = 2;
      c.strokeRect(x - R - 0.5, y - R - 0.5, 2 * R + 2, 2 * R + 2);
      c.fillStyle = color;
      c.fillRect(x, y, 1.5, 1.5);
      c.restore();
    }
    var steps = [
      { title: 'The input image', text: '<p>A 160 × 160 RGBA test image: a red/green gradient, a blue checkerboard and a white dot. On the device it is a buffer of <code>uchar4</code>, 4 bytes per pixel.</p><p>We launch a <b>2D NDRange</b>: one work-item per pixel, <code>x = get_global_id(0)</code>, <code>y = get_global_id(1)</code>.</p>' },
      { title: 'grayscale: each work-item converts one pixel', api: 'gray[y*width + x] = 0.299f*R + 0.587f*G + 0.114f*B', hold: 1.6, text: '<p>Work-groups of 16 × 16 pixels are handed to compute units and fill in tile by tile, in no guaranteed order.</p><p>No work-item needs any other pixel, so there is no need for barriers or local memory. This kind of problem is called “embarrassingly parallel”.</p>' },
      { title: 'box_blur: each work-item averages a neighbourhood', api: 'out[y*width + x] = sum of (2R+1)² pixels / (2R+1)²', hold: 1.6, text: '<p>The blur reads the <b>grayscale output</b>, which stays on the device: the second kernel is simply enqueued after the first.</p><p>Each work-item reads (2R+1)² input pixels. Neighbouring work-items read <i>overlapping</i> pixels: a perfect candidate for <b>local-memory tiling</b>, just like matrix multiply.</p>' },
      { title: 'One work-item’s view', text: '<p>The orange square is the window read by the work-item at pixel (40, 50). At the image border, coordinates are <code>clamp()</code>-ed so no work-item reads outside the buffer.</p><p>Try the radius slider: the cost per pixel grows with (2R+1)². R = 6 means 169 reads per pixel.</p>' }
    ];
    function render(i) {
      cancelAnimationFrame(anim);
      ctx[0].putImageData(full[0], 0, 0);
      if (i === 0) { clear(1); clear(2); }
      if (i === 1) { clear(1); clear(2); reveal(1); }
      if (i === 2) { ctx[1].putImageData(full[1], 0, 0); clear(2); reveal(2); }
      if (i === 3) {
        ctx[1].putImageData(full[1], 0, 0); ctx[2].putImageData(full[2], 0, 0);
        var R = +range.value;
        drawWindow(1, 40, 50, R, '#f08a24');
        drawWindow(2, 40, 50, 0, '#f08a24');
      }
    }
    stepper = new window.Stepper(node, { steps: steps, render: render, interval: 2600 });
    range.addEventListener('input', function () {
      outEl.textContent = range.value;
      blur = boxBlur(gray, +range.value);
      full[2] = new ImageData(grayToRGBA(blur), W, H);
      stepper.go(stepper.i < 2 ? 3 : stepper.i);
    });
  };
})();

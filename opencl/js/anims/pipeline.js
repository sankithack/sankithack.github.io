/* pipeline.js - walks through every host API call of vector_add.c, highlighting
 * the matching line of code and drawing the OpenCL object it creates. */
(function () {
  'use strict';
  var K = window.AnimKit, S = K.S;

  var STEPS = [
    { title: 'Start: an ordinary C program', match: ['int main(void)', 'a[i] = (float)i;', 'b[i] = 2.0f * (float)i;'],
      text: '<p>Everything begins on the <b>host</b>: your normal C program running on the CPU. It fills two arrays <code>a</code> and <code>b</code> in ordinary RAM.</p><p>The <b>device</b> (the GPU) sits on the right. So far OpenCL knows nothing about our program. The next 13 steps change that.</p>' },
    { title: '1. Get a platform', match: ['clGetPlatformIDs(1'], api: 'clGetPlatformIDs(num_entries, platforms, &num_platforms)',
      text: '<p>A <b>platform</b> is one installed OpenCL driver: “NVIDIA CUDA”, “AMD APP”, “Intel OpenCL”, “PoCL”… A machine can have several.</p><p>We ask for <b>1</b> and get back an opaque handle, <code>cl_platform_id</code>. Nothing is allocated on the device yet.</p>' },
    { title: '2. Get a device', match: ['clGetDeviceIDs(platform, CL_DEVICE_TYPE_GPU', 'clGetDeviceIDs(platform, CL_DEVICE_TYPE_ALL'], api: 'clGetDeviceIDs(platform, CL_DEVICE_TYPE_GPU, 1, &device, NULL)',
      text: '<p>Ask the platform for a <b>device</b>: the actual hardware that will run our code. We prefer a GPU and fall back to any device type (e.g. a CPU).</p><p>A device is made of <b>compute units</b> (the small squares), each with many processing elements.</p>' },
    { title: '3. Create a context', match: ['clCreateContext('], api: 'clCreateContext(NULL, 1, &device, NULL, NULL, &err)',
      text: '<p>The <b>context</b> is the “workspace” that owns everything else we create: queues, buffers, programs, kernels. Objects from one context can’t be used in another.</p><p>From now on, functions that can fail return the error through the last argument, <code>&amp;err</code>.</p>' },
    { title: '4. Create a command queue', match: ['clCreateCommandQueue('], api: 'clCreateCommandQueue(context, device, 0, &err)',
      text: '<p>The host never calls the device directly. It <b>enqueues commands</b> (copy this, run that) into a <b>command queue</b>, and the device works through them.</p><p>Properties <code>0</code> = a default <b>in-order</b> queue: commands run one after another, in the order you enqueued them.</p>' },
    { title: '5. Create buffers', match: ['cl_mem buf_a', 'cl_mem buf_b', 'cl_mem buf_c'], api: 'clCreateBuffer(context, CL_MEM_READ_ONLY, bytes, NULL, &err)',
      text: '<p>A <b>buffer</b> (<code>cl_mem</code>) is a block of the device’s <b>global memory</b>. We need three: two inputs and one output, each <code>N × sizeof(float)</code> bytes.</p><p>The flags are promises about how the <i>kernel</i> will use them: <code>a</code> and <code>b</code> are read-only, <code>c</code> is write-only. They are still empty.</p>' },
    { title: '6. Create a program from source', match: ['load_text_file("vector_add.cl")', 'clCreateProgramWithSource('], api: 'clCreateProgramWithSource(context, 1, &source, NULL, &err)',
      text: '<p>The kernel is written in <b>OpenCL C</b> and stored as plain text in <code>vector_add.cl</code>. We read the file into a string and wrap it in a <b>program</b> object.</p><p>It is still just source code: it hasn’t been compiled.</p>' },
    { title: '7. Build the program', match: ['clBuildProgram('], api: 'clBuildProgram(program, 1, &device, "", NULL, NULL)',
      text: '<p>The driver <b>compiles</b> the source for this exact device, at run time. That is why one OpenCL program can run on GPUs from different vendors, CPUs and FPGAs.</p><p>If the kernel has a typo, this is where it fails. The <b>build log</b> then tells you the line and the reason (see Module 11).</p>' },
    { title: '8. Create a kernel object', match: ['clCreateKernel('], api: 'clCreateKernel(program, "vector_add", &err)',
      text: '<p>A program can contain many <code>__kernel</code> functions. <code>clCreateKernel</code> picks one <b>by name</b> and gives us a <code>cl_kernel</code> handle we can attach arguments to and launch.</p>' },
    { title: '9. Set the kernel arguments', match: ['clSetKernelArg(kernel'], api: 'clSetKernelArg(kernel, index, size, &value)',
      text: '<p>The kernel’s parameters are filled in <b>one by one, by position</b>: 0 → <code>a</code>, 1 → <code>b</code>, 2 → <code>c</code>, 3 → <code>n</code>.</p><p>For buffers you pass the <i>address of the</i> <code>cl_mem</code> handle and <code>sizeof(cl_mem)</code>. For plain values you pass the value’s address and size.</p>' },
    { title: '10. Copy the inputs to the device', match: ['clEnqueueWriteBuffer(queue'], api: 'clEnqueueWriteBuffer(queue, buf_a, CL_TRUE, 0, bytes, a, 0, NULL, NULL)',
      text: '<p>Two <b>write</b> commands travel through the queue. The runtime copies <code>a</code> and <code>b</code> from host RAM across the bus (e.g. PCIe) into the device buffers.</p><p><code>CL_TRUE</code> makes the call <b>blocking</b>: it returns only once the copy is done, so the host could safely reuse <code>a</code> afterwards.</p>' },
    { title: '11. Launch the kernel (NDRange)', match: ['clEnqueueNDRangeKernel('], api: 'clEnqueueNDRangeKernel(queue, kernel, 1, NULL, &global_size, NULL, 0, NULL, NULL)',
      text: '<p>The big moment. We ask for a <b>1-dimensional</b> range of <code>N</code> <b>work-items</b>. Each one is an instance of the kernel function with its own <code>get_global_id(0)</code>, and all of them run <b>in parallel</b> on the compute units.</p><p>Work-item <i>i</i> computes <code>c[i] = a[i] + b[i]</code>. The call returns at once, while the device runs in the background.</p>' },
    { title: '12. Copy the result back', match: ['clEnqueueReadBuffer(queue'], api: 'clEnqueueReadBuffer(queue, buf_c, CL_TRUE, 0, bytes, c, 0, NULL, NULL)',
      text: '<p>A <b>read</b> command copies <code>buf_c</code> back into the host array <code>c</code>. Because the queue is in-order, the read automatically waits for the kernel to finish.</p><p>It is <b>blocking</b> (<code>CL_TRUE</code>), so when it returns, <code>c[]</code> holds the answer and the host can check it.</p>' },
    { title: '13. Release everything', match: ['clRelease'], api: 'clReleaseKernel / Program / MemObject / CommandQueue / Context',
      text: '<p>Every <code>clCreate…</code> has a matching <code>clRelease…</code>. Releasing objects frees device memory and driver resources, usually in reverse order of creation.</p><p>That’s the whole pipeline. Every OpenCL program you write follows this same shape.</p>' }
  ];

  function box(g, x, y, w, h, title, sub, color, dashed) {
    S('rect', { x: x, y: y, width: w, height: h, rx: 8, 'class': 'svg-box', style: 'stroke:' + color + ';stroke-width:2' + (dashed ? ';stroke-dasharray:6 4;fill:none' : '') }, g);
    if (title) S('text', { x: x + 8, y: y + 17, 'class': 'svg-text svg-mono', style: 'font-weight:700;fill:' + color + ';font-size:12px' }, g, title);
    if (sub) S('text', { x: x + 8, y: y + 33, 'class': 'svg-muted' }, g, sub);
  }
  function cells(g, x, y, n, w, h, cls) {
    var out = [];
    for (var i = 0; i < n; i++) out.push(S('rect', { x: x + i * w, y: y, width: w - 2, height: h, rx: 2, 'class': 'fade ' + cls, style: 'fill:var(--a-idle)' }, g));
    return out;
  }

  K.registry.pipeline = function (node) {
    var f = K.frame(node, 'The OpenCL host pipeline, step by step (vector_add.c)', { stack: true });
    // Code on the left, diagram on the right.
    var wrap = document.createElement('div');
    wrap.className = 'pipe-wrap';
    var code = window.CodeView.render({ text: window.CODE['01_vector_add/vector_add.c'], lang: 'c', file: '01_vector_add/vector_add.c', title: 'vector_add.c (host program)' });
    wrap.appendChild(code.root);
    f.body.insertBefore(wrap, f.stage);
    wrap.appendChild(f.stage);

    var svg = K.svgRoot(f.stage, 560, 470, 'Diagram of OpenCL objects created by the host program');
    var defs = S('defs', null, svg);
    var mk = S('marker', { id: 'pipe-arrow', viewBox: '0 0 10 10', refX: 9, refY: 5, markerWidth: 7, markerHeight: 7, orient: 'auto-start-reverse' }, defs);
    S('path', { d: 'M0,0 L10,5 L0,10 z', style: 'fill:var(--muted)' }, mk);

    // Host
    var host = S('g', null, svg);
    box(host, 6, 6, 160, 458, 'HOST (CPU)', 'your C program', 'var(--a-host)');
    S('rect', { x: 16, y: 300, width: 140, height: 150, rx: 6, 'class': 'svg-panel' }, host);
    S('text', { x: 24, y: 318, 'class': 'svg-muted' }, host, 'host RAM');
    var hostArr = {};
    ['a', 'b', 'c'].forEach(function (n, k) {
      S('text', { x: 22, y: 346 + k * 36, 'class': 'svg-text svg-mono' }, host, n + '[]');
      hostArr[n] = cells(host, 46, 334 + k * 36, 8, 13, 18, '');
    });
    var mainLabel = S('text', { x: 16, y: 70, 'class': 'svg-muted' }, host, 'main() runs here');

    // Device side
    var dev = S('g', null, svg);
    S('rect', { x: 180, y: 6, width: 374, height: 458, rx: 10, style: 'fill:none;stroke:var(--border);stroke-width:1.5' }, dev);

    var gPlatform = S('g', { 'class': 'fade' }, svg);
    box(gPlatform, 190, 14, 354, 30, 'cl_platform_id', null, 'var(--violet)');
    S('text', { x: 318, y: 31, 'class': 'svg-muted' }, gPlatform, 'one installed driver, e.g. “NVIDIA CUDA”');

    var gContext = S('g', { 'class': 'fade' }, svg);
    S('rect', { x: 186, y: 52, width: 362, height: 404, rx: 10, style: 'fill:none;stroke:var(--accent);stroke-width:2;stroke-dasharray:7 5' }, gContext);
    S('text', { x: 540, y: 68, 'text-anchor': 'end', 'class': 'svg-text svg-mono', style: 'fill:var(--accent);font-weight:700;font-size:12px' }, gContext, 'cl_context');

    var gDevice = S('g', { 'class': 'fade' }, svg);
    box(gDevice, 196, 60, 150, 70, 'cl_device_id', 'GPU: compute units', 'var(--a-dev)');
    var cuSq = [];
    for (var i = 0; i < 8; i++) cuSq.push(S('rect', { x: 206 + i * 16, y: 112, width: 12, height: 12, rx: 2, 'class': 'fade', style: 'fill:var(--a-dev);opacity:.5' }, gDevice));

    var gQueue = S('g', { 'class': 'fade' }, svg);
    S('rect', { x: 120, y: 140, width: 420, height: 34, rx: 17, style: 'fill:var(--surface-2);stroke:var(--a-host);stroke-width:2' }, gQueue);
    S('text', { x: 196, y: 161, 'class': 'svg-mono', style: 'font-size:11px;fill:var(--a-host);font-weight:700' }, gQueue, 'cl_command_queue →');
    var token = S('g', { 'class': 'mover', style: 'opacity:0' }, svg);
    S('rect', { x: 0, y: 0, width: 92, height: 22, rx: 11, style: 'fill:var(--a-host)' }, token);
    var tokenText = S('text', { x: 46, y: 15, 'text-anchor': 'middle', style: 'fill:#fff;font-size:11px;font-weight:700' }, token, 'write');

    var gKernel = S('g', { 'class': 'fade' }, svg);
    box(gKernel, 196, 186, 150, 76, 'cl_kernel', '"vector_add"', 'var(--a-local)');
    var argSlots = [];
    ['0', '1', '2', '3'].forEach(function (a, k) {
      var r = S('rect', { x: 206 + k * 34, y: 238, width: 28, height: 18, rx: 4, 'class': 'fade', style: 'fill:var(--surface-2);stroke:var(--a-local)' }, gKernel);
      S('text', { x: 220 + k * 34, y: 251, 'text-anchor': 'middle', 'class': 'svg-mono', style: 'font-size:10px;fill:var(--text)' }, gKernel, a);
      argSlots.push(r);
    });

    var gProgram = S('g', { 'class': 'fade' }, svg);
    S('path', { d: 'M366 186 h92 l18 18 v58 h-110 z', 'class': 'svg-box', style: 'stroke:var(--a-mem);stroke-width:2' }, gProgram);
    S('text', { x: 374, y: 203, 'class': 'svg-mono', style: 'font-size:12px;font-weight:700;fill:var(--a-mem)' }, gProgram, 'cl_program');
    var progState = S('text', { x: 374, y: 222, 'class': 'svg-muted' }, gProgram, 'vector_add.cl');
    var progState2 = S('text', { x: 374, y: 240, 'class': 'svg-muted' }, gProgram, 'source text');
    var buildBadge = S('g', { 'class': 'fade' }, gProgram);
    S('rect', { x: 374, y: 246, width: 92, height: 12, rx: 6, style: 'fill:var(--good)' }, buildBadge);
    S('text', { x: 420, y: 255.5, 'text-anchor': 'middle', style: 'font-size:9px;fill:#fff;font-weight:700' }, buildBadge, 'BUILT ✓ binary');
    var progToKernel = S('path', { d: 'M366 224 L348 224', 'class': 'fade', style: 'stroke:var(--muted);stroke-width:1.5;fill:none', 'marker-end': 'url(#pipe-arrow)' }, svg);

    // NDRange of work-items
    var gNd = S('g', { 'class': 'fade' }, svg);
    S('text', { x: 196, y: 284, 'class': 'svg-muted' }, gNd, 'NDRange: N work-items (one per element)');
    var wi = [];
    for (var r = 0; r < 3; r++) for (var c = 0; c < 16; c++)
      wi.push(S('rect', { x: 196 + c * 21.5, y: 292 + r * 15, width: 18, height: 12, rx: 2, 'class': 'fade', style: 'fill:var(--a-idle)' }, gNd));

    // Buffers in global memory
    var gBuf = S('g', { 'class': 'fade' }, svg);
    S('rect', { x: 196, y: 346, width: 344, height: 102, rx: 8, 'class': 'svg-panel' }, gBuf);
    S('text', { x: 206, y: 362, 'class': 'svg-muted' }, gBuf, 'device global memory');
    var bufArr = {};
    ['a', 'b', 'c'].forEach(function (n, k) {
      S('text', { x: 206, y: 386 + k * 22, 'class': 'svg-text svg-mono', style: 'font-size:11px' }, gBuf, 'buf_' + n);
      bufArr[n] = cells(gBuf, 254, 374 + k * 22, 14, 17, 16, '');
    });
    var argLines = S('g', { 'class': 'fade' }, svg);
    ['a', 'b', 'c'].forEach(function (n, k) {
      S('rect', { x: 201, y: 372 + k * 22, width: 50, height: 19, rx: 4, style: 'fill:none;stroke:var(--a-local);stroke-width:2' }, argLines);
      S('text', { x: 497, y: 386 + k * 22, 'class': 'svg-mono', style: 'font-size:10px;font-weight:700;fill:var(--a-local)' }, argLines, '← arg' + k);
    });
    S('text', { x: 340, y: 203, 'text-anchor': 'end', 'class': 'svg-mono', style: 'font-size:10px;font-weight:700;fill:var(--a-local)' }, argLines, 'arg3 = n');
    var released = S('text', { x: 367, y: 250, 'text-anchor': 'middle', 'class': 'fade', style: 'font-size:22px;font-weight:800;fill:var(--bad)' }, svg, 'released');

    // Code lines for each step
    var srcLines = window.CODE['01_vector_add/vector_add.c'].split('\n');
    STEPS.forEach(function (s) {
      var lines = [];
      srcLines.forEach(function (text, k) {
        if (!s.match.some(function (m) { return text.indexOf(m) >= 0; })) return;
        // include continuation lines of a statement that spans several lines
        for (var n = k; n < srcLines.length && n < k + 4; n++) {
          if (lines.indexOf(n + 1) < 0) lines.push(n + 1);
          if (/[;{}]\s*$/.test(srcLines[n])) break;
        }
      });
      s.lines = lines.sort(function (a, b) { return a - b; });
    });

    var fill = function (arr, color, delay) {
      arr.forEach(function (r, k) { r.style.transitionDelay = (delay ? k * delay : 0) + 'ms'; r.style.fill = color; });
    };

    function render(i) {
      code.highlight(STEPS[i].lines, true);
      var on = function (g, step) { K.vis(g, i >= step); };
      on(gPlatform, 1); on(gDevice, 2); on(gContext, 3); on(gQueue, 4);
      on(gBuf, 5); on(gProgram, 6); on(progToKernel, 8); on(gKernel, 8); on(argLines, 9); on(gNd, 11);
      K.vis(buildBadge, i >= 7);
      progState2.textContent = i >= 7 ? 'compiled for device' : 'source text';
      progState.textContent = 'vector_add.cl';
      argSlots.forEach(function (r) { r.style.fill = i >= 9 ? 'var(--a-local)' : 'var(--surface-2)'; });
      mainLabel.textContent = i === 0 ? 'main() runs here' : 'main() calls the API';
      // host arrays
      fill(hostArr.a, 'var(--a-host)'); fill(hostArr.b, 'var(--a-host)');
      fill(hostArr.c, i >= 12 ? 'var(--good)' : 'var(--a-idle)', i === 12 ? 60 : 0);
      // device buffers
      fill(bufArr.a, i >= 10 ? 'var(--a-host)' : 'var(--a-idle)', i === 10 ? 40 : 0);
      fill(bufArr.b, i >= 10 ? 'var(--a-host)' : 'var(--a-idle)', i === 10 ? 40 : 0);
      fill(bufArr.c, i >= 11 ? 'var(--good)' : 'var(--a-idle)', 0);
      wi.forEach(function (r, k) {
        r.style.transitionDelay = (i === 11 ? (k % 16) * 8 + Math.floor(k / 16) * 25 : 0) + 'ms';
        r.style.fill = i === 11 ? 'var(--a-dev)' : (i > 11 ? 'color-mix(in srgb, var(--a-dev) 35%, transparent)' : 'var(--a-idle)');
      });
      cuSq.forEach(function (r) { r.style.opacity = i === 11 ? '1' : '.5'; });
      // queue token
      var tok = { 10: 'write a, b', 11: 'NDRange', 12: 'read c' }[i];
      if (tok) {
        tokenText.textContent = tok;
        token.style.opacity = '1';
        if (i === 12) K.fly(token, 440, 146, 126, 146);
        else K.fly(token, 126, 146, 440, 146);
      } else {
        token.style.opacity = '0';
      }
      // release
      var rel = i >= 13;
      [gPlatform, gDevice, gContext, gQueue, gBuf, gProgram, gKernel, argLines, gNd, progToKernel].forEach(function (g) {
        if (rel) g.classList.add('dim-el'); else g.classList.remove('dim-el');
      });
      K.vis(released, rel);
    }

    new window.Stepper(node, { steps: STEPS, render: render, interval: 3200 });
  };
})();

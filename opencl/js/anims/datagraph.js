/* datagraph.js - five animations for the VK_QCOM_data_graph_model page:
 *   dgwhy      the NPU behind a separate SDK, then as a Vulkan queue
 *   dgjourney  a model's path from ONNX file to NPU
 *   dgheader   the 28-byte pipeline cache header, field by field
 *   dgpipe     the objects the host creates, in order
 *   dgframe    GPU and NPU timelines for upscaling a frame */
(function () {
  'use strict';
  var K = window.AnimKit, S = K.S;

  function tint(v, pct) { return 'color-mix(in srgb, var(' + v + ') ' + pct + '%, var(--surface))'; }
  function label(p, x, y, text, o) {
    o = o || {};
    return S('text', { x: x, y: y, 'text-anchor': o.anchor || 'middle', 'class': o.mono ? 'svg-mono' : '',
      style: 'font-size:' + (o.size || 12) + 'px;font-weight:' + (o.bold ? 700 : 400) + ';fill:' + (o.fill || 'var(--text)') }, p, text);
  }
  /* A box with a title and up to two smaller lines. */
  function box(p, x, y, w, h, colour, title, lines, mono) {
    var g = S('g', { 'class': 'fade' }, p);
    g.rect = S('rect', { x: x, y: y, width: w, height: h, rx: 8, style: 'fill:' + tint(colour, 14) + ';stroke:var(' + colour + ');stroke-width:1.6' }, g);
    lines = lines || [];
    var top = y + h / 2 - lines.length * 7.5 + 4.5;
    label(g, x + w / 2, top, title, { bold: true, size: 12.5, mono: mono });
    g.lines = lines.map(function (t, i) { return label(g, x + w / 2, top + 16 + i * 15, t, { size: 11, fill: 'var(--muted)' }); });
    g.colour = colour;
    return g;
  }
  function hot(g, on) {
    g.rect.style.fill = tint(g.colour, on ? 34 : 14);
    g.rect.style.strokeWidth = on ? '3' : '1.6';
  }
  var uid = 0;
  function marker(svg) {
    var id = 'dg-arrow-' + (++uid), d = S('defs', null, svg);
    var m = S('marker', { id: id, viewBox: '0 0 8 8', refX: 7, refY: 4, markerWidth: 7, markerHeight: 7, orient: 'auto-start-reverse' }, d);
    S('path', { d: 'M0 0 L8 4 L0 8 z', style: 'fill:var(--muted)' }, m);
    return id;
  }
  function arrow(p, id, d, colour, dash) {
    return S('path', { d: d, 'class': 'fade', 'marker-end': 'url(#' + id + ')',
      style: 'fill:none;stroke:var(' + (colour || '--muted') + ');stroke-width:2' + (dash ? ';stroke-dasharray:5 4' : '') }, p);
  }

  K.dg = { tint: tint, label: label, box: box, hot: hot, marker: marker, arrow: arrow };   /* shared with modelbuild.js */

  /* ---------- 1. why ---------- */
  K.registry.dgwhy = function (node) {
    var f = K.frame(node, 'Why it was added: the NPU as a separate world, then as a Vulkan queue');
    var svg = K.svgRoot(f.stage, 640, 330, 'A rendered frame travelling from the GPU to the NPU and back, before and after the extension');
    var id = marker(svg);
    var barA = box(svg, 16, 14, 250, 34, '--a-dev', 'Vulkan');
    var barB = box(svg, 374, 14, 250, 34, '--warn', 'A separate NPU SDK');
    var barOne = box(svg, 16, 14, 608, 34, '--good', 'Vulkan: one API for both');
    var wall = S('path', { d: 'M320 10 V262', 'class': 'fade', style: 'stroke:var(--bad);stroke-width:2;stroke-dasharray:7 5' }, svg);
    var gpu = box(svg, 16, 74, 170, 64, '--a-dev', 'Adreno GPU', ['graphics queue']);
    var npu = box(svg, 454, 74, 170, 64, '--violet', 'Hexagon NPU', ['']);
    var memA = box(svg, 16, 186, 250, 56, '--a-mem', 'Vulkan image', ['960 × 540 frame']);
    var memB = box(svg, 374, 186, 250, 56, '--a-mem', 'SDK buffer', ['the same pixels again']);
    var memOne = box(svg, 120, 186, 400, 56, '--good', 'One shared allocation', ['GPU image and NPU tensor over the same memory']);
    var toMemA = arrow(svg, id, 'M101 138 V182'), copy = arrow(svg, id, 'M266 206 H370', '--bad'), toNpu = arrow(svg, id, 'M539 182 V142');
    var back = arrow(svg, id, 'M374 226 H270', '--bad');
    var oneL = arrow(svg, id, 'M150 138 V182', '--good'), oneR = arrow(svg, id, 'M490 182 V142', '--good');
    var sem = S('g', { 'class': 'fade' }, svg);
    arrow(sem, id, 'M186 98 H450', '--good'); arrow(sem, id, 'M454 118 H190', '--good');
    label(sem, 320, 90, 'semaphore: “frame is ready”', { size: 11 }); label(sem, 320, 134, 'semaphore: “result is ready”', { size: 11 });
    var tally = label(svg, 320, 286, '', { size: 14, bold: true });
    var tally2 = label(svg, 320, 308, '', { size: 12, fill: 'var(--muted)' });
    var steps = [
      { gpu: 1, title: 'The GPU has just rendered a small frame', text: '<p>A game renders at 960 × 540 to save power and wants a neural network to enlarge it to 1920 × 1080. The frame sits in a Vulkan image that the GPU owns.</p>', t: 'Goal: get this frame through a neural network' },
      { npu: 1, sdk: 1, title: 'The best chip for the network is next door', text: '<p>The phone’s <b>NPU</b> is built for neural networks and usually runs them with less energy than the GPU. But it isn’t part of Vulkan, so you need a second API with its own devices, buffers, queues and error codes.</p>', t: 'Two APIs', b: 'two sets of devices, buffers and queues' },
      { sdk: 1, copy: 1, title: 'Hand the frame over', text: '<p>Neither API knows about the other’s memory or work. You either copy the pixels or write vendor-specific sharing code, and the CPU often has to wait in the middle to keep the order right.</p>', t: 'Two APIs + a hand-over you write yourself', b: 'a copy or vendor-specific sharing code' },
      { sdk: 1, copy: 1, back: 1, title: 'Then do it all again on the way back', text: '<p>The enlarged frame has to return to Vulkan to be shown. A 60 fps game has 16.7 ms for everything, so these hand-overs hurt.</p><p>This is the problem the official proposal names: the workflow <i>“lacks standardization, making seamless and efficient interoperability between these engines challenging.”</i></p>', t: 'Two APIs + two hand-overs per frame', b: 'all inside a 16.7 ms budget at 60 fps' },
      { one: 1, npu: 1, title: 'The fix: make the NPU a Vulkan queue', api: 'VK_PHYSICAL_DEVICE_DATA_GRAPH_PROCESSING_ENGINE_TYPE_NEURAL_QCOM', text: '<p>With the extension, the NPU appears as an <b>engine</b> behind a Vulkan queue family. You use the same device, command buffers and error codes as for the GPU.</p>', t: 'One API' },
      { one: 1, mem: 1, title: 'Both chips can look at the same memory', text: '<p>The model’s input is a <b>tensor</b>. If its layout suits the GPU, an image and the tensor can be two views of one allocation, so nothing is copied. If not, the GPU makes one fast tensor copy.</p>', t: 'One API, shared memory', b: 'no copy when the layouts are compatible' },
      { one: 1, mem: 1, sem: 1, gpu: 1, npu: 1, title: 'And signal each other directly', text: '<p>Semaphores tell the NPU when the frame is ready and tell the GPU when the result is. The CPU submits the work once and carries on.</p>', t: 'One API, shared memory, no CPU in the middle', b: 'this is the whole point of the extension' }
    ];
    function render(i, s) {
      hot(gpu, !!s.gpu); hot(npu, !!s.npu);
      K.vis(barA, !s.one); K.vis(barB, !!s.sdk); K.vis(wall, !!s.sdk); K.vis(barOne, !!s.one);
      K.vis(npu, !!(s.sdk || s.one));
      npu.lines[0].textContent = s.one ? 'data graph queue' : 'outside Vulkan';
      K.vis(memA, !s.mem && !s.one); K.vis(toMemA, !s.one);
      K.vis(memB, !!s.copy); K.vis(copy, !!s.copy); K.vis(toNpu, !!s.copy); K.vis(back, !!s.back);
      K.vis(memOne, !!s.mem); K.vis(oneL, !!s.mem); K.vis(oneR, !!s.mem); K.vis(sem, !!s.sem);
      tally.textContent = s.t || ''; tally2.textContent = s.b || '';
      tally.style.fill = s.one ? 'var(--good)' : i > 1 ? 'var(--bad)' : 'var(--text)';
    }
    new window.Stepper(node, { steps: steps, render: render, interval: 3200 });
  };

  /* ---------- 2. journey of a model ---------- */
  K.registry.dgjourney = function (node) {
    var f = K.frame(node, 'A model’s journey, from training file to NPU');
    var svg = K.svgRoot(f.stage, 640, 380, 'A model is converted and packed on a PC, then imported and run on the phone');
    var id = marker(svg);
    S('rect', { x: 8, y: 8, width: 624, height: 138, rx: 10, style: 'fill:none;stroke:var(--border);stroke-dasharray:4 4' }, svg);
    label(svg, 20, 28, 'On your PC, once, before shipping', { anchor: 'start', size: 12, bold: true });
    S('rect', { x: 8, y: 166, width: 624, height: 206, rx: 10, style: 'fill:none;stroke:var(--border);stroke-dasharray:4 4' }, svg);
    label(svg, 20, 186, 'On the phone, inside your app', { anchor: 'start', size: 12, bold: true });
    var b = [
      box(svg, 24, 46, 168, 78, '--a-host', 'upscaler.onnx', ['graph + trained', 'weights'], true),
      box(svg, 236, 46, 168, 78, '--warn', 'QNN tools', ['convert, quantize,', 'serialize']),
      box(svg, 448, 46, 168, 78, '--a-mem', 'PipelineCache.bin', ['28-byte header', '+ NPU program'], true),
      box(svg, 448, 204, 168, 66, '--a-mem', 'Pipeline cache', ['vkCreatePipelineCache']),
      box(svg, 236, 204, 168, 66, '--accent', 'Data graph pipeline', ['checked by the driver']),
      box(svg, 24, 204, 168, 66, '--violet', 'Hexagon NPU', ['runs the whole graph'])
    ];
    var ar = [arrow(svg, id, 'M192 85 H232'), arrow(svg, id, 'M404 85 H444'), arrow(svg, id, 'M532 124 V200'), arrow(svg, id, 'M448 237 H408'), arrow(svg, id, 'M236 237 H196')];
    var fail = S('g', { 'class': 'fade' }, svg);
    arrow(fail, id, 'M320 270 V304', '--bad');
    var fb = box(fail, 170, 308, 300, 52, '--bad', 'VK_PIPELINE_COMPILE_REQUIRED', ['use your fallback, e.g. a shader upscaler'], true);
    fb.setAttribute('class', '');
    var steps = [
      { n: 1, title: 'Start with a trained model', text: '<p>Someone trained a network in PyTorch or TensorFlow and exported it, for example as an <b>ONNX</b> file. It holds a <b>data graph</b> (which operation feeds which) and the trained weights, usually as 32-bit floats.</p>' },
      { n: 2, title: 'Convert, quantize, serialize', text: '<p>Qualcomm’s <b>QNN</b> tools turn the graph into operations the NPU has. They usually <b>quantize</b> it too: 32-bit floats become small integers such as 8-bit, so the model is smaller and faster, with a little accuracy lost.</p><p>None of this involves Vulkan. The specification deliberately leaves it out.</p>' },
      { n: 3, title: 'Pack it as a Vulkan pipeline cache', text: '<p>The tools write a blob with a 28-byte header that says “this is a Qualcomm data graph model”, plus a small <b>identifier</b> file that names a model inside the blob (one blob can hold several).</p><p>They also give you the facts you need later: tensor shapes, formats and binding numbers.</p>' },
      { n: 4, title: 'Import it on the phone', api: 'vkCreatePipelineCache(device, &info, NULL, &cache);', text: '<p>Ship the files with your app, read them into memory, and create a pipeline cache from the bytes. Why a cache? It was already Vulkan’s way to load <b>already-compiled</b> pipeline data, so no new function was needed.</p>' },
      { n: 5, title: 'Create the pipeline', api: 'vkCreateDataGraphPipelinesARM(device, VK_NULL_HANDLE, cache, 1, &info, NULL, &pipeline);', text: '<p>Pass the cache, the identifier and the engine (the NPU). The driver checks whether this blob works on this chip and driver version.</p>' },
      { n: 5, bad: 1, title: 'If it doesn’t match, you find out here', text: '<p>The model was compiled for particular hardware and tool versions. If it doesn’t fit, the call returns <code>VK_PIPELINE_COMPILE_REQUIRED</code>. The driver can’t recompile it, because it never saw the original graph.</p><p>Always have a fallback.</p>' },
      { n: 6, title: 'Run it every frame', api: 'vkCmdDispatchDataGraphARM(cmd, session, NULL);', text: '<p>One dispatch runs the <b>whole network</b>. All the slow work happened on your PC or at load time, so each frame only pays for running the model.</p>' }
    ];
    function render(i, s) {
      b.forEach(function (g, k) { K.vis(g, k < s.n); hot(g, k === s.n - 1 && !s.bad); });
      ar.forEach(function (a, k) { K.vis(a, k < s.n - 1); });
      K.vis(fail, !!s.bad);
    }
    new window.Stepper(node, { steps: steps, render: render, interval: 3200 });
  };

  /* ---------- 3. the 28-byte header ---------- */
  K.registry.dgheader = function (node) {
    var f = K.frame(node, 'The 28-byte header, field by field');
    var svg = K.svgRoot(f.stage, 640, 270, 'Twenty-eight bytes grouped into five header fields, followed by the model data');
    function le(v) { return [v & 255, (v >>> 8) & 255, (v >>> 16) & 255, (v >>> 24) & 255]; }
    var bytes = le(28).concat(le(1000629000), le(0), le(1), [50, 46, 48, 46, 48, 0, 0, 0, 0, 0, 0, 0]);
    var fields = [
      { n: 'headerSize', at: 0, len: 4, c: '--a-host', v: '28' },
      { n: 'headerVersion', at: 4, len: 4, c: '--bad', v: '1000629000' },
      { n: 'cacheType', at: 8, len: 4, c: '--a-mem', v: '0 (generic binary)' },
      { n: 'cacheVersion', at: 12, len: 4, c: '--violet', v: '1 (example)' },
      { n: 'toolchainVersion[3]', at: 16, len: 12, c: '--a-dev', v: '"2.0.0" (example)' }
    ];
    var W = 42, X0 = 20;
    var cells = bytes.map(function (v, i) {
      var x = X0 + (i % 14) * (W + 1), y = i < 14 ? 34 : 112;
      var g = S('g', null, svg);
      var r = S('rect', { x: x, y: y, width: W, height: 34, rx: 4 }, g);
      label(g, x + W / 2, y + 22, ('0' + v.toString(16)).slice(-2).toUpperCase(), { mono: true, size: 13, bold: true });
      label(g, x + W / 2, y + 49, String(i), { size: 11, fill: 'var(--muted)' });
      return r;
    });
    label(svg, X0, 22, 'PipelineCache.bin, bytes 0 to 27 (hexadecimal)', { anchor: 'start', size: 12, fill: 'var(--muted)' });
    var name = label(svg, X0, 200, '', { anchor: 'start', mono: true, size: 16, bold: true });
    var val = label(svg, X0, 224, '', { anchor: 'start', size: 13 });
    var rest = label(svg, X0, 252, 'Bytes 28 onward: the compiled model, private to Qualcomm’s tools', { anchor: 'start', size: 12, fill: 'var(--muted)' });
    var steps = [
      { k: -1, title: 'The first 28 bytes', text: '<p>The blob opens with <code>VkPipelineCacheHeaderVersionDataGraphQCOM</code>: five fields, 28 bytes, no gaps. The versions shown here are made-up examples.</p>' },
      { k: 0, title: 'headerSize', text: '<p>Always <b>28</b>, which is <code>1C</code> in hexadecimal. The smallest byte comes first (<b>little-endian</b>), whatever the host CPU does.</p>' },
      { k: 1, title: 'headerVersion: what kind of cache is this?', api: 'VK_PIPELINE_CACHE_HEADER_VERSION_DATA_GRAPH_QCOM = 1000629000', text: '<p>The field that matters most. An ordinary cache has <b>1</b> here. <b>1000629000</b> marks a Qualcomm data graph model. Extension 630 owns the numbers from 1000629000.</p>' },
      { k: 2, title: 'cacheType: which sort of model?', api: 'VK_DATA_GRAPH_MODEL_CACHE_TYPE_GENERIC_BINARY_QCOM = 0', text: '<p>Only one type exists today: <b>0</b>, a generic binary. It goes with the operation named “Generic QNN”.</p>' },
      { k: 3, title: 'cacheVersion: how is it encoded?', text: '<p>The version of the file encoding. Compare it with what Qualcomm’s documentation says your target driver accepts.</p>' },
      { k: 4, title: 'toolchainVersion: who built it?', text: '<p>Twelve bytes declared as three <code>uint32_t</code>, but the specification says to read them as a <b>NUL-terminated string</b> with the compiler’s version. Log it: it’s the first thing you’ll want in a bug report.</p>' },
      { k: -1, rest: 1, title: 'Everything after that is opaque', text: '<p>Vulkan doesn’t define the rest, and the validation layers don’t check it. A good header only means “worth trying”: pipeline creation gives the real answer.</p>' }
    ];
    function render(i, s) {
      cells.forEach(function (r, b) {
        var fi = 0; while (b >= fields[fi].at + fields[fi].len) fi++;
        var on = s.k === fi;
        r.style.fill = tint(fields[fi].c, on ? 42 : s.k < 0 ? 18 : 6);
        r.style.stroke = 'var(' + (on || s.k < 0 ? fields[fi].c : '--border') + ')';
        r.style.strokeWidth = on ? '2.5' : '1';
      });
      name.textContent = s.k >= 0 ? fields[s.k].n : '';
      val.textContent = s.k >= 0 ? 'bytes ' + fields[s.k].at + ' to ' + (fields[s.k].at + fields[s.k].len - 1) + ' = ' + fields[s.k].v : '';
      rest.style.fontWeight = s.rest ? '700' : '400';
      rest.style.fill = s.rest ? 'var(--text)' : 'var(--muted)';
    }
    new window.Stepper(node, { steps: steps, render: render, interval: 2800 });
  };

  /* ---------- 4. objects the host creates ---------- */
  K.registry.dgpipe = function (node) {
    var f = K.frame(node, 'Building and running a data graph pipeline');
    var svg = K.svgRoot(f.stage, 640, 430, 'Vulkan objects appearing in creation order: engine, cache, layout, pipeline, session, tensors, descriptor set, command buffer');
    var id = marker(svg);
    var b = {
      eng: box(svg, 220, 12, 200, 52, '--violet', 'NPU engine', ['queue family + “Generic QNN”']),
      cache: box(svg, 16, 96, 180, 52, '--a-mem', 'Pipeline cache', ['the model blob']),
      lay: box(svg, 444, 96, 180, 52, '--a-host', 'Pipeline layout', ['2 tensor bindings']),
      pipe: box(svg, 220, 172, 200, 58, '--accent', 'Data graph pipeline', ['fixed to this engine']),
      sess: box(svg, 16, 262, 180, 58, '--a-local', 'Session', ['the model’s scratch memory']),
      ten: box(svg, 444, 262, 180, 58, '--a-mem', 'Input + output tensors', ['external memory']),
      set: box(svg, 444, 358, 180, 52, '--a-host', 'Descriptor set', ['binding → tensor view']),
      cmd: box(svg, 220, 358, 200, 52, '--good', 'Command buffer', ['bind, bind, dispatch'])
    };
    var a = {
      cache: arrow(svg, id, 'M160 148 C170 190 190 198 216 200'), lay: arrow(svg, id, 'M480 148 C470 190 450 198 424 200'),
      eng: arrow(svg, id, 'M320 64 V168', '--violet'),
      sess: arrow(svg, id, 'M250 230 C240 256 220 284 200 288'), ten: arrow(svg, id, 'M534 320 V354'),
      c1: arrow(svg, id, 'M320 230 V354'), c2: arrow(svg, id, 'M106 320 C110 372 170 384 216 384'), c3: arrow(svg, id, 'M444 384 H424')
    };
    var engTag = S('g', { 'class': 'fade' }, svg);
    label(engTag, 330, 104, 'the same engine', { anchor: 'start', size: 11, fill: 'var(--violet)' });
    label(engTag, 330, 119, 'is also named by', { anchor: 'start', size: 11, fill: 'var(--violet)' });
    label(engTag, 330, 134, 'both pools', { anchor: 'start', size: 11, fill: 'var(--violet)' });
    var order = ['eng', 'cache', 'lay', 'pipe', 'sess', 'ten', 'set', 'cmd'];
    var steps = [
      { n: 1, title: 'Find the engine', api: 'vkGetPhysicalDeviceQueueFamilyDataGraphPropertiesARM(gpu, family, &n, pairs);', text: '<p>Look for a queue family with <code>VK_QUEUE_DATA_GRAPH_BIT_ARM</code>, then for a pair: engine <b>neural</b> with operation <b>neural model</b> named “Generic QNN”.</p><p>In OpenCL terms: choosing a platform and device.</p>' },
      { n: 2, title: 'Import the model', api: 'vkCreatePipelineCache(dev, &cache_info, NULL, &cache);', text: '<p>Give Vulkan the bytes of <code>PipelineCache.bin</code>. It’s like <code>clCreateProgramWithBinary</code>: compiled code, not source.</p>' },
      { n: 3, title: 'Describe the inputs and outputs', api: 'VK_DESCRIPTOR_TYPE_TENSOR_ARM', text: '<p>One binding per model input and output. The numbers come from whoever built the model. Push constants aren’t allowed.</p>' },
      { n: 4, title: 'Create the pipeline', api: '.flags = VK_PIPELINE_CREATE_2_FAIL_ON_PIPELINE_COMPILE_REQUIRED_BIT', text: '<p>Chain the <b>identifier</b> (which model) and the <b>engine</b> (where to run). This flag is required: it means “if the cached model can’t be used, fail, don’t try to compile”.</p>' },
      { n: 5, title: 'Create a session and give it memory', api: 'vkCreateDataGraphPipelineSessionARM(dev, &session_info, NULL, &session);', text: '<p>A network needs room for the values that pass between its layers. A <b>session</b> holds that memory. Ask how much it needs, allocate, and bind.</p><p>The pipeline is the recipe, and the session is the worktop. Want two runs at once? Use two sessions.</p>' },
      { n: 6, title: 'Create the tensors', api: 'vkCreateTensorARM(dev, &tensor_info, NULL, &tensor);', text: '<p>The shape and format must match the model exactly. The NPU is a <b>foreign</b> engine, so the memory must be external memory, of a kind the engine says it accepts.</p>' },
      { n: 7, title: 'Connect tensors to bindings', api: 'vkUpdateDescriptorSets(dev, 1, &write, 0, NULL);', text: '<p>This is the job of <code>clSetKernelArg</code>. The descriptor pool has to name the engine as well, or the set can’t be used on the NPU.</p>' },
      { n: 8, title: 'Record, submit, done', api: 'vkCmdDispatchDataGraphARM(cmd, session, NULL);', text: '<p>Bind the pipeline, bind the set, dispatch. There’s no global or local size: the model already fixes how much work there is.</p>' }
    ];
    function render(i, s) {
      order.forEach(function (k, n) { K.vis(b[k], n < s.n); hot(b[k], n === s.n - 1); });
      K.vis(a.eng, s.n >= 4); K.vis(engTag, s.n >= 4); K.vis(a.cache, s.n >= 4); K.vis(a.lay, s.n >= 4);
      K.vis(a.sess, s.n >= 5); K.vis(a.ten, s.n >= 7); K.vis(a.c1, s.n >= 8); K.vis(a.c2, s.n >= 8); K.vis(a.c3, s.n >= 8);
    }
    new window.Stepper(node, { steps: steps, render: render, interval: 3200 });
  };

  /* ---------- 5. frame timeline ---------- */
  K.registry.dgframe = function (node) {
    var f = K.frame(node, 'One frame, two chips: who works when');
    var svg = K.svgRoot(f.stage, 640, 270, 'Timelines of the GPU and NPU queues while frames are rendered, upscaled and shown');
    var id = marker(svg);
    var X = 92, U = 33; /* x of time 0, pixels per ms */
    function lane(y, text, sub) {
      label(svg, 10, y + 20, text, { anchor: 'start', size: 13, bold: true }); label(svg, 10, y + 36, sub, { anchor: 'start', size: 11, fill: 'var(--muted)' });
      S('rect', { x: X, y: y, width: 16 * U, height: 48, rx: 6, style: 'fill:var(--surface-2);stroke:var(--border)' }, svg);
    }
    lane(40, 'GPU', 'graphics'); lane(136, 'NPU', 'data graph');
    for (var t = 0; t <= 16; t += 4) {
      S('path', { d: 'M' + (X + t * U) + ' 196 v6', style: 'stroke:var(--muted)' }, svg);
      label(svg, X + t * U, 217, t + ' ms', { size: 11, fill: 'var(--muted)', anchor: t === 16 ? 'end' : 'middle' });
    }
    label(svg, X, 26, 'Times are illustrative', { anchor: 'start', size: 11, fill: 'var(--muted)' });
    function job(y, at, len, colour, text, sub) { return box(svg, X + at * U + 1, y + 3, len * U - 2, 42, colour, text, sub ? [sub] : []); }
    var g1 = job(40, 0, 4, '--a-dev', 'Render frame 1', '960 × 540'), n1 = job(136, 4, 5, '--violet', 'Upscale frame 1', 'to 1920 × 1080'), p1 = job(40, 9, 2.4, '--a-dev', 'UI, show 1');
    var g2 = job(40, 4, 4, '--a-host', 'Render frame 2', '960 × 540'), n2 = job(136, 9, 5, '--a-host', 'Upscale frame 2', 'to 1920 × 1080');
    var s1 = arrow(svg, id, 'M' + (X + 4 * U) + ' 88 V134', '--good'), s2 = arrow(svg, id, 'M' + (X + 9 * U) + ' 136 V92', '--good');
    var s3 = arrow(svg, id, 'M' + (X + 8 * U) + ' 88 C' + (X + 8 * U) + ' 112 ' + (X + 10.5 * U) + ' 104 ' + (X + 10.5 * U) + ' 134', '--good', true);
    var note = label(svg, X, 248, '', { anchor: 'start', size: 13, bold: true });
    var steps = [
      { g1: 1, title: 'The GPU renders a small frame', text: '<p>Rendering a quarter of the pixels is much cheaper than rendering all of them.</p>', note: 'GPU busy, NPU idle' },
      { g1: 1, s1: 1, title: 'The GPU signals a semaphore', text: '<p>A <b>semaphore</b> orders work between queues. It must be created as an <b>external</b> semaphore, because the NPU is a foreign engine. The CPU doesn’t wait.</p><p>On a data-graph-only queue you can’t record a pipeline barrier, so semaphores are the only tool.</p>', note: 'GPU → semaphore → NPU' },
      { g1: 1, s1: 1, n1: 1, title: 'The NPU runs the model', api: 'vkCmdDispatchDataGraphARM(cmd, session, NULL);', text: '<p>The whole network runs as one dispatch and writes the 1920 × 1080 result.</p>', note: 'NPU busy' },
      { g1: 1, s1: 1, n1: 1, g2: 1, title: 'Meanwhile the GPU starts the next frame', text: '<p>With a shader upscaler the GPU would be doing that work itself. Here it’s free, so the two chips overlap like a production line.</p>', note: 'Both busy, on different frames' },
      { g1: 1, s1: 1, n1: 1, g2: 1, s2: 1, p1: 1, title: 'A second semaphore hands the result back', text: '<p>The GPU draws the user interface on top at full resolution and shows the frame.</p>', note: 'Frame 1 is on screen' },
      { g1: 1, s1: 1, n1: 1, g2: 1, s2: 1, p1: 1, n2: 1, s3: 1, title: 'And the pattern repeats', text: '<p>The trade-off is <b>latency</b>: each frame passes through two chips. You gain throughput and lower GPU load. Measure both on a real device.</p>', note: 'Steady state: one new frame each time a stage finishes' }
    ];
    function render(i, s) {
      K.vis(g1, !!s.g1); K.vis(n1, !!s.n1); K.vis(p1, !!s.p1); K.vis(g2, !!s.g2); K.vis(n2, !!s.n2);
      K.vis(s1, !!s.s1); K.vis(s2, !!s.s2); K.vis(s3, !!s.s3);
      hot(g1, i < 2); hot(n1, i === 2 || i === 3); hot(g2, i === 3); hot(p1, i === 4); hot(n2, i === 5);
      note.textContent = s.note;
    }
    new window.Stepper(node, { steps: steps, render: render, interval: 3000 });
  };
})();

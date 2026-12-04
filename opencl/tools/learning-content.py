#!/usr/bin/env python3
"""One-off authoring helper: inserts a "Key ideas" recap and a "Practice"
section before the quiz of modules 1-13 in tools/src/. Re-running is safe:
existing recap/practice sections are replaced. Then run build-pages.py."""
import os, re

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

C = {}  # file -> (key ideas, [(title, kind, body, hint, answer)])

C["01-why.html"] = ([
    "Serial code does one step after another. Parallel code splits a job into independent pieces that run at the same time.",
    "A loop can run in parallel when no iteration needs the result of another, as in <code>c[i] = a[i] + b[i]</code>.",
    "A CPU has a few powerful cores built for <b>latency</b> (finish one task fast). A GPU has thousands of simple lanes built for <b>throughput</b> (finish many tasks per second).",
    "Parallel hardware pays off when there is a lot of independent work for every byte you have to move to it.",
    "Amdahl’s law: the part that stays serial limits the total speed-up. If 20% of the time is serial, you can never go more than 5× faster.",
], [
    ("Parallel or not?", "Predict",
     "<p>Which of these loops can run every iteration at the same time, exactly as written?</p>"
     "<pre class=\"ex-code\">(a) for (i = 0; i &lt; n; i++) b[i] = a[i] * 2;\n(b) for (i = 1; i &lt; n; i++) a[i] = a[i-1] + 1;\n(c) for (i = 0; i &lt; n; i++) sum += a[i];\n(d) for (i = 0; i &lt; n; i++) out[i] = in[n-1-i];</pre>",
     "Ask of each iteration: does it read something another iteration writes?",
     "<p><b>(a)</b> and <b>(d)</b>. Each iteration reads only its own inputs and writes its own output.</p>"
     "<p><b>(b)</b> needs the previous iteration’s result, so it is a chain. <b>(c)</b> has every iteration update the same <code>sum</code>; it can be parallelized, but as a <i>reduction</i> (Module 10), not as written.</p>"),
    ("How much faster?", "Calculate",
     "<p>A program takes 100 s: 80 s in a loop that parallelizes perfectly, and 20 s of serial setup. You move the loop to a GPU that runs it 1,000× faster. Roughly how long does the program take now, and what is the speed-up?</p>",
     "The serial 20 s doesn’t change.",
     "<p>20 s + 80 s / 1,000 = <b>20.08 s</b>, a speed-up of about <b>5×</b>, not 1,000×. Even an infinitely fast GPU can’t beat 100 / 20 = 5×. That’s Amdahl’s law: to go faster, shrink the serial part.</p>"),
])

C["02-what.html"] = ([
    "OpenCL has two halves: the <b>host API</b>, C functions your program calls, and <b>OpenCL C</b>, the language kernels are written in.",
    "It is an open standard from the Khronos Group. Vendors ship the implementation as a driver, for GPUs, CPUs and other accelerators.",
    "This course targets OpenCL 1.2 because almost every device supports it. OpenCL 3.0 keeps 1.2 as the required core and makes later features optional; 3.1 makes some of them required again.",
    "CUDA is NVIDIA-only. SYCL is single-source C++ built on similar ideas. Vulkan compute is lower level and tied to the Vulkan graphics API.",
], [
    ("Host or kernel?", "Sort",
     "<p>Which of these belong to host code, and which to kernel code?</p>"
     "<p><code>clCreateBuffer</code>, <code>get_global_id</code>, <code>clEnqueueNDRangeKernel</code>, <code>__global float *</code>, <code>barrier</code>, <code>clGetDeviceIDs</code></p>",
     "Host functions all start with <code>cl</code> and a capital letter.",
     "<p><b>Host:</b> <code>clCreateBuffer</code>, <code>clEnqueueNDRangeKernel</code>, <code>clGetDeviceIDs</code>. These are calls into the OpenCL library from your C program.</p>"
     "<p><b>Kernel:</b> <code>get_global_id</code>, <code>__global float *</code>, <code>barrier</code>. These are OpenCL C built-ins and qualifiers that only exist inside kernels.</p>"),
    ("Pick a version", "Decide",
     "<p>You want one program to run on a laptop’s integrated GPU, a friend’s AMD card and a CPU running PoCL, without checking for optional features. Which OpenCL version should your code rely on?</p>",
     "What does every OpenCL 3.0 device have to support?",
     "<p><b>OpenCL 1.2.</b> Every 3.0 device must support the 1.2 feature set; everything newer is optional and has to be queried first. Writing to 1.2 (with <code>CL_TARGET_OPENCL_VERSION 120</code>) runs on all three.</p>"),
])

C["03-setup.html"] = ([
    "You need four pieces: a <b>driver</b> (the implementation), the <b>ICD loader</b> you link against (<code>libOpenCL</code> or <code>OpenCL.dll</code>), the <b>headers</b> (<code>CL/cl.h</code>) and a C compiler.",
    "The loader finds every installed driver at run time, which is why one program can see several platforms.",
    "<code>clinfo</code> lists platforms and devices. If it shows none, a driver is missing; your code is not the problem.",
    "Define <code>CL_TARGET_OPENCL_VERSION</code> before including the header, and link with <code>-lOpenCL</code> (or <code>-framework OpenCL</code> on macOS).",
], [
    ("Which piece is missing?", "Diagnose",
     "<p>Match each message to the missing piece:</p>"
     "<pre class=\"ex-code\">1. fatal error: CL/cl.h: No such file or directory\n2. undefined reference to `clGetPlatformIDs'\n3. the program runs and prints error -1001</pre>",
     "Compile time, link time, run time.",
     "<p><b>1.</b> Headers: install <code>opencl-headers</code> or add the SDK’s include folder.</p>"
     "<p><b>2.</b> The loader isn’t linked: add <code>-lOpenCL</code> (and install <code>ocl-icd-opencl-dev</code> if the library is missing).</p>"
     "<p><b>3.</b> <code>CL_PLATFORM_NOT_FOUND_KHR</code>: the loader works but finds no driver. Install one, such as PoCL, and check <code>clinfo -l</code>.</p>"),
    ("Build it by hand", "Write",
     "<p>Write the one-line Linux command that compiles <code>devices.c</code> into a program called <code>devices</code>, with warnings on.</p>",
     "The library name is <code>OpenCL</code>, and libraries go after the source file.",
     "<pre class=\"ex-code\">cc -Wall -O2 devices.c -o devices -lOpenCL</pre><p>On macOS, replace <code>-lOpenCL</code> with <code>-framework OpenCL</code>.</p>"),
])

C["04-platform.html"] = ([
    "<b>Host</b>: your CPU running your C program. <b>Platform</b>: one vendor’s driver. <b>Device</b>: a processor that platform can run kernels on.",
    "A device is made of <b>compute units</b> (an NVIDIA SM, an AMD CU, a CPU core), and each compute unit has <b>processing elements</b>, its lanes.",
    "A work-group runs on one compute unit; its work-items run on that unit’s processing elements.",
    "Discovery uses the same two-call pattern everywhere: ask for the count, then for the list. Then describe each device with <code>clGetDeviceInfo</code>.",
], [
    ("Read a clinfo summary", "Interpret",
     "<pre class=\"ex-code\">Platform #0: NVIDIA CUDA\n  Device #0: NVIDIA GeForce RTX 3060   (28 compute units)\nPlatform #1: Portable Computing Language\n  Device #0: cpu-x86-64 AMD Ryzen 7   (16 compute units)</pre>"
     "<p>How many platforms and devices are there? What is a compute unit on each device?</p>",
     "One platform per installed driver.",
     "<p><b>2 platforms</b> (two drivers) and <b>2 devices</b>. On the GPU a compute unit is a streaming multiprocessor (SM). On the CPU, PoCL counts each hardware thread as a compute unit (8 cores × 2 threads = 16).</p>"),
    ("Count the GPUs", "Write",
     "<p>Given a platform <code>p</code>, write the call that stores the number of GPU devices in <code>cl_uint n</code> without fetching the devices.</p>",
     "Pass 0 entries and a NULL list.",
     "<pre class=\"ex-code\">cl_uint n = 0;\ncl_int err = clGetDeviceIDs(p, CL_DEVICE_TYPE_GPU, 0, NULL, &amp;n);</pre>"
     "<p>If the platform has no GPU, <code>err</code> is <code>CL_DEVICE_NOT_FOUND</code> (−1), which is not a crash: try <code>CL_DEVICE_TYPE_ALL</code> next.</p>"),
])

C["05-pipeline.html"] = ([
    "Every program follows the same path: platform, device, context, queue, buffers, program, build, kernel, arguments, write, run, read, release.",
    "The <b>context</b> owns all the objects; the <b>command queue</b> is how you send work to one device.",
    "Kernels are compiled at run time by <code>clBuildProgram</code>. When it fails, print the build log.",
    "<code>clEnqueue…</code> calls return straight away. A blocking read (<code>CL_TRUE</code>) or <code>clFinish</code> is what waits for the results.",
    "Release every object you create, in reverse order.",
], [
    ("Put them in order", "Sequence",
     "<p>Order these calls as they appear in a program:</p>"
     "<p><code>clSetKernelArg</code>, <code>clCreateContext</code>, <code>clBuildProgram</code>, <code>clEnqueueReadBuffer</code>, <code>clCreateBuffer</code>, <code>clEnqueueNDRangeKernel</code></p>",
     "You can’t create anything until the object that owns it exists.",
     "<ol><li><code>clCreateContext</code></li><li><code>clCreateBuffer</code></li><li><code>clBuildProgram</code></li><li><code>clSetKernelArg</code></li><li><code>clEnqueueNDRangeKernel</code></li><li><code>clEnqueueReadBuffer</code></li></ol>"
     "<p>Buffers and the program both only need the context, so steps 2 and 3 can swap. Arguments need both the kernel and the buffers.</p>"),
    ("Spot the bug", "Debug",
     "<pre class=\"ex-code\">clEnqueueNDRangeKernel(q, k, 1, NULL, &amp;global, NULL, 0, NULL, NULL);\nclEnqueueReadBuffer(q, buf_c, CL_FALSE, 0, bytes, c, 0, NULL, NULL);\nprintf(\"c[0] = %f\\n\", c[0]);</pre>",
     "Look at the third argument of the read.",
     "<p>The read is <b>non-blocking</b> (<code>CL_FALSE</code>), so <code>printf</code> may run before <code>c</code> has been filled. Pass <code>CL_TRUE</code>, or call <code>clFinish(q)</code> before using <code>c</code>.</p>"),
])

C["06-execution.html"] = ([
    "The <b>NDRange</b> is the whole grid you launch, in 1, 2 or 3 dimensions, with one <b>work-item</b> per point.",
    "Work-items are grouped into <b>work-groups</b>. The local size is the number of work-items per group.",
    "Without an offset, <code>get_global_id(d) == get_group_id(d) * get_local_size(d) + get_local_id(d)</code>.",
    "In OpenCL 1.2 the global size must be a multiple of the local size: round it up, then stop the extra work-items with <code>if (gid &gt;= n) return;</code>.",
    "Work-items in different work-groups can’t wait for each other inside one kernel.",
], [
    ("Round up", "Calculate",
     "<p>You have 1,000 elements and want a local size of 64 on an OpenCL 1.2 device. What global size do you launch, how many work-groups is that, and how many work-items must the bounds check stop?</p>",
     "Round 1,000 up to the next multiple of 64.",
     "<p>Global size <b>1,024</b> (16 × 64), so <b>16</b> work-groups. The last <b>24</b> work-items (IDs 1,000 to 1,023) must return without touching memory.</p>"
     "<pre class=\"ex-code\">size_t local = 64;\nsize_t global = (n + local - 1) / local * local;   /* 1024 */</pre>"),
    ("Who am I?", "Calculate",
     "<p>A 2D launch uses local size (16, 16). A work-item has <code>get_group_id(0) == 3</code> and <code>get_local_id(0) == 5</code>, <code>get_group_id(1) == 2</code> and <code>get_local_id(1) == 15</code>. What are its two global IDs?</p>",
     "Apply the formula once per dimension.",
     "<p><code>get_global_id(0)</code> = 3 × 16 + 5 = <b>53</b>. <code>get_global_id(1)</code> = 2 × 16 + 15 = <b>47</b>.</p>"),
])

C["07-memory.html"] = ([
    "<code>__global</code>: large and slow, visible to every work-item and, through buffers, to the host.",
    "<code>__constant</code>: read-only and cached, at least 64 KiB. Good for small tables every work-item reads.",
    "<code>__local</code>: fast on-chip memory shared by one work-group. It starts uninitialized, and you need a barrier between writing it and reading what others wrote.",
    "<code>__private</code>: each work-item’s own variables, usually in registers.",
    "Host-to-device copies are much slower than device memory. Copy once and keep data on the device between kernels.",
], [
    ("Which address space?", "Decide",
     "<p>Pick the best address space for each:</p><ol><li>The 9 weights of a 3×3 blur, the same for every pixel</li><li>A 16×16 tile of a matrix that a work-group reuses</li><li>A loop counter</li><li>The output image</li></ol>",
     "Who reads it, who writes it, and how big is it?",
     "<ol><li><code>__constant</code>: small, read-only, read by everyone.</li><li><code>__local</code>: shared by and reused within one work-group.</li><li>Private: a plain local variable.</li><li><code>__global</code>: large, and the host has to read it back.</li></ol>"),
    ("Spot the bug", "Debug",
     "<pre class=\"ex-code\">__kernel void shift(__global const float *in, __global float *out)\n{\n    __local float tile[64];\n    size_t lid = get_local_id(0), gid = get_global_id(0);\n    tile[lid] = in[gid];\n    out[gid] = tile[(lid + 1) % 64];\n}</pre><p>It runs with local size 64. Why are some results wrong?</p>",
     "Work-item 5 reads what work-item 6 wrote.",
     "<p>Nothing guarantees work-item <code>lid + 1</code> has written its value before work-item <code>lid</code> reads it. Add <code>barrier(CLK_LOCAL_MEM_FENCE);</code> between the write and the read.</p>"),
    ("Size local memory from the host", "Write",
     "<p>The kernel’s third argument is <code>__local float *scratch</code>. Write the host call that gives it room for 256 floats.</p>",
     "Local arguments have a size but no value.",
     "<pre class=\"ex-code\">clSetKernelArg(kernel, 2, 256 * sizeof(cl_float), NULL);</pre><p>A size with a <code>NULL</code> value tells OpenCL to allocate that much local memory for each work-group.</p>"),
])

C["08-kernels.html"] = ([
    "A kernel is <code>__kernel void name(…)</code>. It returns nothing; results go to memory.",
    "Every pointer argument needs an address space: <code>__global</code>, <code>__constant</code> or <code>__local</code>.",
    "<code>size_t</code>, <code>bool</code> and <code>half</code> can’t be kernel arguments. Match the host side with <code>cl_int</code>, <code>cl_float</code> and friends.",
    "Write float literals with <code>f</code> (<code>0.5f</code>), or you get slow or unsupported <code>double</code> math.",
    "Vector types such as <code>float4</code> and <code>uchar4</code> hold several values; convert between them with <code>convert_&lt;type&gt;()</code>, adding <code>_sat</code> to clamp.",
], [
    ("Find three bugs", "Debug",
     "<pre class=\"ex-code\">__kernel void scale(float *data, size_t n, float k)\n{\n    uint i = get_global_id(0);\n    if (i &lt; n) data[i] = data[i] * k * 0.5;\n}</pre>",
     "One is about the pointer, one about an argument type, one about a number.",
     "<ol><li><code>float *data</code> needs an address space: <code>__global float *data</code>.</li><li><code>size_t</code> is not allowed as a kernel argument: use <code>uint n</code> (and <code>cl_uint</code> on the host).</li><li><code>0.5</code> is a <code>double</code>: write <code>0.5f</code>.</li></ol>"),
    ("Write a grayscale kernel", "Write",
     "<p>Each pixel is a <code>uchar4</code> (R, G, B, A). Write a kernel that writes one <code>uchar</code> per pixel: 0.299 R + 0.587 G + 0.114 B, for <code>n</code> pixels.</p>",
     "Convert to <code>float4</code>, do the math, then convert back with saturation.",
     "<pre class=\"ex-code\">__kernel void gray(__global const uchar4 *in, __global uchar *out, uint n)\n{\n    uint i = get_global_id(0);\n    if (i &gt;= n) return;\n    float4 p = convert_float4(in[i]);\n    out[i] = convert_uchar_sat(0.299f * p.x + 0.587f * p.y + 0.114f * p.z);\n}</pre>"
     "<p>Compare with the <code>grayscale</code> kernel in <code>05_image</code>, which does the same on a 2D image.</p>"),
])

C["09-sync.html"] = ([
    "A <b>race condition</b> is a result that depends on which work-item happens to run first.",
    "<code>barrier(CLK_LOCAL_MEM_FENCE)</code> makes every work-item in the group wait, and makes local writes visible to the group. Every work-item must reach the same barrier, so never put one inside a branch only some take.",
    "There is no barrier across work-groups. To synchronize all of them, end the kernel and launch another.",
    "Atomics such as <code>atomic_add</code> and <code>atomic_inc</code> make a read-modify-write indivisible. They get slow when many work-items hit the same address.",
    "On the host, an in-order queue runs commands in order; blocking calls and <code>clFinish</code> wait; events express dependencies, and out-of-order queues need them.",
], [
    ("Predict the count", "Predict",
     "<pre class=\"ex-code\">__kernel void count_all(__global int *count)\n{\n    count[0] = count[0] + 1;\n}</pre><p>It runs with 1,024 work-items and <code>count[0]</code> starts at 0. What can the final value be? How do you fix it?</p>",
     "Two work-items can read the same old value.",
     "<p>Anything from <b>1 to 1,024</b>, and usually far less than 1,024: increments that read the same old value overwrite each other. Use an atomic:</p><pre class=\"ex-code\">atomic_inc(&amp;count[0]);</pre>"),
    ("Spot the hang", "Debug",
     "<pre class=\"ex-code\">for (uint stride = get_local_size(0) / 2; stride &gt; 0; stride /= 2) {\n    if (lid &lt; stride) {\n        scratch[lid] += scratch[lid + stride];\n        barrier(CLK_LOCAL_MEM_FENCE);\n    }\n}</pre>",
     "Which work-items reach the barrier?",
     "<p>Only work-items with <code>lid &lt; stride</code> reach the barrier, so the rest never arrive: undefined behaviour, which often hangs. Move the barrier after the <code>if</code>, inside the loop, so every work-item reaches it.</p>"),
])

C["10-projects.html"] = ([
    "Vector addition is the whole pipeline with the simplest possible kernel: start every new project from it.",
    "Naive matrix multiplication reads each element of A and B from global memory N times. Tiling loads each tile into <code>__local</code> memory once per group and reuses it.",
    "A tiled loop needs two barriers per tile: one after loading, one before the next load overwrites the tile.",
    "A reduction adds pairs in local memory, halving the active work-items each step, and produces one partial sum per group to finish on the host or in a second kernel.",
    "Image kernels use one work-item per pixel in a 2D NDRange and clamp coordinates at the borders.",
], [
    ("Count the global reads", "Calculate",
     "<p>For an N × N matrix multiply with N = 1,024, how many floats does each work-item read from global memory in the naive kernel? And in the tiled kernel with 16 × 16 tiles?</p>",
     "Naive: one row of A and one column of B. Tiled: one element of A and one of B per tile step.",
     "<p>Naive: 2N = <b>2,048</b> reads per work-item. Tiled: N / 16 = 64 tile steps, each loading one element of A and one of B, so <b>128</b> reads: 16× fewer. The other values come from fast local memory.</p>"),
    ("Size a reduction", "Calculate",
     "<p>You reduce 1,048,576 (2<sup>20</sup>) integers with local size 256 using the tree in <code>04_reduction</code>. How many partial sums come back from the first pass, and how many barriers does each work-group execute?</p>",
     "One barrier after loading, then one per halving step.",
     "<p>2<sup>20</sup> / 256 = <b>4,096</b> partial sums. Barriers: 1 after loading local memory, plus log<sub>2</sub>(256) = 8 tree steps, so <b>9</b>.</p>"),
])

C["11-debugging.html"] = ([
    "Every OpenCL call reports a <code>cl_int</code> status. Check all of them, with a small macro so it doesn’t clutter the code.",
    "A failed <code>clBuildProgram</code> (−11) tells you nothing by itself: always print the build log.",
    "Kernel bugs often show up later, at the next blocking call, as <code>CL_OUT_OF_RESOURCES</code> (−5) or a wrong result.",
    "Debug on a CPU device such as PoCL, with small sizes, <code>printf</code> in the kernel, and a CPU reference to compare against.",
], [
    ("Match the error code", "Diagnose",
     "<p>What usually causes each of these?</p><pre class=\"ex-code\">-11  CL_BUILD_PROGRAM_FAILURE\n-46  CL_INVALID_KERNEL_NAME\n-52  CL_INVALID_KERNEL_ARGS\n-54  CL_INVALID_WORK_GROUP_SIZE</pre>",
     "Which call returns each one?",
     "<ul><li><b>−11</b>: the kernel source doesn’t compile. Read the build log.</li><li><b>−46</b>: the name passed to <code>clCreateKernel</code> doesn’t match any <code>__kernel</code> function.</li><li><b>−52</b>: at least one kernel argument was never set with <code>clSetKernelArg</code>.</li><li><b>−54</b>: the local size doesn’t divide the global size, or is larger than the device allows.</li></ul>"),
    ("Works for 1,024, breaks for 1,000", "Debug",
     "<p>A vector-add program is correct for <code>n = 1024</code>. With <code>n = 1000</code> the host rounds the global size up to 1,024, and the run sometimes fails with −5 or corrupts other data. What is missing from the kernel?</p>",
     "What do work-items 1,000 to 1,023 do?",
     "<p>A bounds check. The 24 extra work-items read and write past the end of the buffers. Add <code>if (i &gt;= n) return;</code> at the top of the kernel and pass <code>n</code> as an argument.</p>"),
])

C["12-performance.html"] = ([
    "Measure first: create the queue with profiling enabled and read <code>CL_PROFILING_COMMAND_START</code> and <code>_END</code> from the kernel’s event (in nanoseconds).",
    "Most simple kernels are memory-bound. Compare the bytes they move per second with the device’s bandwidth.",
    "Coalescing: neighbouring work-items should read neighbouring addresses (<code>in[gid]</code>, not <code>in[gid * stride]</code>).",
    "Choose a local size that is a multiple of the SIMD width (32 or 64) with enough groups to fill every compute unit, or pass <code>NULL</code> and let the driver choose.",
    "Divergence: when lanes of one SIMD group take different branches, the hardware runs both paths.",
], [
    ("Coalesced or not?", "Decide",
     "<p>Which of these reads let neighbouring work-items touch neighbouring addresses? (<code>gid</code> is the global ID, <code>lid</code> the local ID, N = 1,024.)</p><pre class=\"ex-code\">(a) a[gid]\n(b) a[gid * 32]\n(c) a[gid + 1]\n(d) a[lid * N + get_group_id(0)]</pre>",
     "Write out the addresses for gid 0, 1, 2.",
     "<p><b>(a)</b> and <b>(c)</b> are coalesced: consecutive work-items read consecutive floats. <b>(b)</b> jumps 32 floats between neighbours, and <b>(d)</b> jumps a whole row (it reads a column), so each work-item needs its own memory transaction.</p>"),
    ("Effective bandwidth", "Calculate",
     "<p>A kernel reads two float arrays and writes one, each 16,777,216 elements, in 2.0 ms. What bandwidth does it achieve? The GPU’s peak is 448 GB/s: is the kernel limited by memory?</p>",
     "Bytes moved = 3 arrays × elements × 4 bytes.",
     "<p>3 × 16,777,216 × 4 = 201,326,592 bytes in 0.002 s ≈ <b>101 GB/s</b>, about 22% of peak. It does almost no arithmetic, so it is memory-bound, but far from the limit: check that the access pattern is coalesced and the launch is big enough.</p>"),
])

C["13-modern.html"] = ([
    "OpenCL 3.0 is OpenCL 1.2 plus optional features. Ask the host (<code>CL_DEVICE_OPENCL_C_FEATURES</code>) and test <code>__opencl_c_&lt;feature&gt;</code> macros in the kernel.",
    "Build with <code>-cl-std=CL3.0</code> (or <code>CL3.1</code>). Without it the compiler uses OpenCL C 1.x and none of the feature macros are defined.",
    "OpenCL 3.1 makes sub-groups, SPIR-V 1.0 to 1.4 and nine former extensions required.",
    "Sub-groups are the hardware’s SIMD groups. Shuffles and reductions share values between their work-items without local memory or barriers.",
    "Portable pattern: <code>#ifdef</code> the feature for the fast path, keep a 1.2 path in the <code>#else</code>, and ship one source file.",
], [
    ("Why is the fast path never used?", "Debug",
     "<p>A 3.0 device reports <code>__opencl_c_subgroups</code>, but the kernel’s <code>#ifdef __opencl_c_subgroups</code> branch is never compiled. The host builds with:</p><pre class=\"ex-code\">clBuildProgram(prog, 1, &amp;dev, \"\", NULL, NULL);</pre>",
     "Which OpenCL C version is used when no option is given?",
     "<p>With no <code>-cl-std</code> option the program is compiled as OpenCL C 1.x, where feature macros don’t exist. Pass <code>\"-cl-std=CL3.0\"</code> (after checking the device lists OpenCL C 3.0).</p>"),
    ("Predict the shuffle", "Predict",
     "<p>A sub-group of 8 work-items holds <code>x</code> = 3, 1, 4, 1, 5, 9, 2, 6 in lanes 0 to 7. What does lane 7 get from <code>sub_group_shuffle(x, (lane + 1) % 8)</code>? What does every lane get from <code>sub_group_reduce_add(x)</code>?</p>",
     "The shuffle wraps around inside the sub-group.",
     "<p>Lane 7 reads lane (7 + 1) % 8 = 0, so it gets <b>3</b>. The reduction gives every lane the sum, <b>31</b>.</p>"),
])


def li(items):
    return "\n".join("<li>%s</li>" % x for x in items)


def block(name):
    ideas, exercises = C[name]
    mid = re.search(r"(\d\d)-", name).group(1)
    out = ['<!--learn-->', '<section class="recap">', '<h2 id="key-ideas">Key ideas</h2>', '<ul>', li(ideas), '</ul>', '</section>', '',
           '<section class="practice">', '<h2 id="practice">Practice</h2>',
           '<p class="practice-intro">Work each one out on paper or in your editor before opening the answer. Tick it off when you’ve got it.</p>']
    for n, (title, kind, body, hint, answer) in enumerate(exercises, 1):
        out += ['<div class="exercise" data-ex="m%s-%d">' % (mid, n),
                '<p class="ex-head"><span class="ex-kind">%s</span> <span class="ex-title">%s</span></p>' % (kind, title),
                body,
                '<details class="ex-hint"><summary>Hint</summary><div>%s</div></details>' % hint,
                '<details class="ex-answer"><summary>Show the answer</summary><div>%s</div></details>' % answer,
                '</div>']
    out += ['</section>', '<!--/learn-->', '']
    return "\n".join(out)


for name in C:
    path = os.path.join(ROOT, "tools", "src", name)
    s = open(path, encoding="utf-8").read()
    s = re.sub(r"<!--learn-->.*?<!--/learn-->\n\n?", "", s, flags=re.S)
    i = s.index('<div class="quiz"')
    s = s[:i] + block(name) + "\n" + s[i:]
    open(path, "w", encoding="utf-8").write(s)
    print("added recap and %d exercises to %s" % (len(C[name][1]), name))

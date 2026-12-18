/* notes.js - line-by-line explanations shown when you click a line of code.
 * NOTES[key] = [[substring that identifies the line, 'HTML explanation'], ...]
 * Notes are matched in order, each searching from the previous match onward. */
window.NOTES = {};

NOTES['01_vector_add/vector_add.c'] = [
  ['#define CL_TARGET_OPENCL_VERSION 120', 'Tells the OpenCL headers which API version we target (1.2). Without it, new headers assume 3.0 and print warnings. It must come <i>before</i> the <code>#include</code>.'],
  ['#ifdef __APPLE__', 'On macOS the header lives in the OpenCL <i>framework</i> (<code>&lt;OpenCL/opencl.h&gt;</code>); everywhere else it is <code>&lt;CL/cl.h&gt;</code>.'],
  ['#define N (1024 * 1024)', 'We add one million pairs of numbers. Big enough that parallelism matters, small enough for any device.'],
  ['#define CHECK(err, what)', 'A tiny error-check macro. Almost every OpenCL function returns a <code>cl_int</code> status (or writes one through a pointer). <code>CL_SUCCESS</code> is 0; anything else is a negative error code.'],
  ['do {', 'The <code>do { … } while (0)</code> wrapper makes the macro behave like one statement, so it is safe inside <code>if</code>/<code>else</code> without braces.'],
  ['static char *load_text_file', 'Reads the kernel source (<code>vector_add.cl</code>) into memory. OpenCL compiles kernels <b>at run time</b> from a string, so the host must load the text first.'],
  ['cl_int err;', '<code>cl_int</code> is OpenCL’s 32-bit integer type. We reuse <code>err</code> for every status code.'],
  ['float *a = malloc(bytes);', 'Ordinary host arrays in RAM. The device cannot see these; we will copy them into device buffers.'],
  ['a[i] = (float)i;', 'Test data: <code>a[i] = i</code> and <code>b[i] = 2i</code>, so the right answer is <code>c[i] = 3i</code>.'],
  ['cl_platform_id platform;', '<b>Step 1.</b> An opaque handle to a platform (an installed OpenCL driver).'],
  ['clGetPlatformIDs(1, &platform, &num_platforms)', '“Give me up to <b>1</b> platform.” The third argument receives how many exist in total. To pick among several, call it first with <code>0, NULL</code> to get the count (see <code>devices.c</code>).'],
  ['clGetDeviceIDs(platform, CL_DEVICE_TYPE_GPU', '<b>Step 2.</b> Ask this platform for one GPU. Returns <code>CL_DEVICE_NOT_FOUND</code> if it has none…'],
  ['clGetDeviceIDs(platform, CL_DEVICE_TYPE_ALL', '…in which case we accept any device type (CPU, accelerator), so the program runs everywhere.'],
  ['clGetDeviceInfo(device, CL_DEVICE_NAME', 'Query a property of the device. <code>clGetDeviceInfo</code> can return dozens of properties: memory sizes, compute units, limits…'],
  ['clCreateContext(NULL, 1, &device', '<b>Step 3.</b> Create a context for our one device. Arguments: properties (NULL = default), number of devices, device list, error callback (NULL), callback data, and <code>&amp;err</code>.'],
  ['clCreateCommandQueue(context, device, 0, &err)', '<b>Step 4.</b> A queue to our device. <code>0</code> = in-order, no profiling. <span class="muted">In OpenCL 2.0+ this function is deprecated in favour of <code>clCreateCommandQueueWithProperties</code>, but the 1.2 call still works everywhere.</span>'],
  ['cl_mem buf_a = clCreateBuffer', '<b>Step 5.</b> Allocate <code>bytes</code> of device memory. <code>CL_MEM_READ_ONLY</code> = kernels will only read it. The <code>NULL</code> means “no host data to copy in yet”.'],
  ['cl_mem buf_c = clCreateBuffer', 'The output buffer is <code>CL_MEM_WRITE_ONLY</code> from the kernel’s point of view. These flags let the driver place memory optimally.'],
  ['char *source = load_text_file("vector_add.cl")', '<b>Step 6.</b> Read the kernel source file (it must be in the current folder).'],
  ['clCreateProgramWithSource(context, 1,', 'Wrap 1 source string in a program object. The <code>NULL</code> lengths argument means “the strings are NUL-terminated”.'],
  ['clBuildProgram(program, 1, &device, "", NULL, NULL)', '<b>Step 7.</b> Compile the program for our device. The empty string is the build options, e.g. <code>"-DTILE=16"</code> or <code>"-cl-fast-relaxed-math"</code>.'],
  ['clGetProgramBuildInfo(program, device, CL_PROGRAM_BUILD_LOG, 0, NULL, &log_size)', 'If the build failed, ask for the <b>build log</b>: first its size, then the text. This is how you see compiler errors such as “undeclared identifier”.'],
  ['clCreateKernel(program, "vector_add", &err)', '<b>Step 8.</b> Get the kernel by its exact function name. A typo here gives <code>CL_INVALID_KERNEL_NAME</code> (-46).'],
  ['cl_uint n = N;', 'Scalar kernel arguments must match the kernel’s type exactly: the kernel takes <code>unsigned int</code>, which is <code>cl_uint</code> on the host.'],
  ['clSetKernelArg(kernel, 0, sizeof(cl_mem), &buf_a)', '<b>Step 9.</b> Argument 0 = buffer <code>a</code>. Pass the <b>size of the handle</b> and a <b>pointer to the handle</b>. Errors are OR-ed together and checked once below.'],
  ['clSetKernelArg(kernel, 3, sizeof(cl_uint), &n)', 'Argument 3 is a plain value. The value is copied now, so changing <code>n</code> later does not affect this launch.'],
  ['clEnqueueWriteBuffer(queue, buf_a, CL_TRUE', '<b>Step 10.</b> Copy host array <code>a</code> into <code>buf_a</code>. Arguments: queue, buffer, blocking?, offset, size, host pointer, then the event wait list (0, NULL) and an output event (NULL).'],
  ['size_t global_size = N;', 'The <b>global size</b>: how many work-items to launch in total. One per element.'],
  ['clEnqueueNDRangeKernel(queue, kernel, 1, NULL, &global_size, NULL,', '<b>Step 11.</b> Launch! <code>1</code> = one dimension; <code>NULL</code> = no global offset; <code>&amp;global_size</code>; local size <code>NULL</code> = let the driver choose the work-group size.'],
  ['clEnqueueReadBuffer(queue, buf_c, CL_TRUE', '<b>Step 12.</b> Copy the result back. Blocking, so after this line <code>c[]</code> is ready. The in-order queue guarantees the kernel has finished first.'],
  ['if (fabsf(c[i] - expected) > 1e-5f * fabsf(expected))', 'Always verify GPU results against a simple CPU version. Compare floats with a tolerance, never with <code>==</code>.'],
  ['clReleaseKernel(kernel);', '<b>Step 13.</b> Release every object you created. OpenCL objects are reference-counted; release drops the count and frees the object at zero.'],
  ['clReleaseContext(context);', 'The context goes last, after everything that lives inside it.']
];

NOTES['01_vector_add/vector_add.cl'] = [
  ['__kernel void vector_add', '<code>__kernel</code> marks a function the host can launch. Kernels always return <code>void</code>; results are written to memory.'],
  ['__global const float *a', '<code>__global</code> says the pointer points into the device’s global memory (our buffers). <code>const</code> = we only read it.'],
  ['__global float *c', 'The output buffer: not <code>const</code>, because we write to it.'],
  ['const unsigned int n', 'A plain value argument, copied in by <code>clSetKernelArg</code>. Every work-item sees the same <code>n</code>.'],
  ['size_t i = get_global_id(0);', 'The key line. Each work-item asks “what is my index in dimension 0?” and gets a different answer: 0, 1, 2, … N−1. That is how one function processes a million elements.'],
  ['if (i < n) {', 'A bounds check. If the global size was rounded up (to suit a work-group size), the extra work-items must not write past the end of the buffer.'],
  ['c[i] = a[i] + b[i];', 'The actual work: one addition. There is no loop. The loop has become the NDRange.']
];

NOTES['00_devices/devices.c'] = [
  ['#include "clu.h"', 'Our helper header: sets the OpenCL version, includes the right header for each OS, and provides <code>CHECK()</code>.'],
  ['CHECK(clGetPlatformIDs(0, NULL, &num_platforms))', 'The <b>two-call pattern</b>, part 1: pass 0 and NULL to learn <i>how many</i> platforms exist.'],
  ['malloc(num_platforms * sizeof *platforms)', 'Allocate an array big enough for all of them…'],
  ['CHECK(clGetPlatformIDs(num_platforms, platforms, NULL))', '…part 2: fetch the handles into the array.'],
  ['clGetPlatformInfo(platforms[p], CL_PLATFORM_NAME', 'Ask a platform about itself: name, vendor, version. Arguments: what to query, buffer size, buffer, and an optional “size actually needed”.'],
  ['clGetDeviceIDs(platforms[p], CL_DEVICE_TYPE_ALL, 0, NULL, &num_devices)', 'Same two-call pattern for devices. <code>CL_DEVICE_TYPE_ALL</code> means every kind of device on this platform.'],
  ['if (err == CL_DEVICE_NOT_FOUND', 'A platform with no devices is not an error worth stopping for; just report it.'],
  ['CHECK(clGetDeviceIDs(platforms[p], CL_DEVICE_TYPE_ALL, num_devices, devices, NULL))', 'Fetch the device handles.'],
  ['CL_DEVICE_MAX_COMPUTE_UNITS', 'Number of <b>compute units</b>: how many work-groups can run side by side (roughly).'],
  ['CL_DEVICE_MAX_WORK_GROUP_SIZE', 'Largest number of work-items allowed in one work-group on this device.'],
  ['CL_DEVICE_MAX_WORK_ITEM_SIZES', 'Per-dimension limits on the work-group size (an array of up to 3 <code>size_t</code>).'],
  ['CL_DEVICE_GLOBAL_MEM_SIZE', 'Total global memory, in bytes (<code>cl_ulong</code>).'],
  ['CL_DEVICE_LOCAL_MEM_SIZE', 'Local memory available to one work-group, in bytes. Typically 32 or 64 KiB on GPUs.'],
  ['CL_DEVICE_MAX_MEM_ALLOC_SIZE', 'The largest single buffer you may create, often only ¼ of global memory.'],
  ['free(devices);', 'Handles from <code>clGetDeviceIDs</code> are not reference-counted root devices, so we only free our array; no <code>clRelease</code> needed.']
];

NOTES['clu-pick'] = [
  ['static inline void clu_pick_device', 'Fills in a platform and device for the caller. Used by every example after vector_add.'],
  ['CHECK(clGetPlatformIDs(0, NULL, &num_platforms))', 'How many platforms are installed?'],
  ['cl_platform_id platforms[16];', 'A fixed array is fine here: machines rarely have more than a handful of platforms.'],
  ['const char *pref = getenv("CLU_DEVICE")', 'Let the user override the choice from the shell: <code>CLU_DEVICE=cpu ./matmul</code>.'],
  ['cl_device_type order[2]', 'Search twice: first for the preferred type, then for anything.'],
  ['clGetDeviceIDs(platforms[p], order[pass], 1, &dev, &count)', 'Ask each platform for one device of the wanted type. Failure just means “try the next one”.'],
  ['*out_platform = platforms[p];', 'Found one: return it through the output pointers.'],
  ['fprintf(stderr, "No OpenCL devices found.\\n");', 'Nothing usable at all: probably no driver installed.']
];

NOTES['clu-check'] = [
  ['#define CHECK(call)', '<code>CHECK(clFinish(q));</code> runs the call, and if it returns anything but <code>CL_SUCCESS</code>, prints the file, line, the call’s source text and the error name, then exits.'],
  ['cl_int clu_err_ = (call);', 'Evaluate the call exactly once and keep the result.'],
  ['__LINE__, #call, clu_error_string(clu_err_)', '<code>#call</code> turns the macro argument into a string, so the message shows the exact call that failed. <code>clu_error_string</code> maps −54 to <code>"CL_INVALID_WORK_GROUP_SIZE"</code>.'],
  ['#define CHECK_ERR(err, what)', 'For <code>clCreate…</code> functions, which return an object and report the status through <code>&amp;err</code>: check <code>err</code> right after the call.']
];

NOTES['clu-time'] = [
  ['static inline double clu_event_ms', 'Returns how long one command ran on the device, in milliseconds.'],
  ['CL_PROFILING_COMMAND_START', 'Device timestamp (nanoseconds) when execution began. Needs a queue created with <code>CL_QUEUE_PROFILING_ENABLE</code> and a completed command.'],
  ['CL_PROFILING_COMMAND_END', 'Device timestamp when it finished.'],
  ['return (double)(end - start) * 1e-6;', 'Nanoseconds to milliseconds.']
];

NOTES['02_ndrange/ndrange.cl'] = [
  ['size_t gx = get_global_id(0);', 'Position in the whole grid along x (dimension 0).'],
  ['size_t gy = get_global_id(1);', 'Position along y (dimension 1). Only meaningful in a 2D or 3D launch.'],
  ['size_t width = get_global_size(0);', 'The grid’s width, needed to flatten (x, y) into one array index.'],
  ['size_t slot = (gy * width + gx) * 6;', 'Row-major flattening: row × width + column. Each work-item owns 6 consecutive ints.'],
  ['out[slot + 2] = (int)get_local_id(0);', 'Position inside the work-group: restarts at 0 in every group.'],
  ['out[slot + 4] = (int)get_group_id(0);', 'Which work-group this work-item belongs to.']
];

NOTES['02_ndrange/ndrange.c'] = [
  ['size_t global[2] = { 8, 4 };', 'Default NDRange: 8 work-items wide, 4 tall.'],
  ['size_t local[2] = { 4, 2 };', 'Default work-group: 4 × 2, so there will be 2 × 2 groups.'],
  ['global[0] % local[0] != 0', 'Enforce the OpenCL 1.2 rule ourselves, with a friendlier message than error −54.'],
  ['clu_pick_device(&platform, &device);', 'Steps 1–2 via our helper (first GPU, else any device).'],
  ['size_t bytes = count * 6 * sizeof(cl_int);', 'Six ints per work-item: gx, gy, lx, ly, group x, group y.'],
  ['clu_build_program(ctx, device, src, "")', 'Steps 6–7 via the helper, which prints the build log if compilation fails.'],
  ['clEnqueueNDRangeKernel(queue, kernel, 2, NULL, global, local, 0, NULL, NULL)', '<code>work_dim = 2</code>: a 2D launch. Both <code>global</code> and <code>local</code> are arrays of 2 sizes.'],
  ['clEnqueueReadBuffer(queue, out, CL_TRUE', 'Blocking read: afterwards <code>ids</code> holds what every work-item wrote.'],
  ['const cl_int *r = ids + (y * global[0] + x) * 6;', 'Same row-major indexing as the kernel, to find each work-item’s record.']
];

NOTES['03_matmul/matmul.cl'] = [
  ['#define TILE 16', 'Default tile size, normally overridden by the host with the build option <code>-DTILE=16</code>.'],
  ['int col = get_global_id(0);', 'Dimension 0 is the column, so neighbouring work-items read neighbouring elements of B and C (coalesced).'],
  ['if (row >= N || col >= N) return;', 'Safe in the naive kernel because it has no barriers. Padding work-items just stop.'],
  ['sum += A[row * N + k] * B[k * N + col];', 'Every iteration reads A and B from global memory: 2N global reads per work-item.'],
  ['__local float tileA[TILE][TILE];', 'Local arrays declared inside the kernel: one copy per work-group, shared by its TILE × TILE work-items.'],
  ['int lx = get_local_id(0);', 'Position inside the tile.'],
  ['int num_tiles = (N + TILE - 1) / TILE;', 'How many tile steps it takes to walk along a whole row of A / column of B (rounded up).'],
  ['tileA[ly][lx] = (row < N && a_col < N)', 'Each work-item loads exactly ONE element of A’s tile, or 0 if it is outside the matrix. Zeros don’t change the sum, and every work-item still reaches the barriers.'],
  ['tileB[ly][lx] = (b_row < N && col < N)', '…and one element of B’s tile.'],
  ['barrier(CLK_LOCAL_MEM_FENCE);', 'Wait until the whole tile is loaded before anyone reads it.'],
  ['sum += tileA[ly][k] * tileB[k][lx];', 'TILE multiply-adds using only fast local memory. Each loaded value is reused by TILE work-items.'],
  ['barrier(CLK_LOCAL_MEM_FENCE);', 'Wait until everyone is done with this tile before the next iteration overwrites it.'],
  ['if (row < N && col < N)', 'Only real elements are written. Padding work-items took part in loading but write nothing.']
];

NOTES['03_matmul/matmul.c'] = [
  ['#define TILE 16', 'The tile size, used for the local work size AND passed to the kernel compiler, so both sides agree.'],
  ['static void matmul_cpu', 'A plain triple loop: the reference answer to check the device against.'],
  ['fabsf(got[i] - want[i]) > 1e-3f * (1.0f + fabsf(want[i]))', 'Floating-point sums done in a different order differ slightly, so compare with a relative tolerance.'],
  ['CL_DEVICE_MAX_WORK_GROUP_SIZE', 'The tiled kernel needs TILE × TILE = 256 work-items per group; some devices allow fewer.'],
  ['CL_QUEUE_PROFILING_ENABLE', 'Turn on profiling so each kernel’s device time can be read from its event.'],
  ['CL_MEM_READ_ONLY | CL_MEM_COPY_HOST_PTR, bytes, A', 'Create the buffer and copy A into it in one call: no separate <code>clEnqueueWriteBuffer</code> needed.'],
  ['snprintf(options, sizeof options, "-DTILE=%d", TILE);', 'Build options work like compiler flags. <code>-DTILE=16</code> defines the macro used by the kernel.'],
  ['size_t local[2] = { TILE, TILE };', 'Work-groups of 16 × 16 = 256 work-items, one per element of a C tile.'],
  ['clu_round_up((size_t)N, TILE)', 'Round the global size up to a multiple of TILE so any N works (OpenCL 1.2 rule).'],
  ['const char *names[2]', 'The same host code runs both kernels by name.'],
  ['CHECK(clSetKernelArg(k, 3, sizeof(int), &N));', 'N is an <code>int</code> in the kernel, so pass <code>sizeof(int)</code>.'],
  ['clEnqueueNDRangeKernel(queue, k, 2, NULL, global, local, 0, NULL, &ev)', 'Launch the 2D NDRange and keep the event for timing.'],
  ['double ms = clu_event_ms(ev);', 'Device execution time from the profiling timestamps.'],
  ['2.0 * N * (double)N * N', 'Matrix multiply does N³ multiply-adds = 2N³ floating-point operations.'],
  ['clReleaseEvent(ev);', 'Events are objects too: release them.']
];

NOTES['04_reduction/reduction.cl'] = [
  ['__local int *scratch', 'A local-memory pointer argument. The host chooses its size with <code>clSetKernelArg(k, 2, bytes, NULL)</code>.'],
  ['scratch[lid] = (gid < n) ? input[gid] : 0;', 'Step 1: each work-item copies one value from global to local memory. Padding work-items contribute 0.'],
  ['barrier(CLK_LOCAL_MEM_FENCE);', 'All values must be in local memory before anyone starts adding.'],
  ['for (size_t stride = group_size / 2; stride > 0; stride /= 2)', 'Stride halves each step: for 256 items, 128, 64, …, 1. That is 8 steps = log₂256.'],
  ['if (lid < stride)', 'Only the first half of the still-active work-items add; the rest idle.'],
  ['scratch[lid] += scratch[lid + stride];', 'Add the partner value that is <code>stride</code> slots to the right. “Sequential addressing” keeps active work-items contiguous, so few SIMD groups diverge.'],
  ['barrier(CLK_LOCAL_MEM_FENCE);  /* every item', 'This barrier is OUTSIDE the <code>if</code>: all work-items must reach it, including idle ones.'],
  ['if (lid == 0)', 'Work-item 0 now holds the group total…'],
  ['partial_sums[get_group_id(0)] = scratch[0];', '…and writes it to slot number <i>group id</i> of the output.']
];

NOTES['04_reduction/reduction.c'] = [
  ['data[i] = rand() % 10;', 'Integers make the GPU-vs-CPU check exact. (Float sums depend on the order of additions.)'],
  ['while (local > max_wg) local /= 2;', 'Keep the work-group size a power of two that the device supports, since the kernel’s tree requires a power of two.'],
  ['CL_MEM_READ_WRITE | CL_MEM_COPY_HOST_PTR', 'Input buffer created already filled. READ_WRITE because later passes write partial sums into it.'],
  ['CHECK(clSetKernelArg(kernel, 2, local * sizeof(int), NULL));', 'Allocate <code>local × 4</code> bytes of local memory per work-group: size given, value NULL.'],
  ['while (remaining > 1)', 'Keep reducing until one value is left: 1,000,000 → 3,907 → 16 → 1.'],
  ['size_t global = groups * local;', 'A whole number of work-groups (global must be a multiple of local in 1.2).'],
  ['CHECK(clSetKernelArg(kernel, 3, sizeof(cl_uint), &remaining));', 'Tell the kernel how many values are real; the rest of the last group pads with zeros.'],
  ['CHECK(clWaitForEvents(1, &ev));', 'Wait for this pass so its profiling time can be read.'],
  ['cl_mem tmp = buf_in;', 'Ping-pong: this pass’s output buffer becomes the next pass’s input. No data goes back to the host in between.'],
  ['clEnqueueReadBuffer(queue, buf_in, CL_TRUE, 0, sizeof(int), &result', 'Read back just 4 bytes, the final sum.']
];

NOTES['05_image/image.cl'] = [
  ['__global const uchar4 *rgba', 'Each element is one pixel: 4 unsigned bytes (R, G, B, A) as a single vector value.'],
  ['int x = get_global_id(0);', '2D NDRange: x = column, y = row. One work-item per pixel.'],
  ['if (x >= width || y >= height) return;', 'The global size was rounded up to a multiple of 16; padding work-items stop here (no barriers, so this is safe).'],
  ['uchar4 p = rgba[y * width + x];', 'One load fetches all four channels.'],
  ['float4 f = convert_float4(p);', 'Explicit vector conversion: four bytes to four floats in one call.'],
  ['float lum = 0.299f * f.x + 0.587f * f.y + 0.114f * f.z;', 'Standard luminance weights; <code>.x .y .z</code> are R, G, B.'],
  ['convert_uchar_sat_rte(lum)', '<code>_sat</code> clamps to 0–255, <code>_rte</code> rounds to nearest. A plain cast would truncate.'],
  ['int yy = clamp(y + dy, 0, height - 1);', 'Edge handling: coordinates outside the image are clamped to the border, so we never read out of bounds.'],
  ['out[y * width + x] = (uchar)(sum / (side * side));', 'Average of (2R+1)² pixels. Integer division, like the CPU reference in the animation.'],
  ['__constant float *weights', 'The 9 filter weights live in constant memory: read-only, cached, and broadcast to every work-item.'],
  ['sum += weights[(dy + 1) * 3 + (dx + 1)]', 'All work-items read the same weight at the same time: the ideal constant-memory pattern.']
];

NOTES['05_image/image.c'] = [
  ['static unsigned char *read_ppm', 'Reads a binary PPM (P6), the simplest colour image format, and expands RGB to RGBA so each pixel is a 4-byte <code>uchar4</code>.'],
  ['static unsigned char *make_test_pattern', 'Without an input file, draw gradients plus a checkerboard so blur effects are easy to see.'],
  ['static void write_pgm', 'PGM (P5) is the grayscale cousin of PPM: a tiny header, then one byte per pixel.'],
  ['cl_mem d_rgba = clCreateBuffer(ctx, CL_MEM_READ_ONLY | CL_MEM_COPY_HOST_PTR, pixels * 4, rgba', 'Upload the image once, at buffer creation.'],
  ['cl_mem d_gray = clCreateBuffer(ctx, CL_MEM_READ_WRITE', 'READ_WRITE: written by grayscale, then read by both blurs.'],
  ['const float weights[9]', 'A 3×3 Gaussian: centre weight 4/16, edges 2/16, corners 1/16. Sum = 1, so brightness is preserved.'],
  ['sizeof weights, (void *)weights, &err);', 'A small buffer for the <code>__constant</code> argument.'],
  ['CHECK(clSetKernelArg(k_blur, 0, sizeof(cl_mem), &d_gray));', 'The blur’s input is the grayscale kernel’s output buffer: it never leaves the device.'],
  ['size_t local[2] = { 16, 16 };', '16 × 16 = 256 work-items per group, a common good choice for 2D.'],
  ['clEnqueueNDRangeKernel(queue, k_gray', 'Three launches into one in-order queue: each starts after the previous finishes, so no events are needed.'],
  ['int cpu = (int)(lum + 0.5f);', 'Spot-check one pixel with the same formula on the CPU.'],
  ['write_pgm("blur.pgm", blur, width, height);', 'Open the PGM files with GIMP, IrfanView, macOS Preview, eog…']
];

NOTES['06_events/events.c'] = [
  ['CL_DEVICE_QUEUE_PROPERTIES', 'Ask which queue properties this device supports before requesting them.'],
  ['props |= CL_QUEUE_OUT_OF_ORDER_EXEC_MODE_ENABLE;', 'Out-of-order only if supported. Otherwise the same program still works with an in-order queue.'],
  ['cl_kernel k_scale_b = clCreateKernel(program, "scale", &err);', 'Two kernel objects for the same function, so each keeps its own arguments, which is essential when both may be in flight at once.'],
  ['cl_event ev_wa, ev_wb, ev_sa, ev_sb, ev_add, ev_read;', 'One event per command, to wire up the dependency graph.'],
  ['clEnqueueWriteBuffer(queue, dA, CL_FALSE, 0, bytes, a, 0, NULL, &ev_wa)', 'Non-blocking write that returns its event. <code>a</code> must stay unchanged until <code>ev_wa</code> completes.'],
  ['clEnqueueNDRangeKernel(queue, k_scale_a, 1, NULL, &global, NULL, 1, &ev_wa, &ev_sa)', 'Wait list of 1 event: scale A may start only after write A. It doesn’t wait for write B.'],
  ['cl_event both[2] = { ev_sa, ev_sb };', 'A wait list with two events…'],
  ['clEnqueueNDRangeKernel(queue, k_add, 1, NULL, &global, NULL, 2, both, &ev_add)', '…so the add waits for both scales.'],
  ['CHECK(clWaitForEvents(1, &ev_read));', 'The host blocks here until the read has finished. Only now is <code>c[]</code> valid.'],
  ['CL_PROFILING_COMMAND_QUEUED, sizeof t0, &t0', 'Use the first command’s QUEUED time as time zero for the timeline.'],
  ['for (int i = 0; i < 6; i++) clReleaseEvent(all[i]);', 'Every event returned to you must be released.']
];

NOTES['06_events/events.cl'] = [
  ['__kernel void scale', 'Multiplies every element in place by a factor.'],
  ['__kernel void add', 'The familiar element-wise addition.']
];

NOTES['07_errors/errors.c'] = [
  ['static void report(const char *what, cl_int err)', 'Unlike CHECK, this prints the error and carries on, so we can demonstrate several failures in one run.'],
  ['clBuildProgram(bad, 1, &device, "-DBREAK_IT", NULL, NULL)', 'Mistake 1: build with <code>-DBREAK_IT</code>, which switches on the broken line in <code>errors.cl</code>. Returns −11.'],
  ['CL_PROGRAM_BUILD_LOG, 0, NULL, &size', 'Fetch the build log: the only place the actual compiler error is reported.'],
  ['clCreateKernel(program, "doubleIt", &err)', 'Mistake 2: the kernel is called <code>double_it</code>. Names are exact and case-sensitive → −46.'],
  ['err = clEnqueueNDRangeKernel(queue, k, 1, NULL, &global, NULL, 0, NULL, NULL);', 'Mistake 3: no arguments set yet → −52 <code>CL_INVALID_KERNEL_ARGS</code>.'],
  ['clSetKernelArg(k, 0, sizeof(int), &buf)', 'Mistake 4: a buffer argument needs <code>sizeof(cl_mem)</code> → −51.'],
  ['clSetKernelArg(k, 5, sizeof(cl_uint), &n)', 'The kernel has 2 parameters (indexes 0 and 1) → −49.'],
  ['err = clEnqueueNDRangeKernel(queue, k, 1, NULL, &global, &local, 0, NULL, NULL);', 'Mistake 5: 1000 isn’t a multiple of 64 → −54.'],
  ['size_t rounded = clu_round_up(n, local);', 'The fix: round up to 1024 (the kernel has an <code>if (i &lt; n)</code> guard).'],
  ['2 * n * sizeof(float), host, 0, NULL, NULL);', 'Mistake 6: reading 8000 bytes from a 4000-byte buffer → −30 <code>CL_INVALID_VALUE</code>.']
];

NOTES['07_errors/errors.cl'] = [
  ['#ifdef BREAK_IT', 'Preprocessor switch: only when the host passes <code>-DBREAK_IT</code> does the compiler see the broken line.'],
  ['data[i] = data[i] * factor', 'Two bugs: <code>factor</code> is undeclared and the semicolon is missing.'],
  ['if (i < n)', 'The correct version, with a bounds check.']
];

NOTES['08_perf/perf.cl'] = [
  ['out[i] = in[i];', 'Coalesced: work-item i reads address i, so neighbours read neighbours.'],
  ['size_t j = (i % rows) * stride + (i / rows);', 'A permutation where consecutive work-items read addresses <code>stride</code> floats apart. Every element is still read exactly once, just in a bad order.'],
  ['float work(float x, int iterations)', 'A plain helper function: kernels can call ordinary functions, which are usually inlined.'],
  ['if (i % 2 == 0)', 'Neighbouring work-items disagree: inside every SIMD group, half go one way and half the other.'],
  ['if ((i / 64) % 2 == 0)', 'The condition changes only every 64 work-items, so every SIMD group (32 or 64 wide) agrees.']
];

NOTES['08_perf/perf.c'] = [
  ['#define REPEATS 5', 'Run each kernel several times and keep the fastest, to filter out noise and first-run costs.'],
  ['CHECK(clWaitForEvents(1, &ev));', 'The command must be complete before its profiling timestamps are available.'],
  ['CL_QUEUE_PROFILING_ENABLE', 'Required for <code>clGetEventProfilingInfo</code>.'],
  ['double gb = 2.0 * bytes / 1e9;', 'A copy reads and writes every byte: 2 × bytes moved. Divide by time for GB/s.'],
  ['size_t sizes[] = { 1, 8, 32, 64, 128, 256, 512, 1024 };', 'Work-group sizes to try, skipping any above the device limit.'],
  ['double t_auto = time_kernel(q, kc, global, NULL);', 'Local size NULL: the driver chooses.']
];

NOTES['m07-all'] = [
  ['__constant float SCALE = 0.5f;', 'A program-scope constant: lives in constant memory, visible to every kernel in the program.'],
  ['__global const float *in', 'Global memory: a buffer created by the host.'],
  ['__constant float *weights', 'Constant memory argument: the host passes a (small) buffer.'],
  ['__local float *scratch', 'Local memory argument: the host passes only a size, with <code>clSetKernelArg(k, 3, bytes, NULL)</code>.'],
  ['size_t gid = get_global_id(0);', 'Kernel variables are private: each work-item has its own <code>gid</code>.'],
  ['float x = in[gid];', 'Load from slow global memory into a fast private register.'],
  ['scratch[lid] = x * weights[lid % 4];', 'Write into the group’s shared local memory.'],
  ['barrier(CLK_LOCAL_MEM_FENCE);', 'Make every work-item’s local write visible to the whole group before reading a neighbour’s slot.'],
  ['out[gid] = SCALE * (scratch[lid] + scratch[other]);', 'Read a neighbour’s value from local memory, write the result to global memory.']
];

NOTES['m07-map'] = [
  ['CL_MEM_ALLOC_HOST_PTR', 'Ask the driver for memory the host can access directly (pinned/shared). Best for mapping.'],
  ['clEnqueueMapBuffer(queue, buf, CL_TRUE, CL_MAP_WRITE', 'Get a host pointer into the buffer. On integrated GPUs this is often zero-copy; on discrete GPUs the driver may copy behind the scenes.'],
  ['p[i] = (float)i;', 'Write through the pointer like ordinary memory.'],
  ['clEnqueueUnmapMemObject(queue, buf, p, 0, NULL, NULL);', 'Hand the memory back. Kernels must not use the buffer while it is mapped.']
];

NOTES['m08-vec'] = [
  ['float4 a = (float4)(1.0f, 2.0f, 3.0f, 4.0f);', 'A vector literal: the type in parentheses, then the components.'],
  ['float4 b = (float4)(10.0f);', 'One value fills every component.'],
  ['float4 c = a * b + 1.0f;', 'Operators work component-wise; a scalar is broadcast to all components.'],
  ['float2 lo = c.lo;', '<code>.lo</code>/<code>.hi</code> = first/second half, <code>.even</code>/<code>.odd</code> = alternating components.'],
  ['float4 r = c.wzyx;', 'A swizzle: pick components in any order (also usable on the left of <code>=</code>).'],
  ['float  s = c.s3;', 'Numeric component names <code>.s0</code>–<code>.sF</code> work for any vector width up to 16.'],
  ['float  d = dot(a, a);', 'Geometric built-ins work on 2-, 3- and 4-component float vectors.'],
  ['int4   m = isgreater(a, (float4)(2.5f));', 'Relational functions on vectors return −1 (all bits set) for true and 0 for false, per component.'],
  ['float4 pick = select(a, b, m);', 'Branch-free choice per component: b where m is true, otherwise a.']
];

NOTES['m08-vadd4'] = [
  ['__global const float4 *a', 'The same buffer, viewed as float4s: element i covers floats 4i … 4i+3.'],
  ['if (i < n4)', 'Bounds check against the number of float4 elements.'],
  ['c[i] = a[i] + b[i];', 'One 128-bit load from each input, four additions, one 128-bit store.']
];

NOTES['m09-fixed'] = [
  ['tmp[lid] = in[gid];', 'Each work-item writes its own slot of local memory.'],
  ['barrier(CLK_LOCAL_MEM_FENCE);', 'Nobody passes until every work-item in the group has written, and those writes are now visible to all.'],
  ['out[gid] = tmp[(lid + 1) % get_local_size(0)];', 'Safe: the neighbour’s slot is guaranteed to be filled.']
];

NOTES['m09-hist'] = [
  ['__global int *bins', '256 counters in global memory, zeroed by the host before the launch.'],
  ['atomic_inc(&bins[pixels[i]]);', 'Read-modify-write as one indivisible step. Without the atomic, two work-items with the same pixel value could both read 41 and both write 42, losing a count.']
];

NOTES['m10-img2d'] = [
  ['__constant sampler_t smp', 'A sampler describes how to read the image: integer coordinates, clamp at edges, no filtering.'],
  ['__read_only image2d_t src', 'Image arguments carry an access qualifier. In 1.2 an image is either read-only or write-only within a kernel.'],
  ['read_imagef(src, smp, pos)', 'Reads a pixel through the texture hardware. With <code>CL_UNORM_INT8</code> data, channels arrive as floats in 0…1.'],
  ['write_imagef(dst, pos,', 'Writes a pixel; the hardware converts back to the image’s storage format.']
];

NOTES['m11-log'] = [
  ['clBuildProgram(program, 1, &device, options, NULL, NULL) != CL_SUCCESS', 'Any failure here (usually −11) means: go and read the log.'],
  ['CL_PROGRAM_BUILD_LOG, 0, NULL, &size', 'First call: ask only for the size of the log.'],
  ['CL_PROGRAM_BUILD_LOG, size, log, NULL', 'Second call: fetch the text. It is per device, so pass the device you built for.']
];

NOTES['09_modern/modern.c'] = [
  ['#define CL_TARGET_OPENCL_VERSION 300', 'Compile against the OpenCL 3.0 API. This only decides which functions the headers declare; the device found at run time may still be older, so we check it below.'],
  ['#define CL_USE_DEPRECATED_OPENCL_1_2_APIS', '<code>clCreateCommandQueue</code> is deprecated in 2.0+ headers. We still need it for 1.x devices, so this silences the warning.'],
  ['#define CL_DEVICE_UUID 0x106A', 'OpenCL 3.1 promoted <code>CL_DEVICE_UUID_KHR</code> to core as <code>CL_DEVICE_UUID</code>, with the same number. Defining it ourselves lets the file compile with headers older than 3.1.'],
  ['typedef cl_int (CL_API_CALL *suggest_fn)', 'Extension functions are not linked directly: you look them up at run time and call them through a pointer of this type.'],
  ['sscanf(v, "OpenCL %d.%d", major, minor);', '<code>CL_DEVICE_VERSION</code> always starts with <code>"OpenCL &lt;major&gt;.&lt;minor&gt; "</code>, on every version, so parsing it works even on 1.x devices.'],
  ['static int has_extension', 'Extensions are listed as one space-separated string. Padding it with spaces avoids false matches such as <code>cl_khr_subgroups</code> inside <code>cl_khr_subgroups_extra</code>.'],
  ['static cl_name_version *get_name_versions', 'OpenCL 3.0 reports features, extensions and language versions as arrays of <code>cl_name_version</code>: a name plus a packed version number.'],
  ['CL_VERSION_MAJOR(v[i].version) == major', '<code>CL_VERSION_MAJOR</code>/<code>MINOR</code> unpack the 3.0 packed version format.'],
  ['CL_DEVICE_NUMERIC_VERSION, sizeof num', 'The device version as a number (3.0+), with no string parsing.'],
  ['CL_DEVICE_OPENCL_C_ALL_VERSIONS', 'Every OpenCL C version the compiler accepts. Use it to choose <code>-cl-std</code>.'],
  ['CL_DEVICE_OPENCL_C_FEATURES', 'The optional kernel-language features. Each name is also a macro the kernel compiler defines, e.g. <code>__opencl_c_subgroups</code>.'],
  ['CL_DEVICE_SVM_CAPABILITIES, sizeof svm', 'Shared virtual memory is optional in 3.0 and 3.1: 0 means not supported.'],
  ['CL_DEVICE_MAX_NUM_SUB_GROUPS, sizeof max_sub_groups', '0 means no sub-groups. Every OpenCL 3.1 device must report at least 1.'],
  ['CL_DEVICE_IL_VERSION, 0, NULL, &size', 'Which SPIR-V versions the device can load. OpenCL 3.1 requires SPIR-V 1.0 to 1.4.'],
  ['static const char *promoted_31[]', 'The nine extensions OpenCL 3.1 made part of the core specification.'],
  ['const char *status = is31 ? "core (OpenCL 3.1)"', 'On a 3.1 device each is core. On older devices, check the extension list instead.'],
  ['CHECK(clGetDeviceInfo(device, CL_DEVICE_UUID, sizeof uuid, uuid, NULL));', 'A 16-byte identifier that is the same as Vulkan’s <code>deviceUUID</code>, so OpenCL and Vulkan code can find the same physical GPU.'],
  ['CL_DEVICE_INTEGER_DOT_PRODUCT_CAPABILITIES, sizeof caps', 'Bit 1: <code>dot()</code> on <code>char4</code>/<code>uchar4</code>. Bit 0: on 4×8-bit values packed into a <code>uint</code>.'],
  ['if (is30 && supports_c_version(device, 3, 1)) std = "-cl-std=CL3.1";', 'Ask for the newest OpenCL C the device accepts. Without <code>-cl-std</code> the compiler would use OpenCL C 1.x even on a 3.x device.'],
  ['if (major > 1 || minor >= 2) std = "-cl-std=CL1.2";', 'Older devices: request 1.2 explicitly if they have it, otherwise use the default.'],
  ['queue = clCreateCommandQueueWithProperties(ctx, device, NULL, &err);', 'The 2.0+ way to create a queue. <code>NULL</code> properties = an in-order queue without profiling.'],
  ['queue = clCreateCommandQueue(ctx, device, 0, &err);', 'The 1.2 call, used only for 1.x devices.'],
  ['printf("  __OPENCL_C_VERSION__ = %d\\n", flags[0]);', 'The kernel reported which <code>#if</code> branches the device compiler took.'],
  ['CL_KERNEL_MAX_SUB_GROUP_SIZE_FOR_NDRANGE', 'Ask how wide the sub-groups will be for this kernel and this work-group size (2.1+ API).'],
  ['if (out[i] != want) good = 0;', 'Every result is checked on the CPU, whichever code path the kernel used.'],
  ['CHECK(clGetKernelSuggestedLocalWorkSize(queue, k, 1, NULL, &n, &suggested));', 'OpenCL 3.1 core: the driver proposes a local size for this kernel and global size. Compiled only with 3.1 headers (<code>CL_VERSION_3_1</code>), called only on 3.1 devices.'],
  ['clGetExtensionFunctionAddressForPlatform(', 'On a 3.0 device with <code>cl_khr_suggested_local_work_size</code>, fetch the <code>…KHR</code> version of the same function at run time.'],
  ['suggested ? &suggested : NULL', 'Use the suggestion if we got one, otherwise let the driver choose (local size NULL).']
];

NOTES['09_modern/modern.cl'] = [
  ['#if defined(__opencl_c_subgroups) || defined(cl_khr_subgroups)', 'Sub-group functions exist if the OpenCL C 3.0 feature macro or the older extension macro is defined. Required on 3.1 devices.'],
  ['((__OPENCL_C_VERSION__ >= 310) || defined(cl_khr_subgroup_shuffle))', '<code>sub_group_shuffle</code> is core in OpenCL C 3.1 and comes from an extension before that.'],
  ['#if defined(__opencl_c_integer_dot_product_input_4x8bit)', 'Feature macro for the 8-bit integer <code>dot()</code> built-in (from <code>cl_khr_integer_dot_product</code>, promoted in 3.1).'],
  ['flags[0] = __OPENCL_C_VERSION__;', '120, 300 or 310, depending on the <code>-cl-std</code> the host chose.'],
  ['int s = sub_group_reduce_add(x);', 'Every work-item gets the sum of <code>x</code> over its whole sub-group, with no local memory and no barrier.'],
  ['if (get_sub_group_local_id() == 0)', 'One work-item per sub-group (lane 0) stores the sub-group’s sum.'],
  ['scratch[get_sub_group_id()] = s;', 'Only one value per sub-group goes through local memory.'],
  ['for (uint i = 0; i < get_num_sub_groups(); i++)', 'Work-item 0 adds the few sub-group sums.'],
  ['scratch[lid] = x;', 'The OpenCL 1.2 fallback: the local-memory tree from Module 10.'],
  ['out[gid] = sub_group_shuffle(in[gid], (me + 1) % size);', 'Read the value held by the next lane of the sub-group, wrapping at the end: an exchange through registers.'],
  ['out[gid] = scratch[(me + 1) % size];', 'Fallback: the same exchange through local memory, which needs a barrier.'],
  ['lane[gid] = (int)me;', 'Record where this work-item sat, so the host can check the answer for any sub-group size.'],
  ['out[i] = dot(a[i], b[i]);', 'One built-in call: a₀b₀ + a₁b₁ + a₂b₂ + a₃b₃ on signed bytes, often a single hardware instruction.'],
  ['int4 x = convert_int4(a[i]);', 'Fallback: widen to 32-bit ints, then multiply and add by hand.']
];

NOTES['10_data_graph/cache_header.c'] = [
  ['static uint32_t get_u32', 'Builds a 32-bit number from four bytes, smallest first. This gives the right answer on any CPU, and it never reads a misaligned address.'],
  ['static void put_u32', 'The reverse, used only to make the demo headers.'],
  ['static const char *check_header', 'Returns <code>NULL</code> when the header is usable, or a message saying what is wrong.'],
  ['size < HEADER_SIZE', 'Check the length <b>first</b>. Otherwise a truncated file makes the later lines read past the end of the buffer.'],
  ['HEADER_VERSION_ONE', '1 is an ordinary pipeline cache, the kind Vulkan apps save to speed up the next launch. Its header is 32 bytes long.'],
  ['!= HEADER_VERSION_QCOM', '1000629000 is <code>VK_PIPELINE_CACHE_HEADER_VERSION_DATA_GRAPH_QCOM</code>. Anything else is not ours.'],
  ['!= HEADER_SIZE)', 'The specification says this field must be exactly 28.'],
  ['!= CACHE_TYPE_GENERIC', 'Only type 0 exists in revision 1 of the extension. A new type would need new code.']
];

NOTES['10_data_graph/dg_run.c'] = [
  ['INSTANCE_FN(instance, vkGetPhysicalDeviceQueueFamilyDataGraphPropertiesARM)', 'The Vulkan loader does not export extension functions, so this macro (in <code>dg_common.h</code>) asks for a pointer by name.'],
  ['VK_QUEUE_DATA_GRAPH_BIT_ARM)) continue;', 'Skip families that only do graphics, compute or copies.'],
  ['ENGINE_TYPE_NEURAL_QCOM &&', 'The neural engine: on Snapdragon, the Hexagon NPU.'],
  ['pairs[i].engine.isForeign &&', 'Foreign engines need external memory and semaphores. The rest of this program assumes that.'],
  ['OPERATION_TYPE_NEURAL_MODEL_QCOM &&', 'We bring our own model. For one inside the driver, look for <code>BUILTIN_MODEL_QCOM</code>.'],
  ['"Generic QNN") == 0', 'The name says which kind of model the engine accepts. <code>strcmp</code> returns 0 for “equal”, so the <code>== 0</code> matters. Check <code>operation.version</code> against Qualcomm’s documentation as well.'],
  ['.initialDataSize = blob_size, .pInitialData = blob', 'The whole model goes in here. The driver copies it, so you can free your copy afterwards.'],
  ['VK_CHECK(vkCreatePipelineCache', 'Success here does <b>not</b> mean the model fits this device. That is decided when the pipeline is created.'],
  ['.binding = INPUT_BINDING', 'Binding numbers belong to the model. In the proposal’s example they come from <code>GraphData.json</code>.'],
  ['no push constants allowed', 'Push constants are small values passed with a command. Data graph pipeline layouts must not have any.'],
  ['.processingEngineCount = 1', 'Exactly one engine when it is a foreign Qualcomm engine. This same structure is reused for both pools later.'],
  ['.pNext = &engine_info, .identifierSize', 'The chain starts here: the identifier says <b>which</b> model, then points to the engine, which says <b>where</b>.'],
  ['VK_PIPELINE_CREATE_2_FAIL_ON_PIPELINE_COMPILE_REQUIRED_BIT', 'Required on this route: use the cached model or fail. It needs the <code>pipelineCreationCacheControl</code> feature.'],
  ['if (pr == VK_PIPELINE_COMPILE_REQUIRED)', 'Expect this on some devices. It is positive, not negative like most Vulkan errors, so a test such as <code>r &lt; 0</code> misses it.'],
  ['VK_CHECK(vkCreateDataGraphPipelineSessionARM', 'A session stores the in-between results of one run. Create one for each run that may overlap another.'],
  ['VK_CHECK(vkGetDataGraphPipelineSessionBindPointRequirementsARM', 'Ask how many pieces of memory the session wants.'],
  ['VkExportMemoryAllocateInfo export_info', 'Marks the memory as shareable, using a handle type the NPU accepts.'],
  ['vkGetDataGraphPipelineSessionMemoryRequirementsARM(dev', 'How big each piece must be, and which memory types are allowed.'],
  ['VK_CHECK(vkBindDataGraphPipelineSessionMemoryARM', 'Attach the memory. Every piece must be bound before the first dispatch.'],
  ['enum { NPU_IN, NPU_OUT, CPU_IN, CPU_OUT', 'Four tensors: an input and an output for the NPU, and a CPU-readable partner for each. It’s the same idea as a staging buffer, or <code>clEnqueueWriteBuffer</code> done by hand.'],
  ['VK_TENSOR_TILING_OPTIMAL_ARM : VK_TENSOR_TILING_LINEAR_ARM', '<b>Optimal</b> lets the driver choose the layout, which is fast but private. <b>Linear</b> is a plain array that C code can fill.'],
  ['VK_SHARING_MODE_CONCURRENT', 'Says that both queue families may use this tensor, so no ownership hand-over has to be recorded.'],
  ['read_ppm(argv[3], mapped', 'A packed linear tensor is just rows of R, G, B bytes, so the file can be read straight into it.'],
  ['.pNext = &engine_info, .queueFamilyIndex = family', 'The command pool must name the engine too. The specification requires it for a family with a foreign Qualcomm engine.'],
  ['enum { UPLOAD, RUN, DOWNLOAD', 'Three command buffers, because the copies and the model run on different queues.'],
  ['vkCmdBindPipeline(cmd[i], VK_PIPELINE_BIND_POINT_DATA_GRAPH_ARM', 'Data graphs have their own bind point, next to graphics and compute.'],
  ['vkCmdDispatchDataGraphARM(cmd[i], session, NULL)', 'Runs the whole network. Compare <code>clEnqueueNDRangeKernel</code>: there are no sizes, because the model fixes them.'],
  ['vkCmdCopyTensorARM(cmd[i], &copy)', 'Copies a whole tensor and converts between the two layouts. Both must have the same shape. It needs a graphics, compute or transfer queue.'],
  ['VkMemoryBarrier to_host', 'A fence alone doesn’t make GPU writes visible to the CPU. This barrier does.'],
  ['VkExportSemaphoreCreateInfo sem_export', 'External semaphores, of a type the NPU listed. Ordinary ones aren’t allowed with a foreign engine.'],
  ['VkSubmitInfo upload', 'Stage 1 signals <code>input_ready</code> when the copy is done.'],
  ['VkSubmitInfo run', 'Stage 2 waits for <code>input_ready</code> and signals <code>output_ready</code>.'],
  ['VkSubmitInfo download', 'Stage 3 waits for <code>output_ready</code>.'],
  ['vkQueueSubmit(gpu_queue, 1, &upload', 'All three submissions return straight away. The semaphores keep them in order on the device.'],
  ['vkWaitForFences', 'The only place the CPU waits. A game would go on to the next frame instead.']
];

NOTES['11_upscale/upscale.cl'] = [
  ['static float4 fetch', 'A helper that clamps coordinates to the image, so reads at the border repeat the edge pixel.'],
  ['static float2 source_position', 'Every kernel starts here: from my output pixel, where should I look in the small image?'],
  ['+ 0.5f) * (float2)(sw, sh) / size - 0.5f', 'Pixel <i>centres</i> sit at half positions. Leave out the two 0.5s and the picture shifts by a fraction of a pixel.'],
  ['__kernel void nearest', '1 read per output pixel.'],
  ['convert_uchar4_sat_rte(c)', 'Back to bytes: <code>_sat</code> clamps to 0..255 and <code>_rte</code> rounds to the nearest value.'],
  ['__kernel void bilinear', '4 reads: blend left and right, then top and bottom.'],
  ['float4 top', '<code>mix(a, b, t)</code> is the built-in for <code>a + (b - a) * t</code>.'],
  ['static float4 cubic_weights', 'Weights of a smooth curve through four neighbours (the Catmull-Rom spline).'],
  ['__kernel void bicubic', '16 reads: four rows of four pixels.'],
  ['sum += wya[j] * row', 'Blend the four row results with the vertical weights.']
];

NOTES['12_model/make_model.py'] = [
  ['def cubic_weights', 'The same formula as the OpenCL kernel. A trained network would load weights found by training instead.'],
  ['line[0, 0:4]', 'Going from 1 pixel to 2, the new pixel centres sit a quarter of a pixel left and right of the old one. That gives the fixed positions 0.75 and 0.25.'],
  ['weights = np.zeros((12, 3, 5, 5)', '12 outputs, 3 input colours, 5 × 5 pixels: 900 numbers. Two thirds stay zero, because each colour only looks at itself.'],
  ['np.outer', 'Multiplies the vertical weights by the horizontal ones to fill the 5 × 5 filter.'],
  ['make_node("Pad"', 'Every node names its inputs and outputs. Those names are the arrows of the data graph.'],
  ['make_node("DepthToSpace"', 'Often called <b>pixel shuffle</b>. It moves numbers and calculates nothing.'],
  ['make_node("Clip"', 'Does the job of <code>_sat</code> in the OpenCL kernel. It also fixes the output range to 0..1, which makes 8-bit output exact: byte = value × 255.'],
  ['[1, 3, H, W]', 'Fixed sizes. The NPU program is compiled for exactly this shape.'],
  ['onnx.checker', 'Catches mistakes such as a missing tensor or shapes that don’t fit.'],
  ['def write_calibration', 'Calibration frames should look like what the model will see for real. Frames that are all dark would give ranges that are too small for bright ones.'],
  ['os.path.abspath', 'Qualcomm’s docs ask for absolute paths in this list, so create it on the machine that runs the quantizer.'],
  ['frame[np.newaxis].tofile', 'Raw 32-bit floats with no header, in the layout that we ask the converter for: batch, height, width, channels.'],
  ['session.run', 'Runs the ONNX file on the CPU. Do this before any conversion: if the model is wrong here, no later tool can fix it.']
];

NOTES['12_model/quantize.c'] = [
  ['static float quantize', 'Returns the scale and fills <code>q</code> with integers. To get a weight back: <code>q × scale</code>.'],
  ['int top =', 'The largest positive value for this many bits. Using the same limit for negatives keeps zero exact.'],
  ['float scale = largest / top', 'One step of the integer grid. Fewer bits mean a larger step.'],
  ['lrintf(weight[f][i] / scale)', 'Round to the nearest step. This is the only place where accuracy is lost.'],
  ['const int32_t multiplier', 'The scale times 2<sup>20</sup>, as an integer. Multiplying by it and then shifting right by 20 is the same as multiplying by the scale.'],
  ['int32_t sum = 0', 'A byte times a byte needs 16 bits, and 25 of them added together need a few more. So the total is 32-bit.'],
  ['sum += q[f][i] * pixel', 'The operation NPUs are built around: multiply small integers and add. They do thousands of these at the same time.'],
  ['sum * multiplier', 'Turns the total back into a pixel value from 0 to 255.'],
  ['static double psnr', 'The same quality score as in <code>upscale.c</code>, so the numbers can be compared.']
];

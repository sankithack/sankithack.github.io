#!/usr/bin/env python3
"""One-off authoring helper: puts a one-question "Quick check" at the end of
selected sections in tools/src/. The first choice is the correct one; the
page shuffles the choices when it shows them. Re-running replaces earlier
checks. Then run build-pages.py."""
import os, re

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

# file -> [(section id the check follows, question, [correct, wrong, wrong], why)]
CHECKS = {
"01-why.html": [
    ("serial-vs-parallel", "Which loop has iterations that don’t depend on each other?",
     ["<code>y[i] = 3 * x[i] + 1;</code>", "<code>x[i] = x[i-1] + y[i];</code>", "<code>m = x[i] &gt; m ? x[i] : m;</code>"],
     "Each <code>y[i]</code> uses only <code>x[i]</code>. The second needs the previous iteration, and the third updates the same <code>m</code> every time."),
    ("cpu-vs-gpu", "A GPU is designed mainly for…",
     ["Throughput: finishing a huge number of small tasks per second", "Latency: finishing one task as quickly as possible", "Running the operating system"],
     "That’s the trade-off: thousands of simple lanes rather than a few big, clever cores."),
],
"02-what.html": [
    ("two-parts", "When is a kernel’s OpenCL C source usually compiled?",
     ["At run time, by the driver, for the device you picked", "Ahead of time, by your C compiler along with the host code", "Never: the device interprets it line by line"],
     "Your C compiler only builds the host program. The host passes the kernel source to the driver, which compiles it for the actual device."),
    ("where", "Can OpenCL run on an ordinary CPU?",
     ["Yes, with a CPU implementation such as PoCL", "No, it needs a GPU", "Only on macOS"],
     "CPU implementations exist, which is how you can follow this course on any machine."),
],
"03-setup.html": [
    ("pieces", "Which piece finds the installed drivers when your program starts?",
     ["The ICD loader", "The headers", "The C compiler"],
     "The loader (<code>libOpenCL</code> or <code>OpenCL.dll</code>) reads the list of installed drivers at run time and passes your calls to them."),
    ("clinfo", "<code>clinfo</code> lists no platforms at all. What does that tell you?",
     ["No OpenCL driver is installed or registered", "Your own program has a bug", "You need to recompile clinfo"],
     "clinfo is just another OpenCL program. If it sees nothing, install a driver before debugging your code."),
],
"04-platform.html": [
    ("picture", "A work-group runs on…",
     ["One compute unit", "Several devices at once", "The host CPU"],
     "All work-items of a group run on the same compute unit, which is why they can share its local memory."),
    ("discover", "Why are <code>clGetPlatformIDs</code> and <code>clGetDeviceIDs</code> usually called twice?",
     ["The first call asks how many there are, the second fills an array of that size", "The first call always fails", "Once for each thread"],
     "Ask for the count with a NULL list, allocate, then ask again for the list itself."),
],
"05-pipeline.html": [
    ("overview", "A kernel takes 4 arguments. How many times do you call <code>clSetKernelArg</code>?",
     ["4, once per argument", "Once, with all the arguments", "None: arguments are set automatically"],
     "Each call sets one argument by its index, 0 to 3 here. Arguments keep their values between launches until you change them."),
    ("steps", "<code>clEnqueueWriteBuffer</code> with <code>CL_TRUE</code> returns when…",
     ["The data has been copied, so you may reuse the host array", "The kernel has finished", "Immediately, before anything is copied"],
     "A blocking write waits only for the copy. Kernels enqueued later still run asynchronously."),
],
"06-execution.html": [
    ("ids", "Local size 8. A work-item is in group 2 with local ID 3. What is its global ID?",
     ["19", "11", "23"],
     "group × local size + local ID = 2 × 8 + 3 = 19."),
    ("sizes", "A 1D launch has global size 4,096 and local size 256. How many work-groups is that?",
     ["16", "256", "4,096"],
     "4,096 / 256 = 16 groups of 256 work-items each."),
],
"07-memory.html": [
    ("hierarchy", "Which memory is shared by all the work-items of one work-group, and only them?",
     ["<code>__local</code>", "<code>__global</code>", "<code>__private</code>"],
     "Each work-group gets its own copy of <code>__local</code> memory, on the compute unit it runs on."),
    ("transfers", "With a discrete GPU, what is the slowest link when data moves from host RAM?",
     ["The PCIe bus between the two", "The GPU’s own memory", "The processing elements"],
     "PCIe is many times slower than the GPU’s memory, so copy data once and keep it on the device."),
],
"08-kernels.html": [
    ("anatomy", "What does a kernel return?",
     ["Nothing: it is <code>void</code> and writes its results to memory", "An <code>int</code> status code", "The output buffer"],
     "Kernels must return <code>void</code>. Results go into buffers the host reads back."),
    ("vectors", "<code>float4 v = (float4)(1.0f, 2.0f, 3.0f, 4.0f);</code> What is <code>v.z</code>?",
     ["3.0", "2.0", "4.0"],
     "The components are <code>x</code>, <code>y</code>, <code>z</code>, <code>w</code> (or <code>s0</code> to <code>s3</code>), so <code>z</code> is the third."),
],
"09-sync.html": [
    ("race", "A race condition means…",
     ["The result depends on the order in which work-items happen to run", "The kernel is too slow", "The queue is out-of-order"],
     "Run it twice and you may get two different answers. Barriers and atomics remove the dependence on timing."),
    ("atomics", "Why not make every memory update atomic, just to be safe?",
     ["Updates to the same address are serialized, which gets slow when many work-items collide", "Atomics don’t work on GPUs", "Each atomic needs a barrier"],
     "Atomics are correct but can turn parallel work into a queue. Prefer per-group partial results, then combine."),
],
"10-projects.html": [
    ("matmul", "Why does tiling make matrix multiplication faster?",
     ["Each value loaded from global memory is reused many times from fast local memory", "It does fewer multiplications", "It launches fewer work-items"],
     "The arithmetic is the same. What drops is the number of slow global memory reads."),
    ("reduction", "After the tree inside each work-group, how many values does each group write out?",
     ["One partial sum", "One per work-item", "None, it adds straight into a global total"],
     "Each group writes one partial sum; the host or a second kernel adds the partial sums."),
],
"11-debugging.html": [
    ("how", "How does <code>clCreateBuffer</code> report an error?",
     ["Through its last argument, an <code>errcode_ret</code> pointer", "Its return value is the error code", "It prints a message to stderr"],
     "Functions that create objects return the object, so the error code comes back through a pointer argument."),
    ("buildlog", "Which call gives you the compiler’s messages after a failed build?",
     ["<code>clGetProgramBuildInfo</code> with <code>CL_PROGRAM_BUILD_LOG</code>", "<code>clGetProgramInfo</code>", "<code>clGetKernelInfo</code>"],
     "Ask for the log’s size first, then for the text, for the device you built for."),
],
"12-performance.html": [
    ("measure", "Which queue property lets you read start and end times from a kernel’s event?",
     ["<code>CL_QUEUE_PROFILING_ENABLE</code>", "<code>CL_QUEUE_OUT_OF_ORDER_EXEC_MODE_ENABLE</code>", "None is needed"],
     "Without it, <code>clGetEventProfilingInfo</code> returns <code>CL_PROFILING_INFO_NOT_AVAILABLE</code>."),
    ("divergence", "In a group of 32 lanes running together, half take the <code>if</code> and half the <code>else</code>. Roughly how long does that take?",
     ["The time of both branches added together", "The time of the longer branch", "Half the usual time"],
     "Lanes that run in lock-step can’t split up: the hardware runs one branch with some lanes switched off, then the other."),
],
"13-modern.html": [
    ("v30", "What does every OpenCL 3.0 device guarantee?",
     ["Everything in OpenCL 1.2", "Shared virtual memory", "The generic address space"],
     "Everything after 1.2 is optional in 3.0, so query it before you rely on it."),
    ("subgroups", "Why can sub-group operations skip local memory and barriers?",
     ["Their work-items run together in hardware and can exchange values directly", "They run on the host", "They only work on one work-item"],
     "A sub-group is the hardware’s SIMD group, so lanes can read each other’s registers."),
],
}


def check_html(q, choices, why):
    return ('<!--check--><div class="check" data-answer="0"><p class="check-q">%s</p>\n<ul>%s</ul>\n<div class="why">%s</div></div><!--/check-->\n'
            % (q, "".join("<li>%s</li>" % c for c in choices), why))


for name, checks in CHECKS.items():
    path = os.path.join(ROOT, "tools", "src", name)
    s = open(path, encoding="utf-8").read()
    s = re.sub(r"<!--check-->.*?<!--/check-->\n", "", s, flags=re.S)
    for sec, q, choices, why in checks:
        start = s.index('<h2 id="%s"' % sec)
        m = re.compile(r'<h2[ >]|<!--learn-->|<div class="quiz"').search(s, start + 10)
        s = s[:m.start()] + check_html(q, choices, why) + "\n" + s[m.start():]
    open(path, "w", encoding="utf-8").write(s)
    print("%s: %d quick checks" % (name, len(checks)))

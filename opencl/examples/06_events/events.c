/*
 * events.c - events, wait lists, out-of-order queues and profiling.
 *
 * Builds this dependency graph and lets the runtime run independent work
 * side by side when the device supports an out-of-order queue:
 *
 *   write A --> scale A (x2) --\
 *                               +--> add C = A + B --> read C
 *   write B --> scale B (x3) --/
 *
 * Build (Linux): gcc -std=c99 -O2 -I../common events.c -o events -lOpenCL -lm
 * Run:           ./events
 */
#include "clu.h"
#include <math.h>

#define N (1 << 20)

static void print_timeline(const char *label, cl_event ev, cl_ulong t0)
{
    cl_ulong queued, submit, start, end;
    CHECK(clGetEventProfilingInfo(ev, CL_PROFILING_COMMAND_QUEUED, sizeof queued, &queued, NULL));
    CHECK(clGetEventProfilingInfo(ev, CL_PROFILING_COMMAND_SUBMIT, sizeof submit, &submit, NULL));
    CHECK(clGetEventProfilingInfo(ev, CL_PROFILING_COMMAND_START, sizeof start, &start, NULL));
    CHECK(clGetEventProfilingInfo(ev, CL_PROFILING_COMMAND_END, sizeof end, &end, NULL));
    printf("  %-10s queued %8.3f  start %8.3f  end %8.3f  (ran %.3f ms)\n", label,
           (queued - t0) * 1e-6, (start - t0) * 1e-6, (end - t0) * 1e-6, (end - start) * 1e-6);
    (void)submit;
}

int main(int argc, char **argv)
{
    (void)argc;
    cl_int err;
    cl_platform_id platform;
    cl_device_id device;
    clu_pick_device(&platform, &device);
    clu_print_device(device);

    /* Does the device support out-of-order execution? */
    cl_command_queue_properties supported;
    CHECK(clGetDeviceInfo(device, CL_DEVICE_QUEUE_PROPERTIES, sizeof supported, &supported, NULL));
    cl_command_queue_properties props = CL_QUEUE_PROFILING_ENABLE;
    if (supported & CL_QUEUE_OUT_OF_ORDER_EXEC_MODE_ENABLE)
        props |= CL_QUEUE_OUT_OF_ORDER_EXEC_MODE_ENABLE;
    printf("Queue mode: %s\n", (props & CL_QUEUE_OUT_OF_ORDER_EXEC_MODE_ENABLE)
                                   ? "out-of-order (events decide the order)"
                                   : "in-order (device does not support out-of-order)");

    cl_context ctx = clCreateContext(NULL, 1, &device, NULL, NULL, &err);
    CHECK_ERR(err, "clCreateContext");
    cl_command_queue queue = clCreateCommandQueue(ctx, device, props, &err);
    CHECK_ERR(err, "clCreateCommandQueue");

    size_t bytes = N * sizeof(float);
    float *a = malloc(bytes), *b = malloc(bytes), *c = malloc(bytes);
    for (int i = 0; i < N; i++) { a[i] = 1.0f; b[i] = (float)(i % 100); }

    cl_mem dA = clCreateBuffer(ctx, CL_MEM_READ_WRITE, bytes, NULL, &err);
    CHECK_ERR(err, "clCreateBuffer");
    cl_mem dB = clCreateBuffer(ctx, CL_MEM_READ_WRITE, bytes, NULL, &err);
    CHECK_ERR(err, "clCreateBuffer");
    cl_mem dC = clCreateBuffer(ctx, CL_MEM_WRITE_ONLY, bytes, NULL, &err);
    CHECK_ERR(err, "clCreateBuffer");

    char *src = clu_load_source(argv[0], "events.cl");
    cl_program program = clu_build_program(ctx, device, src, "");
    cl_kernel k_scale_a = clCreateKernel(program, "scale", &err);
    CHECK_ERR(err, "clCreateKernel");
    cl_kernel k_scale_b = clCreateKernel(program, "scale", &err);  /* separate object: own args */
    CHECK_ERR(err, "clCreateKernel");
    cl_kernel k_add = clCreateKernel(program, "add", &err);
    CHECK_ERR(err, "clCreateKernel");

    cl_uint n = N;
    float two = 2.0f, three = 3.0f;
    CHECK(clSetKernelArg(k_scale_a, 0, sizeof(cl_mem), &dA));
    CHECK(clSetKernelArg(k_scale_a, 1, sizeof(float), &two));
    CHECK(clSetKernelArg(k_scale_a, 2, sizeof(cl_uint), &n));
    CHECK(clSetKernelArg(k_scale_b, 0, sizeof(cl_mem), &dB));
    CHECK(clSetKernelArg(k_scale_b, 1, sizeof(float), &three));
    CHECK(clSetKernelArg(k_scale_b, 2, sizeof(cl_uint), &n));
    CHECK(clSetKernelArg(k_add, 0, sizeof(cl_mem), &dA));
    CHECK(clSetKernelArg(k_add, 1, sizeof(cl_mem), &dB));
    CHECK(clSetKernelArg(k_add, 2, sizeof(cl_mem), &dC));
    CHECK(clSetKernelArg(k_add, 3, sizeof(cl_uint), &n));

    size_t global = N;
    cl_event ev_wa, ev_wb, ev_sa, ev_sb, ev_add, ev_read;

    /* Non-blocking writes (CL_FALSE): the call returns at once and the event
     * tells us later when the copy has really finished. */
    CHECK(clEnqueueWriteBuffer(queue, dA, CL_FALSE, 0, bytes, a, 0, NULL, &ev_wa));
    CHECK(clEnqueueWriteBuffer(queue, dB, CL_FALSE, 0, bytes, b, 0, NULL, &ev_wb));

    /* Each scale waits only for its own write: they are independent of each other. */
    CHECK(clEnqueueNDRangeKernel(queue, k_scale_a, 1, NULL, &global, NULL, 1, &ev_wa, &ev_sa));
    CHECK(clEnqueueNDRangeKernel(queue, k_scale_b, 1, NULL, &global, NULL, 1, &ev_wb, &ev_sb));

    /* The add must wait for BOTH scales: a wait list of two events. */
    cl_event both[2] = { ev_sa, ev_sb };
    CHECK(clEnqueueNDRangeKernel(queue, k_add, 1, NULL, &global, NULL, 2, both, &ev_add));

    /* Non-blocking read that waits for the add, then the host waits for the read. */
    CHECK(clEnqueueReadBuffer(queue, dC, CL_FALSE, 0, bytes, c, 1, &ev_add, &ev_read));
    CHECK(clWaitForEvents(1, &ev_read));        /* c[] is valid only after this */

    int bad = 0;
    for (int i = 0; i < N; i++)
        if (fabsf(c[i] - (2.0f + 3.0f * (float)(i % 100))) > 1e-4f) bad++;
    printf("Result %s (c[7] = %.1f, expected %.1f)\n", bad ? "FAILED" : "PASSED",
           c[7], 2.0f + 3.0f * 7.0f);

    /* Profiling: times are in nanoseconds on the device clock; show ms from the first command. */
    cl_ulong t0;
    CHECK(clGetEventProfilingInfo(ev_wa, CL_PROFILING_COMMAND_QUEUED, sizeof t0, &t0, NULL));
    printf("Timeline (ms since the first command was queued):\n");
    print_timeline("write A", ev_wa, t0);
    print_timeline("write B", ev_wb, t0);
    print_timeline("scale A", ev_sa, t0);
    print_timeline("scale B", ev_sb, t0);
    print_timeline("add", ev_add, t0);
    print_timeline("read C", ev_read, t0);

    cl_event all[6] = { ev_wa, ev_wb, ev_sa, ev_sb, ev_add, ev_read };
    for (int i = 0; i < 6; i++) clReleaseEvent(all[i]);
    clReleaseKernel(k_scale_a);
    clReleaseKernel(k_scale_b);
    clReleaseKernel(k_add);
    clReleaseProgram(program);
    clReleaseMemObject(dA);
    clReleaseMemObject(dB);
    clReleaseMemObject(dC);
    clReleaseCommandQueue(queue);
    clReleaseContext(ctx);
    free(src); free(a); free(b); free(c);
    return bad ? EXIT_FAILURE : EXIT_SUCCESS;
}

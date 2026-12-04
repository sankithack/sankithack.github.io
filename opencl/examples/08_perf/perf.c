/*
 * perf.c - measure the performance rules from Module 12 with profiling events:
 *   1. coalesced vs strided memory access
 *   2. divergent vs uniform branches
 *   3. different work-group sizes
 * Numbers vary a lot between devices: on a GPU the differences are large,
 * on a CPU device (e.g. PoCL) they can be small or even reversed.
 *
 * Build (Linux): gcc -std=c99 -O2 -I../common perf.c -o perf -lOpenCL
 * Run:           ./perf
 */
#include "clu.h"

#define N (1 << 24)       /* 16M floats = 64 MiB per buffer */
#define REPEATS 5

/* Run a kernel REPEATS times and return the fastest time in ms. */
static double time_kernel(cl_command_queue q, cl_kernel k, size_t global, const size_t *local)
{
    double best = 1e30;
    for (int r = 0; r < REPEATS; r++) {
        cl_event ev;
        CHECK(clEnqueueNDRangeKernel(q, k, 1, NULL, &global, local, 0, NULL, &ev));
        CHECK(clWaitForEvents(1, &ev));
        double ms = clu_event_ms(ev);
        if (ms < best) best = ms;
        clReleaseEvent(ev);
    }
    return best;
}

int main(int argc, char **argv)
{
    (void)argc;
    cl_int err;
    cl_platform_id platform;
    cl_device_id device;
    clu_pick_device(&platform, &device);
    clu_print_device(device);

    cl_context ctx = clCreateContext(NULL, 1, &device, NULL, NULL, &err);
    CHECK_ERR(err, "clCreateContext");
    cl_command_queue q = clCreateCommandQueue(ctx, device, CL_QUEUE_PROFILING_ENABLE, &err);
    CHECK_ERR(err, "clCreateCommandQueue");

    size_t bytes = (size_t)N * sizeof(float);
    float *host = malloc(bytes);
    for (size_t i = 0; i < N; i++) host[i] = (float)(i % 1000);
    cl_mem in = clCreateBuffer(ctx, CL_MEM_READ_WRITE | CL_MEM_COPY_HOST_PTR, bytes, host, &err);
    CHECK_ERR(err, "clCreateBuffer(in)");
    cl_mem out = clCreateBuffer(ctx, CL_MEM_READ_WRITE, bytes, NULL, &err);
    CHECK_ERR(err, "clCreateBuffer(out)");

    char *src = clu_load_source(argv[0], "perf.cl");
    cl_program program = clu_build_program(ctx, device, src, "");

    size_t max_wg;
    CHECK(clGetDeviceInfo(device, CL_DEVICE_MAX_WORK_GROUP_SIZE, sizeof max_wg, &max_wg, NULL));
    size_t local = max_wg < 256 ? max_wg : 256;
    size_t global = N;

    /* 1. Memory access pattern. */
    cl_kernel kc = clCreateKernel(program, "copy_coalesced", &err);
    CHECK_ERR(err, "clCreateKernel");
    CHECK(clSetKernelArg(kc, 0, sizeof(cl_mem), &in));
    CHECK(clSetKernelArg(kc, 1, sizeof(cl_mem), &out));
    double t_coal = time_kernel(q, kc, global, &local);

    cl_kernel ks = clCreateKernel(program, "copy_strided", &err);
    CHECK_ERR(err, "clCreateKernel");
    cl_uint stride = 32;
    CHECK(clSetKernelArg(ks, 0, sizeof(cl_mem), &in));
    CHECK(clSetKernelArg(ks, 1, sizeof(cl_mem), &out));
    CHECK(clSetKernelArg(ks, 2, sizeof(cl_uint), &stride));
    double t_strided = time_kernel(q, ks, global, &local);

    double gb = 2.0 * bytes / 1e9;  /* bytes read + bytes written */
    printf("\n1) Memory access (copy %d MiB):\n", (int)(bytes >> 20));
    printf("   coalesced   %8.3f ms  %6.1f GB/s\n", t_coal, gb / (t_coal * 1e-3));
    printf("   stride %-3u  %8.3f ms  %6.1f GB/s  (%.1fx slower)\n", stride, t_strided,
           gb / (t_strided * 1e-3), t_strided / t_coal);

    /* 2. Branch divergence. */
    cl_kernel kd = clCreateKernel(program, "branch_divergent", &err);
    CHECK_ERR(err, "clCreateKernel");
    CHECK(clSetKernelArg(kd, 0, sizeof(cl_mem), &out));
    cl_kernel ku = clCreateKernel(program, "branch_uniform", &err);
    CHECK_ERR(err, "clCreateKernel");
    CHECK(clSetKernelArg(ku, 0, sizeof(cl_mem), &out));
    double t_div = time_kernel(q, kd, global, &local);
    double t_uni = time_kernel(q, ku, global, &local);
    printf("\n2) Branching (same work, different grouping):\n");
    printf("   divergent   %8.3f ms\n", t_div);
    printf("   uniform     %8.3f ms  (divergent is %.2fx the uniform time)\n", t_uni, t_div / t_uni);

    /* 3. Work-group size sweep on the coalesced copy. */
    printf("\n3) Work-group size (coalesced copy):\n");
    size_t sizes[] = { 1, 8, 32, 64, 128, 256, 512, 1024 };
    for (size_t s = 0; s < sizeof sizes / sizeof sizes[0]; s++) {
        if (sizes[s] > max_wg) break;
        double t = time_kernel(q, kc, global, &sizes[s]);
        printf("   local %4zu   %8.3f ms\n", sizes[s], t);
    }
    double t_auto = time_kernel(q, kc, global, NULL);
    printf("   local NULL   %8.3f ms  (driver's choice)\n", t_auto);

    clReleaseKernel(kc); clReleaseKernel(ks); clReleaseKernel(kd); clReleaseKernel(ku);
    clReleaseProgram(program);
    clReleaseMemObject(in);
    clReleaseMemObject(out);
    clReleaseCommandQueue(q);
    clReleaseContext(ctx);
    free(src);
    free(host);
    return EXIT_SUCCESS;
}

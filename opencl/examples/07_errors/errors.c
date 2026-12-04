/*
 * errors.c - make the most common OpenCL mistakes on purpose and show
 * exactly what error each one produces, then do it right.
 *
 * Build (Linux): gcc -std=c99 -O2 -I../common errors.c -o errors -lOpenCL
 * Run:           ./errors
 */
#include "clu.h"

/* Print what a call returned without quitting (unlike CHECK). */
static void report(const char *what, cl_int err)
{
    printf("  %-48s -> %s (%d)\n", what, clu_error_string(err), (int)err);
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
    cl_command_queue queue = clCreateCommandQueue(ctx, device, 0, &err);
    CHECK_ERR(err, "clCreateCommandQueue");
    char *src = clu_load_source(argv[0], "errors.cl");

    /* Mistake 1: a kernel that does not compile. clBuildProgram only says
     * CL_BUILD_PROGRAM_FAILURE; the real message is in the build log. */
    printf("\n1) Building a kernel with a syntax error:\n");
    cl_program bad = clCreateProgramWithSource(ctx, 1, (const char **)&src, NULL, &err);
    CHECK_ERR(err, "clCreateProgramWithSource");
    err = clBuildProgram(bad, 1, &device, "-DBREAK_IT", NULL, NULL);
    report("clBuildProgram(-DBREAK_IT)", err);
    if (err == CL_BUILD_PROGRAM_FAILURE) {
        size_t size;
        clGetProgramBuildInfo(bad, device, CL_PROGRAM_BUILD_LOG, 0, NULL, &size);
        char *log = malloc(size + 1);
        clGetProgramBuildInfo(bad, device, CL_PROGRAM_BUILD_LOG, size, log, NULL);
        log[size] = '\0';
        printf("  --- build log ---\n%s\n  -----------------\n", log);
        free(log);
    }
    clReleaseProgram(bad);

    /* From here on, use the correct kernel. */
    cl_program program = clu_build_program(ctx, device, src, "");

    /* Mistake 2: the kernel name must match the __kernel function exactly. */
    printf("\n2) Misspelling the kernel name:\n");
    cl_kernel k = clCreateKernel(program, "doubleIt", &err);
    report("clCreateKernel(\"doubleIt\")", err);
    k = clCreateKernel(program, "double_it", &err);
    CHECK_ERR(err, "clCreateKernel");

    const cl_uint n = 1000;
    cl_mem buf = clCreateBuffer(ctx, CL_MEM_READ_WRITE, n * sizeof(float), NULL, &err);
    CHECK_ERR(err, "clCreateBuffer");

    /* Mistake 3: launching before every argument has been set. */
    printf("\n3) Launching before setting all kernel arguments:\n");
    size_t global = n;
    err = clEnqueueNDRangeKernel(queue, k, 1, NULL, &global, NULL, 0, NULL, NULL);
    report("clEnqueueNDRangeKernel (no args set)", err);

    /* Mistake 4: wrong size for an argument (an int is not a cl_mem). */
    printf("\n4) Passing the wrong argument size:\n");
    err = clSetKernelArg(k, 0, sizeof(int), &buf);
    report("clSetKernelArg(0, sizeof(int), &buf)", err);
    err = clSetKernelArg(k, 5, sizeof(cl_uint), &n);
    report("clSetKernelArg(5, ...) on a 2-arg kernel", err);

    CHECK(clSetKernelArg(k, 0, sizeof(cl_mem), &buf));
    CHECK(clSetKernelArg(k, 1, sizeof(cl_uint), &n));

    /* Mistake 5: in OpenCL 1.2 the global size must be a multiple of the local size. */
    printf("\n5) Global size 1000 with local size 64 (1000 %% 64 != 0):\n");
    size_t local = 64;
    err = clEnqueueNDRangeKernel(queue, k, 1, NULL, &global, &local, 0, NULL, NULL);
    report("clEnqueueNDRangeKernel(global 1000, local 64)", err);
    size_t rounded = clu_round_up(n, local);
    err = clEnqueueNDRangeKernel(queue, k, 1, NULL, &rounded, &local, 0, NULL, NULL);
    report("fixed: global rounded up to 1024", err);

    /* Mistake 6: reading more bytes than the buffer holds. */
    printf("\n6) Reading past the end of a buffer:\n");
    float *host = malloc(2 * n * sizeof(float));
    err = clEnqueueReadBuffer(queue, buf, CL_TRUE, 0, 2 * n * sizeof(float), host, 0, NULL, NULL);
    report("clEnqueueReadBuffer(2x the buffer size)", err);
    CHECK(clEnqueueReadBuffer(queue, buf, CL_TRUE, 0, n * sizeof(float), host, 0, NULL, NULL));
    printf("  fixed: correct size read OK\n");

    printf("\nAll mistakes demonstrated.\n");
    free(host);
    free(src);
    clReleaseMemObject(buf);
    clReleaseKernel(k);
    clReleaseProgram(program);
    clReleaseCommandQueue(queue);
    clReleaseContext(ctx);
    return EXIT_SUCCESS;
}

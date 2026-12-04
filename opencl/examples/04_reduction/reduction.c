/*
 * reduction.c - sum a large array on the device with a tree reduction.
 *
 * Build (Linux): gcc -std=c99 -O2 -I../common reduction.c -o reduction -lOpenCL
 * Run:           ./reduction [num_elements]     (default 1,000,000)
 */
#include "clu.h"

int main(int argc, char **argv)
{
    cl_uint n = (argc > 1) ? (cl_uint)strtoul(argv[1], NULL, 10) : 1000000u;
    if (n == 0) n = 1000000u;

    int *data = malloc(n * sizeof(int));
    if (!data) { fprintf(stderr, "Out of memory\n"); return EXIT_FAILURE; }
    long long expected = 0;
    srand(1);
    for (cl_uint i = 0; i < n; i++) {
        data[i] = rand() % 10;
        expected += data[i];
    }

    cl_int err;
    cl_platform_id platform;
    cl_device_id device;
    clu_pick_device(&platform, &device);
    clu_print_device(device);

    /* Work-group size: 256, or less if the device cannot do 256; must be a power of 2. */
    size_t max_wg, local = 256;
    CHECK(clGetDeviceInfo(device, CL_DEVICE_MAX_WORK_GROUP_SIZE, sizeof max_wg, &max_wg, NULL));
    while (local > max_wg) local /= 2;

    cl_context ctx = clCreateContext(NULL, 1, &device, NULL, NULL, &err);
    CHECK_ERR(err, "clCreateContext");
    cl_command_queue queue = clCreateCommandQueue(ctx, device, CL_QUEUE_PROFILING_ENABLE, &err);
    CHECK_ERR(err, "clCreateCommandQueue");

    /* Two buffers we "ping-pong" between: pass 1 reads A writes B, pass 2 reads B writes A... */
    size_t groups0 = (n + local - 1) / local;
    cl_mem buf_in = clCreateBuffer(ctx, CL_MEM_READ_WRITE | CL_MEM_COPY_HOST_PTR,
                                   n * sizeof(int), data, &err);
    CHECK_ERR(err, "clCreateBuffer(in)");
    cl_mem buf_out = clCreateBuffer(ctx, CL_MEM_READ_WRITE, groups0 * sizeof(int), NULL, &err);
    CHECK_ERR(err, "clCreateBuffer(out)");

    char *src = clu_load_source(argv[0], "reduction.cl");
    cl_program program = clu_build_program(ctx, device, src, "");
    cl_kernel kernel = clCreateKernel(program, "reduce_sum", &err);
    CHECK_ERR(err, "clCreateKernel");

    /* A __local pointer argument: give the size in bytes and a NULL value.
     * Each work-group gets its own private copy of this scratch space. */
    CHECK(clSetKernelArg(kernel, 2, local * sizeof(int), NULL));

    cl_uint remaining = n;
    int pass = 0;
    double total_ms = 0.0;
    while (remaining > 1) {
        size_t groups = (remaining + local - 1) / local;
        size_t global = groups * local;        /* a multiple of the local size */

        CHECK(clSetKernelArg(kernel, 0, sizeof(cl_mem), &buf_in));
        CHECK(clSetKernelArg(kernel, 1, sizeof(cl_mem), &buf_out));
        CHECK(clSetKernelArg(kernel, 3, sizeof(cl_uint), &remaining));

        cl_event ev;
        CHECK(clEnqueueNDRangeKernel(queue, kernel, 1, NULL, &global, &local, 0, NULL, &ev));
        CHECK(clWaitForEvents(1, &ev));
        total_ms += clu_event_ms(ev);
        clReleaseEvent(ev);

        printf("pass %d: %u values -> %zu partial sums\n", ++pass, remaining, groups);
        remaining = (cl_uint)groups;

        cl_mem tmp = buf_in;                   /* the output becomes the next input */
        buf_in = buf_out;
        buf_out = tmp;
    }

    int result = 0;  /* after the last swap, the final sum is element 0 of buf_in */
    CHECK(clEnqueueReadBuffer(queue, buf_in, CL_TRUE, 0, sizeof(int), &result, 0, NULL, NULL));

    printf("GPU sum = %d, CPU sum = %lld, kernel time %.3f ms -> %s\n",
           result, expected, total_ms, (result == expected) ? "PASSED" : "FAILED");

    clReleaseKernel(kernel);
    clReleaseProgram(program);
    clReleaseMemObject(buf_in);
    clReleaseMemObject(buf_out);
    clReleaseCommandQueue(queue);
    clReleaseContext(ctx);
    free(src);
    free(data);
    return (result == expected) ? EXIT_SUCCESS : EXIT_FAILURE;
}

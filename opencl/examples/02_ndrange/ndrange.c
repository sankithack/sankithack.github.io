/*
 * ndrange.c - launch a 2D NDRange and print every work-item's IDs.
 * The same picture as the NDRange visualizer in Module 6.
 *
 * Build (Linux): gcc -std=c99 -O2 -I../common ndrange.c -o ndrange -lOpenCL
 * Run:           ./ndrange [global_x global_y local_x local_y]
 *                ./ndrange 8 4 4 2     (default)
 * In OpenCL 1.2 each global size must be a multiple of its local size.
 */
#include "clu.h"

int main(int argc, char **argv)
{
    size_t global[2] = { 8, 4 };
    size_t local[2] = { 4, 2 };
    if (argc == 5) {
        global[0] = (size_t)atoi(argv[1]);
        global[1] = (size_t)atoi(argv[2]);
        local[0] = (size_t)atoi(argv[3]);
        local[1] = (size_t)atoi(argv[4]);
    }
    if (global[0] == 0 || global[1] == 0 || local[0] == 0 || local[1] == 0 ||
        global[0] % local[0] != 0 || global[1] % local[1] != 0) {
        fprintf(stderr, "Each global size must be a non-zero multiple of its local size.\n");
        return EXIT_FAILURE;
    }

    cl_int err;
    cl_platform_id platform;
    cl_device_id device;
    clu_pick_device(&platform, &device);
    clu_print_device(device);

    cl_context ctx = clCreateContext(NULL, 1, &device, NULL, NULL, &err);
    CHECK_ERR(err, "clCreateContext");
    cl_command_queue queue = clCreateCommandQueue(ctx, device, 0, &err);
    CHECK_ERR(err, "clCreateCommandQueue");

    size_t count = global[0] * global[1];
    size_t bytes = count * 6 * sizeof(cl_int);
    cl_mem out = clCreateBuffer(ctx, CL_MEM_WRITE_ONLY, bytes, NULL, &err);
    CHECK_ERR(err, "clCreateBuffer");

    char *src = clu_load_source(argv[0], "ndrange.cl");
    cl_program program = clu_build_program(ctx, device, src, "");
    cl_kernel kernel = clCreateKernel(program, "whoami", &err);
    CHECK_ERR(err, "clCreateKernel");
    CHECK(clSetKernelArg(kernel, 0, sizeof(cl_mem), &out));

    /* work_dim = 2: the NDRange is a 2D grid of global[0] x global[1] items,
     * cut into work-groups of local[0] x local[1]. */
    CHECK(clEnqueueNDRangeKernel(queue, kernel, 2, NULL, global, local, 0, NULL, NULL));

    cl_int *ids = malloc(bytes);
    CHECK(clEnqueueReadBuffer(queue, out, CL_TRUE, 0, bytes, ids, 0, NULL, NULL));

    printf("NDRange %zu x %zu, work-groups of %zu x %zu -> %zu x %zu groups\n\n",
           global[0], global[1], local[0], local[1],
           global[0] / local[0], global[1] / local[1]);
    printf("Each cell: global(x,y) local(x,y) group(x,y)\n");
    for (size_t y = 0; y < global[1]; y++) {
        for (size_t x = 0; x < global[0]; x++) {
            const cl_int *r = ids + (y * global[0] + x) * 6;
            printf("g(%d,%d) l(%d,%d) w(%d,%d)  ", r[0], r[1], r[2], r[3], r[4], r[5]);
        }
        printf("\n");
    }

    free(ids);
    free(src);
    clReleaseKernel(kernel);
    clReleaseProgram(program);
    clReleaseMemObject(out);
    clReleaseCommandQueue(queue);
    clReleaseContext(ctx);
    return EXIT_SUCCESS;
}

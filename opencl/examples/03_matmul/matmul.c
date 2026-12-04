/*
 * matmul.c - matrix multiplication, naive vs tiled (local memory), timed with
 * profiling events and checked against a CPU reference.
 *
 * Build (Linux): gcc -std=c99 -O2 -I../common matmul.c -o matmul -lOpenCL -lm
 * Run:           ./matmul [N]          (default N = 512; any N works)
 */
#include "clu.h"
#include <math.h>

#define TILE 16

static void matmul_cpu(const float *A, const float *B, float *C, int N)
{
    for (int r = 0; r < N; r++)
        for (int c = 0; c < N; c++) {
            float sum = 0.0f;
            for (int k = 0; k < N; k++)
                sum += A[r * N + k] * B[k * N + c];
            C[r * N + c] = sum;
        }
}

static int compare(const float *got, const float *want, int count)
{
    int bad = 0;
    for (int i = 0; i < count; i++)
        if (fabsf(got[i] - want[i]) > 1e-3f * (1.0f + fabsf(want[i])))
            bad++;
    return bad;
}

int main(int argc, char **argv)
{
    int N = (argc > 1) ? atoi(argv[1]) : 512;
    if (N <= 0) N = 512;
    size_t count = (size_t)N * N;
    size_t bytes = count * sizeof(float);

    float *A = malloc(bytes), *B = malloc(bytes);
    float *C = malloc(bytes), *ref = malloc(bytes);
    if (!A || !B || !C || !ref) { fprintf(stderr, "Out of memory\n"); return EXIT_FAILURE; }
    srand(42);
    for (size_t i = 0; i < count; i++) {
        A[i] = (float)rand() / RAND_MAX - 0.5f;
        B[i] = (float)rand() / RAND_MAX - 0.5f;
    }

    cl_int err;
    cl_platform_id platform;
    cl_device_id device;
    clu_pick_device(&platform, &device);
    clu_print_device(device);

    /* The tiled kernel needs TILE*TILE work-items per group: check the device allows it. */
    size_t max_wg;
    CHECK(clGetDeviceInfo(device, CL_DEVICE_MAX_WORK_GROUP_SIZE, sizeof max_wg, &max_wg, NULL));
    if (max_wg < TILE * TILE) {
        fprintf(stderr, "Device max work-group size %zu < %d; lower TILE.\n", max_wg, TILE * TILE);
        return EXIT_FAILURE;
    }

    cl_context ctx = clCreateContext(NULL, 1, &device, NULL, NULL, &err);
    CHECK_ERR(err, "clCreateContext");
    /* Profiling lets us ask each event how long its command took on the device. */
    cl_command_queue queue = clCreateCommandQueue(ctx, device, CL_QUEUE_PROFILING_ENABLE, &err);
    CHECK_ERR(err, "clCreateCommandQueue");

    /* CL_MEM_COPY_HOST_PTR: create the buffer AND copy A/B into it in one call. */
    cl_mem dA = clCreateBuffer(ctx, CL_MEM_READ_ONLY | CL_MEM_COPY_HOST_PTR, bytes, A, &err);
    CHECK_ERR(err, "clCreateBuffer(A)");
    cl_mem dB = clCreateBuffer(ctx, CL_MEM_READ_ONLY | CL_MEM_COPY_HOST_PTR, bytes, B, &err);
    CHECK_ERR(err, "clCreateBuffer(B)");
    cl_mem dC = clCreateBuffer(ctx, CL_MEM_WRITE_ONLY, bytes, NULL, &err);
    CHECK_ERR(err, "clCreateBuffer(C)");

    char *src = clu_load_source(argv[0], "matmul.cl");
    char options[64];
    snprintf(options, sizeof options, "-DTILE=%d", TILE);  /* same TILE in host and kernel */
    cl_program program = clu_build_program(ctx, device, src, options);

    printf("Computing reference on the CPU (N = %d)...\n", N);
    matmul_cpu(A, B, ref, N);

    /* Round the global size up so it is a multiple of the work-group size;
     * the kernels ignore the extra work-items with an if (row < N && col < N). */
    size_t local[2] = { TILE, TILE };
    size_t global[2] = { clu_round_up((size_t)N, TILE), clu_round_up((size_t)N, TILE) };

    const char *names[2] = { "matmul_naive", "matmul_tiled" };
    for (int v = 0; v < 2; v++) {
        cl_kernel k = clCreateKernel(program, names[v], &err);
        CHECK_ERR(err, "clCreateKernel");
        CHECK(clSetKernelArg(k, 0, sizeof(cl_mem), &dA));
        CHECK(clSetKernelArg(k, 1, sizeof(cl_mem), &dB));
        CHECK(clSetKernelArg(k, 2, sizeof(cl_mem), &dC));
        CHECK(clSetKernelArg(k, 3, sizeof(int), &N));

        cl_event ev;
        CHECK(clEnqueueNDRangeKernel(queue, k, 2, NULL, global, local, 0, NULL, &ev));
        CHECK(clEnqueueReadBuffer(queue, dC, CL_TRUE, 0, bytes, C, 0, NULL, NULL));

        double ms = clu_event_ms(ev);
        double gflops = 2.0 * N * (double)N * N / (ms * 1e6);
        int bad = compare(C, ref, (int)count);
        printf("%-13s %8.2f ms  %7.2f GFLOP/s  %s\n", names[v], ms, gflops,
               bad ? "WRONG" : "correct");
        clReleaseEvent(ev);
        clReleaseKernel(k);
        if (bad) return EXIT_FAILURE;
    }

    clReleaseProgram(program);
    clReleaseMemObject(dA);
    clReleaseMemObject(dB);
    clReleaseMemObject(dC);
    clReleaseCommandQueue(queue);
    clReleaseContext(ctx);
    free(src); free(A); free(B); free(C); free(ref);
    return EXIT_SUCCESS;
}

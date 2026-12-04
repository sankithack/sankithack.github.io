/*
 * vector_add.c - the "hello world" of OpenCL: c[i] = a[i] + b[i].
 *
 * Self-contained on purpose: every step of the OpenCL pipeline is written out
 * by hand, numbered in the same order as Module 5 of the course.
 *
 * Build (Linux): gcc -std=c99 -O2 vector_add.c -o vector_add -lOpenCL
 * Build (macOS): clang -std=c99 -O2 vector_add.c -o vector_add -framework OpenCL
 * Build (MSVC):  cl /O2 vector_add.c /I "%OCL_ROOT%\include" /link /LIBPATH:"%OCL_ROOT%\lib" OpenCL.lib
 * Run:           ./vector_add          (vector_add.cl must be in the same folder)
 */
#define CL_TARGET_OPENCL_VERSION 120
#ifdef __APPLE__
#include <OpenCL/opencl.h>
#else
#include <CL/cl.h>
#endif
#include <stdio.h>
#include <stdlib.h>
#include <math.h>

#define N (1024 * 1024)  /* one million elements */

/* If an OpenCL call failed, print which one and the error code, then quit.
 * Look the number up in Module 11 (e.g. -11 = CL_BUILD_PROGRAM_FAILURE). */
#define CHECK(err, what)                                                 \
    do {                                                                 \
        if ((err) != CL_SUCCESS) {                                       \
            fprintf(stderr, "%s failed with error %d (line %d)\n",       \
                    (what), (int)(err), __LINE__);                       \
            exit(EXIT_FAILURE);                                          \
        }                                                                \
    } while (0)

/* Load the kernel source file into a NUL-terminated string. */
static char *load_text_file(const char *path)
{
    FILE *f = fopen(path, "rb");
    if (!f) {
        fprintf(stderr, "Cannot open %s (run from the example's folder)\n", path);
        exit(EXIT_FAILURE);
    }
    fseek(f, 0, SEEK_END);
    long size = ftell(f);
    rewind(f);
    char *text = malloc((size_t)size + 1);
    if (!text || fread(text, 1, (size_t)size, f) != (size_t)size) {
        fprintf(stderr, "Cannot read %s\n", path);
        exit(EXIT_FAILURE);
    }
    text[size] = '\0';
    fclose(f);
    return text;
}

int main(void)
{
    cl_int err;
    const size_t bytes = N * sizeof(float);

    /* Input and output arrays in ordinary host memory (RAM). */
    float *a = malloc(bytes);
    float *b = malloc(bytes);
    float *c = malloc(bytes);
    if (!a || !b || !c) {
        fprintf(stderr, "Out of host memory\n");
        return EXIT_FAILURE;
    }
    for (int i = 0; i < N; i++) {
        a[i] = (float)i;
        b[i] = 2.0f * (float)i;
    }

    /* 1. Get a platform (an installed OpenCL driver, e.g. NVIDIA, AMD, Intel). */
    cl_platform_id platform;
    cl_uint num_platforms = 0;
    err = clGetPlatformIDs(1, &platform, &num_platforms);
    CHECK(err, "clGetPlatformIDs");
    if (num_platforms == 0) {
        fprintf(stderr, "No OpenCL platform found\n");
        return EXIT_FAILURE;
    }

    /* 2. Get a device on that platform: prefer a GPU, fall back to anything. */
    cl_device_id device;
    err = clGetDeviceIDs(platform, CL_DEVICE_TYPE_GPU, 1, &device, NULL);
    if (err == CL_DEVICE_NOT_FOUND) {
        err = clGetDeviceIDs(platform, CL_DEVICE_TYPE_ALL, 1, &device, NULL);
    }
    CHECK(err, "clGetDeviceIDs");

    char device_name[256];
    clGetDeviceInfo(device, CL_DEVICE_NAME, sizeof device_name, device_name, NULL);
    printf("Using device: %s\n", device_name);

    /* 3. Create a context: the container that owns buffers, programs, queues. */
    cl_context context = clCreateContext(NULL, 1, &device, NULL, NULL, &err);
    CHECK(err, "clCreateContext");

    /* 4. Create a command queue: the "to-do list" we send work to the device through. */
    cl_command_queue queue = clCreateCommandQueue(context, device, 0, &err);
    CHECK(err, "clCreateCommandQueue");

    /* 5. Create buffers: blocks of memory on the device. */
    cl_mem buf_a = clCreateBuffer(context, CL_MEM_READ_ONLY, bytes, NULL, &err);
    CHECK(err, "clCreateBuffer(a)");
    cl_mem buf_b = clCreateBuffer(context, CL_MEM_READ_ONLY, bytes, NULL, &err);
    CHECK(err, "clCreateBuffer(b)");
    cl_mem buf_c = clCreateBuffer(context, CL_MEM_WRITE_ONLY, bytes, NULL, &err);
    CHECK(err, "clCreateBuffer(c)");

    /* 6. Create a program object from the kernel's source text. */
    char *source = load_text_file("vector_add.cl");
    cl_program program = clCreateProgramWithSource(context, 1,
                                                   (const char **)&source, NULL, &err);
    CHECK(err, "clCreateProgramWithSource");

    /* 7. Build (compile) the program for our device. Print the log on failure. */
    err = clBuildProgram(program, 1, &device, "", NULL, NULL);
    if (err != CL_SUCCESS) {
        size_t log_size;
        clGetProgramBuildInfo(program, device, CL_PROGRAM_BUILD_LOG, 0, NULL, &log_size);
        char *log = malloc(log_size);
        clGetProgramBuildInfo(program, device, CL_PROGRAM_BUILD_LOG, log_size, log, NULL);
        fprintf(stderr, "Build failed:\n%s\n", log);
        free(log);
        return EXIT_FAILURE;
    }

    /* 8. Create a kernel object: one __kernel function from the program. */
    cl_kernel kernel = clCreateKernel(program, "vector_add", &err);
    CHECK(err, "clCreateKernel");

    /* 9. Set the kernel's arguments, in order: index 0, 1, 2, 3. */
    cl_uint n = N;
    err  = clSetKernelArg(kernel, 0, sizeof(cl_mem), &buf_a);
    err |= clSetKernelArg(kernel, 1, sizeof(cl_mem), &buf_b);
    err |= clSetKernelArg(kernel, 2, sizeof(cl_mem), &buf_c);
    err |= clSetKernelArg(kernel, 3, sizeof(cl_uint), &n);
    CHECK(err, "clSetKernelArg");

    /* 10. Copy the inputs host -> device. CL_TRUE = wait until the copy is done. */
    err = clEnqueueWriteBuffer(queue, buf_a, CL_TRUE, 0, bytes, a, 0, NULL, NULL);
    CHECK(err, "clEnqueueWriteBuffer(a)");
    err = clEnqueueWriteBuffer(queue, buf_b, CL_TRUE, 0, bytes, b, 0, NULL, NULL);
    CHECK(err, "clEnqueueWriteBuffer(b)");

    /* 11. Launch the kernel over a 1D range of N work-items.
     *     local size NULL = let the driver choose the work-group size. */
    size_t global_size = N;
    err = clEnqueueNDRangeKernel(queue, kernel, 1, NULL, &global_size, NULL,
                                 0, NULL, NULL);
    CHECK(err, "clEnqueueNDRangeKernel");

    /* 12. Copy the result device -> host. Blocking, so c[] is ready afterwards. */
    err = clEnqueueReadBuffer(queue, buf_c, CL_TRUE, 0, bytes, c, 0, NULL, NULL);
    CHECK(err, "clEnqueueReadBuffer");

    /* Check the answer on the CPU. */
    int errors = 0;
    for (int i = 0; i < N; i++) {
        float expected = a[i] + b[i];
        if (fabsf(c[i] - expected) > 1e-5f * fabsf(expected)) {
            if (errors < 5)
                fprintf(stderr, "Mismatch at %d: %f != %f\n", i, c[i], expected);
            errors++;
        }
    }
    printf("c[0] = %.1f, c[1] = %.1f, c[%d] = %.1f\n", c[0], c[1], N - 1, c[N - 1]);
    printf("%s: %d of %d elements correct\n", errors ? "FAILED" : "PASSED",
           N - errors, N);

    /* 13. Release everything, in roughly the reverse order of creation. */
    clReleaseKernel(kernel);
    clReleaseProgram(program);
    clReleaseMemObject(buf_a);
    clReleaseMemObject(buf_b);
    clReleaseMemObject(buf_c);
    clReleaseCommandQueue(queue);
    clReleaseContext(context);
    free(source);
    free(a);
    free(b);
    free(c);
    return errors ? EXIT_FAILURE : EXIT_SUCCESS;
}

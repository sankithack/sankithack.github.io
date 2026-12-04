/*
 * clu.h - small OpenCL 1.2 helper header used by the course examples
 * (everything except 01_vector_add, which spells every step out by hand).
 *
 * It contains nothing magic: an error-code-to-name table, a CHECK() macro,
 * a file loader, a "pick a device" routine and a "build and print the log"
 * routine. Read it once after you have understood 01_vector_add.
 */
#ifndef CLU_H
#define CLU_H

/* Ask the headers for the OpenCL 1.2 API (runs on the most hardware). */
#ifndef CL_TARGET_OPENCL_VERSION
#define CL_TARGET_OPENCL_VERSION 120
#endif

#ifdef __APPLE__
#include <OpenCL/opencl.h>
#else
#include <CL/cl.h>
#endif

#include <stdio.h>
#include <stdlib.h>
#include <string.h>

/* Turn a numeric error code (e.g. -54) into its name (CL_INVALID_WORK_GROUP_SIZE). */
static inline const char *clu_error_string(cl_int err)
{
#define CLU_CASE(code) case code: return #code
    switch (err) {
    CLU_CASE(CL_SUCCESS);
    CLU_CASE(CL_DEVICE_NOT_FOUND);
    CLU_CASE(CL_DEVICE_NOT_AVAILABLE);
    CLU_CASE(CL_COMPILER_NOT_AVAILABLE);
    CLU_CASE(CL_MEM_OBJECT_ALLOCATION_FAILURE);
    CLU_CASE(CL_OUT_OF_RESOURCES);
    CLU_CASE(CL_OUT_OF_HOST_MEMORY);
    CLU_CASE(CL_PROFILING_INFO_NOT_AVAILABLE);
    CLU_CASE(CL_MEM_COPY_OVERLAP);
    CLU_CASE(CL_IMAGE_FORMAT_MISMATCH);
    CLU_CASE(CL_IMAGE_FORMAT_NOT_SUPPORTED);
    CLU_CASE(CL_BUILD_PROGRAM_FAILURE);
    CLU_CASE(CL_MAP_FAILURE);
    CLU_CASE(CL_MISALIGNED_SUB_BUFFER_OFFSET);
    CLU_CASE(CL_EXEC_STATUS_ERROR_FOR_EVENTS_IN_WAIT_LIST);
    CLU_CASE(CL_COMPILE_PROGRAM_FAILURE);
    CLU_CASE(CL_LINKER_NOT_AVAILABLE);
    CLU_CASE(CL_LINK_PROGRAM_FAILURE);
    CLU_CASE(CL_DEVICE_PARTITION_FAILED);
    CLU_CASE(CL_KERNEL_ARG_INFO_NOT_AVAILABLE);
    CLU_CASE(CL_INVALID_VALUE);
    CLU_CASE(CL_INVALID_DEVICE_TYPE);
    CLU_CASE(CL_INVALID_PLATFORM);
    CLU_CASE(CL_INVALID_DEVICE);
    CLU_CASE(CL_INVALID_CONTEXT);
    CLU_CASE(CL_INVALID_QUEUE_PROPERTIES);
    CLU_CASE(CL_INVALID_COMMAND_QUEUE);
    CLU_CASE(CL_INVALID_HOST_PTR);
    CLU_CASE(CL_INVALID_MEM_OBJECT);
    CLU_CASE(CL_INVALID_IMAGE_FORMAT_DESCRIPTOR);
    CLU_CASE(CL_INVALID_IMAGE_SIZE);
    CLU_CASE(CL_INVALID_SAMPLER);
    CLU_CASE(CL_INVALID_BINARY);
    CLU_CASE(CL_INVALID_BUILD_OPTIONS);
    CLU_CASE(CL_INVALID_PROGRAM);
    CLU_CASE(CL_INVALID_PROGRAM_EXECUTABLE);
    CLU_CASE(CL_INVALID_KERNEL_NAME);
    CLU_CASE(CL_INVALID_KERNEL_DEFINITION);
    CLU_CASE(CL_INVALID_KERNEL);
    CLU_CASE(CL_INVALID_ARG_INDEX);
    CLU_CASE(CL_INVALID_ARG_VALUE);
    CLU_CASE(CL_INVALID_ARG_SIZE);
    CLU_CASE(CL_INVALID_KERNEL_ARGS);
    CLU_CASE(CL_INVALID_WORK_DIMENSION);
    CLU_CASE(CL_INVALID_WORK_GROUP_SIZE);
    CLU_CASE(CL_INVALID_WORK_ITEM_SIZE);
    CLU_CASE(CL_INVALID_GLOBAL_OFFSET);
    CLU_CASE(CL_INVALID_EVENT_WAIT_LIST);
    CLU_CASE(CL_INVALID_EVENT);
    CLU_CASE(CL_INVALID_OPERATION);
    CLU_CASE(CL_INVALID_GL_OBJECT);
    CLU_CASE(CL_INVALID_BUFFER_SIZE);
    CLU_CASE(CL_INVALID_MIP_LEVEL);
    CLU_CASE(CL_INVALID_GLOBAL_WORK_SIZE);
    CLU_CASE(CL_INVALID_PROPERTY);
    CLU_CASE(CL_INVALID_IMAGE_DESCRIPTOR);
    CLU_CASE(CL_INVALID_COMPILER_OPTIONS);
    CLU_CASE(CL_INVALID_LINKER_OPTIONS);
    CLU_CASE(CL_INVALID_DEVICE_PARTITION_COUNT);
    case -1001: return "CL_PLATFORM_NOT_FOUND_KHR (no OpenCL driver/ICD installed)";
    default: return "unknown OpenCL error";
    }
#undef CLU_CASE
}

/* Wrap any call that returns a cl_int: CHECK(clFinish(queue)); */
#define CHECK(call)                                                        \
    do {                                                                   \
        cl_int clu_err_ = (call);                                          \
        if (clu_err_ != CL_SUCCESS) {                                      \
            fprintf(stderr, "%s:%d: %s\n  -> %s (%d)\n", __FILE__,         \
                    __LINE__, #call, clu_error_string(clu_err_),           \
                    (int)clu_err_);                                        \
            exit(EXIT_FAILURE);                                            \
        }                                                                  \
    } while (0)

/* For calls that return an object and report errors through a pointer:
 *   cl_mem buf = clCreateBuffer(ctx, flags, size, NULL, &err);
 *   CHECK_ERR(err, "clCreateBuffer");                                     */
#define CHECK_ERR(err, what)                                               \
    do {                                                                   \
        if ((err) != CL_SUCCESS) {                                         \
            fprintf(stderr, "%s:%d: %s\n  -> %s (%d)\n", __FILE__,         \
                    __LINE__, (what), clu_error_string(err), (int)(err));  \
            exit(EXIT_FAILURE);                                            \
        }                                                                  \
    } while (0)

/* Read a whole text file. Tries `name` in the current directory first, then
 * next to the executable (using argv[0]), so `./build/foo` and `cd foo && ./foo`
 * both find their .cl file. Returns a malloc'd, NUL-terminated string. */
static inline char *clu_load_source(const char *argv0, const char *name)
{
    char path[4096];
    FILE *f = fopen(name, "rb");
    if (!f && argv0) {
        const char *slash = strrchr(argv0, '/');
        const char *bslash = strrchr(argv0, '\\');
        if (bslash > slash) slash = bslash;
        if (slash) {
            size_t dir_len = (size_t)(slash - argv0) + 1;
            if (dir_len + strlen(name) < sizeof path) {
                memcpy(path, argv0, dir_len);
                strcpy(path + dir_len, name);
                f = fopen(path, "rb");
            }
        }
    }
    if (!f) {
        fprintf(stderr, "Cannot open kernel file '%s'. Run the program from "
                        "its own folder.\n", name);
        exit(EXIT_FAILURE);
    }
    fseek(f, 0, SEEK_END);
    long size = ftell(f);
    rewind(f);
    char *text = (char *)malloc((size_t)size + 1);
    if (!text || fread(text, 1, (size_t)size, f) != (size_t)size) {
        fprintf(stderr, "Cannot read '%s'\n", name);
        exit(EXIT_FAILURE);
    }
    text[size] = '\0';
    fclose(f);
    return text;
}

/* Pick a device: the first GPU found on any platform, otherwise the first
 * device of any type. Set the environment variable CLU_DEVICE=cpu to prefer
 * a CPU device instead. */
static inline void clu_pick_device(cl_platform_id *out_platform, cl_device_id *out_device)
{
    cl_uint num_platforms = 0;
    CHECK(clGetPlatformIDs(0, NULL, &num_platforms));
    if (num_platforms == 0) {
        fprintf(stderr, "No OpenCL platforms found. Is a driver installed?\n");
        exit(EXIT_FAILURE);
    }
    cl_platform_id platforms[16];
    if (num_platforms > 16) num_platforms = 16;
    CHECK(clGetPlatformIDs(num_platforms, platforms, NULL));

    const char *pref = getenv("CLU_DEVICE");
    cl_device_type wanted = (pref && strcmp(pref, "cpu") == 0)
                                ? CL_DEVICE_TYPE_CPU : CL_DEVICE_TYPE_GPU;
    cl_device_type order[2] = { wanted, CL_DEVICE_TYPE_ALL };

    for (int pass = 0; pass < 2; pass++) {
        for (cl_uint p = 0; p < num_platforms; p++) {
            cl_device_id dev;
            cl_uint count = 0;
            cl_int err = clGetDeviceIDs(platforms[p], order[pass], 1, &dev, &count);
            if (err == CL_SUCCESS && count > 0) {
                *out_platform = platforms[p];
                *out_device = dev;
                return;
            }
        }
    }
    fprintf(stderr, "No OpenCL devices found.\n");
    exit(EXIT_FAILURE);
}

/* Print the name of a device, e.g. "Using device: NVIDIA GeForce RTX 3060". */
static inline void clu_print_device(cl_device_id device)
{
    char name[256] = "", version[128] = "";
    clGetDeviceInfo(device, CL_DEVICE_NAME, sizeof name, name, NULL);
    clGetDeviceInfo(device, CL_DEVICE_VERSION, sizeof version, version, NULL);
    printf("Using device: %s (%s)\n", name, version);
}

/* Create a program from source text and build it. On a compile error, print
 * the compiler's build log (the most useful debugging tool you have). */
static inline cl_program clu_build_program(cl_context ctx, cl_device_id device,
                                    const char *source, const char *options)
{
    cl_int err;
    cl_program program = clCreateProgramWithSource(ctx, 1, &source, NULL, &err);
    CHECK_ERR(err, "clCreateProgramWithSource");

    err = clBuildProgram(program, 1, &device, options, NULL, NULL);
    if (err != CL_SUCCESS) {
        size_t log_size = 0;
        clGetProgramBuildInfo(program, device, CL_PROGRAM_BUILD_LOG, 0, NULL, &log_size);
        char *log = (char *)malloc(log_size + 1);
        clGetProgramBuildInfo(program, device, CL_PROGRAM_BUILD_LOG, log_size, log, NULL);
        log[log_size] = '\0';
        fprintf(stderr, "clBuildProgram failed: %s\n--- build log ---\n%s\n"
                        "-----------------\n", clu_error_string(err), log);
        free(log);
        exit(EXIT_FAILURE);
    }
    return program;
}

/* Round `n` up to the next multiple of `m` (for global sizes, see Module 6). */
static inline size_t clu_round_up(size_t n, size_t m)
{
    return ((n + m - 1) / m) * m;
}

/* Elapsed device time of a finished command, in milliseconds. The queue must
 * have been created with CL_QUEUE_PROFILING_ENABLE. */
static inline double clu_event_ms(cl_event ev)
{
    cl_ulong start = 0, end = 0;
    CHECK(clGetEventProfilingInfo(ev, CL_PROFILING_COMMAND_START, sizeof start, &start, NULL));
    CHECK(clGetEventProfilingInfo(ev, CL_PROFILING_COMMAND_END, sizeof end, &end, NULL));
    return (double)(end - start) * 1e-6;
}

#endif /* CLU_H */

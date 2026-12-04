/*
 * modern.c - ask an OpenCL 3.0 / 3.1 device what it can do, then use it.
 *
 * OpenCL 3.0 made everything newer than 1.2 optional, so a program must ASK
 * before using a feature. OpenCL 3.1 made a set of those features mandatory
 * again. This program shows both: it queries the device, prints what it
 * found, picks the newest OpenCL C version it can, and runs kernels that use
 * sub-groups, shuffles and int8 dot products when they exist (falling back
 * to OpenCL 1.2 code when they don't). Every result is checked on the CPU.
 *
 * Build (Linux): gcc -std=c99 -O2 -I../common modern.c -o modern -lOpenCL
 *   With OpenCL 3.1 headers AND an ICD loader new enough to export the 3.1
 *   functions, add -DCL_TARGET_OPENCL_VERSION=310 to also call the new core
 *   function clGetKernelSuggestedLocalWorkSize. (With an older loader that
 *   build fails to link; the default 3.0 build works with any loader.)
 * Run:           ./modern
 */
#ifndef CL_TARGET_OPENCL_VERSION
#define CL_TARGET_OPENCL_VERSION 300   /* use the 3.0 headers (works with 1.2 drivers too) */
#endif
#define CL_USE_DEPRECATED_OPENCL_1_2_APIS  /* we still call clCreateCommandQueue on 1.x devices */
#include "clu.h"

/* OpenCL 3.1 promoted these KHR extension queries to core under new names.
 * The numbers are identical, so the same query works on a 3.0 device that
 * has the extension. Defined here so this file compiles with older headers. */
#ifndef CL_DEVICE_UUID
#define CL_DEVICE_UUID 0x106A                              /* = CL_DEVICE_UUID_KHR */
#endif
#ifndef CL_DEVICE_INTEGER_DOT_PRODUCT_CAPABILITIES
#define CL_DEVICE_INTEGER_DOT_PRODUCT_CAPABILITIES 0x1073  /* = ..._KHR */
#endif

/* Function type of clGetKernelSuggestedLocalWorkSizeKHR (cl_khr_suggested_local_work_size). */
typedef cl_int (CL_API_CALL *suggest_fn)(cl_command_queue, cl_kernel, cl_uint,
                                         const size_t *, const size_t *, size_t *);

/* "OpenCL 3.0 PoCL ..." -> 3, 0. CL_DEVICE_VERSION exists on every version. */
static void device_version(cl_device_id dev, int *major, int *minor)
{
    char v[256] = "";
    CHECK(clGetDeviceInfo(dev, CL_DEVICE_VERSION, sizeof v, v, NULL));
    *major = 1; *minor = 0;
    sscanf(v, "OpenCL %d.%d", major, minor);
}

/* Is `name` one of the words in CL_DEVICE_EXTENSIONS? */
static int has_extension(cl_device_id dev, const char *name)
{
    size_t size = 0;
    CHECK(clGetDeviceInfo(dev, CL_DEVICE_EXTENSIONS, 0, NULL, &size));
    char *list = malloc(size + 2);
    CHECK(clGetDeviceInfo(dev, CL_DEVICE_EXTENSIONS, size, list + 1, NULL));
    list[0] = ' '; list[size] = ' '; list[size + 1] = '\0';
    char word[128];
    snprintf(word, sizeof word, " %s ", name);
    int found = strstr(list, word) != NULL;
    free(list);
    return found;
}

#ifdef CL_VERSION_3_0
/* Fetch an array of cl_name_version (a name plus a packed version number),
 * the format 3.0 uses for features, extensions and OpenCL C versions. */
static cl_name_version *get_name_versions(cl_device_id dev, cl_device_info what, size_t *count)
{
    size_t size = 0;
    CHECK(clGetDeviceInfo(dev, what, 0, NULL, &size));
    cl_name_version *list = malloc(size ? size : 1);
    if (size) CHECK(clGetDeviceInfo(dev, what, size, list, NULL));
    *count = size / sizeof *list;
    return list;
}

static int supports_c_version(cl_device_id dev, unsigned major, unsigned minor)
{
    size_t n;
    cl_name_version *v = get_name_versions(dev, CL_DEVICE_OPENCL_C_ALL_VERSIONS, &n);
    int ok = 0;
    for (size_t i = 0; i < n; i++)
        if (CL_VERSION_MAJOR(v[i].version) == major && CL_VERSION_MINOR(v[i].version) == minor) ok = 1;
    free(v);
    return ok;
}

static void print_opencl30_info(cl_device_id dev)
{
    cl_version num;
    CHECK(clGetDeviceInfo(dev, CL_DEVICE_NUMERIC_VERSION, sizeof num, &num, NULL));
    printf("  CL_DEVICE_NUMERIC_VERSION      %u.%u\n", CL_VERSION_MAJOR(num), CL_VERSION_MINOR(num));

    size_t n;
    cl_name_version *list = get_name_versions(dev, CL_DEVICE_OPENCL_C_ALL_VERSIONS, &n);
    printf("  OpenCL C versions             ");
    for (size_t i = 0; i < n; i++)
        printf(" %u.%u", CL_VERSION_MAJOR(list[i].version), CL_VERSION_MINOR(list[i].version));
    printf("\n");
    free(list);

    list = get_name_versions(dev, CL_DEVICE_OPENCL_C_FEATURES, &n);
    printf("  OpenCL C optional features     %zu:\n", n);
    for (size_t i = 0; i < n; i++) printf("      %s\n", list[i].name);
    free(list);

    cl_device_svm_capabilities svm = 0;
    CHECK(clGetDeviceInfo(dev, CL_DEVICE_SVM_CAPABILITIES, sizeof svm, &svm, NULL));
    printf("  Shared virtual memory          %s%s%s\n", svm ? "" : "not supported",
           (svm & CL_DEVICE_SVM_COARSE_GRAIN_BUFFER) ? "coarse-grain " : "",
           (svm & CL_DEVICE_SVM_FINE_GRAIN_BUFFER) ? "fine-grain" : "");

    cl_uint max_sub_groups = 0;
    CHECK(clGetDeviceInfo(dev, CL_DEVICE_MAX_NUM_SUB_GROUPS, sizeof max_sub_groups, &max_sub_groups, NULL));
    printf("  Max sub-groups per work-group  %u%s\n", max_sub_groups, max_sub_groups ? "" : " (no sub-groups)");

    size_t size = 0;
    CHECK(clGetDeviceInfo(dev, CL_DEVICE_IL_VERSION, 0, NULL, &size));
    char *il = malloc(size + 1);
    CHECK(clGetDeviceInfo(dev, CL_DEVICE_IL_VERSION, size, il, NULL));
    il[size] = '\0';
    printf("  SPIR-V (IL) versions           %s\n", il[0] ? il : "none");
    free(il);
}
#endif

/* The nine extensions OpenCL 3.1 promoted to core. */
static const char *promoted_31[] = {
    "cl_khr_device_uuid", "cl_khr_extended_bit_ops", "cl_khr_integer_dot_product",
    "cl_khr_spirv_queries", "cl_khr_subgroup_extended_types", "cl_khr_subgroup_rotate",
    "cl_khr_subgroup_shuffle", "cl_khr_subgroup_shuffle_relative",
    "cl_khr_suggested_local_work_size"
};

int main(int argc, char **argv)
{
    (void)argc;
    cl_int err;
    cl_platform_id platform;
    cl_device_id device;
    clu_pick_device(&platform, &device);
    clu_print_device(device);

    int major, minor;
    device_version(device, &major, &minor);
    int is30 = major >= 3;
    int is31 = major > 3 || (major == 3 && minor >= 1);
    (void)is30;   /* unused when the headers predate OpenCL 3.0 */

    /* ---- 1. OpenCL 3.0: every post-1.2 feature is optional, so query ---- */
    printf("\n[OpenCL 3.0 queries]\n");
#ifdef CL_VERSION_3_0
    if (is30) print_opencl30_info(device);
    else printf("  skipped: this is an OpenCL %d.%d device\n", major, minor);
#else
    printf("  skipped: these headers only know OpenCL 1.2 (e.g. macOS)\n");
#endif

    /* ---- 2. OpenCL 3.1: these used to be extensions; now they are core ---- */
    printf("\n[OpenCL 3.1 core features]\n");
    for (size_t i = 0; i < sizeof promoted_31 / sizeof *promoted_31; i++) {
        const char *status = is31 ? "core (OpenCL 3.1)"
                           : has_extension(device, promoted_31[i]) ? "available as extension"
                           : "not available";
        printf("  %-34s %s\n", promoted_31[i], status);
    }
    if (is31 || has_extension(device, "cl_khr_device_uuid")) {
        cl_uchar uuid[16];
        CHECK(clGetDeviceInfo(device, CL_DEVICE_UUID, sizeof uuid, uuid, NULL));
        printf("  CL_DEVICE_UUID                     ");
        for (int i = 0; i < 16; i++) printf("%02x%s", uuid[i], (i == 3 || i == 5 || i == 7 || i == 9) ? "-" : "");
        printf("\n");
    }
    if (is31 || has_extension(device, "cl_khr_integer_dot_product")) {
        cl_bitfield caps = 0;
        CHECK(clGetDeviceInfo(device, CL_DEVICE_INTEGER_DOT_PRODUCT_CAPABILITIES, sizeof caps, &caps, NULL));
        printf("  int8 dot product support           %s%s\n",
               (caps & 2) ? "char4/uchar4 " : "", (caps & 1) ? "packed 4x8-bit" : "");
    }

    /* ---- 3. Build with the newest OpenCL C the device accepts ---- */
    const char *std = "";
#ifdef CL_VERSION_3_0
    if (is30 && supports_c_version(device, 3, 1)) std = "-cl-std=CL3.1";
    else if (is30 && supports_c_version(device, 3, 0)) std = "-cl-std=CL3.0";
    else
#endif
    if (major > 1 || minor >= 2) std = "-cl-std=CL1.2";
    printf("\nBuilding modern.cl with \"%s\"\n", std[0] ? std : "(default)");

    cl_context ctx = clCreateContext(NULL, 1, &device, NULL, NULL, &err);
    CHECK_ERR(err, "clCreateContext");
    cl_command_queue queue;
#ifdef CL_VERSION_2_0
    if (major >= 2)   /* clCreateCommandQueue is deprecated from 2.0 on */
        queue = clCreateCommandQueueWithProperties(ctx, device, NULL, &err);
    else
#endif
        queue = clCreateCommandQueue(ctx, device, 0, &err);
    CHECK_ERR(err, "create command queue");

    char *src = clu_load_source(argv[0], "modern.cl");
    cl_program program = clu_build_program(ctx, device, src, std);
    free(src);

    /* Which code paths did the kernel compiler pick? */
    cl_kernel k_feat = clCreateKernel(program, "features", &err);
    CHECK_ERR(err, "clCreateKernel(features)");
    cl_mem d_flags = clCreateBuffer(ctx, CL_MEM_WRITE_ONLY, 4 * sizeof(cl_int), NULL, &err);
    CHECK_ERR(err, "clCreateBuffer(flags)");
    CHECK(clSetKernelArg(k_feat, 0, sizeof(cl_mem), &d_flags));
    size_t one = 1;
    CHECK(clEnqueueNDRangeKernel(queue, k_feat, 1, NULL, &one, NULL, 0, NULL, NULL));
    cl_int flags[4];
    CHECK(clEnqueueReadBuffer(queue, d_flags, CL_TRUE, 0, sizeof flags, flags, 0, NULL, NULL));
    printf("  __OPENCL_C_VERSION__ = %d\n", flags[0]);
    printf("  sub-group reduce:  %s\n", flags[1] ? "yes (sub_group_reduce_add)" : "no, local-memory tree instead");
    printf("  sub-group shuffle: %s\n", flags[2] ? "yes (sub_group_shuffle)" : "no, local memory + barrier instead");
    printf("  int8 dot():        %s\n", flags[3] ? "yes (built-in dot)" : "no, written out by hand");

    int ok = 1;

    /* ---- 4. Sum 1,048,576 ints: one partial sum per work-group ---- */
    {
        const cl_uint n = 1u << 20;
        cl_kernel k = clCreateKernel(program, "group_sum", &err);
        CHECK_ERR(err, "clCreateKernel(group_sum)");
        size_t local = 256, kmax;
        CHECK(clGetKernelWorkGroupInfo(k, device, CL_KERNEL_WORK_GROUP_SIZE, sizeof kmax, &kmax, NULL));
        while (local > kmax) local /= 2;
        size_t groups = (n + local - 1) / local, global = groups * local;

        int *data = malloc(n * sizeof(int));
        long long expected = 0;
        for (cl_uint i = 0; i < n; i++) { data[i] = (int)(i % 7); expected += data[i]; }
        cl_mem d_in = clCreateBuffer(ctx, CL_MEM_READ_ONLY | CL_MEM_COPY_HOST_PTR, n * sizeof(int), data, &err);
        CHECK_ERR(err, "clCreateBuffer(in)");
        cl_mem d_out = clCreateBuffer(ctx, CL_MEM_WRITE_ONLY, groups * sizeof(int), NULL, &err);
        CHECK_ERR(err, "clCreateBuffer(out)");
        CHECK(clSetKernelArg(k, 0, sizeof(cl_mem), &d_in));
        CHECK(clSetKernelArg(k, 1, sizeof(cl_mem), &d_out));
        CHECK(clSetKernelArg(k, 2, local * sizeof(int), NULL));
        CHECK(clSetKernelArg(k, 3, sizeof(cl_uint), &n));

#ifdef CL_VERSION_2_1
        if (flags[1] && (major > 2 || (major == 2 && minor >= 1))) {
            size_t sg = 0;   /* how wide is a sub-group for this kernel and work-group size? */
            CHECK(clGetKernelSubGroupInfo(k, device, CL_KERNEL_MAX_SUB_GROUP_SIZE_FOR_NDRANGE,
                                          sizeof local, &local, sizeof sg, &sg, NULL));
            printf("\ngroup_sum: work-groups of %zu, sub-groups of %zu work-items\n", local, sg);
        }
#endif
        CHECK(clEnqueueNDRangeKernel(queue, k, 1, NULL, &global, &local, 0, NULL, NULL));
        int *partial = malloc(groups * sizeof(int));
        CHECK(clEnqueueReadBuffer(queue, d_out, CL_TRUE, 0, groups * sizeof(int), partial, 0, NULL, NULL));
        long long total = 0;
        for (size_t g = 0; g < groups; g++) total += partial[g];
        printf("group_sum: %zu partial sums, total %lld (expected %lld) %s\n",
               groups, total, expected, total == expected ? "OK" : "WRONG");
        ok &= total == expected;
        free(partial); free(data);
        clReleaseMemObject(d_in); clReleaseMemObject(d_out); clReleaseKernel(k);
    }

    /* ---- 5. Swap values with the neighbouring work-item ---- */
    {
        const size_t n = 256, local = 64;
        cl_kernel k = clCreateKernel(program, "neighbour", &err);
        CHECK_ERR(err, "clCreateKernel(neighbour)");
        int in[256], out[256], lane[256], width[256];
        for (size_t i = 0; i < n; i++) in[i] = (int)(100 + i);
        cl_mem d_in = clCreateBuffer(ctx, CL_MEM_READ_ONLY | CL_MEM_COPY_HOST_PTR, sizeof in, in, &err);
        CHECK_ERR(err, "clCreateBuffer(in)");
        cl_mem d_out = clCreateBuffer(ctx, CL_MEM_WRITE_ONLY, sizeof out, NULL, &err);
        CHECK_ERR(err, "clCreateBuffer(out)");
        cl_mem d_lane = clCreateBuffer(ctx, CL_MEM_WRITE_ONLY, sizeof lane, NULL, &err);
        CHECK_ERR(err, "clCreateBuffer(lane)");
        cl_mem d_width = clCreateBuffer(ctx, CL_MEM_WRITE_ONLY, sizeof width, NULL, &err);
        CHECK_ERR(err, "clCreateBuffer(width)");
        CHECK(clSetKernelArg(k, 0, sizeof(cl_mem), &d_in));
        CHECK(clSetKernelArg(k, 1, sizeof(cl_mem), &d_out));
        CHECK(clSetKernelArg(k, 2, sizeof(cl_mem), &d_lane));
        CHECK(clSetKernelArg(k, 3, sizeof(cl_mem), &d_width));
        CHECK(clSetKernelArg(k, 4, local * sizeof(int), NULL));
        CHECK(clEnqueueNDRangeKernel(queue, k, 1, NULL, &n, &local, 0, NULL, NULL));
        CHECK(clEnqueueReadBuffer(queue, d_out, CL_TRUE, 0, sizeof out, out, 0, NULL, NULL));
        CHECK(clEnqueueReadBuffer(queue, d_lane, CL_TRUE, 0, sizeof lane, lane, 0, NULL, NULL));
        CHECK(clEnqueueReadBuffer(queue, d_width, CL_TRUE, 0, sizeof width, width, 0, NULL, NULL));
        int good = 1;
        for (size_t i = 0; i < n; i++) {
            size_t first = i - (size_t)lane[i];                  /* first work-item of my (sub-)group */
            int want = in[first + (size_t)((lane[i] + 1) % width[i])];
            if (out[i] != want) good = 0;
        }
        printf("neighbour: groups of %d exchange values, e.g. in[0..3] = %d %d %d %d -> out = %d %d %d %d %s\n",
               width[0], in[0], in[1], in[2], in[3], out[0], out[1], out[2], out[3], good ? "OK" : "WRONG");
        ok &= good;
        clReleaseMemObject(d_in); clReleaseMemObject(d_out);
        clReleaseMemObject(d_lane); clReleaseMemObject(d_width); clReleaseKernel(k);
    }

    /* ---- 6. int8 dot products, with a driver-suggested work-group size ---- */
    {
        const size_t n = 4096;
        cl_kernel k = clCreateKernel(program, "dot_int8", &err);
        CHECK_ERR(err, "clCreateKernel(dot_int8)");
        cl_char *a = malloc(4 * n), *b = malloc(4 * n);
        cl_int *out = malloc(n * sizeof(cl_int));
        srand(3);
        for (size_t i = 0; i < 4 * n; i++) { a[i] = (cl_char)(rand() % 256 - 128); b[i] = (cl_char)(rand() % 256 - 128); }
        cl_mem d_a = clCreateBuffer(ctx, CL_MEM_READ_ONLY | CL_MEM_COPY_HOST_PTR, 4 * n, a, &err);
        CHECK_ERR(err, "clCreateBuffer(a)");
        cl_mem d_b = clCreateBuffer(ctx, CL_MEM_READ_ONLY | CL_MEM_COPY_HOST_PTR, 4 * n, b, &err);
        CHECK_ERR(err, "clCreateBuffer(b)");
        cl_mem d_out = clCreateBuffer(ctx, CL_MEM_WRITE_ONLY, n * sizeof(cl_int), NULL, &err);
        CHECK_ERR(err, "clCreateBuffer(out)");
        CHECK(clSetKernelArg(k, 0, sizeof(cl_mem), &d_a));
        CHECK(clSetKernelArg(k, 1, sizeof(cl_mem), &d_b));
        CHECK(clSetKernelArg(k, 2, sizeof(cl_mem), &d_out));

        /* Ask the driver for a good local size (3.1 core, or the KHR extension). */
        size_t suggested = 0;
#ifdef CL_VERSION_3_1
        if (is31)
            CHECK(clGetKernelSuggestedLocalWorkSize(queue, k, 1, NULL, &n, &suggested));
        else
#endif
        if (has_extension(device, "cl_khr_suggested_local_work_size")) {
            suggest_fn fn = (suggest_fn)clGetExtensionFunctionAddressForPlatform(
                platform, "clGetKernelSuggestedLocalWorkSizeKHR");
            if (fn) CHECK(fn(queue, k, 1, NULL, &n, &suggested));
        }
        if (suggested) printf("dot_int8: driver suggests work-groups of %zu\n", suggested);
        else           printf("dot_int8: no suggestion API here, letting the driver choose (local = NULL)\n");

        CHECK(clEnqueueNDRangeKernel(queue, k, 1, NULL, &n, suggested ? &suggested : NULL, 0, NULL, NULL));
        CHECK(clEnqueueReadBuffer(queue, d_out, CL_TRUE, 0, n * sizeof(cl_int), out, 0, NULL, NULL));
        int good = 1;
        for (size_t i = 0; i < n; i++) {
            int want = 0;
            for (int c = 0; c < 4; c++) want += a[4 * i + c] * b[4 * i + c];
            if (out[i] != want) good = 0;
        }
        printf("dot_int8: %zu dot products, e.g. (%d,%d,%d,%d).(%d,%d,%d,%d) = %d %s\n", n,
               a[0], a[1], a[2], a[3], b[0], b[1], b[2], b[3], out[0], good ? "OK" : "WRONG");
        ok &= good;
        free(a); free(b); free(out);
        clReleaseMemObject(d_a); clReleaseMemObject(d_b); clReleaseMemObject(d_out); clReleaseKernel(k);
    }

    printf("\n%s\n", ok ? "PASSED" : "FAILED");
    clReleaseMemObject(d_flags);
    clReleaseKernel(k_feat);
    clReleaseProgram(program);
    clReleaseCommandQueue(queue);
    clReleaseContext(ctx);
    return ok ? EXIT_SUCCESS : EXIT_FAILURE;
}

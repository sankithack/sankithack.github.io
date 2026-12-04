/*
 * devices.c - list every OpenCL platform and device on this machine,
 * with the properties the course talks about (a tiny "clinfo").
 *
 * Build (Linux): gcc -std=c99 -O2 -I../common devices.c -o devices -lOpenCL
 * Build (macOS): clang -std=c99 -O2 -I../common devices.c -o devices -framework OpenCL
 * Run:           ./devices
 */
#include "clu.h"

static const char *type_name(cl_device_type t)
{
    if (t & CL_DEVICE_TYPE_GPU) return "GPU";
    if (t & CL_DEVICE_TYPE_CPU) return "CPU";
    if (t & CL_DEVICE_TYPE_ACCELERATOR) return "Accelerator (e.g. FPGA)";
    return "Other";
}

int main(void)
{
    cl_uint num_platforms = 0;
    CHECK(clGetPlatformIDs(0, NULL, &num_platforms));  /* first ask: how many? */
    printf("Found %u platform(s)\n", num_platforms);
    if (num_platforms == 0) return EXIT_FAILURE;

    cl_platform_id *platforms = malloc(num_platforms * sizeof *platforms);
    CHECK(clGetPlatformIDs(num_platforms, platforms, NULL));  /* then fetch them */

    for (cl_uint p = 0; p < num_platforms; p++) {
        char name[256], vendor[256], version[256];
        CHECK(clGetPlatformInfo(platforms[p], CL_PLATFORM_NAME, sizeof name, name, NULL));
        CHECK(clGetPlatformInfo(platforms[p], CL_PLATFORM_VENDOR, sizeof vendor, vendor, NULL));
        CHECK(clGetPlatformInfo(platforms[p], CL_PLATFORM_VERSION, sizeof version, version, NULL));
        printf("\nPlatform %u: %s\n  Vendor:  %s\n  Version: %s\n", p, name, vendor, version);

        cl_uint num_devices = 0;
        cl_int err = clGetDeviceIDs(platforms[p], CL_DEVICE_TYPE_ALL, 0, NULL, &num_devices);
        if (err == CL_DEVICE_NOT_FOUND || num_devices == 0) {
            printf("  (no devices)\n");
            continue;
        }
        CHECK_ERR(err, "clGetDeviceIDs");
        cl_device_id *devices = malloc(num_devices * sizeof *devices);
        CHECK(clGetDeviceIDs(platforms[p], CL_DEVICE_TYPE_ALL, num_devices, devices, NULL));

        for (cl_uint d = 0; d < num_devices; d++) {
            char dname[256], dver[256], cver[256];
            cl_device_type type;
            cl_uint compute_units, max_dims;
            size_t max_wg, max_items[3] = {0, 0, 0};
            cl_ulong global_mem, local_mem, const_mem, max_alloc;
            cl_uint clock_mhz;

            CHECK(clGetDeviceInfo(devices[d], CL_DEVICE_NAME, sizeof dname, dname, NULL));
            CHECK(clGetDeviceInfo(devices[d], CL_DEVICE_TYPE, sizeof type, &type, NULL));
            CHECK(clGetDeviceInfo(devices[d], CL_DEVICE_VERSION, sizeof dver, dver, NULL));
            CHECK(clGetDeviceInfo(devices[d], CL_DEVICE_OPENCL_C_VERSION, sizeof cver, cver, NULL));
            CHECK(clGetDeviceInfo(devices[d], CL_DEVICE_MAX_COMPUTE_UNITS, sizeof compute_units, &compute_units, NULL));
            CHECK(clGetDeviceInfo(devices[d], CL_DEVICE_MAX_CLOCK_FREQUENCY, sizeof clock_mhz, &clock_mhz, NULL));
            CHECK(clGetDeviceInfo(devices[d], CL_DEVICE_MAX_WORK_GROUP_SIZE, sizeof max_wg, &max_wg, NULL));
            CHECK(clGetDeviceInfo(devices[d], CL_DEVICE_MAX_WORK_ITEM_DIMENSIONS, sizeof max_dims, &max_dims, NULL));
            if (max_dims > 3) max_dims = 3;
            CHECK(clGetDeviceInfo(devices[d], CL_DEVICE_MAX_WORK_ITEM_SIZES, max_dims * sizeof(size_t), max_items, NULL));
            CHECK(clGetDeviceInfo(devices[d], CL_DEVICE_GLOBAL_MEM_SIZE, sizeof global_mem, &global_mem, NULL));
            CHECK(clGetDeviceInfo(devices[d], CL_DEVICE_LOCAL_MEM_SIZE, sizeof local_mem, &local_mem, NULL));
            CHECK(clGetDeviceInfo(devices[d], CL_DEVICE_MAX_CONSTANT_BUFFER_SIZE, sizeof const_mem, &const_mem, NULL));
            CHECK(clGetDeviceInfo(devices[d], CL_DEVICE_MAX_MEM_ALLOC_SIZE, sizeof max_alloc, &max_alloc, NULL));

            printf("  Device %u: %s\n", d, dname);
            printf("    Type:                 %s\n", type_name(type));
            printf("    Version:              %s / %s\n", dver, cver);
            printf("    Compute units:        %u @ %u MHz\n", compute_units, clock_mhz);
            printf("    Max work-group size:  %zu\n", max_wg);
            printf("    Max work-item sizes:  %zu x %zu x %zu\n", max_items[0], max_items[1], max_items[2]);
            printf("    Global memory:        %.1f MiB\n", global_mem / 1048576.0);
            printf("    Max single buffer:    %.1f MiB\n", max_alloc / 1048576.0);
            printf("    Local memory:         %.1f KiB\n", local_mem / 1024.0);
            printf("    Constant memory:      %.1f KiB\n", const_mem / 1024.0);
        }
        free(devices);
    }
    free(platforms);
    return EXIT_SUCCESS;
}

/*
 * image.c - grayscale, box blur and a 3x3 Gaussian (weights in __constant
 * memory) on the device.
 *
 * Reads a binary PPM (P6) image if you give one, otherwise draws a colourful
 * test pattern. Writes input.ppm, gray.pgm, blur.pgm and gauss.pgm, which most image
 * viewers (GIMP, IrfanView, macOS Preview, eog) can open.
 *
 * Build (Linux): gcc -std=c99 -O2 -I../common image.c -o image -lOpenCL
 * Run:           ./image [photo.ppm] [blur_radius]
 */
#include "clu.h"

static unsigned char *read_ppm(const char *path, int *w, int *h)
{
    FILE *f = fopen(path, "rb");
    if (!f) return NULL;
    int maxval;
    if (fscanf(f, "P6 %d %d %d", w, h, &maxval) != 3 || maxval != 255 || *w <= 0 || *h <= 0) {
        fclose(f);
        return NULL;
    }
    fgetc(f);                                     /* the single whitespace after the header */
    size_t n = (size_t)(*w) * (*h);
    unsigned char *rgb = malloc(n * 3);
    unsigned char *rgba = malloc(n * 4);
    if (!rgb || !rgba || fread(rgb, 3, n, f) != n) { fclose(f); free(rgb); free(rgba); return NULL; }
    fclose(f);
    for (size_t i = 0; i < n; i++) {
        rgba[i * 4 + 0] = rgb[i * 3 + 0];
        rgba[i * 4 + 1] = rgb[i * 3 + 1];
        rgba[i * 4 + 2] = rgb[i * 3 + 2];
        rgba[i * 4 + 3] = 255;
    }
    free(rgb);
    return rgba;
}

static unsigned char *make_test_pattern(int w, int h)
{
    unsigned char *rgba = malloc((size_t)w * h * 4);
    for (int y = 0; y < h; y++)
        for (int x = 0; x < w; x++) {
            unsigned char *p = rgba + ((size_t)y * w + x) * 4;
            int checker = ((x / 32) + (y / 32)) % 2;
            p[0] = (unsigned char)(x * 255 / w);              /* red ramps left -> right */
            p[1] = (unsigned char)(y * 255 / h);              /* green ramps top -> bottom */
            p[2] = checker ? 220 : 40;                         /* blue checkerboard */
            p[3] = 255;
        }
    return rgba;
}

static void write_pgm(const char *path, const unsigned char *gray, int w, int h)
{
    FILE *f = fopen(path, "wb");
    if (!f) { perror(path); return; }
    fprintf(f, "P5\n%d %d\n255\n", w, h);
    fwrite(gray, 1, (size_t)w * h, f);
    fclose(f);
}

static void write_ppm(const char *path, const unsigned char *rgba, int w, int h)
{
    FILE *f = fopen(path, "wb");
    if (!f) { perror(path); return; }
    fprintf(f, "P6\n%d %d\n255\n", w, h);
    for (size_t i = 0; i < (size_t)w * h; i++)
        fwrite(rgba + i * 4, 1, 3, f);
    fclose(f);
}

int main(int argc, char **argv)
{
    int width = 512, height = 512;
    int radius = (argc > 2) ? atoi(argv[2]) : 4;
    unsigned char *rgba = NULL;
    if (argc > 1) {
        rgba = read_ppm(argv[1], &width, &height);
        if (!rgba) { fprintf(stderr, "Could not read binary PPM '%s'\n", argv[1]); return EXIT_FAILURE; }
    } else {
        rgba = make_test_pattern(width, height);
    }
    size_t pixels = (size_t)width * height;
    unsigned char *gray = malloc(pixels), *blur = malloc(pixels), *gauss = malloc(pixels);

    cl_int err;
    cl_platform_id platform;
    cl_device_id device;
    clu_pick_device(&platform, &device);
    clu_print_device(device);

    cl_context ctx = clCreateContext(NULL, 1, &device, NULL, NULL, &err);
    CHECK_ERR(err, "clCreateContext");
    cl_command_queue queue = clCreateCommandQueue(ctx, device, 0, &err);
    CHECK_ERR(err, "clCreateCommandQueue");

    cl_mem d_rgba = clCreateBuffer(ctx, CL_MEM_READ_ONLY | CL_MEM_COPY_HOST_PTR, pixels * 4, rgba, &err);
    CHECK_ERR(err, "clCreateBuffer(rgba)");
    cl_mem d_gray = clCreateBuffer(ctx, CL_MEM_READ_WRITE, pixels, NULL, &err);
    CHECK_ERR(err, "clCreateBuffer(gray)");
    cl_mem d_blur = clCreateBuffer(ctx, CL_MEM_WRITE_ONLY, pixels, NULL, &err);
    CHECK_ERR(err, "clCreateBuffer(blur)");
    cl_mem d_gauss = clCreateBuffer(ctx, CL_MEM_WRITE_ONLY, pixels, NULL, &err);
    CHECK_ERR(err, "clCreateBuffer(gauss)");

    /* 3x3 Gaussian weights (sum = 1). Passed to a __constant kernel argument. */
    const float weights[9] = { 1 / 16.f, 2 / 16.f, 1 / 16.f,
                               2 / 16.f, 4 / 16.f, 2 / 16.f,
                               1 / 16.f, 2 / 16.f, 1 / 16.f };
    cl_mem d_weights = clCreateBuffer(ctx, CL_MEM_READ_ONLY | CL_MEM_COPY_HOST_PTR,
                                      sizeof weights, (void *)weights, &err);
    CHECK_ERR(err, "clCreateBuffer(weights)");

    char *src = clu_load_source(argv[0], "image.cl");
    cl_program program = clu_build_program(ctx, device, src, "");
    cl_kernel k_gray = clCreateKernel(program, "grayscale", &err);
    CHECK_ERR(err, "clCreateKernel(grayscale)");
    cl_kernel k_blur = clCreateKernel(program, "box_blur", &err);
    CHECK_ERR(err, "clCreateKernel(box_blur)");
    cl_kernel k_conv = clCreateKernel(program, "convolve3x3", &err);
    CHECK_ERR(err, "clCreateKernel(convolve3x3)");

    CHECK(clSetKernelArg(k_gray, 0, sizeof(cl_mem), &d_rgba));
    CHECK(clSetKernelArg(k_gray, 1, sizeof(cl_mem), &d_gray));
    CHECK(clSetKernelArg(k_gray, 2, sizeof(int), &width));
    CHECK(clSetKernelArg(k_gray, 3, sizeof(int), &height));

    CHECK(clSetKernelArg(k_blur, 0, sizeof(cl_mem), &d_gray));   /* gray output is blur input */
    CHECK(clSetKernelArg(k_blur, 1, sizeof(cl_mem), &d_blur));
    CHECK(clSetKernelArg(k_blur, 2, sizeof(int), &width));
    CHECK(clSetKernelArg(k_blur, 3, sizeof(int), &height));
    CHECK(clSetKernelArg(k_blur, 4, sizeof(int), &radius));

    CHECK(clSetKernelArg(k_conv, 0, sizeof(cl_mem), &d_gray));
    CHECK(clSetKernelArg(k_conv, 1, sizeof(cl_mem), &d_gauss));
    CHECK(clSetKernelArg(k_conv, 2, sizeof(int), &width));
    CHECK(clSetKernelArg(k_conv, 3, sizeof(int), &height));
    CHECK(clSetKernelArg(k_conv, 4, sizeof(cl_mem), &d_weights));

    /* 16 x 16 work-groups; round the image size up to a multiple of 16. */
    size_t local[2] = { 16, 16 };
    size_t global[2] = { clu_round_up((size_t)width, 16), clu_round_up((size_t)height, 16) };

    /* Both kernels go into the same in-order queue, so the blur automatically
     * waits for the grayscale pass. The intermediate image never leaves the device. */
    CHECK(clEnqueueNDRangeKernel(queue, k_gray, 2, NULL, global, local, 0, NULL, NULL));
    CHECK(clEnqueueNDRangeKernel(queue, k_blur, 2, NULL, global, local, 0, NULL, NULL));
    CHECK(clEnqueueNDRangeKernel(queue, k_conv, 2, NULL, global, local, 0, NULL, NULL));
    CHECK(clEnqueueReadBuffer(queue, d_gray, CL_TRUE, 0, pixels, gray, 0, NULL, NULL));
    CHECK(clEnqueueReadBuffer(queue, d_blur, CL_TRUE, 0, pixels, blur, 0, NULL, NULL));
    CHECK(clEnqueueReadBuffer(queue, d_gauss, CL_TRUE, 0, pixels, gauss, 0, NULL, NULL));

    /* Spot-check one pixel against the same formula on the CPU. */
    const unsigned char *p = rgba + (pixels / 2) * 4;
    float lum = 0.299f * p[0] + 0.587f * p[1] + 0.114f * p[2];
    int cpu = (int)(lum + 0.5f);
    int diff = abs(cpu - gray[pixels / 2]);
    printf("Image %d x %d, blur radius %d. Center pixel gray: device %d, CPU %d -> %s\n",
           width, height, radius, gray[pixels / 2], cpu, diff <= 1 ? "PASSED" : "FAILED");

    write_ppm("input.ppm", rgba, width, height);
    write_pgm("gray.pgm", gray, width, height);
    write_pgm("blur.pgm", blur, width, height);
    write_pgm("gauss.pgm", gauss, width, height);
    printf("Wrote input.ppm, gray.pgm, blur.pgm, gauss.pgm\n");

    clReleaseKernel(k_gray);
    clReleaseKernel(k_blur);
    clReleaseKernel(k_conv);
    clReleaseProgram(program);
    clReleaseMemObject(d_rgba);
    clReleaseMemObject(d_gray);
    clReleaseMemObject(d_blur);
    clReleaseMemObject(d_gauss);
    clReleaseMemObject(d_weights);
    clReleaseCommandQueue(queue);
    clReleaseContext(ctx);
    free(src); free(rgba); free(gray); free(blur); free(gauss);
    return diff <= 1 ? EXIT_SUCCESS : EXIT_FAILURE;
}

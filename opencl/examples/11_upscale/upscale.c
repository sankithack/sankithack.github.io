/*
 * upscale.c - enlarge a 960 x 540 frame to 1920 x 1080 in three ways and
 * measure how close each one gets to the real 1920 x 1080 picture.
 *
 * This is the fallback for devices that can't run a neural upscaler (see the
 * deep dive on VK_QCOM_data_graph_model). It works on any OpenCL 1.2 device.
 *
 * The program draws a scene at full size, shrinks it to make the small frame,
 * enlarges that again on the device, and compares the result with the original.
 * It writes small.ppm, nearest.ppm, bilinear.ppm, bicubic.ppm and original.ppm.
 *
 * Build (Linux): gcc -std=c99 -O2 -I../common upscale.c -o upscale -lOpenCL -lm
 */
#include "clu.h"
#include <math.h>

enum { SW = 960, SH = 540, DW = 2 * SW, DH = 2 * SH };

/* A scene with things that are hard to enlarge: thin lines, curves, fine rings. */
static void draw_scene(unsigned char *rgba)
{
    for (int y = 0; y < DH; y++)
        for (int x = 0; x < DW; x++) {
            float u = (float)x / DW, v = (float)y / DH;
            float r = 60 + 90 * v, g = 110 + 70 * v, b = 190 - 60 * v;      /* sky */
            float dx = x - 0.28f * DW, dy = y - 0.45f * DH, d = sqrtf(dx * dx + dy * dy);
            if (d < 330) { float s = 127 + 120 * cosf(d * d / 900.0f); r = s; g = s; b = s * 0.8f; }
            if (u > 0.55f && fmodf((float)(x + 2 * y), 46.0f) < 5) { r = 250; g = 205; b = 70; }  /* diagonal wires */
            float ex = (x - 0.78f * DW) / 210, ey = (y - 0.5f * DH) / 270;
            if (ex * ex + ey * ey < 1) { r = 200 - 110 * ex; g = 60 - 40 * ey; b = 70; }          /* ball */
            unsigned char *p = rgba + ((size_t)y * DW + x) * 4;
            p[0] = (unsigned char)fminf(fmaxf(r, 0), 255);
            p[1] = (unsigned char)fminf(fmaxf(g, 0), 255);
            p[2] = (unsigned char)fminf(fmaxf(b, 0), 255);
            p[3] = 255;
        }
}

/* Each small pixel is the average of the 2 x 2 block it covers. */
static void shrink(const unsigned char *big, unsigned char *small)
{
    for (int y = 0; y < SH; y++)
        for (int x = 0; x < SW; x++)
            for (int c = 0; c < 4; c++) {
                const unsigned char *p = big + ((size_t)(2 * y) * DW + 2 * x) * 4 + c;
                small[((size_t)y * SW + x) * 4 + c] = (unsigned char)((p[0] + p[4] + p[DW * 4] + p[DW * 4 + 4] + 2) / 4);
            }
}

/* Peak signal-to-noise ratio in decibels: higher means closer to the original. */
static double psnr(const unsigned char *a, const unsigned char *b)
{
    double sum = 0;
    for (size_t i = 0; i < (size_t)DW * DH * 4; i++)
        if (i % 4 != 3) { double d = (double)a[i] - b[i]; sum += d * d; }
    return 10 * log10(255.0 * 255.0 / (sum / ((double)DW * DH * 3)));
}

/* The bicubic kernel again in plain C, to check the device's answer. */
static void bicubic_cpu(const unsigned char *src, unsigned char *dst)
{
    for (int y = 0; y < DH; y++)
        for (int x = 0; x < DW; x++) {
            float px = (x + 0.5f) * SW / DW - 0.5f, py = (y + 0.5f) * SH / DH - 0.5f;
            int bx = (int)floorf(px), by = (int)floorf(py);
            float t[2] = { px - bx, py - by }, w[2][4];
            for (int k = 0; k < 2; k++) {
                w[k][0] = t[k] * (-0.5f + t[k] * (1.0f - 0.5f * t[k]));
                w[k][1] = 1.0f + t[k] * t[k] * (-2.5f + 1.5f * t[k]);
                w[k][2] = t[k] * (0.5f + t[k] * (2.0f - 1.5f * t[k]));
                w[k][3] = t[k] * t[k] * (-0.5f + 0.5f * t[k]);
            }
            for (int c = 0; c < 4; c++) {
                float sum = 0;
                for (int j = 0; j < 4; j++)
                    for (int i = 0; i < 4; i++) {
                        int sx = bx + i - 1, sy = by + j - 1;
                        sx = sx < 0 ? 0 : sx >= SW ? SW - 1 : sx;
                        sy = sy < 0 ? 0 : sy >= SH ? SH - 1 : sy;
                        sum += w[1][j] * w[0][i] * src[((size_t)sy * SW + sx) * 4 + c];
                    }
                dst[((size_t)y * DW + x) * 4 + c] = (unsigned char)(fminf(fmaxf(sum, 0), 255) + 0.5f);
            }
        }
}

static void write_ppm(const char *path, const unsigned char *rgba, int w, int h)
{
    FILE *f = fopen(path, "wb");
    if (!f) { perror(path); return; }
    fprintf(f, "P6\n%d %d\n255\n", w, h);
    for (size_t i = 0; i < (size_t)w * h; i++) fwrite(rgba + i * 4, 1, 3, f);
    fclose(f);
}

int main(int argc, char **argv)
{
    (void)argc;
    size_t small_bytes = (size_t)SW * SH * 4, big_bytes = (size_t)DW * DH * 4;
    unsigned char *original = malloc(big_bytes), *small = malloc(small_bytes);
    unsigned char *result = malloc(big_bytes), *check = malloc(big_bytes);
    if (!original || !small || !result || !check) { fprintf(stderr, "out of memory\n"); return EXIT_FAILURE; }
    draw_scene(original);
    shrink(original, small);
    write_ppm("original.ppm", original, DW, DH);
    write_ppm("small.ppm", small, SW, SH);

    cl_int err;
    cl_platform_id platform;
    cl_device_id device;
    clu_pick_device(&platform, &device);
    clu_print_device(device);
    cl_context ctx = clCreateContext(NULL, 1, &device, NULL, NULL, &err);
    CHECK_ERR(err, "clCreateContext");
    cl_command_queue queue = clCreateCommandQueue(ctx, device, CL_QUEUE_PROFILING_ENABLE, &err);
    CHECK_ERR(err, "clCreateCommandQueue");
    cl_mem d_src = clCreateBuffer(ctx, CL_MEM_READ_ONLY | CL_MEM_COPY_HOST_PTR, small_bytes, small, &err);
    CHECK_ERR(err, "clCreateBuffer(src)");
    cl_mem d_dst = clCreateBuffer(ctx, CL_MEM_WRITE_ONLY, big_bytes, NULL, &err);
    CHECK_ERR(err, "clCreateBuffer(dst)");
    char *source = clu_load_source(argv[0], "upscale.cl");
    cl_program program = clu_build_program(ctx, device, source, "");

    printf("%d x %d -> %d x %d\n\n%-10s %10s %12s\n", SW, SH, DW, DH, "method", "time", "quality");

    const char *methods[3] = { "nearest", "bilinear", "bicubic" };
    double quality[3];
    int worst = 0;
    for (int m = 0; m < 3; m++) {
        cl_kernel kernel = clCreateKernel(program, methods[m], &err);
        CHECK_ERR(err, methods[m]);
        cl_int sw = SW, sh = SH;
        CHECK(clSetKernelArg(kernel, 0, sizeof(cl_mem), &d_src));
        CHECK(clSetKernelArg(kernel, 1, sizeof(cl_mem), &d_dst));
        CHECK(clSetKernelArg(kernel, 2, sizeof(cl_int), &sw));
        CHECK(clSetKernelArg(kernel, 3, sizeof(cl_int), &sh));

        /* One work-item per output pixel. Run 5 times and keep the fastest,
         * because the first run can include one-off setup work. */
        size_t global[2] = { DW, DH };
        double best = 1e9;
        for (int run = 0; run < 5; run++) {
            cl_event ev;
            CHECK(clEnqueueNDRangeKernel(queue, kernel, 2, NULL, global, NULL, 0, NULL, &ev));
            CHECK(clWaitForEvents(1, &ev));
            double ms = clu_event_ms(ev);
            if (ms < best) best = ms;
            CHECK(clReleaseEvent(ev));
        }
        CHECK(clEnqueueReadBuffer(queue, d_dst, CL_TRUE, 0, big_bytes, result, 0, NULL, NULL));
        quality[m] = psnr(original, result);
        printf("%-10s %7.2f ms %9.2f dB\n", methods[m], best, quality[m]);

        if (m == 2) {
            bicubic_cpu(small, check);
            for (size_t i = 0; i < big_bytes; i++) {
                int d = abs((int)check[i] - result[i]);
                if (d > worst) worst = d;
            }
        }
        char path[32];
        snprintf(path, sizeof path, "%s.ppm", methods[m]);
        write_ppm(path, result, DW, DH);
        CHECK(clReleaseKernel(kernel));
    }

    int ok = worst <= 1 && quality[2] > quality[1];
    printf("\nBicubic differs from the CPU version by at most %d of 255 -> %s\n", worst, ok ? "PASSED" : "FAILED");
    printf("Wrote small.ppm, nearest.ppm, bilinear.ppm, bicubic.ppm, original.ppm\n");

    clReleaseProgram(program);
    clReleaseMemObject(d_src);
    clReleaseMemObject(d_dst);
    clReleaseCommandQueue(queue);
    clReleaseContext(ctx);
    free(source); free(original); free(small); free(result); free(check);
    return ok ? EXIT_SUCCESS : EXIT_FAILURE;
}

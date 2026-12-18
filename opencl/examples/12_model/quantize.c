/* quantize.c - what happens to a network when its weights become integers?
 *
 * Runs the upscaler from make_model.py three times in plain C: with float
 * weights, with 8-bit weights and with 4-bit weights. The integer versions use
 * no floating point per pixel, which is how an NPU works.
 *
 * Needs the pictures from 11_upscale (run ./upscale there first).
 * Build: cc -std=c99 -O2 quantize.c -o quantize -lm
 */
#include <math.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>

enum { W = 960, H = 540, FILTERS = 4, TAPS = 25 };   /* one 5 x 5 filter per output pixel of a 2 x 2 block */

static void cubic_weights(float t, float w[4])
{
    w[0] = t * (-0.5f + t * (1.0f - 0.5f * t));
    w[1] = 1.0f + t * t * (-2.5f + 1.5f * t);
    w[2] = t * (0.5f + t * (2.0f - 1.5f * t));
    w[3] = t * t * (-0.5f + 0.5f * t);
}

static void make_weights(float weight[FILTERS][TAPS])
{
    float line[2][5] = { { 0 } };
    cubic_weights(0.75f, &line[0][0]);   /* left or top pixel of the block */
    cubic_weights(0.25f, &line[1][1]);   /* right or bottom pixel */
    for (int f = 0; f < FILTERS; f++)
        for (int i = 0; i < TAPS; i++)
            weight[f][i] = line[f / 2][i / 5] * line[f % 2][i % 5];
}

/* Quantize: pick one scale so the largest weight becomes the largest integer,
 * then store every weight as a whole number of scale steps. */
static float quantize(float weight[FILTERS][TAPS], int bits, int8_t q[FILTERS][TAPS])
{
    float largest = 0;
    for (int f = 0; f < FILTERS; f++)
        for (int i = 0; i < TAPS; i++) largest = fmaxf(largest, fabsf(weight[f][i]));
    int top = (1 << (bits - 1)) - 1;     /* 127 for 8 bits, 7 for 4 bits */
    float scale = largest / top;
    for (int f = 0; f < FILTERS; f++)
        for (int i = 0; i < TAPS; i++) q[f][i] = (int8_t)lrintf(weight[f][i] / scale);
    return scale;
}

static int clamp(int v, int low, int high) { return v < low ? low : v > high ? high : v; }

/* The input byte under tap i of a filter centred on (x, y). */
static int pixel(const uint8_t *in, int x, int y, int c, int i)
{
    int sx = clamp(x + i % 5 - 2, 0, W - 1), sy = clamp(y + i / 5 - 2, 0, H - 1);
    return in[(sy * W + sx) * 3 + c];
}

static uint8_t *output_pixel(uint8_t *out, int x, int y, int c, int f)
{
    return &out[((2 * y + f / 2) * 2 * W + 2 * x + f % 2) * 3 + c];
}

static void run_float(float weight[FILTERS][TAPS], const uint8_t *in, uint8_t *out)
{
    for (int y = 0; y < H; y++)
        for (int x = 0; x < W; x++)
            for (int c = 0; c < 3; c++)
                for (int f = 0; f < FILTERS; f++) {
                    float sum = 0;
                    for (int i = 0; i < TAPS; i++) sum += weight[f][i] * pixel(in, x, y, c, i);
                    *output_pixel(out, x, y, c, f) = (uint8_t)clamp((int)lrintf(sum), 0, 255);
                }
}

static void run_integer(int8_t q[FILTERS][TAPS], float scale, const uint8_t *in, uint8_t *out)
{
    const int32_t multiplier = (int32_t)lrintf(scale * (1 << 20));   /* the scale as a fixed-point number */
    for (int y = 0; y < H; y++)
        for (int x = 0; x < W; x++)
            for (int c = 0; c < 3; c++)
                for (int f = 0; f < FILTERS; f++) {
                    int32_t sum = 0;     /* 8-bit inputs, 32-bit total */
                    for (int i = 0; i < TAPS; i++) sum += q[f][i] * pixel(in, x, y, c, i);
                    int64_t scaled = (int64_t)sum * multiplier + (1 << 19);          /* + half, to round */
                    int value = scaled < 0 ? 0 : (int)(scaled >> 20);
                    *output_pixel(out, x, y, c, f) = (uint8_t)clamp(value, 0, 255);
                }
}

static uint8_t *read_ppm(const char *path, int w, int h)
{
    size_t bytes = (size_t)w * h * 3;
    uint8_t *data = malloc(bytes);
    FILE *f = fopen(path, "rb");
    int fw = 0, fh = 0, max = 0;
    if (!data || !f || fscanf(f, "P6 %d %d %d", &fw, &fh, &max) != 3 || fgetc(f) == EOF ||
        fw != w || fh != h || max != 255 || fread(data, 1, bytes, f) != bytes) {
        fprintf(stderr, "Can't read %s. Run ./upscale in 11_upscale first.\n", path);
        exit(EXIT_FAILURE);
    }
    fclose(f);
    return data;
}

static double psnr(const uint8_t *a, const uint8_t *b)
{
    double sum = 0;
    size_t n = (size_t)W * H * 4 * 3;
    for (size_t i = 0; i < n; i++) { double d = (double)a[i] - b[i]; sum += d * d; }
    return 10 * log10(255.0 * 255.0 / (sum / n));
}

int main(void)
{
    uint8_t *small = read_ppm("../11_upscale/small.ppm", W, H);
    uint8_t *original = read_ppm("../11_upscale/original.ppm", 2 * W, 2 * H);
    uint8_t *out = malloc((size_t)W * H * 4 * 3);
    if (!out) { fprintf(stderr, "out of memory\n"); return EXIT_FAILURE; }

    float weight[FILTERS][TAPS];
    int8_t q8[FILTERS][TAPS], q4[FILTERS][TAPS];
    make_weights(weight);
    float s8 = quantize(weight, 8, q8), s4 = quantize(weight, 4, q4);

    printf("Middle row of the first filter:\n  float   ");
    for (int i = 10; i < 15; i++) printf("%9.5f", weight[0][i]);
    printf("\n  8 bits  ");
    for (int i = 10; i < 15; i++) printf("%9d", q8[0][i]);
    printf("   x %.6f\n  4 bits  ", s8);
    for (int i = 10; i < 15; i++) printf("%9d", q4[0][i]);
    printf("   x %.6f\n\n", s4);

    printf("%-16s %12s %12s\n", "weights", "900 take", "quality");
    run_float(weight, small, out);
    double qf = psnr(original, out);
    printf("%-16s %6d bytes %9.2f dB\n", "32-bit float", 900 * 4, qf);
    run_integer(q8, s8, small, out);
    double qi8 = psnr(original, out);
    printf("%-16s %6d bytes %9.2f dB\n", "8-bit integer", 900, qi8);
    run_integer(q4, s4, small, out);
    double qi4 = psnr(original, out);
    printf("%-16s %6d bytes %9.2f dB\n", "4-bit integer", 900 / 2, qi4);

    int ok = qf - qi8 < 0.5 && qi4 < qi8;
    printf("\n8 bits cost %.2f dB, 4 bits cost %.2f dB -> %s\n", qf - qi8, qf - qi4, ok ? "PASSED" : "FAILED");
    free(small); free(original); free(out);
    return ok ? EXIT_SUCCESS : EXIT_FAILURE;
}

/*
 * image.cl - two image-processing kernels on a 2D grid, one work-item per pixel.
 * Pixels are stored as uchar4 (R, G, B, A): a built-in VECTOR TYPE holding
 * four unsigned chars that you access as .x .y .z .w (or .s0 .s1 .s2 .s3).
 */

/* RGBA -> one gray byte per pixel, using the standard luminance weights. */
__kernel void grayscale(__global const uchar4 *rgba,
                        __global uchar *gray,
                        const int width,
                        const int height)
{
    int x = get_global_id(0);
    int y = get_global_id(1);
    if (x >= width || y >= height) return;

    uchar4 p = rgba[y * width + x];
    float4 f = convert_float4(p);               /* vector conversion: 4 at once */
    float lum = 0.299f * f.x + 0.587f * f.y + 0.114f * f.z;
    /* _sat clamps to 0..255, _rte rounds to nearest (the default would truncate). */
    gray[y * width + x] = convert_uchar_sat_rte(lum);
}

/* Box blur: each output pixel is the average of the (2R+1) x (2R+1) square
 * of input pixels around it. Edges are handled by clamping coordinates. */
__kernel void box_blur(__global const uchar *in,
                       __global uchar *out,
                       const int width,
                       const int height,
                       const int radius)
{
    int x = get_global_id(0);
    int y = get_global_id(1);
    if (x >= width || y >= height) return;

    int sum = 0;
    for (int dy = -radius; dy <= radius; dy++) {
        int yy = clamp(y + dy, 0, height - 1);       /* built-in clamp() */
        for (int dx = -radius; dx <= radius; dx++) {
            int xx = clamp(x + dx, 0, width - 1);
            sum += in[yy * width + xx];
        }
    }
    int side = 2 * radius + 1;
    out[y * width + x] = (uchar)(sum / (side * side));
}

/* 3x3 convolution with the 9 weights in CONSTANT memory: a small, read-only
 * table that every work-item reads, which the hardware caches and broadcasts. */
__kernel void convolve3x3(__global const uchar *in,
                          __global uchar *out,
                          const int width,
                          const int height,
                          __constant float *weights)   /* 9 floats, row-major */
{
    int x = get_global_id(0);
    int y = get_global_id(1);
    if (x >= width || y >= height) return;

    float sum = 0.0f;
    for (int dy = -1; dy <= 1; dy++)
        for (int dx = -1; dx <= 1; dx++) {
            int xx = clamp(x + dx, 0, width - 1);
            int yy = clamp(y + dy, 0, height - 1);
            sum += weights[(dy + 1) * 3 + (dx + 1)] * (float)in[yy * width + xx];
        }
    out[y * width + x] = convert_uchar_sat_rte(sum);
}

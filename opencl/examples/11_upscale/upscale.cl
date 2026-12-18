/*
 * upscale.cl - three ways to enlarge an image, one work-item per OUTPUT pixel.
 * Pixels are uchar4 (R, G, B, A) in row-major buffers.
 */

/* Read one source pixel as floats. Coordinates past the edge use the edge. */
static float4 fetch(__global const uchar4 *src, int x, int y, int sw, int sh)
{
    x = clamp(x, 0, sw - 1);
    y = clamp(y, 0, sh - 1);
    return convert_float4(src[y * sw + x]);
}

/* Where does this output pixel's centre land in the source image? */
static float2 source_position(int sw, int sh)
{
    float2 out  = (float2)(get_global_id(0), get_global_id(1));
    float2 size = (float2)(get_global_size(0), get_global_size(1));
    return (out + 0.5f) * (float2)(sw, sh) / size - 0.5f;
}

/* Copy the closest source pixel. Fast and blocky. */
__kernel void nearest(__global const uchar4 *src, __global uchar4 *dst, int sw, int sh)
{
    float2 p = floor(source_position(sw, sh) + 0.5f);
    float4 c = fetch(src, (int)p.x, (int)p.y, sw, sh);
    dst[get_global_id(1) * get_global_size(0) + get_global_id(0)] = convert_uchar4_sat_rte(c);
}

/* Blend the 4 closest source pixels. Smooth and a little soft. */
__kernel void bilinear(__global const uchar4 *src, __global uchar4 *dst, int sw, int sh)
{
    float2 p = source_position(sw, sh);
    float2 base = floor(p), f = p - base;
    int x = (int)base.x, y = (int)base.y;

    float4 top    = mix(fetch(src, x, y,     sw, sh), fetch(src, x + 1, y,     sw, sh), f.x);
    float4 bottom = mix(fetch(src, x, y + 1, sw, sh), fetch(src, x + 1, y + 1, sw, sh), f.x);
    dst[get_global_id(1) * get_global_size(0) + get_global_id(0)] = convert_uchar4_sat_rte(mix(top, bottom, f.y));
}

/* Catmull-Rom weights for the 4 pixels around a position t (0..1) between
 * the middle two. They add up to 1; the outer two are negative, which keeps
 * edges crisp. */
static float4 cubic_weights(float t)
{
    return (float4)(t * (-0.5f + t * (1.0f - 0.5f * t)),
                    1.0f + t * t * (-2.5f + 1.5f * t),
                    t * (0.5f + t * (2.0f - 1.5f * t)),
                    t * t * (-0.5f + 0.5f * t));
}

/* Blend the 16 closest source pixels. Sharper, and 4x as many reads. */
__kernel void bicubic(__global const uchar4 *src, __global uchar4 *dst, int sw, int sh)
{
    float2 p = source_position(sw, sh);
    float2 base = floor(p), f = p - base;
    int x = (int)base.x, y = (int)base.y;
    float4 wx = cubic_weights(f.x), wy = cubic_weights(f.y);
    float wya[4];
    vstore4(wy, 0, wya);

    float4 sum = (float4)(0.0f);
    for (int j = 0; j < 4; j++) {
        float4 row = wx.x * fetch(src, x - 1, y + j - 1, sw, sh)
                   + wx.y * fetch(src, x,     y + j - 1, sw, sh)
                   + wx.z * fetch(src, x + 1, y + j - 1, sw, sh)
                   + wx.w * fetch(src, x + 2, y + j - 1, sw, sh);
        sum += wya[j] * row;
    }
    /* Negative weights can overshoot, so _sat (clamp to 0..255) matters here. */
    dst[get_global_id(1) * get_global_size(0) + get_global_id(0)] = convert_uchar4_sat_rte(sum);
}

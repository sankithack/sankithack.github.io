/*
 * perf.cl - kernels that differ ONLY in memory access pattern or branching,
 * so their run times show the effect of each performance rule.
 */

/* Coalesced: neighbouring work-items read neighbouring addresses. */
__kernel void copy_coalesced(__global const float *in, __global float *out)
{
    size_t i = get_global_id(0);
    out[i] = in[i];
}

/* Strided: neighbouring work-items read addresses `stride` floats apart, so
 * each memory transaction delivers only one useful value. Same total work. */
__kernel void copy_strided(__global const float *in, __global float *out,
                           const unsigned int stride)
{
    size_t i = get_global_id(0);
    size_t n = get_global_size(0);
    size_t rows = n / stride;
    size_t j = (i % rows) * stride + (i / rows);   /* a permutation of 0..n-1 */
    out[i] = in[j];
}

/* Some arithmetic so the branches below cost something. */
float work(float x, int iterations)
{
    for (int k = 0; k < iterations; k++)
        x = x * 0.999f + 0.001f;
    return x;
}

/* Divergent: odd and even work-items (which sit side by side in the same
 * SIMD group) take different paths, so the hardware runs both paths. */
__kernel void branch_divergent(__global float *data)
{
    size_t i = get_global_id(0);
    if (i % 2 == 0)
        data[i] = work(data[i], 64);
    else
        data[i] = -work(data[i], 64);
}

/* Uniform: the condition is the same for all 64 neighbours, so every SIMD
 * group takes only one path. Same amount of work as above. */
__kernel void branch_uniform(__global float *data)
{
    size_t i = get_global_id(0);
    if ((i / 64) % 2 == 0)
        data[i] = work(data[i], 64);
    else
        data[i] = -work(data[i], 64);
}

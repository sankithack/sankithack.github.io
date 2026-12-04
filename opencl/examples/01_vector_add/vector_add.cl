/*
 * vector_add.cl - the kernel: the function that runs on the device.
 * The host launches one work-item per element; each work-item adds
 * exactly one pair of numbers.
 */
__kernel void vector_add(__global const float *a,
                         __global const float *b,
                         __global float *c,
                         const unsigned int n)
{
    /* Which element am I responsible for? 0, 1, 2, ... n-1 */
    size_t i = get_global_id(0);

    /* Guard: the global size may have been rounded up past n. */
    if (i < n) {
        c[i] = a[i] + b[i];
    }
}

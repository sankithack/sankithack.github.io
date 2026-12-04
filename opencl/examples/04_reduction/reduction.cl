/*
 * reduction.cl - tree-shaped parallel sum inside one work-group.
 *
 * Each work-group sums get_local_size(0) input values and writes ONE partial
 * sum. The host launches the kernel again on the partial sums until one
 * value is left. The local size must be a power of two.
 */
__kernel void reduce_sum(__global const int *input,
                         __global int *partial_sums,
                         __local int *scratch,        /* size set by the host */
                         const unsigned int n)
{
    size_t gid = get_global_id(0);
    size_t lid = get_local_id(0);
    size_t group_size = get_local_size(0);

    /* 1. Every work-item copies one value into local memory (0 past the end). */
    scratch[lid] = (gid < n) ? input[gid] : 0;
    barrier(CLK_LOCAL_MEM_FENCE);

    /* 2. Halve the number of active work-items each step:
     *    stride 4: item 0 += item 4, 1 += 5, 2 += 6, 3 += 7
     *    stride 2: item 0 += item 2, 1 += 3
     *    stride 1: item 0 += item 1                         */
    for (size_t stride = group_size / 2; stride > 0; stride /= 2) {
        if (lid < stride)
            scratch[lid] += scratch[lid + stride];
        barrier(CLK_LOCAL_MEM_FENCE);  /* every item must reach this, even idle ones */
    }

    /* 3. Work-item 0 holds the group's total. */
    if (lid == 0)
        partial_sums[get_group_id(0)] = scratch[0];
}

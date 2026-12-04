/*
 * modern.cl - kernels that use OpenCL C 3.0 / 3.1 features when the device
 * has them, and fall back to plain OpenCL C 1.2 code when it doesn't.
 *
 * The host builds this file with the newest -cl-std the device supports
 * (CL3.1, CL3.0 or CL1.2), so the same source runs everywhere. Every
 * optional feature is tested with a preprocessor macro:
 *   __OPENCL_C_VERSION__        e.g. 120, 300 or 310 (the -cl-std in use)
 *   __opencl_c_<feature>        an OpenCL C 3.0 optional feature is present
 *   cl_khr_<extension>          the device supports that extension
 */

/* Sub-group functions: OpenCL C 3.0 with the __opencl_c_subgroups feature,
 * or any version with the cl_khr_subgroups extension. OpenCL 3.1 devices
 * must support sub-groups. */
#if defined(__opencl_c_subgroups) || defined(cl_khr_subgroups)
#define HAVE_SUBGROUPS 1
#endif

/* sub_group_shuffle: core in OpenCL C 3.1, or the cl_khr_subgroup_shuffle extension. */
#if defined(HAVE_SUBGROUPS) && \
    ((__OPENCL_C_VERSION__ >= 310) || defined(cl_khr_subgroup_shuffle))
#define HAVE_SHUFFLE 1
#endif

/* 8-bit integer dot products: core in OpenCL C 3.1 (from cl_khr_integer_dot_product). */
#if defined(__opencl_c_integer_dot_product_input_4x8bit)
#define HAVE_DOT4x8 1
#endif

/* Report which code paths were compiled, so the host can print it. */
__kernel void features(__global int *flags)
{
    flags[0] = __OPENCL_C_VERSION__;
#ifdef HAVE_SUBGROUPS
    flags[1] = 1;
#else
    flags[1] = 0;
#endif
#ifdef HAVE_SHUFFLE
    flags[2] = 1;
#else
    flags[2] = 0;
#endif
#ifdef HAVE_DOT4x8
    flags[3] = 1;
#else
    flags[3] = 0;
#endif
}

/* Sum one value per work-item into one value per work-group.
 * With sub-groups: each sub-group adds its values in hardware with a single
 * call, then one work-item per sub-group combines the results in local memory.
 * Without: the classic local-memory tree from 04_reduction. */
__kernel void group_sum(__global const int *in,
                        __global int *out,
                        __local int *scratch,
                        const unsigned int n)
{
    size_t gid = get_global_id(0);
    size_t lid = get_local_id(0);
    int x = (gid < n) ? in[gid] : 0;

#ifdef HAVE_SUBGROUPS
    int s = sub_group_reduce_add(x);               /* whole sub-group in one call */
    if (get_sub_group_local_id() == 0)
        scratch[get_sub_group_id()] = s;           /* one partial per sub-group  */
    barrier(CLK_LOCAL_MEM_FENCE);
    if (lid == 0) {
        int total = 0;
        for (uint i = 0; i < get_num_sub_groups(); i++)
            total += scratch[i];
        out[get_group_id(0)] = total;
    }
#else
    scratch[lid] = x;
    barrier(CLK_LOCAL_MEM_FENCE);
    for (size_t stride = get_local_size(0) / 2; stride > 0; stride /= 2) {
        if (lid < stride)
            scratch[lid] += scratch[lid + stride];
        barrier(CLK_LOCAL_MEM_FENCE);
    }
    if (lid == 0)
        out[get_group_id(0)] = scratch[0];
#endif
}

/* Each work-item reads the value held by its right-hand neighbour in the
 * sub-group, without going through local memory. Without shuffle support
 * we do the same exchange inside the work-group, through local memory and
 * a barrier. lane[] and width[] record where each work-item sat, so the host
 * can check the answer. */
__kernel void neighbour(__global const int *in,
                        __global int *out,
                        __global int *lane,
                        __global int *width,
                        __local int *scratch)
{
    size_t gid = get_global_id(0);
#ifdef HAVE_SHUFFLE
    uint size = get_sub_group_size();
    uint me = get_sub_group_local_id();
    out[gid] = sub_group_shuffle(in[gid], (me + 1) % size);
    /* OpenCL C 3.1 also has sub_group_rotate(in[gid], 1), which does the
     * same; it needs __OPENCL_C_VERSION__ >= 310 or cl_khr_subgroup_rotate. */
#else
    uint size = (uint)get_local_size(0);
    uint me = (uint)get_local_id(0);
    scratch[me] = in[gid];
    barrier(CLK_LOCAL_MEM_FENCE);
    out[gid] = scratch[(me + 1) % size];
#endif
    lane[gid] = (int)me;
    width[gid] = (int)size;
}

/* Dot product of two 4-element signed byte vectors, as used by quantized
 * (int8) neural-network layers. OpenCL C 3.1 has a built-in for it. */
__kernel void dot_int8(__global const char4 *a,
                       __global const char4 *b,
                       __global int *out)
{
    size_t i = get_global_id(0);
#ifdef HAVE_DOT4x8
    out[i] = dot(a[i], b[i]);
#else
    int4 x = convert_int4(a[i]);
    int4 y = convert_int4(b[i]);
    out[i] = x.s0 * y.s0 + x.s1 * y.s1 + x.s2 * y.s2 + x.s3 * y.s3;
#endif
}

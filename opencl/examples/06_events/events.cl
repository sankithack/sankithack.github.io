/* events.cl - three tiny kernels used to demonstrate events and dependencies. */

__kernel void scale(__global float *x, const float factor, const unsigned int n)
{
    size_t i = get_global_id(0);
    if (i < n)
        x[i] *= factor;
}

__kernel void add(__global const float *a,
                  __global const float *b,
                  __global float *c,
                  const unsigned int n)
{
    size_t i = get_global_id(0);
    if (i < n)
        c[i] = a[i] + b[i];
}

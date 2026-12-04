/*
 * errors.cl - a kernel file with a deliberate bug you can switch on.
 * Built with -DBREAK_IT the compiler sees an undeclared variable and a
 * missing semicolon, so clBuildProgram fails and we print the build log.
 */
__kernel void double_it(__global float *data, const unsigned int n)
{
    size_t i = get_global_id(0);
#ifdef BREAK_IT
    data[i] = data[i] * factor      /* 'factor' is undeclared, ';' is missing */
#else
    if (i < n)
        data[i] = data[i] * 2.0f;
#endif
}

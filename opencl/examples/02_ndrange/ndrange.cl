/*
 * ndrange.cl - every work-item records "who it is" so the host can print it.
 * Each work-item writes 6 ints into `out`, at a slot chosen from its global ID.
 */
__kernel void whoami(__global int *out)
{
    size_t gx = get_global_id(0);      /* my column in the whole grid      */
    size_t gy = get_global_id(1);      /* my row in the whole grid         */
    size_t width = get_global_size(0); /* how many columns the grid has    */

    size_t slot = (gy * width + gx) * 6;   /* flatten 2D -> 1D, 6 ints each */
    out[slot + 0] = (int)gx;
    out[slot + 1] = (int)gy;
    out[slot + 2] = (int)get_local_id(0);  /* position inside my work-group */
    out[slot + 3] = (int)get_local_id(1);
    out[slot + 4] = (int)get_group_id(0);  /* which work-group I belong to  */
    out[slot + 5] = (int)get_group_id(1);
}

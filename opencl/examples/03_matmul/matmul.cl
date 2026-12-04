/*
 * matmul.cl - C = A x B for square N x N matrices stored row-major.
 * TILE is passed in at build time:  clBuildProgram(..., "-DTILE=16", ...)
 */
#ifndef TILE
#define TILE 16
#endif

/* Version 1 (naive): one work-item computes one element of C and reads a
 * whole row of A and a whole column of B straight from global memory. */
__kernel void matmul_naive(__global const float *A,
                           __global const float *B,
                           __global float *C,
                           const int N)
{
    int col = get_global_id(0);
    int row = get_global_id(1);
    if (row >= N || col >= N) return;      /* padding work-items do nothing */

    float sum = 0.0f;
    for (int k = 0; k < N; k++)
        sum += A[row * N + k] * B[k * N + col];
    C[row * N + col] = sum;
}

/* Version 2 (tiled): a work-group of TILE x TILE work-items cooperatively
 * copies one TILE x TILE block of A and of B into fast local memory, waits
 * at a barrier, then every work-item uses those shared values TILE times. */
__kernel void matmul_tiled(__global const float *A,
                           __global const float *B,
                           __global float *C,
                           const int N)
{
    __local float tileA[TILE][TILE];
    __local float tileB[TILE][TILE];

    int col = get_global_id(0);
    int row = get_global_id(1);
    int lx = get_local_id(0);
    int ly = get_local_id(1);

    float sum = 0.0f;
    int num_tiles = (N + TILE - 1) / TILE;

    for (int t = 0; t < num_tiles; t++) {
        /* Each work-item loads ONE element of each tile (0 if outside). */
        int a_col = t * TILE + lx;
        int b_row = t * TILE + ly;
        tileA[ly][lx] = (row < N && a_col < N) ? A[row * N + a_col] : 0.0f;
        tileB[ly][lx] = (b_row < N && col < N) ? B[b_row * N + col] : 0.0f;

        /* Wait until the whole tile is in local memory. */
        barrier(CLK_LOCAL_MEM_FENCE);

        for (int k = 0; k < TILE; k++)
            sum += tileA[ly][k] * tileB[k][lx];

        /* Wait until everyone has finished with this tile before it is overwritten. */
        barrier(CLK_LOCAL_MEM_FENCE);
    }

    if (row < N && col < N)
        C[row * N + col] = sum;
}

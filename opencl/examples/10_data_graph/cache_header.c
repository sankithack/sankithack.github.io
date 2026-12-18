/* cache_header.c - read and check the 28-byte header of a data graph model.
 *
 * VK_QCOM_data_graph_model takes a model as a Vulkan pipeline cache blob that
 * starts with VkPipelineCacheHeaderVersionDataGraphQCOM. This program checks
 * that header the way an application should before it calls the driver.
 * It needs no Vulkan headers, driver or GPU.
 *
 *   ./cache_header                     check four headers made in memory
 *   ./cache_header PipelineCache.bin   check a real file
 */
#include <stdint.h>
#include <stdio.h>
#include <string.h>

/* Values from vulkan_core.h, repeated so this file builds anywhere. */
#define HEADER_SIZE              28u
#define HEADER_VERSION_ONE       1u            /* an ordinary pipeline cache */
#define HEADER_VERSION_QCOM      1000629000u   /* ..._DATA_GRAPH_QCOM */
#define CACHE_TYPE_GENERIC       0u            /* ..._GENERIC_BINARY_QCOM */

/* Every field is little-endian whatever the host is, so read byte by byte
 * instead of casting the buffer to a struct. */
static uint32_t get_u32(const uint8_t *p)
{
    return (uint32_t)p[0] | (uint32_t)p[1] << 8 | (uint32_t)p[2] << 16 | (uint32_t)p[3] << 24;
}

static void put_u32(uint8_t *p, uint32_t v)
{
    for (int i = 0; i < 4; i++) p[i] = (uint8_t)(v >> (8 * i));
}

/* Returns NULL if the header is usable, otherwise the reason it is not. */
static const char *check_header(const uint8_t *blob, size_t size)
{
    if (size < HEADER_SIZE)                        return "too small to hold a header";
    if (get_u32(blob + 4) == HEADER_VERSION_ONE)   return "an ordinary pipeline cache, not a model";
    if (get_u32(blob + 4) != HEADER_VERSION_QCOM)  return "unknown headerVersion";
    if (get_u32(blob + 0) != HEADER_SIZE)          return "headerSize is not 28";
    if (get_u32(blob + 8) != CACHE_TYPE_GENERIC)   return "unknown cacheType";
    return NULL;
}

static void report(const char *what, const uint8_t *blob, size_t size)
{
    const char *problem = check_header(blob, size);

    printf("%s (%zu bytes)\n", what, size);
    if (size >= HEADER_SIZE) {
        printf("  headerSize       %u\n", (unsigned)get_u32(blob + 0));
        printf("  headerVersion    %u\n", (unsigned)get_u32(blob + 4));
    }
    if (size >= HEADER_SIZE && get_u32(blob + 4) == HEADER_VERSION_QCOM) {
        printf("  cacheType        %u\n", (unsigned)get_u32(blob + 8));
        printf("  cacheVersion     %u\n", (unsigned)get_u32(blob + 12));
        printf("  toolchainVersion \"%.12s\"\n", (const char *)blob + 16);
    }
    printf("  -> %s\n\n", problem ? problem : "header OK, try to create the pipeline");
}

/* Build a header like the offline tools would. The versions are made up. */
static void make_header(uint8_t *blob, uint32_t header_version)
{
    memset(blob, 0, HEADER_SIZE);
    put_u32(blob + 0, HEADER_SIZE);
    put_u32(blob + 4, header_version);
    put_u32(blob + 8, CACHE_TYPE_GENERIC);
    put_u32(blob + 12, 1);
    memcpy(blob + 16, "2.0.0", 6);   /* 12 bytes: a NUL-terminated string */
}

int main(int argc, char **argv)
{
    uint8_t blob[HEADER_SIZE];

    if (argc > 1) {
        FILE *f = fopen(argv[1], "rb");
        if (!f) { perror(argv[1]); return 1; }
        size_t n = fread(blob, 1, sizeof blob, f);
        fclose(f);
        report(argv[1], blob, n);
        return check_header(blob, n) ? 1 : 0;
    }

    make_header(blob, HEADER_VERSION_QCOM);
    report("1. a data graph model", blob, sizeof blob);

    make_header(blob, HEADER_VERSION_ONE);   /* that kind has a 32-byte header */
    put_u32(blob + 0, 32);
    report("2. a cache saved by vkGetPipelineCacheData", blob, sizeof blob);

    make_header(blob, HEADER_VERSION_QCOM);
    put_u32(blob + 8, 7);
    report("3. a cache type from the future", blob, sizeof blob);

    make_header(blob, HEADER_VERSION_QCOM);
    report("4. a truncated download", blob, 20);
    return 0;
}

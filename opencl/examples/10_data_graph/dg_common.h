/* dg_common.h - shared by dg_probe.c and dg_run.c.
 * Needs Vulkan headers 1.4.332 or newer. */
#ifndef DG_COMMON_H
#define DG_COMMON_H

#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <vulkan/vulkan.h>

#ifndef VK_QCOM_data_graph_model
#error "These Vulkan headers are too old. Get 1.4.332 or newer: github.com/KhronosGroup/Vulkan-Headers"
#endif

#define VK_CHECK(call) do {                                              \
    VkResult r_ = (call);                                                \
    if (r_ != VK_SUCCESS) {                                              \
        fprintf(stderr, "%s:%d: %s = %d\n", __FILE__, __LINE__, #call, (int)r_); \
        exit(1);                                                         \
    } } while (0)

#define MAX_FAMILIES 16
#define MAX_PAIRS    64

/* The loader does not export extension functions, so fetch pointers to them. */
#define INSTANCE_FN(inst, name) PFN_##name name = (PFN_##name)vkGetInstanceProcAddr(inst, #name)
#define DEVICE_FN(dev, name)    PFN_##name name = (PFN_##name)vkGetDeviceProcAddr(dev, #name)

static VkInstance create_instance(void)
{
    VkApplicationInfo app = { .sType = VK_STRUCTURE_TYPE_APPLICATION_INFO, .apiVersion = VK_API_VERSION_1_3 };
    VkInstanceCreateInfo info = { .sType = VK_STRUCTURE_TYPE_INSTANCE_CREATE_INFO, .pApplicationInfo = &app };
    VkInstance instance;
    VK_CHECK(vkCreateInstance(&info, NULL, &instance));
    return instance;
}

static int has_extension(VkPhysicalDevice gpu, const char *name)
{
    uint32_t n = 0;
    int found = 0;
    VK_CHECK(vkEnumerateDeviceExtensionProperties(gpu, NULL, &n, NULL));
    VkExtensionProperties *list = calloc(n ? n : 1, sizeof *list);
    if (!list) { fprintf(stderr, "out of memory\n"); exit(1); }
    VK_CHECK(vkEnumerateDeviceExtensionProperties(gpu, NULL, &n, list));
    for (uint32_t i = 0; i < n; i++)
        if (strcmp(list[i].extensionName, name) == 0) found = 1;
    free(list);
    return found;
}

#endif

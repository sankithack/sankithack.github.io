/* dg_probe.c - which data graph engines does this machine have?
 *
 * Lists every Vulkan device, whether it supports VK_QCOM_data_graph_model,
 * and the (engine, operation) pairs of each data graph queue family.
 * Runs on any machine with a Vulkan loader.
 */
#include "dg_common.h"

static const char *engine_name(VkPhysicalDeviceDataGraphProcessingEngineTypeARM t)
{
    switch (t) {
    case VK_PHYSICAL_DEVICE_DATA_GRAPH_PROCESSING_ENGINE_TYPE_DEFAULT_ARM:  return "default";
    case VK_PHYSICAL_DEVICE_DATA_GRAPH_PROCESSING_ENGINE_TYPE_NEURAL_QCOM:  return "neural (NPU)";
    case VK_PHYSICAL_DEVICE_DATA_GRAPH_PROCESSING_ENGINE_TYPE_COMPUTE_QCOM: return "compute (GPU)";
    default: return "other";
    }
}

static const char *operation_kind(VkPhysicalDeviceDataGraphOperationTypeARM t)
{
    switch (t) {
    case VK_PHYSICAL_DEVICE_DATA_GRAPH_OPERATION_TYPE_SPIRV_EXTENDED_INSTRUCTION_SET_ARM: return "SPIR-V instruction set";
    case VK_PHYSICAL_DEVICE_DATA_GRAPH_OPERATION_TYPE_NEURAL_MODEL_QCOM:  return "your model";
    case VK_PHYSICAL_DEVICE_DATA_GRAPH_OPERATION_TYPE_BUILTIN_MODEL_QCOM: return "built-in model";
    default: return "other";
    }
}

static void list_engines(VkInstance instance, VkPhysicalDevice gpu)
{
    INSTANCE_FN(instance, vkGetPhysicalDeviceQueueFamilyDataGraphPropertiesARM);
    INSTANCE_FN(instance, vkGetPhysicalDeviceQueueFamilyDataGraphProcessingEnginePropertiesARM);
    VkQueueFamilyProperties families[MAX_FAMILIES];
    uint32_t family_count = MAX_FAMILIES;

    vkGetPhysicalDeviceQueueFamilyProperties(gpu, &family_count, families);
    for (uint32_t f = 0; f < family_count; f++) {
        if (!(families[f].queueFlags & VK_QUEUE_DATA_GRAPH_BIT_ARM)) continue;

        /* One entry per (engine, operation) pair, so engines can repeat. */
        VkQueueFamilyDataGraphPropertiesARM pairs[MAX_PAIRS];
        uint32_t n = MAX_PAIRS;
        for (uint32_t i = 0; i < MAX_PAIRS; i++)
            pairs[i] = (VkQueueFamilyDataGraphPropertiesARM){ .sType = VK_STRUCTURE_TYPE_QUEUE_FAMILY_DATA_GRAPH_PROPERTIES_ARM };
        VkResult r = vkGetPhysicalDeviceQueueFamilyDataGraphPropertiesARM(gpu, f, &n, pairs);
        if (r != VK_SUCCESS && r != VK_INCOMPLETE) continue;

        for (uint32_t i = 0; i < n; i++) {
            printf("    queue family %u: engine %s%s, runs %s \"%s\" version %u\n", f,
                   engine_name(pairs[i].engine.type), pairs[i].engine.isForeign ? " [foreign]" : "",
                   operation_kind(pairs[i].operation.operationType),
                   pairs[i].operation.name, pairs[i].operation.version);

            /* A foreign engine only accepts external memory and semaphores. */
            VkPhysicalDeviceQueueFamilyDataGraphProcessingEngineInfoARM info = {
                .sType = VK_STRUCTURE_TYPE_PHYSICAL_DEVICE_QUEUE_FAMILY_DATA_GRAPH_PROCESSING_ENGINE_INFO_ARM,
                .queueFamilyIndex = f, .engineType = pairs[i].engine.type };
            VkQueueFamilyDataGraphProcessingEnginePropertiesARM ext = {
                .sType = VK_STRUCTURE_TYPE_QUEUE_FAMILY_DATA_GRAPH_PROCESSING_ENGINE_PROPERTIES_ARM };
            vkGetPhysicalDeviceQueueFamilyDataGraphProcessingEnginePropertiesARM(gpu, &info, &ext);
            printf("      memory handle types 0x%x, semaphore handle types 0x%x\n",
                   (unsigned)ext.foreignMemoryHandleTypes, (unsigned)ext.foreignSemaphoreHandleTypes);
        }
    }
}

int main(void)
{
    VkInstance instance = create_instance();
    VkPhysicalDevice gpus[8];
    uint32_t gpu_count = 8;
    VkResult r = vkEnumeratePhysicalDevices(instance, &gpu_count, gpus);

    if (r != VK_SUCCESS && r != VK_INCOMPLETE) gpu_count = 0;
    printf("%u Vulkan device(s)\n", gpu_count);

    for (uint32_t i = 0; i < gpu_count; i++) {
        VkPhysicalDeviceProperties p;
        vkGetPhysicalDeviceProperties(gpus[i], &p);
        printf("\n%s (Vulkan %u.%u.%u)\n", p.deviceName, VK_API_VERSION_MAJOR(p.apiVersion),
               VK_API_VERSION_MINOR(p.apiVersion), VK_API_VERSION_PATCH(p.apiVersion));

        int base = has_extension(gpus[i], VK_ARM_DATA_GRAPH_EXTENSION_NAME);
        int qcom = has_extension(gpus[i], VK_QCOM_DATA_GRAPH_MODEL_EXTENSION_NAME);
        printf("  VK_ARM_tensors           %s\n", has_extension(gpus[i], VK_ARM_TENSORS_EXTENSION_NAME) ? "yes" : "no");
        printf("  VK_ARM_data_graph        %s\n", base ? "yes" : "no");
        printf("  VK_QCOM_data_graph_model %s\n", qcom ? "yes" : "no");

        if (qcom) {   /* the extension can be listed while its feature is off */
            VkPhysicalDeviceDataGraphModelFeaturesQCOM model = { .sType = VK_STRUCTURE_TYPE_PHYSICAL_DEVICE_DATA_GRAPH_MODEL_FEATURES_QCOM };
            VkPhysicalDeviceFeatures2 features = { .sType = VK_STRUCTURE_TYPE_PHYSICAL_DEVICE_FEATURES_2, .pNext = &model };
            vkGetPhysicalDeviceFeatures2(gpus[i], &features);
            printf("  dataGraphModel feature   %s\n", model.dataGraphModel ? "yes" : "no");
        }
        if (base) list_engines(instance, gpus[i]);
        else      printf("  -> no data graph queues here: use a compute shader or OpenCL instead\n");
    }
    vkDestroyInstance(instance, NULL);
    return 0;
}

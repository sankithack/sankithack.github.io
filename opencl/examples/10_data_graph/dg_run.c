/* dg_run.c - run one ML model on the NPU with VK_QCOM_data_graph_model.
 *
 *   ./dg_run PipelineCache.bin PipelineIdentifier.bin
 *
 * Both files come from Qualcomm's offline tools. The tensor shapes, format and
 * binding numbers below belong to the model: change them to match yours.
 *
 * This shows the API sequence for one dispatch. It leaves the input tensor
 * unfilled; a real program copies a frame into it first (vkCmdCopyTensorARM on
 * a graphics or compute queue) and hands it over with an external semaphore.
 */
#include "dg_common.h"

/* ---- facts about the model, from whoever built it ---- */
#define INPUT_BINDING  0
#define OUTPUT_BINDING 1
static const int64_t IN_DIMS[4]  = { 1,  540,  960, 3 };   /* batch, height, width, channels */
static const int64_t OUT_DIMS[4] = { 1, 1080, 1920, 3 };
#define TENSOR_FORMAT  VK_FORMAT_R8_UNORM

static void *load_file(const char *path, size_t *size)
{
    FILE *f = fopen(path, "rb");
    if (!f) { perror(path); exit(1); }
    fseek(f, 0, SEEK_END);
    long n = ftell(f);
    rewind(f);
    void *data = n > 0 ? malloc((size_t)n) : NULL;
    if (!data || fread(data, 1, (size_t)n, f) != (size_t)n) { fprintf(stderr, "cannot read %s\n", path); exit(1); }
    fclose(f);
    *size = (size_t)n;
    return data;
}

static uint32_t memory_type(VkPhysicalDevice gpu, uint32_t allowed)
{
    VkPhysicalDeviceMemoryProperties mp;
    vkGetPhysicalDeviceMemoryProperties(gpu, &mp);
    for (uint32_t i = 0; i < mp.memoryTypeCount; i++)
        if ((allowed >> i & 1) && (mp.memoryTypes[i].propertyFlags & VK_MEMORY_PROPERTY_DEVICE_LOCAL_BIT)) return i;
    for (uint32_t i = 0; i < mp.memoryTypeCount; i++)
        if (allowed >> i & 1) return i;
    fprintf(stderr, "no usable memory type\n");
    exit(1);
}

/* Find the queue family whose NPU accepts our own models. */
static int find_npu(VkInstance instance, VkPhysicalDevice gpu, uint32_t *family,
                    VkPhysicalDeviceDataGraphProcessingEngineARM *engine)
{
    INSTANCE_FN(instance, vkGetPhysicalDeviceQueueFamilyDataGraphPropertiesARM);
    VkQueueFamilyProperties families[MAX_FAMILIES];
    uint32_t family_count = MAX_FAMILIES;

    vkGetPhysicalDeviceQueueFamilyProperties(gpu, &family_count, families);
    for (uint32_t f = 0; f < family_count; f++) {
        if (!(families[f].queueFlags & VK_QUEUE_DATA_GRAPH_BIT_ARM)) continue;
        VkQueueFamilyDataGraphPropertiesARM pairs[MAX_PAIRS];
        uint32_t n = MAX_PAIRS;
        for (uint32_t i = 0; i < MAX_PAIRS; i++)
            pairs[i] = (VkQueueFamilyDataGraphPropertiesARM){ .sType = VK_STRUCTURE_TYPE_QUEUE_FAMILY_DATA_GRAPH_PROPERTIES_ARM };
        VkResult r = vkGetPhysicalDeviceQueueFamilyDataGraphPropertiesARM(gpu, f, &n, pairs);
        if (r != VK_SUCCESS && r != VK_INCOMPLETE) continue;
        for (uint32_t i = 0; i < n; i++) {
            if (pairs[i].engine.type == VK_PHYSICAL_DEVICE_DATA_GRAPH_PROCESSING_ENGINE_TYPE_NEURAL_QCOM &&
                pairs[i].engine.isForeign &&
                pairs[i].operation.operationType == VK_PHYSICAL_DEVICE_DATA_GRAPH_OPERATION_TYPE_NEURAL_MODEL_QCOM &&
                strcmp(pairs[i].operation.name, "Generic QNN") == 0) {
                *family = f;
                *engine = pairs[i].engine;
                return 1;
            }
        }
    }
    return 0;
}

int main(int argc, char **argv)
{
    if (argc != 3) { fprintf(stderr, "usage: %s PipelineCache.bin PipelineIdentifier.bin\n", argv[0]); return 1; }

    /* ---- 1. find a device with an NPU that runs QNN models ---- */
    VkInstance instance = create_instance();
    VkPhysicalDevice gpus[8], gpu = VK_NULL_HANDLE;
    uint32_t gpu_count = 8, family = 0;
    VkPhysicalDeviceDataGraphProcessingEngineARM engine = { 0 };
    VkResult er = vkEnumeratePhysicalDevices(instance, &gpu_count, gpus);
    if (er != VK_SUCCESS && er != VK_INCOMPLETE) gpu_count = 0;
    for (uint32_t i = 0; i < gpu_count && !gpu; i++)
        if (has_extension(gpus[i], VK_QCOM_DATA_GRAPH_MODEL_EXTENSION_NAME) && find_npu(instance, gpus[i], &family, &engine))
            gpu = gpus[i];
    if (!gpu) { printf("No device with a QNN-capable NPU queue. Use a fallback path.\n"); return 2; }

    /* Which kinds of shared memory does the NPU accept? */
    INSTANCE_FN(instance, vkGetPhysicalDeviceQueueFamilyDataGraphProcessingEnginePropertiesARM);
    VkPhysicalDeviceQueueFamilyDataGraphProcessingEngineInfoARM engine_query = {
        .sType = VK_STRUCTURE_TYPE_PHYSICAL_DEVICE_QUEUE_FAMILY_DATA_GRAPH_PROCESSING_ENGINE_INFO_ARM,
        .queueFamilyIndex = family, .engineType = engine.type };
    VkQueueFamilyDataGraphProcessingEnginePropertiesARM engine_props = {
        .sType = VK_STRUCTURE_TYPE_QUEUE_FAMILY_DATA_GRAPH_PROCESSING_ENGINE_PROPERTIES_ARM };
    vkGetPhysicalDeviceQueueFamilyDataGraphProcessingEnginePropertiesARM(gpu, &engine_query, &engine_props);

    const char *extensions[8];
    uint32_t extension_count = 0;
    VkExternalMemoryHandleTypeFlags handle = 0;
    if (engine_props.foreignMemoryHandleTypes & VK_EXTERNAL_MEMORY_HANDLE_TYPE_ANDROID_HARDWARE_BUFFER_BIT_ANDROID) {
        handle = VK_EXTERNAL_MEMORY_HANDLE_TYPE_ANDROID_HARDWARE_BUFFER_BIT_ANDROID;
        extensions[extension_count++] = "VK_ANDROID_external_memory_android_hardware_buffer";
        extensions[extension_count++] = "VK_EXT_queue_family_foreign";   /* it depends on this one */
    } else if (engine_props.foreignMemoryHandleTypes & VK_EXTERNAL_MEMORY_HANDLE_TYPE_OPAQUE_FD_BIT) {
        handle = VK_EXTERNAL_MEMORY_HANDLE_TYPE_OPAQUE_FD_BIT;
        extensions[extension_count++] = "VK_KHR_external_memory_fd";
    } else {
        fprintf(stderr, "add code for memory handle types 0x%x\n", (unsigned)engine_props.foreignMemoryHandleTypes);
        return 1;
    }

    /* ---- 2. create the device with every feature the path needs ---- */
    extensions[extension_count++] = VK_KHR_DEFERRED_HOST_OPERATIONS_EXTENSION_NAME;
    extensions[extension_count++] = VK_KHR_MAINTENANCE_5_EXTENSION_NAME;
    extensions[extension_count++] = VK_ARM_TENSORS_EXTENSION_NAME;
    extensions[extension_count++] = VK_ARM_DATA_GRAPH_EXTENSION_NAME;
    extensions[extension_count++] = VK_QCOM_DATA_GRAPH_MODEL_EXTENSION_NAME;

    VkPhysicalDeviceVulkan13Features f13 = { .sType = VK_STRUCTURE_TYPE_PHYSICAL_DEVICE_VULKAN_1_3_FEATURES };
    VkPhysicalDeviceTensorFeaturesARM f_tensor = { .sType = VK_STRUCTURE_TYPE_PHYSICAL_DEVICE_TENSOR_FEATURES_ARM, .pNext = &f13 };
    VkPhysicalDeviceDataGraphFeaturesARM f_graph = { .sType = VK_STRUCTURE_TYPE_PHYSICAL_DEVICE_DATA_GRAPH_FEATURES_ARM, .pNext = &f_tensor };
    VkPhysicalDeviceDataGraphModelFeaturesQCOM f_model = { .sType = VK_STRUCTURE_TYPE_PHYSICAL_DEVICE_DATA_GRAPH_MODEL_FEATURES_QCOM, .pNext = &f_graph };
    VkPhysicalDeviceFeatures2 features = { .sType = VK_STRUCTURE_TYPE_PHYSICAL_DEVICE_FEATURES_2, .pNext = &f_model };
    vkGetPhysicalDeviceFeatures2(gpu, &features);
    if (!f_model.dataGraphModel || !f_graph.dataGraph || !f_tensor.tensors || !f13.pipelineCreationCacheControl) {
        printf("A required feature is off. Use a fallback path.\n");
        return 2;
    }
    /* Switch on only what we use, not everything the query returned. */
    f13 = (VkPhysicalDeviceVulkan13Features){ .sType = f13.sType, .pipelineCreationCacheControl = VK_TRUE };
    f_tensor = (VkPhysicalDeviceTensorFeaturesARM){ .sType = f_tensor.sType, .pNext = &f13, .tensors = VK_TRUE };
    f_graph = (VkPhysicalDeviceDataGraphFeaturesARM){ .sType = f_graph.sType, .pNext = &f_tensor, .dataGraph = VK_TRUE };

    float priority = 1.0f;
    VkDeviceQueueCreateInfo queue_info = { .sType = VK_STRUCTURE_TYPE_DEVICE_QUEUE_CREATE_INFO,
        .queueFamilyIndex = family, .queueCount = 1, .pQueuePriorities = &priority };
    VkDeviceCreateInfo device_info = { .sType = VK_STRUCTURE_TYPE_DEVICE_CREATE_INFO, .pNext = &f_model,
        .queueCreateInfoCount = 1, .pQueueCreateInfos = &queue_info,
        .enabledExtensionCount = extension_count, .ppEnabledExtensionNames = extensions };
    VkDevice dev;
    VK_CHECK(vkCreateDevice(gpu, &device_info, NULL, &dev));
    VkQueue queue;
    vkGetDeviceQueue(dev, family, 0, &queue);

    DEVICE_FN(dev, vkCreateDataGraphPipelinesARM);
    DEVICE_FN(dev, vkCreateDataGraphPipelineSessionARM);
    DEVICE_FN(dev, vkGetDataGraphPipelineSessionBindPointRequirementsARM);
    DEVICE_FN(dev, vkGetDataGraphPipelineSessionMemoryRequirementsARM);
    DEVICE_FN(dev, vkBindDataGraphPipelineSessionMemoryARM);
    DEVICE_FN(dev, vkDestroyDataGraphPipelineSessionARM);
    DEVICE_FN(dev, vkCmdDispatchDataGraphARM);
    DEVICE_FN(dev, vkCreateTensorARM);
    DEVICE_FN(dev, vkDestroyTensorARM);
    DEVICE_FN(dev, vkGetTensorMemoryRequirementsARM);
    DEVICE_FN(dev, vkBindTensorMemoryARM);
    DEVICE_FN(dev, vkCreateTensorViewARM);
    DEVICE_FN(dev, vkDestroyTensorViewARM);

    /* ---- 3. import the model as a pipeline cache ---- */
    size_t blob_size, id_size;
    void *blob = load_file(argv[1], &blob_size);
    void *id = load_file(argv[2], &id_size);
    VkPipelineCacheCreateInfo cache_info = { .sType = VK_STRUCTURE_TYPE_PIPELINE_CACHE_CREATE_INFO,
        .initialDataSize = blob_size, .pInitialData = blob };
    VkPipelineCache cache;
    VK_CHECK(vkCreatePipelineCache(dev, &cache_info, NULL, &cache));

    /* ---- 4. describe the model's inputs and outputs ---- */
    VkDescriptorSetLayoutBinding bindings[2] = {
        { .binding = INPUT_BINDING,  .descriptorType = VK_DESCRIPTOR_TYPE_TENSOR_ARM, .descriptorCount = 1, .stageFlags = VK_SHADER_STAGE_ALL },
        { .binding = OUTPUT_BINDING, .descriptorType = VK_DESCRIPTOR_TYPE_TENSOR_ARM, .descriptorCount = 1, .stageFlags = VK_SHADER_STAGE_ALL },
    };
    VkDescriptorSetLayoutCreateInfo set_info = { .sType = VK_STRUCTURE_TYPE_DESCRIPTOR_SET_LAYOUT_CREATE_INFO,
        .bindingCount = 2, .pBindings = bindings };
    VkDescriptorSetLayout set_layout;
    VK_CHECK(vkCreateDescriptorSetLayout(dev, &set_info, NULL, &set_layout));
    VkPipelineLayoutCreateInfo layout_info = { .sType = VK_STRUCTURE_TYPE_PIPELINE_LAYOUT_CREATE_INFO,
        .setLayoutCount = 1, .pSetLayouts = &set_layout };   /* no push constants allowed */
    VkPipelineLayout layout;
    VK_CHECK(vkCreatePipelineLayout(dev, &layout_info, NULL, &layout));

    /* ---- 5. create the data graph pipeline ---- */
    VkDataGraphProcessingEngineCreateInfoARM engine_info = {
        .sType = VK_STRUCTURE_TYPE_DATA_GRAPH_PROCESSING_ENGINE_CREATE_INFO_ARM,
        .processingEngineCount = 1, .pProcessingEngines = &engine };
    VkDataGraphPipelineIdentifierCreateInfoARM id_info = {
        .sType = VK_STRUCTURE_TYPE_DATA_GRAPH_PIPELINE_IDENTIFIER_CREATE_INFO_ARM,
        .pNext = &engine_info, .identifierSize = (uint32_t)id_size, .pIdentifier = id };
    VkDataGraphPipelineCreateInfoARM pipeline_info = {
        .sType = VK_STRUCTURE_TYPE_DATA_GRAPH_PIPELINE_CREATE_INFO_ARM, .pNext = &id_info,
        .flags = VK_PIPELINE_CREATE_2_FAIL_ON_PIPELINE_COMPILE_REQUIRED_BIT,
        .layout = layout };   /* resourceInfoCount stays 0: the model defines its own tensors */
    VkPipeline pipeline = VK_NULL_HANDLE;
    VkResult pr = vkCreateDataGraphPipelinesARM(dev, VK_NULL_HANDLE, cache, 1, &pipeline_info, NULL, &pipeline);
    if (pr == VK_PIPELINE_COMPILE_REQUIRED) {
        printf("The driver rejected the model: rebuild it for this device. Use a fallback path.\n");
        return 2;
    }
    VK_CHECK(pr);

    /* ---- 6. a session: the scratch memory for one run of the model ---- */
    VkDataGraphPipelineSessionCreateInfoARM session_info = {
        .sType = VK_STRUCTURE_TYPE_DATA_GRAPH_PIPELINE_SESSION_CREATE_INFO_ARM, .dataGraphPipeline = pipeline };
    VkDataGraphPipelineSessionARM session;
    VK_CHECK(vkCreateDataGraphPipelineSessionARM(dev, &session_info, NULL, &session));

    VkDataGraphPipelineSessionBindPointRequirementsInfoARM need_info = {
        .sType = VK_STRUCTURE_TYPE_DATA_GRAPH_PIPELINE_SESSION_BIND_POINT_REQUIREMENTS_INFO_ARM, .session = session };
    VkDataGraphPipelineSessionBindPointRequirementARM needs[8];
    uint32_t need_count = 8;
    for (int i = 0; i < 8; i++)
        needs[i] = (VkDataGraphPipelineSessionBindPointRequirementARM){ .sType = VK_STRUCTURE_TYPE_DATA_GRAPH_PIPELINE_SESSION_BIND_POINT_REQUIREMENT_ARM };
    VK_CHECK(vkGetDataGraphPipelineSessionBindPointRequirementsARM(dev, &need_info, &need_count, needs));

    VkExportMemoryAllocateInfo export_info = { .sType = VK_STRUCTURE_TYPE_EXPORT_MEMORY_ALLOCATE_INFO, .handleTypes = handle };
    VkDeviceMemory session_memory[32];
    uint32_t session_memory_count = 0;
    for (uint32_t i = 0; i < need_count; i++) {
        for (uint32_t k = 0; k < needs[i].numObjects && session_memory_count < 32; k++) {
            VkDataGraphPipelineSessionMemoryRequirementsInfoARM req_info = {
                .sType = VK_STRUCTURE_TYPE_DATA_GRAPH_PIPELINE_SESSION_MEMORY_REQUIREMENTS_INFO_ARM,
                .session = session, .bindPoint = needs[i].bindPoint, .objectIndex = k };
            VkMemoryRequirements2 req = { .sType = VK_STRUCTURE_TYPE_MEMORY_REQUIREMENTS_2 };
            vkGetDataGraphPipelineSessionMemoryRequirementsARM(dev, &req_info, &req);
            VkMemoryAllocateInfo alloc = { .sType = VK_STRUCTURE_TYPE_MEMORY_ALLOCATE_INFO, .pNext = &export_info,
                .allocationSize = req.memoryRequirements.size,
                .memoryTypeIndex = memory_type(gpu, req.memoryRequirements.memoryTypeBits) };
            VkDeviceMemory mem;
            VK_CHECK(vkAllocateMemory(dev, &alloc, NULL, &mem));
            VkBindDataGraphPipelineSessionMemoryInfoARM bind = {
                .sType = VK_STRUCTURE_TYPE_BIND_DATA_GRAPH_PIPELINE_SESSION_MEMORY_INFO_ARM,
                .session = session, .bindPoint = needs[i].bindPoint, .objectIndex = k, .memory = mem };
            VK_CHECK(vkBindDataGraphPipelineSessionMemoryARM(dev, 1, &bind));
            session_memory[session_memory_count++] = mem;
        }
    }

    /* ---- 7. input and output tensors, in memory the NPU can share ---- */
    VkTensorARM tensor[2];
    VkTensorViewARM view[2];
    VkDeviceMemory tensor_memory[2];
    for (int t = 0; t < 2; t++) {
        VkTensorDescriptionARM desc = { .sType = VK_STRUCTURE_TYPE_TENSOR_DESCRIPTION_ARM,
            .tiling = VK_TENSOR_TILING_OPTIMAL_ARM, .format = TENSOR_FORMAT,
            .dimensionCount = 4, .pDimensions = t == 0 ? IN_DIMS : OUT_DIMS,
            .usage = VK_TENSOR_USAGE_DATA_GRAPH_BIT_ARM |
                     (t == 0 ? VK_TENSOR_USAGE_TRANSFER_DST_BIT_ARM : VK_TENSOR_USAGE_TRANSFER_SRC_BIT_ARM) };
        VkExternalMemoryTensorCreateInfoARM external = {
            .sType = VK_STRUCTURE_TYPE_EXTERNAL_MEMORY_TENSOR_CREATE_INFO_ARM, .handleTypes = handle };
        VkTensorCreateInfoARM tensor_info = { .sType = VK_STRUCTURE_TYPE_TENSOR_CREATE_INFO_ARM, .pNext = &external,
            .pDescription = &desc, .sharingMode = VK_SHARING_MODE_EXCLUSIVE,
            .queueFamilyIndexCount = 1, .pQueueFamilyIndices = &family };
        VK_CHECK(vkCreateTensorARM(dev, &tensor_info, NULL, &tensor[t]));

        VkTensorMemoryRequirementsInfoARM req_info = { .sType = VK_STRUCTURE_TYPE_TENSOR_MEMORY_REQUIREMENTS_INFO_ARM, .tensor = tensor[t] };
        VkMemoryRequirements2 req = { .sType = VK_STRUCTURE_TYPE_MEMORY_REQUIREMENTS_2 };
        vkGetTensorMemoryRequirementsARM(dev, &req_info, &req);
        VkMemoryDedicatedAllocateInfoTensorARM dedicated = {
            .sType = VK_STRUCTURE_TYPE_MEMORY_DEDICATED_ALLOCATE_INFO_TENSOR_ARM, .tensor = tensor[t] };
        VkExportMemoryAllocateInfo shared = { .sType = VK_STRUCTURE_TYPE_EXPORT_MEMORY_ALLOCATE_INFO,
            .pNext = &dedicated, .handleTypes = handle };
        VkMemoryAllocateInfo alloc = { .sType = VK_STRUCTURE_TYPE_MEMORY_ALLOCATE_INFO, .pNext = &shared,
            .allocationSize = req.memoryRequirements.size,
            .memoryTypeIndex = memory_type(gpu, req.memoryRequirements.memoryTypeBits) };
        VK_CHECK(vkAllocateMemory(dev, &alloc, NULL, &tensor_memory[t]));
        VkBindTensorMemoryInfoARM bind = { .sType = VK_STRUCTURE_TYPE_BIND_TENSOR_MEMORY_INFO_ARM,
            .tensor = tensor[t], .memory = tensor_memory[t] };
        VK_CHECK(vkBindTensorMemoryARM(dev, 1, &bind));
        VkTensorViewCreateInfoARM view_info = { .sType = VK_STRUCTURE_TYPE_TENSOR_VIEW_CREATE_INFO_ARM,
            .tensor = tensor[t], .format = TENSOR_FORMAT };
        VK_CHECK(vkCreateTensorViewARM(dev, &view_info, NULL, &view[t]));
    }

    /* ---- 8. descriptor set: the pool must name the engine too ---- */
    VkDescriptorPoolSize pool_size = { .type = VK_DESCRIPTOR_TYPE_TENSOR_ARM, .descriptorCount = 2 };
    VkDescriptorPoolCreateInfo dpool_info = { .sType = VK_STRUCTURE_TYPE_DESCRIPTOR_POOL_CREATE_INFO, .pNext = &engine_info,
        .maxSets = 1, .poolSizeCount = 1, .pPoolSizes = &pool_size };
    VkDescriptorPool dpool;
    VK_CHECK(vkCreateDescriptorPool(dev, &dpool_info, NULL, &dpool));
    VkDescriptorSetAllocateInfo set_alloc = { .sType = VK_STRUCTURE_TYPE_DESCRIPTOR_SET_ALLOCATE_INFO,
        .descriptorPool = dpool, .descriptorSetCount = 1, .pSetLayouts = &set_layout };
    VkDescriptorSet set;
    VK_CHECK(vkAllocateDescriptorSets(dev, &set_alloc, &set));
    for (int t = 0; t < 2; t++) {
        VkWriteDescriptorSetTensorARM tensor_write = { .sType = VK_STRUCTURE_TYPE_WRITE_DESCRIPTOR_SET_TENSOR_ARM,
            .tensorViewCount = 1, .pTensorViews = &view[t] };
        VkWriteDescriptorSet write = { .sType = VK_STRUCTURE_TYPE_WRITE_DESCRIPTOR_SET, .pNext = &tensor_write,
            .dstSet = set, .dstBinding = t == 0 ? INPUT_BINDING : OUTPUT_BINDING,
            .descriptorCount = 1, .descriptorType = VK_DESCRIPTOR_TYPE_TENSOR_ARM };
        vkUpdateDescriptorSets(dev, 1, &write, 0, NULL);
    }

    /* ---- 9. record and submit: the command pool names the engine as well ---- */
    VkCommandPoolCreateInfo cpool_info = { .sType = VK_STRUCTURE_TYPE_COMMAND_POOL_CREATE_INFO,
        .pNext = &engine_info, .queueFamilyIndex = family };
    VkCommandPool cpool;
    VK_CHECK(vkCreateCommandPool(dev, &cpool_info, NULL, &cpool));
    VkCommandBufferAllocateInfo cmd_alloc = { .sType = VK_STRUCTURE_TYPE_COMMAND_BUFFER_ALLOCATE_INFO,
        .commandPool = cpool, .level = VK_COMMAND_BUFFER_LEVEL_PRIMARY, .commandBufferCount = 1 };
    VkCommandBuffer cmd;
    VK_CHECK(vkAllocateCommandBuffers(dev, &cmd_alloc, &cmd));
    VkCommandBufferBeginInfo begin = { .sType = VK_STRUCTURE_TYPE_COMMAND_BUFFER_BEGIN_INFO };
    VK_CHECK(vkBeginCommandBuffer(cmd, &begin));
    vkCmdBindPipeline(cmd, VK_PIPELINE_BIND_POINT_DATA_GRAPH_ARM, pipeline);
    vkCmdBindDescriptorSets(cmd, VK_PIPELINE_BIND_POINT_DATA_GRAPH_ARM, layout, 0, 1, &set, 0, NULL);
    vkCmdDispatchDataGraphARM(cmd, session, NULL);
    VK_CHECK(vkEndCommandBuffer(cmd));

    VkSubmitInfo submit = { .sType = VK_STRUCTURE_TYPE_SUBMIT_INFO, .commandBufferCount = 1, .pCommandBuffers = &cmd };
    VK_CHECK(vkQueueSubmit(queue, 1, &submit, VK_NULL_HANDLE));
    VK_CHECK(vkQueueWaitIdle(queue));
    printf("The model ran once on the NPU.\n");

    /* ---- 10. clean up ---- */
    vkDestroyCommandPool(dev, cpool, NULL);
    vkDestroyDescriptorPool(dev, dpool, NULL);
    for (int t = 0; t < 2; t++) {
        vkDestroyTensorViewARM(dev, view[t], NULL);
        vkDestroyTensorARM(dev, tensor[t], NULL);
        vkFreeMemory(dev, tensor_memory[t], NULL);
    }
    vkDestroyDataGraphPipelineSessionARM(dev, session, NULL);
    for (uint32_t i = 0; i < session_memory_count; i++) vkFreeMemory(dev, session_memory[i], NULL);
    vkDestroyPipeline(dev, pipeline, NULL);
    vkDestroyPipelineLayout(dev, layout, NULL);
    vkDestroyDescriptorSetLayout(dev, set_layout, NULL);
    vkDestroyPipelineCache(dev, cache, NULL);
    vkDestroyDevice(dev, NULL);
    vkDestroyInstance(instance, NULL);
    free(blob);
    free(id);
    return 0;
}

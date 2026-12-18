/* dg_run.c - enlarge one picture on the NPU with VK_QCOM_data_graph_model.
 *
 *   ./dg_run PipelineCache.bin PipelineIdentifier.bin small.ppm big.ppm
 *
 * The first two files come from Qualcomm's offline tools. small.ppm is a
 * 960 x 540 picture, for example the one that 11_upscale/upscale writes.
 * The tensor shapes, format and binding numbers below belong to the model:
 * change them to match yours.
 *
 * The work goes through two queues, joined by semaphores:
 *   GPU: copy the picture into the NPU's input tensor
 *   NPU: run the model
 *   GPU: copy the NPU's output tensor back to where the CPU can read it
 */
#include "dg_common.h"

/* ---- facts about the model, from whoever built it ---- */
#define INPUT_BINDING  0
#define OUTPUT_BINDING 1
static const int64_t IN_DIMS[4]  = { 1,  540,  960, 3 };   /* batch, height, width, channels */
static const int64_t OUT_DIMS[4] = { 1, 1080, 1920, 3 };
#define TENSOR_FORMAT  VK_FORMAT_R8_UNORM
#define TENSOR_BYTES(d) ((size_t)((d)[0] * (d)[1] * (d)[2] * (d)[3]))   /* one byte per value */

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

/* A binary PPM stores rows of R, G, B bytes: exactly a {1, height, width, 3} tensor. */
static void read_ppm(const char *path, unsigned char *rgb, const int64_t *dims)
{
    int w = 0, h = 0, max = 0;
    FILE *f = fopen(path, "rb");
    if (!f) { perror(path); exit(1); }
    if (fscanf(f, "P6 %d %d %d", &w, &h, &max) != 3 || w != dims[2] || h != dims[1] || max != 255) {
        fprintf(stderr, "%s must be a %d x %d binary PPM\n", path, (int)dims[2], (int)dims[1]);
        exit(1);
    }
    if (fgetc(f) == EOF || fread(rgb, 1, TENSOR_BYTES(dims), f) != TENSOR_BYTES(dims)) { fprintf(stderr, "%s is too short\n", path); exit(1); }
    fclose(f);
}

static void write_ppm(const char *path, const unsigned char *rgb, const int64_t *dims)
{
    FILE *f = fopen(path, "wb");
    if (!f) { perror(path); exit(1); }
    fprintf(f, "P6\n%d %d\n255\n", (int)dims[2], (int)dims[1]);
    fwrite(rgb, 1, TENSOR_BYTES(dims), f);
    fclose(f);
}

/* Find a memory type with the wanted properties. */
static uint32_t memory_type(VkPhysicalDevice gpu, uint32_t allowed, VkMemoryPropertyFlags wanted)
{
    VkPhysicalDeviceMemoryProperties mp;
    vkGetPhysicalDeviceMemoryProperties(gpu, &mp);
    for (uint32_t i = 0; i < mp.memoryTypeCount; i++)
        if ((allowed >> i & 1) && (mp.memoryTypes[i].propertyFlags & wanted) == wanted) return i;
    if (wanted == VK_MEMORY_PROPERTY_DEVICE_LOCAL_BIT)   /* only a preference */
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

/* Find a queue that can copy tensors: graphics, compute or transfer. */
static int find_copy_queue(VkPhysicalDevice gpu, uint32_t npu_family, uint32_t *family)
{
    VkQueueFamilyProperties families[MAX_FAMILIES];
    uint32_t n = MAX_FAMILIES;
    vkGetPhysicalDeviceQueueFamilyProperties(gpu, &n, families);
    for (uint32_t f = 0; f < n; f++)
        if (f != npu_family && (families[f].queueFlags & (VK_QUEUE_GRAPHICS_BIT | VK_QUEUE_COMPUTE_BIT | VK_QUEUE_TRANSFER_BIT))) {
            *family = f;
            return 1;
        }
    return 0;
}

int main(int argc, char **argv)
{
    if (argc != 5) { fprintf(stderr, "usage: %s PipelineCache.bin PipelineIdentifier.bin small.ppm big.ppm\n", argv[0]); return 1; }

    /* ---- 1. find a device with an NPU that runs QNN models ---- */
    VkInstance instance = create_instance();
    VkPhysicalDevice gpus[8], gpu = VK_NULL_HANDLE;
    uint32_t gpu_count = 8, family = 0, copy_family = 0;
    VkPhysicalDeviceDataGraphProcessingEngineARM engine = { 0 };
    VkResult er = vkEnumeratePhysicalDevices(instance, &gpu_count, gpus);
    if (er != VK_SUCCESS && er != VK_INCOMPLETE) gpu_count = 0;
    for (uint32_t i = 0; i < gpu_count && !gpu; i++)
        if (has_extension(gpus[i], VK_QCOM_DATA_GRAPH_MODEL_EXTENSION_NAME) && find_npu(instance, gpus[i], &family, &engine) &&
            find_copy_queue(gpus[i], family, &copy_family))
            gpu = gpus[i];
    if (!gpu) { printf("No device with a QNN-capable NPU queue. Use a fallback path.\n"); return 2; }

    /* Which kinds of shared memory and semaphores does the NPU accept? */
    INSTANCE_FN(instance, vkGetPhysicalDeviceQueueFamilyDataGraphProcessingEnginePropertiesARM);
    VkPhysicalDeviceQueueFamilyDataGraphProcessingEngineInfoARM engine_query = {
        .sType = VK_STRUCTURE_TYPE_PHYSICAL_DEVICE_QUEUE_FAMILY_DATA_GRAPH_PROCESSING_ENGINE_INFO_ARM,
        .queueFamilyIndex = family, .engineType = engine.type };
    VkQueueFamilyDataGraphProcessingEnginePropertiesARM engine_props = {
        .sType = VK_STRUCTURE_TYPE_QUEUE_FAMILY_DATA_GRAPH_PROCESSING_ENGINE_PROPERTIES_ARM };
    vkGetPhysicalDeviceQueueFamilyDataGraphProcessingEnginePropertiesARM(gpu, &engine_query, &engine_props);

    const char *extensions[10];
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

    VkExternalSemaphoreHandleTypeFlags sem_handle =
        engine_props.foreignSemaphoreHandleTypes & VK_EXTERNAL_SEMAPHORE_HANDLE_TYPE_OPAQUE_FD_BIT ? VK_EXTERNAL_SEMAPHORE_HANDLE_TYPE_OPAQUE_FD_BIT :
        engine_props.foreignSemaphoreHandleTypes & VK_EXTERNAL_SEMAPHORE_HANDLE_TYPE_SYNC_FD_BIT   ? VK_EXTERNAL_SEMAPHORE_HANDLE_TYPE_SYNC_FD_BIT : 0;
    if (!sem_handle) {
        fprintf(stderr, "add code for semaphore handle types 0x%x\n", (unsigned)engine_props.foreignSemaphoreHandleTypes);
        return 1;
    }
    extensions[extension_count++] = "VK_KHR_external_semaphore_fd";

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
    VkDeviceQueueCreateInfo queue_info[2] = {
        { .sType = VK_STRUCTURE_TYPE_DEVICE_QUEUE_CREATE_INFO, .queueFamilyIndex = family, .queueCount = 1, .pQueuePriorities = &priority },
        { .sType = VK_STRUCTURE_TYPE_DEVICE_QUEUE_CREATE_INFO, .queueFamilyIndex = copy_family, .queueCount = 1, .pQueuePriorities = &priority },
    };
    VkDeviceCreateInfo device_info = { .sType = VK_STRUCTURE_TYPE_DEVICE_CREATE_INFO, .pNext = &f_model,
        .queueCreateInfoCount = 2, .pQueueCreateInfos = queue_info,
        .enabledExtensionCount = extension_count, .ppEnabledExtensionNames = extensions };
    VkDevice dev;
    VK_CHECK(vkCreateDevice(gpu, &device_info, NULL, &dev));
    VkQueue npu_queue, gpu_queue;
    vkGetDeviceQueue(dev, family, 0, &npu_queue);
    vkGetDeviceQueue(dev, copy_family, 0, &gpu_queue);

    DEVICE_FN(dev, vkCreateDataGraphPipelinesARM);
    DEVICE_FN(dev, vkCreateDataGraphPipelineSessionARM);
    DEVICE_FN(dev, vkGetDataGraphPipelineSessionBindPointRequirementsARM);
    DEVICE_FN(dev, vkGetDataGraphPipelineSessionMemoryRequirementsARM);
    DEVICE_FN(dev, vkBindDataGraphPipelineSessionMemoryARM);
    DEVICE_FN(dev, vkDestroyDataGraphPipelineSessionARM);
    DEVICE_FN(dev, vkCmdDispatchDataGraphARM);
    DEVICE_FN(dev, vkCmdCopyTensorARM);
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
                .memoryTypeIndex = memory_type(gpu, req.memoryRequirements.memoryTypeBits, VK_MEMORY_PROPERTY_DEVICE_LOCAL_BIT) };
            VkDeviceMemory mem;
            VK_CHECK(vkAllocateMemory(dev, &alloc, NULL, &mem));
            VkBindDataGraphPipelineSessionMemoryInfoARM bind = {
                .sType = VK_STRUCTURE_TYPE_BIND_DATA_GRAPH_PIPELINE_SESSION_MEMORY_INFO_ARM,
                .session = session, .bindPoint = needs[i].bindPoint, .objectIndex = k, .memory = mem };
            VK_CHECK(vkBindDataGraphPipelineSessionMemoryARM(dev, 1, &bind));
            session_memory[session_memory_count++] = mem;
        }
    }

    /* ---- 7. tensors: two the NPU uses, and two the CPU can read and write ---- */
    enum { NPU_IN, NPU_OUT, CPU_IN, CPU_OUT, TENSORS };
    const uint32_t both_families[2] = { family, copy_family };
    VkTensorARM tensor[TENSORS];
    VkDeviceMemory tensor_memory[TENSORS];
    for (int t = 0; t < TENSORS; t++) {
        int on_npu = t == NPU_IN || t == NPU_OUT, input = t == NPU_IN || t == CPU_IN;
        VkTensorDescriptionARM desc = { .sType = VK_STRUCTURE_TYPE_TENSOR_DESCRIPTION_ARM,
            .tiling = on_npu ? VK_TENSOR_TILING_OPTIMAL_ARM : VK_TENSOR_TILING_LINEAR_ARM,
            .format = TENSOR_FORMAT, .dimensionCount = 4, .pDimensions = input ? IN_DIMS : OUT_DIMS,
            .usage = on_npu ? VK_TENSOR_USAGE_DATA_GRAPH_BIT_ARM : 0 };
        /* The copies go CPU_IN -> NPU_IN and NPU_OUT -> CPU_OUT. */
        desc.usage |= t == CPU_IN || t == NPU_OUT ? VK_TENSOR_USAGE_TRANSFER_SRC_BIT_ARM : VK_TENSOR_USAGE_TRANSFER_DST_BIT_ARM;
        VkExternalMemoryTensorCreateInfoARM external = {
            .sType = VK_STRUCTURE_TYPE_EXTERNAL_MEMORY_TENSOR_CREATE_INFO_ARM, .handleTypes = handle };
        VkTensorCreateInfoARM tensor_info = { .sType = VK_STRUCTURE_TYPE_TENSOR_CREATE_INFO_ARM,
            .pNext = on_npu ? &external : NULL, .pDescription = &desc,
            /* Both queues touch the NPU tensors. Concurrent sharing avoids
             * ownership transfers, which need barriers the NPU queue can't record. */
            .sharingMode = on_npu ? VK_SHARING_MODE_CONCURRENT : VK_SHARING_MODE_EXCLUSIVE,
            .queueFamilyIndexCount = on_npu ? 2 : 0, .pQueueFamilyIndices = on_npu ? both_families : NULL };
        VK_CHECK(vkCreateTensorARM(dev, &tensor_info, NULL, &tensor[t]));

        VkTensorMemoryRequirementsInfoARM req_info = { .sType = VK_STRUCTURE_TYPE_TENSOR_MEMORY_REQUIREMENTS_INFO_ARM, .tensor = tensor[t] };
        VkMemoryRequirements2 req = { .sType = VK_STRUCTURE_TYPE_MEMORY_REQUIREMENTS_2 };
        vkGetTensorMemoryRequirementsARM(dev, &req_info, &req);
        VkMemoryDedicatedAllocateInfoTensorARM dedicated = {
            .sType = VK_STRUCTURE_TYPE_MEMORY_DEDICATED_ALLOCATE_INFO_TENSOR_ARM, .tensor = tensor[t] };
        VkExportMemoryAllocateInfo shared = { .sType = VK_STRUCTURE_TYPE_EXPORT_MEMORY_ALLOCATE_INFO,
            .pNext = &dedicated, .handleTypes = handle };
        VkMemoryAllocateInfo alloc = { .sType = VK_STRUCTURE_TYPE_MEMORY_ALLOCATE_INFO, .pNext = on_npu ? &shared : NULL,
            .allocationSize = req.memoryRequirements.size,
            .memoryTypeIndex = memory_type(gpu, req.memoryRequirements.memoryTypeBits, on_npu ? VK_MEMORY_PROPERTY_DEVICE_LOCAL_BIT
                                           : VK_MEMORY_PROPERTY_HOST_VISIBLE_BIT | VK_MEMORY_PROPERTY_HOST_COHERENT_BIT) };
        VK_CHECK(vkAllocateMemory(dev, &alloc, NULL, &tensor_memory[t]));
        VkBindTensorMemoryInfoARM bind = { .sType = VK_STRUCTURE_TYPE_BIND_TENSOR_MEMORY_INFO_ARM,
            .tensor = tensor[t], .memory = tensor_memory[t] };
        VK_CHECK(vkBindTensorMemoryARM(dev, 1, &bind));
    }
    VkTensorViewARM view[2];   /* only the tensors the model reads or writes need views */
    for (int t = NPU_IN; t <= NPU_OUT; t++) {
        VkTensorViewCreateInfoARM view_info = { .sType = VK_STRUCTURE_TYPE_TENSOR_VIEW_CREATE_INFO_ARM,
            .tensor = tensor[t], .format = TENSOR_FORMAT };
        VK_CHECK(vkCreateTensorViewARM(dev, &view_info, NULL, &view[t]));
    }

    /* Put the picture in the CPU's input tensor. Linear tensors without
     * explicit strides are packed, so the bytes go in as they are. */
    void *mapped;
    VK_CHECK(vkMapMemory(dev, tensor_memory[CPU_IN], 0, VK_WHOLE_SIZE, 0, &mapped));
    read_ppm(argv[3], mapped, IN_DIMS);
    vkUnmapMemory(dev, tensor_memory[CPU_IN]);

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
            .dstSet = set, .dstBinding = t == NPU_IN ? INPUT_BINDING : OUTPUT_BINDING,
            .descriptorCount = 1, .descriptorType = VK_DESCRIPTOR_TYPE_TENSOR_ARM };
        vkUpdateDescriptorSets(dev, 1, &write, 0, NULL);
    }

    /* ---- 9. record: one command buffer per stage ---- */
    VkCommandPoolCreateInfo npu_pool_info = { .sType = VK_STRUCTURE_TYPE_COMMAND_POOL_CREATE_INFO,
        .pNext = &engine_info, .queueFamilyIndex = family };   /* the NPU's pool names the engine as well */
    VkCommandPoolCreateInfo gpu_pool_info = { .sType = VK_STRUCTURE_TYPE_COMMAND_POOL_CREATE_INFO, .queueFamilyIndex = copy_family };
    VkCommandPool npu_pool, gpu_pool;
    VK_CHECK(vkCreateCommandPool(dev, &npu_pool_info, NULL, &npu_pool));
    VK_CHECK(vkCreateCommandPool(dev, &gpu_pool_info, NULL, &gpu_pool));

    enum { UPLOAD, RUN, DOWNLOAD, STAGES };
    VkCommandBuffer cmd[STAGES];
    VkCommandBufferBeginInfo begin = { .sType = VK_STRUCTURE_TYPE_COMMAND_BUFFER_BEGIN_INFO };
    VkTensorCopyARM whole = { .sType = VK_STRUCTURE_TYPE_TENSOR_COPY_ARM };   /* no offsets: copy everything */
    for (int i = 0; i < STAGES; i++) {
        VkCommandBufferAllocateInfo cmd_alloc = { .sType = VK_STRUCTURE_TYPE_COMMAND_BUFFER_ALLOCATE_INFO,
            .commandPool = i == RUN ? npu_pool : gpu_pool, .level = VK_COMMAND_BUFFER_LEVEL_PRIMARY, .commandBufferCount = 1 };
        VK_CHECK(vkAllocateCommandBuffers(dev, &cmd_alloc, &cmd[i]));
        VK_CHECK(vkBeginCommandBuffer(cmd[i], &begin));
        if (i == RUN) {
            vkCmdBindPipeline(cmd[i], VK_PIPELINE_BIND_POINT_DATA_GRAPH_ARM, pipeline);
            vkCmdBindDescriptorSets(cmd[i], VK_PIPELINE_BIND_POINT_DATA_GRAPH_ARM, layout, 0, 1, &set, 0, NULL);
            vkCmdDispatchDataGraphARM(cmd[i], session, NULL);
        } else {
            VkCopyTensorInfoARM copy = { .sType = VK_STRUCTURE_TYPE_COPY_TENSOR_INFO_ARM,
                .srcTensor = tensor[i == UPLOAD ? CPU_IN : NPU_OUT], .dstTensor = tensor[i == UPLOAD ? NPU_IN : CPU_OUT],
                .regionCount = 1, .pRegions = &whole };
            vkCmdCopyTensorARM(cmd[i], &copy);
        }
        if (i == DOWNLOAD) {   /* make the result visible to the CPU */
            VkMemoryBarrier to_host = { .sType = VK_STRUCTURE_TYPE_MEMORY_BARRIER,
                .srcAccessMask = VK_ACCESS_TRANSFER_WRITE_BIT, .dstAccessMask = VK_ACCESS_HOST_READ_BIT };
            vkCmdPipelineBarrier(cmd[i], VK_PIPELINE_STAGE_TRANSFER_BIT, VK_PIPELINE_STAGE_HOST_BIT, 0, 1, &to_host, 0, NULL, 0, NULL);
        }
        VK_CHECK(vkEndCommandBuffer(cmd[i]));
    }

    /* ---- 10. submit: semaphores put the three stages in order ---- */
    VkExportSemaphoreCreateInfo sem_export = { .sType = VK_STRUCTURE_TYPE_EXPORT_SEMAPHORE_CREATE_INFO, .handleTypes = sem_handle };
    VkSemaphoreCreateInfo sem_info = { .sType = VK_STRUCTURE_TYPE_SEMAPHORE_CREATE_INFO, .pNext = &sem_export };
    VkSemaphore input_ready, output_ready;
    VK_CHECK(vkCreateSemaphore(dev, &sem_info, NULL, &input_ready));
    VK_CHECK(vkCreateSemaphore(dev, &sem_info, NULL, &output_ready));
    VkFenceCreateInfo fence_info = { .sType = VK_STRUCTURE_TYPE_FENCE_CREATE_INFO };
    VkFence finished;
    VK_CHECK(vkCreateFence(dev, &fence_info, NULL, &finished));

    VkPipelineStageFlags wait_stage = VK_PIPELINE_STAGE_ALL_COMMANDS_BIT;
    VkSubmitInfo upload = { .sType = VK_STRUCTURE_TYPE_SUBMIT_INFO, .commandBufferCount = 1, .pCommandBuffers = &cmd[UPLOAD],
        .signalSemaphoreCount = 1, .pSignalSemaphores = &input_ready };
    VkSubmitInfo run = { .sType = VK_STRUCTURE_TYPE_SUBMIT_INFO, .commandBufferCount = 1, .pCommandBuffers = &cmd[RUN],
        .waitSemaphoreCount = 1, .pWaitSemaphores = &input_ready, .pWaitDstStageMask = &wait_stage,
        .signalSemaphoreCount = 1, .pSignalSemaphores = &output_ready };
    VkSubmitInfo download = { .sType = VK_STRUCTURE_TYPE_SUBMIT_INFO, .commandBufferCount = 1, .pCommandBuffers = &cmd[DOWNLOAD],
        .waitSemaphoreCount = 1, .pWaitSemaphores = &output_ready, .pWaitDstStageMask = &wait_stage };
    VK_CHECK(vkQueueSubmit(gpu_queue, 1, &upload, VK_NULL_HANDLE));
    VK_CHECK(vkQueueSubmit(npu_queue, 1, &run, VK_NULL_HANDLE));
    VK_CHECK(vkQueueSubmit(gpu_queue, 1, &download, finished));
    VK_CHECK(vkWaitForFences(dev, 1, &finished, VK_TRUE, UINT64_MAX));   /* the CPU waits once, at the very end */

    VK_CHECK(vkMapMemory(dev, tensor_memory[CPU_OUT], 0, VK_WHOLE_SIZE, 0, &mapped));
    write_ppm(argv[4], mapped, OUT_DIMS);
    vkUnmapMemory(dev, tensor_memory[CPU_OUT]);
    printf("The model ran on the NPU. Wrote %s\n", argv[4]);

    /* ---- 11. clean up ---- */
    VK_CHECK(vkDeviceWaitIdle(dev));
    vkDestroyFence(dev, finished, NULL);
    vkDestroySemaphore(dev, input_ready, NULL);
    vkDestroySemaphore(dev, output_ready, NULL);
    vkDestroyCommandPool(dev, npu_pool, NULL);
    vkDestroyCommandPool(dev, gpu_pool, NULL);
    vkDestroyDescriptorPool(dev, dpool, NULL);
    for (int t = NPU_IN; t <= NPU_OUT; t++) vkDestroyTensorViewARM(dev, view[t], NULL);
    for (int t = 0; t < TENSORS; t++) {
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

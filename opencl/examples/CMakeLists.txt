# CMake build for the OpenCL from Zero examples (Windows, Linux, macOS).
#
#   cmake -B build
#   cmake --build build --config Release
#
# Each program is placed in build/ next to a copy of its .cl kernel file, so
# you can run it from there:  cd build && ./vector_add   (Windows: Release\vector_add.exe)

cmake_minimum_required(VERSION 3.10)
project(opencl_from_zero C)

set(CMAKE_C_STANDARD 99)
find_package(OpenCL REQUIRED)

# name  -> folder
set(EXAMPLES
    devices:00_devices
    vector_add:01_vector_add
    ndrange:02_ndrange
    matmul:03_matmul
    reduction:04_reduction
    image:05_image
    events:06_events
    errors:07_errors
    perf:08_perf
    modern:09_modern
    upscale:11_upscale)

foreach(entry ${EXAMPLES})
    string(REPLACE ":" ";" parts ${entry})
    list(GET parts 0 name)
    list(GET parts 1 dir)

    add_executable(${name} ${dir}/${name}.c)
    target_include_directories(${name} PRIVATE common)
    # Every example targets the OpenCL 1.2 API except 'modern', which shows 3.0/3.1.
    if(name STREQUAL "modern")
        target_compile_definitions(${name} PRIVATE CL_TARGET_OPENCL_VERSION=300)
    else()
        target_compile_definitions(${name} PRIVATE CL_TARGET_OPENCL_VERSION=120)
    endif()
    target_link_libraries(${name} PRIVATE OpenCL::OpenCL)
    if(APPLE)
        target_compile_definitions(${name} PRIVATE CL_SILENCE_DEPRECATION)
    endif()
    if(NOT MSVC)
        target_link_libraries(${name} PRIVATE m)
    else()
        target_compile_definitions(${name} PRIVATE _CRT_SECURE_NO_WARNINGS)
    endif()

    # Copy the kernel source next to the executable so it can be found at run time.
    if(EXISTS ${CMAKE_CURRENT_SOURCE_DIR}/${dir}/${name}.cl)
        add_custom_command(TARGET ${name} POST_BUILD
            COMMAND ${CMAKE_COMMAND} -E copy_if_different
                    ${CMAKE_CURRENT_SOURCE_DIR}/${dir}/${name}.cl
                    $<TARGET_FILE_DIR:${name}>/${name}.cl)
    endif()
endforeach()

# Vulkan data graph programs (10_data_graph). cache_header needs nothing extra;
# the other two need Vulkan headers 1.4.332 or newer:
#   cmake -B build -DBUILD_DATA_GRAPH=ON [-DVulkan_INCLUDE_DIR=/path/to/include]
add_executable(cache_header 10_data_graph/cache_header.c)

# Plain C. Run it from 12_model/, after running upscale in 11_upscale/.
add_executable(quantize 12_model/quantize.c)
if(UNIX)
    target_link_libraries(quantize PRIVATE m)
endif()

option(BUILD_DATA_GRAPH "Build dg_probe and dg_run (needs new Vulkan headers)" OFF)
if(BUILD_DATA_GRAPH)
    find_package(Vulkan REQUIRED)
    foreach(name dg_probe dg_run)
        add_executable(${name} 10_data_graph/${name}.c)
        target_link_libraries(${name} PRIVATE Vulkan::Vulkan)
    endforeach()
endif()

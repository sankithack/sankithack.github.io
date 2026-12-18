# Makefile for the OpenCL from Zero examples (Linux and macOS).
#
#   make            build every example into its own folder
#   make run        build, then run every example
#   make datagraph  build the Vulkan data graph programs (10_data_graph); needs
#                   Vulkan headers 1.4.332 or newer:
#                   make datagraph VULKAN_INCLUDE=/path/to/Vulkan-Headers/include
#   make android    cross-compile dg_probe and dg_run for an Android phone:
#                   make android NDK=/path/to/ndk VULKAN_INCLUDE=/path/to/include
#                   (on macOS add NDK_HOST=darwin-x86_64)
#   make clean      remove the programs and generated images
#
# Windows: use CMakeLists.txt (cmake -B build && cmake --build build) or the
# MSVC command in README.md.

CC      ?= cc
CFLAGS  ?= -std=c99 -O2 -Wall -Wextra
CFLAGS  += -Icommon

UNAME_S := $(shell uname -s)
ifeq ($(UNAME_S),Darwin)
  LDLIBS = -framework OpenCL -lm
  CFLAGS += -DCL_SILENCE_DEPRECATION   # Apple deprecated OpenCL in macOS 10.14
else
  LDLIBS = -lOpenCL -lm
endif

PROGRAMS = 00_devices/devices \
           01_vector_add/vector_add \
           02_ndrange/ndrange \
           03_matmul/matmul \
           04_reduction/reduction \
           05_image/image \
           06_events/events \
           07_errors/errors \
           08_perf/perf \
           09_modern/modern \
           11_upscale/upscale \
           12_model/quantize

all: $(PROGRAMS)

# Each program is built from the .c file of the same name; all include clu.h.
%: %.c common/clu.h
	$(CC) $(CFLAGS) $< -o $@ $(LDLIBS)

# Plain C, no OpenCL. It reads the pictures that 11_upscale writes.
12_model/quantize: 12_model/quantize.c
	$(CC) $(CFLAGS) $< -o $@ -lm

# Run each program from inside its own folder so it finds its .cl file.
run: all
	@for p in $(PROGRAMS); do \
	  echo "=== $$p ==="; \
	  (cd $$(dirname $$p) && ./$$(basename $$p)) || exit 1; \
	  echo; \
	done

# Vulkan, not OpenCL, so these are not part of "make all".
DATAGRAPH = 10_data_graph/cache_header 10_data_graph/dg_probe 10_data_graph/dg_run

datagraph: $(DATAGRAPH)

10_data_graph/cache_header: 10_data_graph/cache_header.c
	$(CC) -std=c99 -O2 -Wall -Wextra $< -o $@

10_data_graph/dg_%: 10_data_graph/dg_%.c 10_data_graph/dg_common.h
	$(CC) -std=c99 -O2 -Wall -Wextra $(if $(VULKAN_INCLUDE),-I$(VULKAN_INCLUDE)) $< -o $@ -lvulkan

NDK_HOST ?= linux-x86_64
ANDROID_CC = $(NDK)/toolchains/llvm/prebuilt/$(NDK_HOST)/bin/aarch64-linux-android30-clang

android:
	@test -n "$(NDK)" -a -n "$(VULKAN_INCLUDE)" || { echo "Set NDK= and VULKAN_INCLUDE=, see the top of this Makefile"; exit 1; }
	mkdir -p 10_data_graph/android
	$(ANDROID_CC) -std=c99 -O2 -Wall -I$(VULKAN_INCLUDE) 10_data_graph/dg_probe.c -o 10_data_graph/android/dg_probe -lvulkan
	$(ANDROID_CC) -std=c99 -O2 -Wall -I$(VULKAN_INCLUDE) 10_data_graph/dg_run.c -o 10_data_graph/android/dg_run -lvulkan

clean:
	rm -f $(PROGRAMS) $(DATAGRAPH) 05_image/*.ppm 05_image/*.pgm 11_upscale/*.ppm
	rm -f 12_model/calib_*.raw 12_model/input_list.txt
	rm -rf 10_data_graph/android

.PHONY: all run datagraph android clean

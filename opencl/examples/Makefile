# Makefile for the OpenCL from Zero examples (Linux and macOS).
#
#   make            build every example into its own folder
#   make run        build, then run every example
#   make datagraph  build the Vulkan data graph programs (10_data_graph); needs
#                   Vulkan headers 1.4.332 or newer:
#                   make datagraph VULKAN_INCLUDE=/path/to/Vulkan-Headers/include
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
           09_modern/modern

all: $(PROGRAMS)

# Each program is built from the .c file of the same name; all include clu.h.
%: %.c common/clu.h
	$(CC) $(CFLAGS) $< -o $@ $(LDLIBS)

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

clean:
	rm -f $(PROGRAMS) $(DATAGRAPH) 05_image/*.ppm 05_image/*.pgm

.PHONY: all run datagraph clean

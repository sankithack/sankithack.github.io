# OpenCL from Zero: example programs

Complete, runnable OpenCL programs (1.2, plus one for 3.0/3.1) that go with the course. Each folder
holds the host program (`.c`), its kernel (`.cl`) and `sample_output.txt`,
the real output from a run on PoCL (a CPU OpenCL implementation).

| Folder | What it shows | Course module |
|---|---|---|
| `00_devices`    | List platforms and devices and their limits (a mini `clinfo`) | 3, 4 |
| `01_vector_add` | The "hello world": all 13 pipeline steps written out by hand | 5, 10a |
| `02_ndrange`    | A 2D NDRange; every work-item reports its global, local and group IDs | 6 |
| `03_matmul`     | Matrix multiplication: naive, then tiled with `__local` memory | 10b |
| `04_reduction`  | Tree-shaped parallel sum with barriers, run in several passes | 10c |
| `05_image`      | Grayscale and box blur on an image, using `uchar4` vector types | 10d |
| `06_events`     | Events, wait lists, out-of-order queues, profiling timeline | 9, 12 |
| `07_errors`     | Six common mistakes made on purpose, and the error each produces | 11 |
| `08_perf`       | Coalesced vs strided access, branch divergence, work-group sizes | 12 |
| `09_modern`     | OpenCL 3.0/3.1: query versions and features, pick `-cl-std`, sub-groups, shuffles, int8 `dot()`, with 1.2 fallbacks | 13 |
| `11_upscale`    | Enlarge a frame with nearest, bilinear and bicubic, and measure the quality | Deep dive |
| `12_model`      | Build a tiny ONNX upscaler (Python), and see what 8-bit and 4-bit weights do to it (plain C) | Deep dive |

`common/clu.h` is a small helper header (error names, `CHECK()`, device
selection, build-log printing). `01_vector_add` does not use it, so you
can see every step written out by hand.

## 1. Install an OpenCL runtime and headers

You need two things: a **driver/runtime** for your device (this provides
`libOpenCL`/`OpenCL.dll` through the ICD loader) and the **headers** to
compile against.

**Linux (Debian/Ubuntu)**
```sh
sudo apt install ocl-icd-opencl-dev opencl-headers clinfo
# plus a driver for your hardware, one or more of:
sudo apt install pocl-opencl-icd        # any CPU (good for learning)
sudo apt install intel-opencl-icd       # Intel integrated/Arc GPUs
sudo apt install mesa-opencl-icd        # Mesa (Rusticl/Clover) for AMD/Intel
# NVIDIA: the proprietary driver includes OpenCL. AMD: install ROCm.
clinfo -l                               # should list at least one device
```
Fedora: `sudo dnf install ocl-icd-devel opencl-headers clinfo pocl`.
Arch: `sudo pacman -S ocl-icd opencl-headers clinfo pocl`.

**Windows**
GPU drivers from NVIDIA, AMD and Intel already install `OpenCL.dll`. For
headers and `OpenCL.lib`, download the Khronos **OpenCL-SDK** release zip
from github.com/KhronosGroup/OpenCL-SDK/releases (or `vcpkg install opencl`).
Below, `%OCL_ROOT%` is the folder you unzipped it to.

**macOS**
OpenCL ships with macOS, so there is nothing to install beyond the Xcode command line
tools (`xcode-select --install`). Apple **deprecated** OpenCL in macOS 10.14:
it still works (OpenCL 1.2, including on Apple Silicon) but gets no new
features. We define `CL_SILENCE_DEPRECATION` to hide the warnings.

## 2. Build

**Make (Linux, macOS)**
```sh
cd examples
make          # builds all programs
make run      # builds, then runs each one from its own folder
```

**CMake (any OS)**
```sh
cmake -B build
cmake --build build --config Release
cd build            # Windows: cd build\Release
./vector_add
```
CMake copies each `.cl` file next to its program.

**By hand**
```sh
# Linux (gcc or clang)
gcc -std=c99 -O2 vector_add.c -o vector_add -lOpenCL -lm
gcc -std=c99 -O2 -I../common matmul.c -o matmul -lOpenCL -lm
# macOS
clang -std=c99 -O2 -DCL_SILENCE_DEPRECATION -I../common matmul.c -o matmul -framework OpenCL
```
```bat
:: Windows, "x64 Native Tools Command Prompt for VS"
cl /O2 /I "%OCL_ROOT%\include" /I ..\common matmul.c /link /LIBPATH:"%OCL_ROOT%\lib" OpenCL.lib
```

## 3. Run

Run each program **from its own folder** (or from the CMake build folder),
because it loads its `.cl` kernel file at run time:

```sh
cd 01_vector_add && ./vector_add
```

The helper picks the first GPU it finds, otherwise any device. To force a
CPU device: `CLU_DEVICE=cpu ./matmul`.

## OpenCL 3.0 and 3.1 (`09_modern`)

Examples 00 to 08 target the OpenCL 1.2 API, which runs everywhere. `09_modern`
targets the 3.0 API (`CL_TARGET_OPENCL_VERSION=300`, set in the file and in
CMake). It checks the device version at run time and only uses a 3.0 or 3.1
feature when the device reports it, so it also runs on 1.2 devices and on
macOS.

To use the OpenCL 3.1 core function `clGetKernelSuggestedLocalWorkSize`
directly, build with headers released after May 2026 and an ICD loader that
exports the 3.1 functions:
```sh
gcc -std=c99 -O2 -DCL_TARGET_OPENCL_VERSION=310 -I../common modern.c -o modern -lOpenCL
```
With an older loader that build fails to link (`undefined reference to
clGetKernelSuggestedLocalWorkSize`). The default build works with any loader.

## Vulkan data graphs (`10_data_graph`)

These three programs go with the deep dive on `VK_QCOM_data_graph_model`. They
use Vulkan, not OpenCL, so `make` leaves them out:

```sh
make datagraph VULKAN_INCLUDE=/path/to/Vulkan-Headers/include
```

* `cache_header` checks the 28-byte header of a compiled model. Runs anywhere.
* `dg_probe` lists the data graph engines of every Vulkan device.
* `dg_run` enlarges a picture (`small.ppm` from `11_upscale`) on the NPU, with
  the GPU copying it in and out. It needs a Snapdragon device with the
  extension and a model built with Qualcomm's tools. It was compiled and
  checked against a fake driver, not run on real hardware.

Ready-made 64-bit Arm programs for Android 11 or newer are in
`10_data_graph/dg-android.zip`. To build them yourself (API level 30 or newer):

```sh
make android NDK=/path/to/ndk VULKAN_INCLUDE=/path/to/Vulkan-Headers/include
adb push 10_data_graph/android/dg_probe /data/local/tmp/
adb shell chmod +x /data/local/tmp/dg_probe
adb shell /data/local/tmp/dg_probe
```

`dg_probe` and `dg_run` need Vulkan headers 1.4.332 or newer
(https://github.com/KhronosGroup/Vulkan-Headers) and a Vulkan loader.

## Building a model (`12_model`)

Run `upscale` first, because both programs use its pictures:

```sh
(cd 11_upscale && ./upscale)
cd 12_model
./quantize                                       # plain C, no setup
python3 -m pip install numpy onnx onnxruntime    # only for make_model.py
python3 make_model.py
```

`make_model.py` writes `upscaler.onnx` (a copy is included), calibration frames
and `input_list.txt`. The deep dive shows how to feed those to Qualcomm's tools.

## Troubleshooting

* `CL_PLATFORM_NOT_FOUND_KHR (-1001)` or "No OpenCL platforms": no driver is
  installed or the ICD loader cannot find it. Check `clinfo -l`. On Linux,
  look in `/etc/OpenCL/vendors/` for `.icd` files.
* `cannot find -lOpenCL`: install `ocl-icd-opencl-dev` (the loader's
  development package).
* `CL/cl.h: No such file`: install `opencl-headers`.
* `CL_BUILD_PROGRAM_FAILURE (-11)`: the kernel did not compile. The program
  prints the build log, which shows the line and the reason.

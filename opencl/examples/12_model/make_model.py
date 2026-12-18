#!/usr/bin/env python3
"""make_model.py - build a tiny 2x upscaler as an ONNX file.

A real upscaler gets its weights from training. This one has only 900, and we
fill them in by hand with the bicubic formula from 11_upscale. So we know the
right answer in advance, which makes it a good first model for a new toolchain.

    python3 -m pip install numpy onnx onnxruntime
    cd 11_upscale && ./upscale && cd ../12_model     (makes the test pictures)
    python3 make_model.py

It writes upscaler.onnx, a few calibration frames and input_list.txt (both for
the quantizer), then runs the model on the CPU and checks the result.
"""
import os
import numpy as np
import onnx
from onnx import TensorProto, helper, numpy_helper

H, W = 540, 960
PICTURES = os.path.join("..", "11_upscale")


def cubic_weights(t):
    """The same four weights as cubic_weights() in upscale.cl."""
    return np.array([t * (-0.5 + t * (1.0 - 0.5 * t)),
                     1.0 + t * t * (-2.5 + 1.5 * t),
                     t * (0.5 + t * (2.0 - 1.5 * t)),
                     t * t * (-0.5 + 0.5 * t)])


def make_weights():
    """12 filters of 3 x 5 x 5: one per output pixel of a 2 x 2 block, per colour."""
    # The left output pixel sits 1/4 pixel left of the input pixel's centre, the
    # right one 1/4 pixel right. Each uses 4 of the 5 columns.
    line = np.zeros((2, 5))
    line[0, 0:4] = cubic_weights(0.75)
    line[1, 1:5] = cubic_weights(0.25)
    weights = np.zeros((12, 3, 5, 5), np.float32)
    for by in range(2):
        for bx in range(2):
            for colour in range(3):
                weights[(by * 2 + bx) * 3 + colour, colour] = np.outer(line[by], line[bx])
    return weights


def make_model():
    nodes = [
        # Repeat the edge pixels, so the filter has something to read at the border.
        helper.make_node("Pad", ["input", "pads"], ["padded"], mode="edge"),
        # The only layer with weights: 3 colours in, 12 numbers out per pixel.
        helper.make_node("Conv", ["padded", "weights"], ["blocks"], kernel_shape=[5, 5]),
        # Rearrange each group of 12 numbers into 2 x 2 pixels of 3 colours.
        helper.make_node("DepthToSpace", ["blocks"], ["big"], blocksize=2, mode="DCR"),
        # Some weights are negative, so results can leave the range 0..1.
        helper.make_node("Clip", ["big", "low", "high"], ["output"]),
    ]
    constants = [
        numpy_helper.from_array(np.array([0, 0, 2, 2, 0, 0, 2, 2], np.int64), "pads"),
        numpy_helper.from_array(make_weights(), "weights"),
        numpy_helper.from_array(np.array(0, np.float32), "low"),
        numpy_helper.from_array(np.array(1, np.float32), "high"),
    ]
    # ONNX puts colour before height and width: batch, channels, height, width.
    graph = helper.make_graph(nodes, "upscaler",
        [helper.make_tensor_value_info("input", TensorProto.FLOAT, [1, 3, H, W])],
        [helper.make_tensor_value_info("output", TensorProto.FLOAT, [1, 3, 2 * H, 2 * W])],
        constants)
    model = helper.make_model(graph, opset_imports=[helper.make_opsetid("", 13)])
    model.ir_version = 8
    onnx.checker.check_model(model, full_check=True)
    return model


def read_ppm(name):
    with open(os.path.join(PICTURES, name), "rb") as f:
        if f.readline().strip() != b"P6":
            raise SystemExit(name + " is not a binary PPM")
        w, h = map(int, f.readline().split())
        f.readline()
        return np.frombuffer(f.read(w * h * 3), np.uint8).reshape(h, w, 3)


def write_calibration(small):
    """The quantizer runs these frames to learn the range of every tensor."""
    # Real projects use a few hundred varied frames from the game, not four.
    x = small.astype(np.float32) / 255
    frames = [x, x[:, ::-1], x * 0.4, 1 - x]
    with open("input_list.txt", "w") as listing:
        for i, frame in enumerate(frames):
            path = os.path.abspath("calib_%d.raw" % i)
            frame[np.newaxis].tofile(path)          # float32, batch/height/width/channels
            listing.write(path + "\n")
    return len(frames)


def main():
    model = make_model()
    onnx.save(model, "upscaler.onnx")
    print("upscaler.onnx: %d nodes, %d weights, %d bytes"
          % (len(model.graph.node), make_weights().size, os.path.getsize("upscaler.onnx")))

    if not os.path.exists(os.path.join(PICTURES, "small.ppm")):
        raise SystemExit("Run ../11_upscale/upscale first: it makes the test pictures.")
    small = read_ppm("small.ppm")
    print("input_list.txt: %d calibration frames" % write_calibration(small))

    import onnxruntime
    session = onnxruntime.InferenceSession("upscaler.onnx", providers=["CPUExecutionProvider"])
    x = (small.astype(np.float32) / 255).transpose(2, 0, 1)[np.newaxis]
    y = session.run(["output"], {"input": x})[0]
    result = np.rint(y[0].transpose(1, 2, 0) * 255).astype(int)

    worst = np.abs(result - read_ppm("bicubic.ppm")).max()
    print("input %s -> output %s" % (x.shape, y.shape))
    print("Largest difference from the OpenCL bicubic.ppm: %d of 255 -> %s"
          % (worst, "PASSED" if worst <= 1 else "FAILED"))
    if worst > 1:
        raise SystemExit(1)


if __name__ == "__main__":
    main()

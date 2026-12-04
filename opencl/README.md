# OpenCL from Zero

An interactive, offline course that teaches OpenCL to programmers who know some C and have no GPU or graphics background.

- 13 modules, from "why parallel?" to performance tuning, each ending with a quiz
- 12 step-through animations (pipeline, NDRange, memory hierarchy, tiled matmul, reduction, ...)
- 9 complete, tested C + OpenCL C programs in [`examples/`](examples/) (Makefile and CMake)
- Glossary with hover tooltips, an API cheat sheet, progress saved in your browser

Open `index.html` directly, or visit https://sankithack.github.io/opencl/.

Plain HTML/CSS/JS with no dependencies. `tools/` holds the dev-only generators:
`python3 tools/gen-code-data.py && python3 tools/build-pages.py` regenerates `js/code-data.js` and the pages from `tools/src/`.

#!/usr/bin/env python3
"""Wrap the page bodies in tools/src/ with the shared HTML shell.
Dev-only (the generated .html files are committed and need no build step).

Each source file starts with a meta block:
  <!--meta
  title: The OpenCL pipeline
  page: m05            (sidebar id; m01..m13, cheatsheet, glossary, home)
  out: modules/05-pipeline.html
  anims: pipeline dataflow
  -->
Run:  python3 tools/build-pages.py"""
import os, re, glob, html

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

SHELL = """<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{title_full}</title>
<meta name="description" content="{desc}">
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='7' fill='%230b63c9'/%3E%3Ctext x='16' y='21' font-family='monospace' font-weight='700' font-size='13' fill='white' text-anchor='middle'%3ECL%3C/text%3E%3C/svg%3E">
<link rel="stylesheet" href="{root}css/site.css">
<script>(function(){{var t=null;try{{t=localStorage.getItem('oclz-theme');}}catch(e){{}}document.documentElement.setAttribute('data-theme',t||(window.matchMedia&&matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light'));}})();</script>
</head>
<body data-root="{root}" data-page="{page}">
<a class="skip-link" href="#main">Skip to content</a>
<div class="layout">
<aside class="sidebar" id="sidebar" aria-label="Course navigation"></aside>
<div class="main">
<header class="topbar"></header>
<main id="main" class="content{wide}">
{body}
</main>
</div>
</div>
<div class="scrim"></div>
<script src="{root}js/glossary-data.js"></script>
<script src="{root}js/code-data.js"></script>
<script src="{root}js/notes.js"></script>
<script src="{root}js/code.js"></script>
<script src="{root}js/stepper.js"></script>
{anim_scripts}<script src="{root}js/core.js"></script>
</body>
</html>
"""

for src in sorted(glob.glob(os.path.join(ROOT, "tools", "src", "*.html"))):
    text = open(src, encoding="utf-8").read()
    m = re.match(r"<!--meta\n(.*?)\n-->\n", text, re.S)
    if not m:
        raise SystemExit("missing meta block in " + src)
    meta = dict(line.split(":", 1) for line in m.group(1).splitlines() if line.strip())
    meta = {k.strip(): v.strip() for k, v in meta.items()}
    body = text[m.end():].strip()
    out = meta["out"]
    depth = out.count("/")
    root = "../" * depth if depth else "./"
    anims = meta.get("anims", "").split()
    anim_scripts = "".join('<script src="%sjs/anims/%s.js"></script>\n' % (root, a) for a in anims)
    title = meta["title"]
    title_full = title if meta.get("page") == "home" else title + " · OpenCL from Zero"
    page = SHELL.format(title_full=html.escape(title_full), desc=html.escape(meta.get("desc", "An interactive OpenCL course for complete beginners.")),
                        root=root, page=meta.get("page", ""), wide=" wide" if meta.get("wide") == "true" else "",
                        body=body, anim_scripts=anim_scripts)
    dest = os.path.join(ROOT, out)
    os.makedirs(os.path.dirname(dest), exist_ok=True)
    open(dest, "w", encoding="utf-8").write(page)
    print("built", out)

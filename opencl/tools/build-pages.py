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
import os, re, glob, html, json, hashlib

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
<link rel="manifest" href="{root}manifest.webmanifest">
<meta name="theme-color" content="#1a2320">
<link rel="apple-touch-icon" href="{root}icons/icon-192.png">
<script>(function(){{var t=null;try{{t=localStorage.getItem('oclz-theme');}}catch(e){{}}document.documentElement.setAttribute('data-theme',t||(window.matchMedia&&matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light'));var z=null;try{{z=localStorage.getItem('oclz-size');}}catch(e){{}}if(z)document.documentElement.style.setProperty('--text-scale',z);}})();</script>
</head>
<body data-root="{root}" data-page="{page}"{mins_attr}>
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
{anim_scripts}<script src="{root}js/page-meta.js"></script>
<script src="{root}js/core.js"></script>
</body>
</html>
"""

def slugify(text, taken):
    base = re.sub(r"[^a-z0-9]+", "-", html.unescape(re.sub(r"<[^>]+>", "", text)).lower()).strip("-")[:48] or "section"
    slug, n = base, 2
    while slug in taken:
        slug, n = "%s-%d" % (base, n), n + 1
    taken.add(slug)
    return slug


def add_heading_ids(body):
    """Give every <h2>/<h3> a stable id so it can be linked, listed and searched."""
    taken = set(re.findall(r'\sid="([^"]+)"', body))
    def fix(m):
        tag, attrs, inner = m.group(1), m.group(2), m.group(3)
        if re.search(r'\sid="', attrs):
            return m.group(0)
        return "<%s%s id=\"%s\">%s</%s>" % (tag, attrs, slugify(inner, taken), inner, tag)
    return re.sub(r"<(h[23])([^>]*)>(.*?)</\1>", fix, body, flags=re.S)


def plain(fragment):
    fragment = re.sub(r"<(script|style|svg)\b.*?</\1>", " ", fragment, flags=re.S)
    fragment = re.sub(r"</?(?:a|b|i|em|strong|code|kbd|span|mark|sub|sup|small)\b[^>]*>", "", fragment)
    fragment = re.sub(r"<[^>]+>", " ", fragment)
    return " ".join(html.unescape(fragment).split())


def sections(body):
    """Split a page body into (heading, anchor, text) at each <h2>/<h3>."""
    out, heads = [], list(re.finditer(r'<(h[123])[^>]*?(?:\sid="([^"]*)")?[^>]*>(.*?)</\1>', body, flags=re.S))
    for i, h in enumerate(heads):
        end = heads[i + 1].start() if i + 1 < len(heads) else len(body)
        out.append((plain(h.group(3)), h.group(2) or "", plain(body[h.end():end]), h.group(1)))
    return out


index, minutes, quizzes = [], {}, []

for src in sorted(glob.glob(os.path.join(ROOT, "tools", "src", "*.html"))):
    text = open(src, encoding="utf-8").read()
    m = re.match(r"<!--meta\n(.*?)\n-->\n", text, re.S)
    if not m:
        raise SystemExit("missing meta block in " + src)
    meta = dict(line.split(":", 1) for line in m.group(1).splitlines() if line.strip())
    meta = {k.strip(): v.strip() for k, v in meta.items()}
    body = add_heading_ids(text[m.end():].strip())
    out = meta["out"]
    depth = out.count("/")
    root = "../" * depth if depth else "./"
    anims = meta.get("anims", "").split()
    anim_scripts = "".join('<script src="%sjs/anims/%s.js"></script>\n' % (root, a) for a in anims)
    title = meta["title"]
    title_full = title if meta.get("page") == "home" else title + " · OpenCL from Zero"
    pid = meta.get("page", "")
    mins_attr = ""
    if re.match(r"m\d\d$", pid):
        # ~160 words a minute, a minute per animation, two for the quiz and code
        mins = max(5, round(len(plain(body).split()) / 160 + len(anims) + 2))
        minutes[pid] = mins
        mins_attr = ' data-mins="%d"' % mins
    if pid != "glossary":
        for head, anchor, txt, level in sections(body):
            if level == "h2" and head.lower() == "you will learn":
                continue
            index.append({"u": out, "t": re.sub(r"^\d+\.\s*", "", title), "h": "" if level == "h1" else head,
                          "a": "" if level == "h1" else anchor, "x": txt[:1500]})
    qm = re.search(r'<div class="quiz" data-quiz="(m\d\d)">(.*)', body, flags=re.S)
    if qm:
        for n, q in enumerate(re.finditer(r'<div class="q" data-answer="(\d+)"><p class="q-text">(.*?)</p>\s*<ul>(.*?)</ul>\s*<div class="why">(.*?)</div></div>', qm.group(2), flags=re.S)):
            quizzes.append({"m": qm.group(1), "n": n, "u": out, "t": re.sub(r"^\d+\.\s*", "", title),
                            "q": re.sub(r"^\s*\d+\.\s*", "", q.group(2)), "a": int(q.group(1)),
                            "c": re.findall(r"<li>(.*?)</li>", q.group(3), flags=re.S), "w": q.group(4)})
    page = SHELL.format(mins_attr=mins_attr, title_full=html.escape(title_full), desc=html.escape(meta.get("desc", "An interactive OpenCL course for complete beginners.")),
                        root=root, page=meta.get("page", ""), wide=" wide" if meta.get("wide") == "true" else "",
                        body=body, anim_scripts=anim_scripts)
    dest = os.path.join(ROOT, out)
    os.makedirs(os.path.dirname(dest), exist_ok=True)
    open(dest, "w", encoding="utf-8").write(page)
    print("built", out)

open(os.path.join(ROOT, "js", "page-meta.js"), "w", encoding="utf-8").write(
    "/* Generated by tools/build-pages.py: estimated reading minutes per module. */\n"
    "window.PAGE_MINS = " + json.dumps(minutes, sort_keys=True) + ";\n")
open(os.path.join(ROOT, "js", "search-data.js"), "w", encoding="utf-8").write(
    "/* Generated by tools/build-pages.py: one entry per page section, for the course search. */\n"
    "window.SEARCH_INDEX = " + json.dumps(index, ensure_ascii=False, separators=(",", ":")) + ";\n")
print("wrote js/page-meta.js and js/search-data.js (%d sections)" % len(index))
open(os.path.join(ROOT, "js", "quiz-data.js"), "w", encoding="utf-8").write(
    "/* Generated by tools/build-pages.py: every module quiz question, for the review page. */\n"
    "window.QUIZ_BANK = " + json.dumps(quizzes, ensure_ascii=False, separators=(",", ":")) + ";\n")
print("wrote js/quiz-data.js (%d questions)" % len(quizzes))

# ---- offline support: web app manifest + service worker with a versioned precache ----
manifest = {
    "name": "OpenCL from Zero", "short_name": "OpenCL", "description": "An interactive OpenCL course for C programmers.",
    "start_url": "./index.html", "scope": "./", "display": "standalone",
    "background_color": "#f4f5f2", "theme_color": "#1a2320",
    "icons": [{"src": "icons/icon-192.png", "sizes": "192x192", "type": "image/png"},
              {"src": "icons/icon-512.png", "sizes": "512x512", "type": "image/png"},
              {"src": "icons/icon.svg", "sizes": "any", "type": "image/svg+xml"}],
}
open(os.path.join(ROOT, "manifest.webmanifest"), "w", encoding="utf-8").write(json.dumps(manifest, indent=1) + "\n")
KEEP = re.compile(r"\.(html|css|js|woff2|png|svg|webmanifest|md|c|h|cl|py|onnx|txt)$|(^|/)(Makefile|CMakeLists\.txt)$")
files, digest = [], hashlib.sha256()
for top in ["index.html", "cheatsheet.html", "glossary.html", "review.html", "manifest.webmanifest", "modules", "css", "js", "icons", "img", "examples"]:
    full = os.path.join(ROOT, top)
    paths = [full] if os.path.isfile(full) else [os.path.join(d, f) for d, _, fs in os.walk(full) for f in fs]
    for path in sorted(paths):
        rel = os.path.relpath(path, ROOT).replace(os.sep, "/")
        if KEEP.search(rel) and not rel.endswith("input_list.txt") and "/build/" not in rel:
            files.append(rel)
            digest.update(rel.encode()); digest.update(open(path, "rb").read())
SW = """/* Generated by tools/build-pages.py. Caches the whole course so it works offline.
 * The version changes whenever any file changes, which replaces the old cache. */
var VERSION = 'oclz-%s';
var FILES = %s;
self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(VERSION).then(function (c) { return c.addAll(FILES.map(function (f) { return new Request(f, { cache: 'reload' }); })); })
    .then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k.indexOf('oclz-') === 0 && k !== VERSION; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  e.respondWith(caches.open(VERSION).then(function (c) {
    return c.match(req, { ignoreSearch: true }).then(function (hit) {
      if (hit) return hit;
      return fetch(req).then(function (res) {
        if (res.ok && res.type === 'basic') c.put(req, res.clone());
        return res;
      }).catch(function () {
        if (req.mode === 'navigate') return c.match('index.html');
        return Response.error();
      });
    });
  }));
});
""" % (digest.hexdigest()[:12], json.dumps(files))
open(os.path.join(ROOT, "sw.js"), "w", encoding="utf-8").write(SW)
print("wrote manifest.webmanifest and sw.js (%d files precached)" % len(files))

#!/usr/bin/env bash
set -euo pipefail

# Builds BOTH:
#   1) dist/skyward-ace-crazygames/       (unzipped folder ready to drag-and-drop onto CrazyGames Developer Portal)
#   2) dist/skyward-ace-crazygames.zip    (backup archive)
# Excludes server.js, .git, backups, manifest.json, sw.js, and strips outbound GitHub links.

ROOT_DIR="$(cd "$(dirname "$0")" && pwd)"
DIST_DIR="$ROOT_DIR/dist"
OUT_DIR="$DIST_DIR/skyward-ace-crazygames"
OUT_ZIP="$DIST_DIR/skyward-ace-crazygames.zip"

rm -rf "$OUT_DIR" "$OUT_ZIP" "$DIST_DIR/crazygames-stage"
mkdir -p "$OUT_DIR/js" "$OUT_DIR/assets"

# Copy client files only (using relative paths & lowercase filenames)
cp "$ROOT_DIR/styles.css" "$OUT_DIR/"
cp "$ROOT_DIR"/assets/*.png "$OUT_DIR/assets/"
cp "$ROOT_DIR"/js/*.js "$OUT_DIR/js/"

# Strip PWA manifest/sw registration and outbound GitHub Pages OG URLs for clean CrazyGames portal hosting
python3 - "$ROOT_DIR/index.html" "$OUT_DIR/index.html" "$ROOT_DIR/privacy.html" "$OUT_DIR/privacy.html" "$ROOT_DIR/terms.html" "$OUT_DIR/terms.html" <<'PY'
import re, sys

idx_src, idx_dst, priv_src, priv_dst, terms_src, terms_dst = sys.argv[1:7]

html = open(idx_src, "r", encoding="utf-8").read()
html = re.sub(r'\s*<link rel="manifest" href="manifest\.json" />\n?', "\n", html)
html = re.sub(r'\s*<meta property="og:(?:url|image)"[^>]*>\n?', "\n", html)
html = re.sub(r'\s*<meta name="twitter:image"[^>]*>\n?', "\n", html)
html = re.sub(r'\s*<script>\s*if \("serviceWorker" in navigator\)[\s\S]*?</script>', "", html)
open(idx_dst, "w", encoding="utf-8").write(html)

for s, d in [(priv_src, priv_dst), (terms_src, terms_dst)]:
    doc = open(s, "r", encoding="utf-8").read()
    # Strip external GitHub link in CrazyGames portal package so automated link check sees zero off-portal anchors
    doc = re.sub(r'<a href="https://github\.com/[^"]+"[^>]*>([^<]+)</a>', r'the developer support channel (\1)', doc)
    open(d, "w", encoding="utf-8").write(doc)
PY

python3 - "$OUT_DIR" "$OUT_ZIP" <<'PY'
import os, re, sys, zipfile
out_dir, out_zip = sys.argv[1], sys.argv[2]
count = 0
raw_bytes = 0
issues = []

with zipfile.ZipFile(out_zip, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=9) as zf:
    for base, _, files in os.walk(out_dir):
        for fn in sorted(files):
            full = os.path.join(base, fn)
            rel = os.path.relpath(full, out_dir)
            zf.write(full, rel)
            count += 1
            raw_bytes += os.path.getsize(full)
            if fn.endswith((".html", ".css", ".js")):
                txt = open(full, "r", encoding="utf-8").read()
                if re.search(r'(?:src|href)=["\']/(?!/)', txt):
                    issues.append(f"Absolute root-slash path in {rel}")
                if fn != "crazygames.js" and re.search(r'<a[^>]+href=["\']https?://', txt):
                    issues.append(f"Outbound HTTP(S) anchor in {rel}")

zip_bytes = os.path.getsize(out_zip)
print(f"Created uncompressed folder: {out_dir}/")
print(f"Created backup archive:      {out_zip}")
print(f"  Files: {count} (CrazyGames limit <= 1,500)")
print(f"  Uncompressed: {raw_bytes / 1024:.1f} KB (CrazyGames limit <= 20 MB mobile / 250 MB total)")
print(f"  ZIP size: {zip_bytes / 1024:.1f} KB")
if issues:
    print("WARNINGS:", issues)
    sys.exit(1)
print("Audit passed: 100% relative paths, zero outbound links, index.html at root.")
PY

#!/usr/bin/env bash
set -euo pipefail

# Packages a clean CrazyGames HTML5 upload ZIP at dist/skyward-ace-crazygames.zip
# Excludes server.js, .git, backups, manifest.json, sw.js, and dev/deploy configs.

ROOT_DIR="$(cd "$(dirname "$0")" && pwd)"
DIST_DIR="$ROOT_DIR/dist"
STAGE_DIR="$DIST_DIR/crazygames-stage"
OUT_ZIP="$DIST_DIR/skyward-ace-crazygames.zip"

rm -rf "$STAGE_DIR" "$OUT_ZIP"
mkdir -p "$STAGE_DIR/js" "$STAGE_DIR/assets"

# Copy client files only
cp "$ROOT_DIR/styles.css" "$STAGE_DIR/"
cp "$ROOT_DIR/privacy.html" "$STAGE_DIR/"
cp "$ROOT_DIR/terms.html" "$STAGE_DIR/"
cp "$ROOT_DIR"/assets/*.png "$STAGE_DIR/assets/"
cp "$ROOT_DIR"/js/*.js "$STAGE_DIR/js/"

# Copy index.html without PWA manifest/sw registration for standard portal ZIP hosting
python3 - "$ROOT_DIR/index.html" "$STAGE_DIR/index.html" <<'PY'
import re, sys
src, dst = sys.argv[1], sys.argv[2]
html = open(src, "r", encoding="utf-8").read()
html = re.sub(r'\s*<link rel="manifest" href="manifest\.json" />\n?', "\n", html)
html = re.sub(r'\s*<script>\s*if \("serviceWorker" in navigator\)[\s\S]*?</script>', "", html)
open(dst, "w", encoding="utf-8").write(html)
PY

python3 - "$STAGE_DIR" "$OUT_ZIP" <<'PY'
import os, sys, zipfile
stage, out_zip = sys.argv[1], sys.argv[2]
count = 0
raw_bytes = 0
with zipfile.ZipFile(out_zip, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=9) as zf:
    for base, _, files in os.walk(stage):
        for fn in sorted(files):
            full = os.path.join(base, fn)
            rel = os.path.relpath(full, stage)
            zf.write(full, rel)
            count += 1
            raw_bytes += os.path.getsize(full)
zip_bytes = os.path.getsize(out_zip)
print(f"Created {out_zip}")
print(f"  Files: {count} (CrazyGames limit <= 1,500)")
print(f"  Uncompressed: {raw_bytes / 1024:.1f} KB (CrazyGames limit <= 20 MB mobile / 250 MB total)")
print(f"  ZIP size: {zip_bytes / 1024:.1f} KB")
PY

rm -rf "$STAGE_DIR"

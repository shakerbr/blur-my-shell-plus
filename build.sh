#!/usr/bin/env bash
set -euo pipefail

UUID="blur-my-shell-plus@shakerbr"
REPO_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
OUT_DIR="$REPO_DIR/dist"
STAGE_DIR="$(mktemp -d)"
ZIP_PATH="$OUT_DIR/${UUID}.shell-extension.zip"

trap 'rm -rf "$STAGE_DIR"' EXIT

command -v glib-compile-schemas >/dev/null 2>&1 || {
    echo "ERROR: glib-compile-schemas not found." >&2
    exit 1
}
command -v zip >/dev/null 2>&1 || {
    echo "ERROR: zip not found." >&2
    exit 1
}

cp -a "$REPO_DIR/src/." "$STAGE_DIR/"
glib-compile-schemas --strict "$STAGE_DIR/schemas/"

mkdir -p "$OUT_DIR"
rm -f "$ZIP_PATH"
(cd "$STAGE_DIR" && zip -qr "$ZIP_PATH" .)

echo "Built: $ZIP_PATH"

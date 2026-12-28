#!/bin/bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
SRC="$ROOT/.next-native"
DST="$ROOT/ios/NatureLens/Web"

if [[ ! -f "$SRC/mobile/index.html" ]]; then
  echo "Missing $SRC/mobile/index.html. Run: npm run native:web:build" >&2
  exit 1
fi

rm -rf "$DST"
mkdir -p "$DST"
ditto "$SRC" "$DST"
echo "Copied native web export to $DST"

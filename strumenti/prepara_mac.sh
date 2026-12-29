#!/bin/sh
# Costruisce fuori da Google Drive: node_modules e dist restano nella cache.
set -e
Q="$(cd "$(dirname "$0")/.." && pwd)"; L="$HOME/Library/Caches/112-emergency-assistance/lavoro"
mkdir -p "$L"
rsync -a --delete --exclude node_modules --exclude dist --exclude .git --exclude assets --exclude .DS_Store "$Q/" "$L/"
cd "$L"
if [ ! -d node_modules ] || [ package-lock.json -nt node_modules ]; then [ -f package-lock.json ] && npm ci --no-audit --no-fund || npm install --no-audit --no-fund; fi
npm run build

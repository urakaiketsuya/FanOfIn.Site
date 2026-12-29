#!/usr/bin/env bash
set -euo pipefail
# The sparse checkout sits inside the candidate workspace. Use its installed
# dependencies but resolve @gatcg/shared to the historical client's own code.
root=$PWD
cd "${1:?Expected a fresh sparse checkout of the pre-PWA client}"
mkdir -p node_modules/@gatcg
ln -s ../../shared node_modules/@gatcg/shared
ln -s "$root/data" data
cd app
# The rollback server supplies identical data to both releases. Only the HTML
# and hashed chunks are needed here, so skip copying the full public tree.
node --input-type=module -e 'import { build } from "vite"; await build({ build: { copyPublicDir: false, reportCompressedSize: false } })'
test -s dist/index.html
test ! -e dist/sw.js

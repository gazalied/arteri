#!/usr/bin/env bash
set -euo pipefail
# Requires Emscripten 4.0.20 (emcmake on PATH), cmake >=3.21, ninja, git.
# Run from the project root. No external optimization solvers are required.
TASK_ROOT=$(pwd)
TASK_BUILD=$(mktemp -d)
git clone --recurse-submodules https://github.com/ad-freiburg/loom.git "$TASK_BUILD/source"
git -C "$TASK_BUILD/source" checkout 1e4757838104d1e4d22186c9b77d5fc4b98681a0
git -C "$TASK_BUILD/source" submodule update --init --recursive
git -C "$TASK_BUILD/source" apply "$TASK_ROOT/legacy/loom/loom-wasm.patch"
emcmake cmake -S "$TASK_BUILD/source" -B "$TASK_BUILD/build" -G Ninja \
  -DCMAKE_BUILD_TYPE=Release -DCMAKE_POLICY_VERSION_MINIMUM=3.5 \
  -DCMAKE_EXE_LINKER_FLAGS='-O2 -fexceptions -sMODULARIZE=1 -sEXPORT_NAME=createLoom -sENVIRONMENT=web,worker,node -sINVOKE_RUN=0 -sEXIT_RUNTIME=1 -sALLOW_MEMORY_GROWTH=1 -sINITIAL_MEMORY=33554432 -sMAXIMUM_MEMORY=1073741824 -sSTACK_SIZE=8388608 -sEXPORTED_RUNTIME_METHODS=FS,callMain -sDISABLE_EXCEPTION_CATCHING=0 -sEXPORT_EXCEPTION_HANDLING_HELPERS=1'
cmake --build "$TASK_BUILD/build" --target gtfs2graph topo loom octi transitmap -j 4
mkdir -p "$TASK_ROOT/legacy/loom/engine"
for tool in gtfs2graph topo loom octi transitmap; do
  cp "$TASK_BUILD/build/$tool.js" "$TASK_BUILD/build/$tool.wasm" "$TASK_ROOT/legacy/loom/engine/"
done
echo "Engine files copied to legacy/loom/engine. Source retained at $TASK_BUILD/source"

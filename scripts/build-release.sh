#!/usr/bin/env bash
# NSH 本地发布构建脚本：先执行 nsh check 与 curio-native Rust 单测，再经 nsh package 输出目标平台安装包。
set -euo pipefail
cd "$(dirname "$0")/.."

TARGET="${1:-macos}"
VERSION="$(node -e "console.log(JSON.parse(require('fs').readFileSync('nsh.json','utf8')).version)")"

node scripts/lint-static.mjs
nsh check
cargo test --manifest-path ext/curio-native/Cargo.toml

if [ "$TARGET" = "macos" ]; then
  nsh package --target macos --arch arm64 --app-version "$VERSION" --sign - -o dist/macos
  if [ "${SKIP_PERF_GATE:-0}" != "1" ]; then
    node scripts/perf-gate.mjs --app "dist/macos/Curio.app" --seed-items 10000
  fi
  mkdir -p dist/releases
  bash scripts/package-dmg.sh "dist/macos/Curio.app" "dist/releases/curio-${VERSION}-macos-arm64.dmg" "Curio"
  (cd dist/releases && shasum -a 256 "curio-${VERSION}-macos-arm64.dmg" > "curio-${VERSION}-macos-arm64.dmg.sha256")
else
  if [ "${SKIP_PERF_GATE:-0}" != "1" ]; then
    node scripts/perf-gate.mjs --rust-only
  fi
  nsh package --target "$TARGET" --app-version "$VERSION" -o "dist/$TARGET"
fi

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
else
  nsh package --target "$TARGET" --app-version "$VERSION" -o "dist/$TARGET"
fi

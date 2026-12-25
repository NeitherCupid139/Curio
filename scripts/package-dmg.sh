#!/usr/bin/env bash
# 构建带 Retina 背景图、精密图标定位与自定义卷标的 macOS DMG 安装包。
# 优先复用开源 create-dmg（若已安装），否则回退 macOS 原生 hdiutil + tiffutil + Finder AppleScript。
# 用法：scripts/package-dmg.sh <Curio.app 路径> <输出 .dmg 路径> [卷名，默认 Curio]
set -euo pipefail

APP_PATH="${1:?missing Curio.app path}"
DMG_OUT="${2:?missing output .dmg path}"
VOL_NAME="${3:-Curio}"

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
BG_1X="$ROOT_DIR/assets/dmg-background.png"
BG_2X="$ROOT_DIR/assets/dmg-background@2x.png"
APP_ICNS="$APP_PATH/Contents/Resources/AppIcon.icns"

# 与 assets/dmg-background.png (680×420 / @2x 1360×840) 左右金属凹槽中心实测对齐
WIN_W=680
WIN_H=420
ICON_SIZE=112
APP_X=196
APP_Y=188
APPS_X=481
APPS_Y=188

if [ ! -d "$APP_PATH" ]; then
  echo "::error::未找到应用包: $APP_PATH" >&2
  exit 1
fi
if [ ! -f "$BG_1X" ]; then
  echo "::error::未找到 DMG 背景图: $BG_1X" >&2
  exit 1
fi

mkdir -p "$(dirname "$DMG_OUT")"
rm -f "$DMG_OUT"

WORK_DIR="$(mktemp -d "${TMPDIR:-/tmp}/curio-dmg.XXXXXX")"
MOUNT_DIR=""
cleanup() {
  if [ -n "$MOUNT_DIR" ] && [ -d "$MOUNT_DIR" ]; then
    hdiutil detach "$MOUNT_DIR" -force >/dev/null 2>&1 || true
  fi
  rm -rf "$WORK_DIR"
}
trap cleanup EXIT

# 合并 @1x (72dpi) 与 @2x (144dpi) 为 Retina 多分辨率 TIFF，保证 Finder 高分屏锐利显示
BG_FILE="$WORK_DIR/background.png"
cp "$BG_1X" "$BG_FILE"
if [ -f "$BG_2X" ] && command -v tiffutil >/dev/null 2>&1 && command -v sips >/dev/null 2>&1; then
  cp "$BG_1X" "$WORK_DIR/bg1x.png"
  cp "$BG_2X" "$WORK_DIR/bg2x.png"
  sips -s dpiWidth 72 -s dpiHeight 72 "$WORK_DIR/bg1x.png" >/dev/null
  sips -s dpiWidth 144 -s dpiHeight 144 "$WORK_DIR/bg2x.png" >/dev/null
  if tiffutil -cathidpicheck "$WORK_DIR/bg1x.png" "$WORK_DIR/bg2x.png" -out "$WORK_DIR/background.tiff" >/dev/null 2>&1; then
    BG_FILE="$WORK_DIR/background.tiff"
  fi
fi

# 若系统已安装开源 create-dmg，直接优先使用
if command -v create-dmg >/dev/null 2>&1; then
  STAGE_DIR="$WORK_DIR/stage"
  mkdir -p "$STAGE_DIR"
  cp -R "$APP_PATH" "$STAGE_DIR/Curio.app"
  CREATE_ARGS=(
    --volname "$VOL_NAME"
    --background "$BG_FILE"
    --window-pos 200 120
    --window-size "$WIN_W" "$WIN_H"
    --icon-size "$ICON_SIZE"
    --icon "Curio.app" "$APP_X" "$APP_Y"
    --hide-extension "Curio.app"
    --app-drop-link "$APPS_X" "$APPS_Y"
    --no-internet-enable
  )
  if [ -f "$APP_ICNS" ]; then
    CREATE_ARGS+=(--volicon "$APP_ICNS")
  fi
  create-dmg "${CREATE_ARGS[@]}" "$DMG_OUT" "$STAGE_DIR"
  exit 0
fi

# 原生回退：UDRW 可写镜像 + 隐藏 .background + Finder AppleScript 精准布局 + UDZO 压缩
STAGE_DIR="$WORK_DIR/stage"
mkdir -p "$STAGE_DIR/.background"
cp -R "$APP_PATH" "$STAGE_DIR/Curio.app"
ln -s /Applications "$STAGE_DIR/Applications"
BG_BASENAME="$(basename "$BG_FILE")"
cp "$BG_FILE" "$STAGE_DIR/.background/$BG_BASENAME"
if [ -f "$APP_ICNS" ]; then
  cp "$APP_ICNS" "$STAGE_DIR/.VolumeIcon.icns"
fi

RW_DMG="$WORK_DIR/rw.dmg"
hdiutil create \
  -volname "$VOL_NAME" \
  -srcfolder "$STAGE_DIR" \
  -ov \
  -format UDRW \
  -fs HFS+ \
  "$RW_DMG" >/dev/null

MOUNT_DIR="$(hdiutil attach -readwrite -noverify -noautoopen "$RW_DMG" | awk '/\/Volumes\//{for(i=3;i<=NF;i++) printf "%s%s", $i, (i<NF?" ":""); print ""}' | tail -n 1)"
if [ -z "$MOUNT_DIR" ] || [ ! -d "$MOUNT_DIR" ]; then
  echo "::error::无法挂载临时 DMG 卷" >&2
  exit 1
fi
ACTUAL_VOL="$(basename "$MOUNT_DIR")"

# 设置自定义卷图标标记与隐藏背景目录
if [ -f "$MOUNT_DIR/.VolumeIcon.icns" ] && command -v SetFile >/dev/null 2>&1; then
  SetFile -c icnC "$MOUNT_DIR/.VolumeIcon.icns" 2>/dev/null || true
  SetFile -a C "$MOUNT_DIR" 2>/dev/null || true
fi
chflags hidden "$MOUNT_DIR/.background" 2>/dev/null || true

# 通过 Finder 写入 .DS_Store（图标视图、无工具栏/状态栏、680×420 内容区、双槽中心坐标与 Retina 背景）
osascript <<EOF
tell application "Finder"
  tell disk "$ACTUAL_VOL"
    open
    delay 1
    set current view of container window to icon view
    set toolbar visible of container window to false
    set statusbar visible of container window to false
    set the bounds of container window to {200, 120, $((200 + WIN_W)), $((120 + WIN_H + 28))}
    set viewOpts to the icon view options of container window
    set arrangement of viewOpts to not arranged
    set icon size of viewOpts to $ICON_SIZE
    set text size of viewOpts to 12
    set background picture of viewOpts to file ".background:$BG_BASENAME"
    set position of item "Curio.app" of container window to {$APP_X, $APP_Y}
    set position of item "Applications" of container window to {$APPS_X, $APPS_Y}
    close
    open
    update without registering applications
    delay 2
    close
  end tell
end tell
EOF

sync
hdiutil detach "$MOUNT_DIR" >/dev/null
MOUNT_DIR=""

hdiutil convert "$RW_DMG" \
  -format UDZO \
  -imagekey zlib-level=9 \
  -o "$DMG_OUT" >/dev/null

echo "Packaged styled macOS DMG: $DMG_OUT"

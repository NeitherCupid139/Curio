// [INPUT]: 依赖 nsh 的 effect/Image/platform/signal/Text/token/View、nsh/desktop 的 Application/Menu/Tray/Window/displays、curio-native 的 CurioNative、assets/tray-icon.svg、./window-state 与 ../i18n
// [OUTPUT]: 导出 DesktopShell（macOS 原生顶部应用菜单栏 + 菜单栏常驻 Tray + 紧贴屏幕顶部零缝隙的 macOS 刘海灵动岛，支持拖放/粘贴/截图/选图直通 CurioStore 入库）
// [POS]: curio/native 的桌面驻留壳层，由 App.tsx 挂载在主工作台旁；全部入库动作统一复用 CurioStore，确保入库/去重/落盘/自动 AI 分类一次闭环。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { effect, Image, platform, signal, Text, token, View } from "nsh";
import { Application, displays, Menu, Tray, Window } from "nsh/desktop";
import { CurioNative } from "curio-native";
import trayIcon from "../../assets/tray-icon.svg";
import { Icon } from "../../components/ui/icon";
import { locale, t } from "../i18n";
import {
  focusMainWindow,
  isMainWindowInBackground,
  recentThumbUris,
  requestCheckUpdates,
  requestOpenImport,
  requestOpenSettings,
  requestQuickJump,
  requestToggleSidebar,
  runStoreCaptureRegion,
  runStoreClipboardImport,
  runStoreDropImport,
  runStorePickFiles,
} from "./window-state";

const FAN_ROTATIONS = ["-12deg", "0deg", "12deg"] as const;
const FAN_OFFSETS = [-14, 0, 14] as const;
const FAN_TOP = [3, 0, 4] as const;

const ISLAND_W = 412;
const SENSOR_W = 240;

function notchMetrics() {
  const list = displays();
  const primary = list.find((d) => d.primary) ?? list[0];
  const cutout = primary?.cutouts?.[0];
  const notchH = cutout?.size.height ?? 0;
  // Content sits cleanly below the physical camera notch (or 10px top inset on non-notch screens),
  // while the black island body itself attaches flush to y = 0 with zero gap at the top edge.
  const contentTopPad = notchH > 0 ? notchH + 6 : 10;
  const sensorH = notchH > 0 ? Math.max(notchH, 34) : 28;
  const contentH = 92;
  const islandH = contentTopPad + contentH;
  const cx = cutout
    ? cutout.origin.x + cutout.size.width / 2
    : primary
      ? primary.bounds.origin.x + primary.bounds.size.width / 2
      : 720;
  const topY = primary?.bounds.origin.y ?? 0;
  return {
    x: Math.round(cx - ISLAND_W / 2),
    y: Math.round(topY),
    contentTopPad,
    sensorH,
    islandH,
  };
}

export function DesktopShell() {
  const isMac = platform.os === "macos";
  const expanded = signal(false);
  const dragOver = signal(false);
  const statusText = signal("");
  let flashTimer: ReturnType<typeof setTimeout> | null = null;
  let collapseTimer: ReturnType<typeof setTimeout> | null = null;
  let modalBusy = false;

  const cancelCollapse = () => {
    if (collapseTimer) {
      clearTimeout(collapseTimer);
      collapseTimer = null;
    }
  };

  const hideIslandNow = () => {
    cancelCollapse();
    dragOver.set(false);
    expanded.set(false);
    Window.get("curio-notch")?.hide();
  };

  const scheduleCollapse = (delayMs = 260) => {
    cancelCollapse();
    collapseTimer = setTimeout(() => {
      if (dragOver()) return;
      expanded.set(false);
      // Keep window ordered out after the close transition settles.
      setTimeout(() => {
        if (!expanded() && !dragOver()) {
          Window.get("curio-notch")?.hide();
        }
      }, 240);
    }, delayMs);
  };

  const flash = (msg: string) => {
    statusText.set(msg);
    if (flashTimer) clearTimeout(flashTimer);
    if (!msg) return;
    flashTimer = setTimeout(() => {
      statusText.set("");
      if (!dragOver()) scheduleCollapse(320);
    }, 1300);
  };

  const focusMain = () => {
    hideIslandNow();
    focusMainWindow();
  };

  const handleCapture = async () => {
    if (modalBusy) return;
    modalBusy = true;
    try {
      // Hide screenSaver-level notch island first so macOS interactive screencapture UI is unobstructed.
      hideIslandNow();
      await new Promise((r) => setTimeout(r, 140));
      const count = await runStoreCaptureRegion();
      if (count > 0 && isMac && isMainWindowInBackground()) {
        expanded.set(true);
        Window.get("curio-notch")?.show();
        flash(t("toast.imported", { count }));
      }
    } finally {
      modalBusy = false;
    }
  };

  const handlePickFiles = async () => {
    if (modalBusy) return;
    modalBusy = true;
    try {
      hideIslandNow();
      await new Promise((r) => setTimeout(r, 80));
      const count = await runStorePickFiles();
      if (count > 0 && isMac && isMainWindowInBackground()) {
        expanded.set(true);
        Window.get("curio-notch")?.show();
        flash(t("toast.imported", { count }));
      }
    } finally {
      modalBusy = false;
    }
  };

  const handlePaste = async () => {
    if (modalBusy) return;
    modalBusy = true;
    try {
      cancelCollapse();
      const count = await runStoreClipboardImport();
      flash(count > 0 ? t("toast.imported", { count }) : t("toast.clipboardNoContent"));
    } finally {
      modalBusy = false;
    }
  };

  const handleDropUris = async (uris: string[]) => {
    dragOver.set(false);
    cancelCollapse();
    if (!uris || uris.length === 0) return;
    const count = await runStoreDropImport(uris);
    flash(count > 0 ? t("toast.imported", { count }) : t("toast.noSupportedImage"));
  };

  // 仅当主窗口处于后台/隐藏状态时注册原生 NSEvent 鼠标准入/移出监听（零轮询、0.00% 空闲 CPU）
  effect(() => {
    if (!isMac) return;
    const inBg = isMainWindowInBackground();
    const isOpen = expanded();
    if (!inBg) {
      CurioNative.setNotchSensor(false, 0, 0, 0, 0);
      return;
    }
    const gm = notchMetrics();
    const cx = gm.x + ISLAND_W / 2;
    const halfW = isOpen ? ISLAND_W / 2 + 16 : SENSOR_W / 2;
    const maxY = gm.y + (isOpen ? gm.islandH + 16 : gm.sensorH + 8);
    CurioNative.setNotchSensor(true, cx - halfW, cx + halfW, gm.y - 2, maxY);
  });

  effect(() => {
    if (!isMac) return;
    if (!isMainWindowInBackground()) {
      hideIslandNow();
      return;
    }

    let cancelled = false;
    let openTimer: ReturnType<typeof setTimeout> | null = null;
    let lastInside = false;
    let seq = 0;

    const cancelOpen = () => {
      if (openTimer) {
        clearTimeout(openTimer);
        openTimer = null;
      }
    };

    void (async () => {
      while (!cancelled) {
        let packed = 0;
        try {
          packed = Number(await CurioNative.waitNotchState(seq)) || 0;
        } catch {
          return;
        }
        if (cancelled) break;
        const nextSeq = Math.floor(packed / 2);
        const inside = packed % 2 === 1;
        if (nextSeq <= seq) continue;
        seq = nextSeq;
        lastInside = inside;
        if (modalBusy) continue;

        if (inside) {
          cancelCollapse();
          if (!expanded() && !openTimer) {
            openTimer = setTimeout(() => {
              openTimer = null;
              if (!cancelled && lastInside && !modalBusy) {
                expanded.set(true);
                Window.get("curio-notch")?.show();
              }
            }, 50);
          }
        } else {
          cancelOpen();
          if (expanded() && !dragOver() && !collapseTimer) {
            scheduleCollapse();
          }
        }
      }
    })();

    return () => {
      cancelled = true;
      cancelOpen();
      CurioNative.setNotchSensor(false, 0, 0, 0, 0);
    };
  });

  // 常驻模式：关闭主窗口时保持菜单栏与灵动岛在线；Dock reopen 重新唤起主窗
  effect(() => {
    Application.setQuitMode("explicit");
    const offReopen = Application.on("reopen", () => {
      focusMain();
    });
    return () => {
      offReopen();
    };
  });

  // 原生 macOS 顶部应用菜单栏（含「关于 Curio」「检查更新…」「设置… ⌘,」与标准文件/编辑/视图/窗口菜单）
  effect(() => {
    const isZh = locale().startsWith("zh");
    Menu.setApplicationMenu([
      {
        label: "Curio",
        submenu: [
          { role: "about" },
          {
            label: isZh ? "检查更新…" : "Check for Updates…",
            onSelect: () => requestCheckUpdates(),
          },
          { type: "separator" },
          {
            label: isZh ? "设置…" : "Settings…",
            shortcut: "mod+,",
            onSelect: () => requestOpenSettings("library"),
          },
          { type: "separator" },
          { role: "hide" },
          { role: "hideOthers" },
          { role: "showAll" },
          { type: "separator" },
          { role: "quit" },
        ],
      },
      {
        label: isZh ? "文件" : "File",
        submenu: [
          {
            label: isZh ? "导入素材…" : "Import Assets…",
            shortcut: "mod+o",
            onSelect: () => requestOpenImport(),
          },
          {
            label: isZh ? "区域截图入库" : "Capture Region",
            onSelect: () => void handleCapture(),
          },
          {
            label: isZh ? "粘贴剪贴板入库" : "Paste from Clipboard",
            onSelect: () => void handlePaste(),
          },
          { type: "separator" },
          { role: "close" },
        ],
      },
      {
        label: isZh ? "编辑" : "Edit",
        submenu: [
          { role: "undo" },
          { role: "redo" },
          { type: "separator" },
          { role: "cut" },
          { role: "copy" },
          { role: "paste" },
          { role: "selectAll" },
        ],
      },
      {
        label: isZh ? "视图" : "View",
        submenu: [
          {
            label: isZh ? "快速跳转与搜索…" : "Quick Jump & Search…",
            shortcut: "mod+j",
            onSelect: () => requestQuickJump(),
          },
          {
            label: isZh ? "切换侧边栏" : "Toggle Sidebar",
            onSelect: () => requestToggleSidebar(),
          },
          { type: "separator" },
          { role: "toggleFullScreen" },
        ],
      },
      {
        label: isZh ? "窗口" : "Window",
        submenu: [
          { role: "minimize" },
          { role: "zoom" },
          { type: "separator" },
          {
            label: isZh ? "打开 Curio 主窗口" : "Show Curio Window",
            onSelect: () => focusMain(),
          },
        ],
      },
    ]);
    return () => {
      Menu.setApplicationMenu(null);
    };
  });

  // 1:1 复刻原版 Curio 菜单栏模板图标与右键菜单（含设置与检查更新入口）
  effect(() => {
    const isZh = locale().startsWith("zh");
    Tray.set({
      icon: trayIcon,
      tooltip: "Curio — 视觉参考素材库",
      onClick: () => focusMain(),
      menu: [
        { label: isZh ? "打开 Curio 主窗口" : "Open Curio", onSelect: () => focusMain() },
        { type: "separator" },
        { label: isZh ? "粘贴剪贴板入库" : "Paste from Clipboard", onSelect: () => void handlePaste() },
        { label: isZh ? "区域截图入库" : "Capture Region", onSelect: () => void handleCapture() },
        { label: isZh ? "导入文件…" : "Import Files…", onSelect: () => void handlePickFiles() },
        { type: "separator" },
        { label: isZh ? "检查更新…" : "Check for Updates…", onSelect: () => requestCheckUpdates() },
        { label: isZh ? "设置…" : "Settings…", onSelect: () => requestOpenSettings("library") },
        { type: "separator" },
        { label: isZh ? "退出 Curio" : "Quit Curio", role: "quit" },
      ],
    });
    return () => {
      Tray.set(null);
    };
  });

  if (!isMac) {
    return null;
  }

  const m = notchMetrics();

  return (
    <Window
      id="curio-notch"
      kind="panel"
      level="screenSaver"
      frame="none"
      transparent
      backdrop="none"
      shadow={false}
      resizable={false}
      movable={false}
      closable={false}
      minimizable={false}
      maximizable={false}
      focusable={false}
      activate={false}
      pointerEvents={expanded() || dragOver() ? "auto" : "none"}
      workspaces="all"
      defaultPosition={{ x: m.x, y: m.y }}
      defaultSize={{ width: ISLAND_W, height: m.islandH }}
    >
      <View
        onFileDragEnter={() => {
          dragOver.set(true);
          cancelCollapse();
          expanded.set(true);
        }}
        onFileDragLeave={() => {
          dragOver.set(false);
        }}
        onFileDrop={(e) => {
          void handleDropUris(e.uris);
        }}
        style={{
          width: "100%",
          height: "100%",
          backgroundColor: "transparent",
          alignItems: "center",
          justifyContent: "flex-start",
        }}
      >
        {/* 从屏幕最顶沿 (top: 0) 无缝垂落的纯黑刘海胶囊：顶部无空白、顶角直角融于刘海、底部圆角 */}
        <View
          style={{
            position: "absolute",
            top: 0,
            left: 8,
            width: ISLAND_W - 16,
            height: m.islandH,
            backgroundColor: "#000000",
            borderLeftWidth: 1,
            borderRightWidth: 1,
            borderBottomWidth: 1,
            borderColor: dragOver() ? "#3b82f6" : "rgba(255,255,255,0.12)",
            borderTopLeftRadius: 0,
            borderTopRightRadius: 0,
            borderBottomLeftRadius: 22,
            borderBottomRightRadius: 22,
            paddingTop: m.contentTopPad,
            paddingBottom: 12,
            paddingHorizontal: 14,
            flexDirection: "row",
            alignItems: "center",
            gap: 12,
            opacity: expanded() || dragOver() ? 1 : 0,
            transform: expanded() || dragOver()
              ? [{ translateY: 0 }, { scale: 1 }]
              : [{ translateY: -12 }, { scale: 0.96 }],
            transitionProperty: "transform, opacity",
            transitionDuration: "200ms",
            transitionTimingFunction: "cubic-bezier(0.22, 1, 0.36, 1)",
            overflow: "hidden",
          }}
        >
          {/* 左侧：最近 3 项真实缩略图扇形堆叠预览（拖入文件时高亮为落区提示） */}
          <View
            role="button"
            accessibilityLabel="打开 Curio 主窗口"
            onPress={() => focusMain()}
            style={{
              width: 78,
              height: 68,
              borderRadius: 12,
              backgroundColor: dragOver() ? "rgba(59,130,246,0.22)" : "transparent",
              borderWidth: dragOver() ? 1 : 0,
              borderColor: "#3b82f6",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            {dragOver() ? (
              <Icon name="upload" size={22} color="#60a5fa" />
            ) : expanded() && recentThumbUris().length > 0 ? (
              recentThumbUris().map((uri, idx) => (
                <View
                  style={{
                    position: "absolute",
                    top: 8 + (FAN_TOP[idx] ?? 0),
                    left: 19 + (FAN_OFFSETS[idx] ?? 0),
                    width: 40,
                    height: 50,
                    borderRadius: 7,
                    overflow: "hidden",
                    borderWidth: 1.5,
                    borderColor: "rgba(255,255,255,0.28)",
                    backgroundColor: "#18181b",
                    transform: [{ rotate: FAN_ROTATIONS[idx] ?? "0deg" }],
                    zIndex: idx === 1 ? 3 : idx === 2 ? 2 : 1,
                  }}
                >
                  <Image
                    src={uri}
                    accessibilityLabel=""
                    style={{ width: "100%", height: "100%", objectFit: "cover" }}
                  />
                </View>
              ))
            ) : (
              <View
                style={{
                  width: 44,
                  height: 52,
                  borderRadius: 8,
                  borderWidth: 1,
                  borderColor: "rgba(255,255,255,0.16)",
                  backgroundColor: "rgba(255,255,255,0.06)",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Icon name="images" size={18} color="#a1a1aa" />
              </View>
            )}
          </View>

          {/* 右侧：状态与快捷操作瓦片（拖放 / 截图 / 选图 / 粘贴 / 回主窗） */}
          <View style={{ flex: 1, gap: 8 }}>
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
              <Text style={{ fontSize: 11.5, fontWeight: "600", color: "#fafafa" }}>Curio</Text>
              <Text
                style={{
                  fontSize: 10.5,
                  color: dragOver() ? "#60a5fa" : statusText() ? "#10b981" : "#a1a1aa",
                }}
              >
                {dragOver() ? t("notch.dropNow") : statusText() || t("notch.idle")}
              </Text>
            </View>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
              <View
                role="button"
                accessibilityLabel={t("notch.captureAria")}
                onPress={() => void handleCapture()}
                style={{
                  flex: 1,
                  height: 36,
                  borderRadius: 10,
                  backgroundColor: "rgba(255,255,255,0.11)",
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 4,
                }}
              >
                <Icon name="camera" size={13} color="#f59e0b" />
                <Text style={{ fontSize: 10.5, color: "#fafafa" }}>{t("notch.capture")}</Text>
              </View>
              <View
                role="button"
                accessibilityLabel={t("notch.pickAria")}
                onPress={() => void handlePickFiles()}
                style={{
                  flex: 1,
                  height: 36,
                  borderRadius: 10,
                  backgroundColor: "rgba(255,255,255,0.11)",
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 4,
                }}
              >
                <Icon name="folder-plus" size={13} color="#5393ff" />
                <Text style={{ fontSize: 10.5, color: "#fafafa" }}>{t("notch.pick")}</Text>
              </View>
              <View
                role="button"
                accessibilityLabel={t("notch.pasteAria")}
                onPress={() => void handlePaste()}
                style={{
                  flex: 1,
                  height: 36,
                  borderRadius: 10,
                  backgroundColor: "rgba(255,255,255,0.11)",
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 4,
                }}
              >
                <Icon name="clipboard-paste" size={13} color="#10b981" />
                <Text style={{ fontSize: 10.5, color: "#fafafa" }}>{t("notch.paste")}</Text>
              </View>
              <View
                role="button"
                accessibilityLabel={t("notch.openMainAria")}
                onPress={() => focusMain()}
                style={{
                  width: 34,
                  height: 36,
                  borderRadius: 10,
                  backgroundColor: token("primary"),
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Icon name="home" size={13} color={token("primary-foreground")} />
              </View>
            </View>
          </View>
        </View>
      </View>
    </Window>
  );
}

// [INPUT]: 依赖 nsh 的 effect/platform/signal/Text/View、nsh/desktop 的 Application/Menu/Tray/Window/displays、curio-native 的 CurioNative、assets/tray-icon.svg、components/ui/icon、./window-state 与 ../i18n
// [OUTPUT]: 导出 DesktopShell（macOS 原生顶部应用菜单栏 + 菜单栏常驻 Tray + 全局拖拽自动浮现的屏幕顶部拖拽胶囊，支持本地文件/网页图片/内联二进制拖放直通 CurioStore 入库）
// [POS]: curio/native 的桌面驻留壳层，由 App.tsx 挂载在主工作台旁；非拖拽态零监听开销、胶囊隐藏卸载子树，全部入库动作统一复用 CurioStore。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { effect, platform, signal, Text, View } from "nsh";
import { Application, displays, Menu, Tray, Window } from "nsh/desktop";
import { CurioNative } from "curio-native";
import trayIcon from "../../assets/tray-icon.svg";
import { Icon } from "../../components/ui/icon";
import { locale, t } from "../i18n";
import {
  focusMainWindow,
  requestCheckUpdates,
  requestOpenImport,
  requestOpenSettings,
  requestQuickJump,
  requestToggleSidebar,
  runStoreCaptureRegion,
  runStoreClipboardImport,
  runStoreDropPayload,
  runStorePickFiles,
  type DroppedPayload,
} from "./window-state";

const CAPSULE_W = 280;
const CAPSULE_H = 48;
const WIN_PAD = 8;
const WIN_W = CAPSULE_W + WIN_PAD * 2;
const WIN_H = CAPSULE_H + WIN_PAD * 2;

function capsuleMetrics() {
  const list = displays();
  const primary = list.find((d) => d.primary) ?? list[0];
  const cutout = primary?.cutouts?.[0];
  const notchH = cutout?.size.height ?? 0;
  const cx = cutout
    ? cutout.origin.x + cutout.size.width / 2
    : primary
      ? primary.bounds.origin.x + primary.bounds.size.width / 2
      : 720;
  const topY = primary?.bounds.origin.y ?? 0;
  // Sit cleanly below the physical camera notch (or top menu bar margin on non-notch displays).
  const y = Math.round(topY + (notchH > 0 ? notchH + 6 : 28));
  return {
    x: Math.round(cx - WIN_W / 2),
    y,
  };
}

export function DesktopShell() {
  const isMac = platform.os === "macos";
  const visible = signal(false);
  const dragOver = signal(false);
  const importing = signal(false);
  const statusText = signal("");
  const statusKind = signal<"idle" | "success" | "info">("idle");

  let hideTimer: ReturnType<typeof setTimeout> | null = null;
  let flashTimer: ReturnType<typeof setTimeout> | null = null;
  let releaseGuard: ReturnType<typeof setInterval> | null = null;
  let modalBusy = false;

  const stopReleaseGuard = () => {
    if (releaseGuard) {
      clearInterval(releaseGuard);
      releaseGuard = null;
    }
  };

  const cancelHide = () => {
    if (hideTimer) {
      clearTimeout(hideTimer);
      hideTimer = null;
    }
  };

  const hideCapsuleNow = () => {
    cancelHide();
    stopReleaseGuard();
    if (flashTimer) {
      clearTimeout(flashTimer);
      flashTimer = null;
    }
    dragOver.set(false);
    importing.set(false);
    statusText.set("");
    statusKind.set("idle");
    visible.set(false);
    Window.get("curio-drop-capsule")?.hide();
    if (isMac) CurioNative.resetDragCapsuleState();
  };

  const scheduleHide = (delayMs = 260) => {
    cancelHide();
    hideTimer = setTimeout(() => {
      hideTimer = null;
      if (dragOver() || importing()) return;
      stopReleaseGuard();
      visible.set(false);
      // Order out the native panel after exit transition completes.
      setTimeout(() => {
        if (!visible() && !dragOver() && !importing()) {
          Window.get("curio-drop-capsule")?.hide();
          if (isMac) CurioNative.resetDragCapsuleState();
        }
      }, 200);
    }, delayMs);
  };

  const startReleaseGuard = () => {
    if (releaseGuard || !isMac) return;
    releaseGuard = setInterval(() => {
      if (importing() || statusText()) return;
      if (!CurioNative.isLeftMouseDown()) {
        stopReleaseGuard();
        // Give AppKit a brief beat to deliver `onFileDrop` if the user just released over the capsule.
        if (!dragOver()) {
          scheduleHide(220);
        } else {
          scheduleHide(480);
        }
      }
    }, 160);
  };

  const showCapsuleForDrag = () => {
    if (modalBusy) return;
    cancelHide();
    if (flashTimer) {
      clearTimeout(flashTimer);
      flashTimer = null;
    }
    statusText.set("");
    statusKind.set("idle");
    visible.set(true);
    Window.get("curio-drop-capsule")?.show();
    startReleaseGuard();
  };

  const flashResult = (msg: string, kind: "success" | "info") => {
    statusText.set(msg);
    statusKind.set(kind);
    if (flashTimer) clearTimeout(flashTimer);
    flashTimer = setTimeout(() => {
      flashTimer = null;
      statusText.set("");
      statusKind.set("idle");
      if (!dragOver() && !importing()) {
        scheduleHide(160);
      }
    }, 1150);
  };

  const focusMain = () => {
    hideCapsuleNow();
    focusMainWindow();
  };

  const handleCapture = async () => {
    if (modalBusy) return;
    modalBusy = true;
    try {
      hideCapsuleNow();
      await new Promise((r) => setTimeout(r, 120));
      await runStoreCaptureRegion();
    } finally {
      modalBusy = false;
    }
  };

  const handlePickFiles = async () => {
    if (modalBusy) return;
    modalBusy = true;
    try {
      hideCapsuleNow();
      await new Promise((r) => setTimeout(r, 60));
      await runStorePickFiles();
    } finally {
      modalBusy = false;
    }
  };

  const handlePaste = async () => {
    if (modalBusy) return;
    modalBusy = true;
    try {
      await runStoreClipboardImport();
    } finally {
      modalBusy = false;
    }
  };

  const handleDropPayload = async (payload: DroppedPayload) => {
    dragOver.set(false);
    cancelHide();
    stopReleaseGuard();
    importing.set(true);
    try {
      const count = await runStoreDropPayload(payload);
      if (count > 0) {
        flashResult(t("toast.imported", { count }), "success");
      } else {
        flashResult(t("toast.noSupportedImage"), "info");
      }
    } finally {
      importing.set(false);
      if (isMac) CurioNative.resetDragCapsuleState();
    }
  };

  // macOS 全局拖拽感知：仅监听 LeftMouseDragged / LeftMouseUp（零 MouseMoved、零轮询、0.00% 空闲 CPU）
  // 检测到系统拖拽板携带图片/文件/链接时，立刻弹出顶部拖拽胶囊等待松手入库。
  effect(() => {
    if (!isMac) return;
    CurioNative.setDragCapsuleWatcher(true);

    let cancelled = false;
    let seq = 0;

    void (async () => {
      while (!cancelled) {
        let packed = 0;
        try {
          packed = Number(await CurioNative.waitDragCapsuleState(seq)) || 0;
        } catch {
          return;
        }
        if (cancelled) break;
        const nextSeq = Math.floor(packed / 2);
        const active = packed % 2 === 1;
        if (nextSeq <= seq) continue;
        seq = nextSeq;
        if (modalBusy) continue;

        if (active) {
          showCapsuleForDrag();
        } else if (!dragOver() && !importing() && !statusText()) {
          scheduleHide(220);
        }
      }
    })();

    return () => {
      cancelled = true;
      stopReleaseGuard();
      cancelHide();
      CurioNative.setDragCapsuleWatcher(false);
    };
  });

  // 常驻模式：关闭主窗口时保持菜单栏与顶部拖拽胶囊在线；Dock reopen 重新唤起主窗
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

  // 菜单栏常驻模板图标与右键菜单（保留全部快捷操作：打开主窗 / 粘贴 / 截图 / 导入 / 检查更新 / 设置 / 退出）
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

  const m = capsuleMetrics();

  const labelText = () => {
    const isZh = locale().startsWith("zh");
    if (importing()) return isZh ? "正在导入到 Curio…" : "Importing to Curio…";
    if (statusText()) return statusText();
    if (dragOver()) return isZh ? "松手即可存入 Curio" : "Release to save to Curio";
    return isZh ? "拖入此处存入 Curio" : "Drop here to save to Curio";
  };

  return (
    <Window
      id="curio-drop-capsule"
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
      pointerEvents={visible() || dragOver() || importing() ? "auto" : "none"}
      workspaces="all"
      defaultPosition={{ x: m.x, y: m.y }}
      defaultSize={{ width: WIN_W, height: WIN_H }}
    >
      <View
        onFileDragEnter={() => {
          dragOver.set(true);
          cancelHide();
          visible.set(true);
        }}
        onFileDragLeave={() => {
          dragOver.set(false);
        }}
        onFileDrop={(e) => {
          void handleDropPayload({ uris: e.uris, links: e.links, files: e.files });
        }}
        style={{
          width: "100%",
          height: "100%",
          backgroundColor: "transparent",
          alignItems: "center",
          justifyContent: "center",
          padding: WIN_PAD,
        }}
      >
        {visible() || dragOver() || importing() ? (
          <View
            style={{
              width: CAPSULE_W,
              height: CAPSULE_H,
              borderRadius: CAPSULE_H / 2,
              backgroundColor: dragOver()
                ? "rgba(29, 78, 216, 0.94)"
                : statusKind() === "success"
                  ? "rgba(6, 95, 70, 0.94)"
                  : "rgba(18, 18, 20, 0.94)",
              borderWidth: 1.5,
              borderColor: dragOver()
                ? "#60a5fa"
                : statusKind() === "success"
                  ? "#34d399"
                  : "rgba(255, 255, 255, 0.18)",
              boxShadow: dragOver()
                ? "0 8px 24px rgba(37, 99, 235, 0.42)"
                : "0 8px 22px rgba(0, 0, 0, 0.36)",
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "center",
              gap: 9,
              paddingHorizontal: 18,
              opacity: visible() || dragOver() || importing() ? 1 : 0,
              transform: visible() || dragOver() || importing()
                ? [{ translateY: 0 }, { scale: dragOver() ? 1.03 : 1 }]
                : [{ translateY: -10 }, { scale: 0.94 }],
              transitionProperty: "transform, opacity, background-color, border-color",
              transitionDuration: "180ms",
              transitionTimingFunction: "cubic-bezier(0.22, 1, 0.36, 1)",
            }}
          >
            <Icon
              name={
                statusKind() === "success"
                  ? "check-circle"
                  : importing()
                    ? "loader-circle"
                    : "upload"
              }
              size={16}
              color={
                statusKind() === "success"
                  ? "#6ee7b7"
                  : dragOver()
                    ? "#ffffff"
                    : "#93c5fd"
              }
            />
            <Text
              style={{
                fontSize: 13,
                fontWeight: "600",
                color: "#fafafa",
              }}
            >
              {labelText()}
            </Text>
          </View>
        ) : null}
      </View>
    </Window>
  );
}

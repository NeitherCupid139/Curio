// [INPUT]: 依赖 nsh 的 signal/effect/Image/Text/View/token/Clipboard、nsh/desktop 的 Application/Tray/Window/displays、assets/tray-icon.svg、./index、./window-state 与 ../i18n
// [OUTPUT]: 导出 DesktopShell（纯 NSH 菜单栏常驻 Tray + 仅在主窗口关闭或处于后台时才可触发的透明刘海灵动岛 Panel Window）
// [POS]: curio/native 的桌面驻留壳层，由 App.tsx 挂载在主工作台旁；零 Go/ObjC 胶水代码。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { Clipboard, effect, Image, signal, Text, token, View } from "nsh";
import { Application, displays, Tray, Window } from "nsh/desktop";
import { CurioNative } from "curio-native";
import trayIcon from "../../assets/tray-icon.svg";
import { Icon } from "../../components/ui/icon";
import { t } from "../i18n";
import type { ReferenceItem } from "../types";
import {
  captureRegion,
  importFromPaths,
  libraryVersion,
  loadLibrary,
  pickAndImportFiles,
} from "./index";
import { focusMainWindow, isMainWindowInBackground } from "./window-state";

const FAN_ROTATIONS = ["-12deg", "0deg", "12deg"] as const;
const FAN_OFFSETS = [-14, 0, 14] as const;
const FAN_TOP = [3, 0, 4] as const;

const ISLAND_W = 396;
const SENSOR_W = 220;

function notchMetrics() {
  const list = displays();
  const primary = list.find((d) => d.primary) ?? list[0];
  const cutout = primary?.cutouts?.[0];
  const inset = cutout?.size.height ?? 0;
  const topPad = inset > 0 ? Math.max(inset - 4, 6) : 6;
  const sensorH = inset > 0 ? Math.max(inset, 34) : 28;
  const cardH = 98;
  const islandH = topPad + cardH;
  const cx = cutout
    ? cutout.origin.x + cutout.size.width / 2
    : primary
      ? primary.bounds.origin.x + primary.bounds.size.width / 2
      : 720;
  const topY = primary?.bounds.origin.y ?? 0;
  return {
    x: Math.round(cx - ISLAND_W / 2),
    y: Math.round(topY),
    topPad,
    sensorH,
    cardH,
    islandH,
  };
}

export function DesktopShell() {
  const expanded = signal(false);
  const statusText = signal("");
  const recentThumbs = signal<string[]>([]);
  let flashTimer: ReturnType<typeof setTimeout> | null = null;
  let collapseTimer: ReturnType<typeof setTimeout> | null = null;
  let lastVersion = -1;

  const cancelCollapse = () => {
    if (collapseTimer) {
      clearTimeout(collapseTimer);
      collapseTimer = null;
    }
  };

  const scheduleCollapse = () => {
    cancelCollapse();
    collapseTimer = setTimeout(() => expanded.set(false), 240);
  };

  const refreshRecentThumbs = async () => {
    try {
      const raw = await loadLibrary();
      const parsed = JSON.parse(raw) as { exists: boolean; state?: { items?: ReferenceItem[] } };
      if (!parsed.exists || !Array.isArray(parsed.state?.items)) {
        recentThumbs.set([]);
        return;
      }
      const uris = parsed.state.items
        .filter((it) => it.thumbUri || it.previewUri)
        .slice(0, 3)
        .map((it) => it.thumbUri || it.previewUri);
      recentThumbs.set(uris);
    } catch {
      recentThumbs.set([]);
    }
  };

  const flash = (msg: string) => {
    statusText.set(msg);
    if (flashTimer) clearTimeout(flashTimer);
    flashTimer = setTimeout(() => {
      statusText.set("");
      expanded.set(false);
    }, 1100);
  };

  const focusMain = () => {
    focusMainWindow();
  };

  const handleCapture = async () => {
    try {
      const raw = await captureRegion();
      const arr = JSON.parse(raw || "[]") as unknown[];
      if (arr.length > 0) void refreshRecentThumbs();
      flash(arr.length > 0 ? t("toast.imported", { count: arr.length }) : "");
    } catch {
      flash("");
    }
  };

  const handlePickFiles = async () => {
    try {
      const raw = await pickAndImportFiles(true);
      const arr = JSON.parse(raw || "[]") as unknown[];
      if (arr.length > 0) void refreshRecentThumbs();
      flash(arr.length > 0 ? t("toast.imported", { count: arr.length }) : "");
    } catch {
      flash("");
    }
  };

  const handlePaste = async () => {
    try {
      const img = await Clipboard.readImage();
      if (img?.url) {
        const raw = await importFromPaths(JSON.stringify([img.url]), true);
        const arr = JSON.parse(raw || "[]") as unknown[];
        if (arr.length > 0) {
          void refreshRecentThumbs();
          flash(t("toast.imported", { count: arr.length }));
          return;
        }
      }
      flash("");
    } catch {
      flash("");
    }
  };

  // 主窗口回到前台时立即隐藏灵动岛，仅在主窗口关闭/最小化/切到后台时允许触发
  effect(() => {
    if (!isMainWindowInBackground()) {
      cancelCollapse();
      Window.get("curio-notch")?.hide();
      queueMicrotask(() => {
        if (!isMainWindowInBackground() && expanded()) expanded.set(false);
      });
    }
  });

  // 经 CoreGraphics 全局光标坐标精准判定刘海悬停区（仅主窗口关闭或在后台时响应）
  effect(() => {
    let overSince = 0;
    const poll = setInterval(() => {
      if (!isMainWindowInBackground()) {
        overSince = 0;
        if (expanded()) {
          cancelCollapse();
          expanded.set(false);
          Window.get("curio-notch")?.hide();
        }
        return;
      }

      const raw = CurioNative.cursorPos();
      if (!raw) return;
      const parts = raw.split(",");
      if (parts.length !== 2) return;
      const px = Number(parts[0]);
      const py = Number(parts[1]);
      if (!Number.isFinite(px) || !Number.isFinite(py)) return;

      const gm = notchMetrics();
      const cx = gm.x + ISLAND_W / 2;
      const isOpen = expanded();
      const halfW = isOpen ? ISLAND_W / 2 + 12 : SENSOR_W / 2;
      const maxY = gm.y + (isOpen ? gm.islandH + 14 : gm.sensorH + 6);
      const inZone = py >= gm.y - 2 && py <= maxY && Math.abs(px - cx) <= halfW;

      if (inZone) {
        cancelCollapse();
        if (!isOpen) {
          const now = Date.now();
          if (overSince === 0) overSince = now;
          if (now - overSince >= 60) {
            expanded.set(true);
            const win = Window.get("curio-notch");
            if (win) win.show();
          }
        }
      } else {
        overSince = 0;
        if (isOpen && !collapseTimer) {
          scheduleCollapse();
        }
      }
    }, 50);
    return () => clearInterval(poll);
  });

  // 初始化与按 libraryVersion() 轻度刷新最近 3 项缩略图扇形预览
  effect(() => {
    void refreshRecentThumbs();
    lastVersion = libraryVersion();
    const timer = setInterval(() => {
      const v = libraryVersion();
      if (v !== lastVersion) {
        lastVersion = v;
        void refreshRecentThumbs();
      }
    }, 2000);
    return () => clearInterval(timer);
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

  // 1:1 复刻原版 Curio 菜单栏模板图标与右键菜单
  effect(() => {
    Tray.set({
      icon: trayIcon,
      tooltip: "Curio — 视觉参考素材库",
      onClick: () => focusMain(),
      menu: [
        { label: "打开 Curio 主窗口", onSelect: () => focusMain() },
        { type: "separator" },
        { label: "粘贴剪贴板入库", onSelect: () => void handlePaste() },
        { label: "区域截图入库", onSelect: () => void handleCapture() },
        { label: "导入文件…", onSelect: () => void handlePickFiles() },
        { type: "separator" },
        { label: "退出 Curio", role: "quit" },
      ],
    });
    return () => {
      Tray.set(null);
    };
  });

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
      pointerEvents={expanded() ? "auto" : "none"}
      workspaces="all"
      defaultPosition={{ x: m.x, y: m.y }}
      defaultSize={{ width: ISLAND_W, height: m.islandH }}
    >
      <View
        style={{
          width: "100%",
          height: "100%",
          backgroundColor: "transparent",
          alignItems: "center",
          justifyContent: "flex-start",
        }}
      >
        {/* 展开态才启用热区，避免收起态拦截菜单栏 */}
        {expanded() ? (
          <View
            style={{
              position: "absolute",
              top: 0,
              left: 0,
              width: 1,
              height: 1,
              backgroundColor: "transparent",
            }}
          />
        ) : null}

        {/* 展开态胶囊：收起时完全透明不可见，展开时仅用合成属性平滑落入 */}
        <View
          style={{
            position: "absolute",
            top: m.topPad,
            left: 8,
            width: ISLAND_W - 16,
            height: m.cardH - 4,
            backgroundColor: "#0a0a0c",
            borderWidth: 1,
            borderColor: "rgba(255,255,255,0.1)",
            borderRadius: 20,
            paddingHorizontal: 14,
            paddingVertical: 10,
            flexDirection: "row",
            alignItems: "center",
            gap: 12,
            opacity: expanded() ? 1 : 0,
            transform: expanded()
              ? [{ translateY: 0 }, { scale: 1 }]
              : [{ translateY: -10 }, { scale: 0.94 }],
            transitionProperty: "transform, opacity",
            transitionDuration: "220ms",
            transitionTimingFunction: "cubic-bezier(0.22, 1, 0.36, 1)",
            overflow: "hidden",
          }}
        >
          {/* 左侧：最近 3 项真实缩略图扇形堆叠预览 */}
          <View
            onPress={() => {
              expanded.set(false);
              focusMain();
            }}
            style={{
              width: 78,
              height: 68,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            {recentThumbs().length > 0 ? (
              recentThumbs().map((uri, idx) => (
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

          {/* 右侧：状态与快捷操作瓦片 */}
          <View style={{ flex: 1, gap: 8 }}>
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
              <Text style={{ fontSize: 11.5, fontWeight: "600", color: "#fafafa" }}>Curio Island</Text>
              <Text style={{ fontSize: 10, color: statusText() ? "#10b981" : "#a1a1aa" }}>
                {statusText() || "快捷入库"}
              </Text>
            </View>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
              <View
                onPress={() => void handleCapture()}
                style={{
                  flex: 1,
                  height: 36,
                  borderRadius: 10,
                  backgroundColor: "rgba(255,255,255,0.1)",
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 4,
                }}
              >
                <Icon name="camera" size={13} color="#f59e0b" />
                <Text style={{ fontSize: 10.5, color: "#fafafa" }}>截图</Text>
              </View>
              <View
                onPress={() => void handlePickFiles()}
                style={{
                  flex: 1,
                  height: 36,
                  borderRadius: 10,
                  backgroundColor: "rgba(255,255,255,0.1)",
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 4,
                }}
              >
                <Icon name="folder-plus" size={13} color="#5393ff" />
                <Text style={{ fontSize: 10.5, color: "#fafafa" }}>选图</Text>
              </View>
              <View
                onPress={() => void handlePaste()}
                style={{
                  flex: 1,
                  height: 36,
                  borderRadius: 10,
                  backgroundColor: "rgba(255,255,255,0.1)",
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 4,
                }}
              >
                <Icon name="clipboard-paste" size={13} color="#10b981" />
                <Text style={{ fontSize: 10.5, color: "#fafafa" }}>粘贴</Text>
              </View>
              <View
                onPress={() => {
                  expanded.set(false);
                  focusMain();
                }}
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

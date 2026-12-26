// [INPUT]: 依赖 nsh 的 effect/keymap/PanResponder/signal/Text/token/View、curio/native 的 ModelViewport(gpuView)/getModelInfo/modelViewport* 与 openExternalURL、components/ui 的 Button/Icon/Tooltip、../i18n 与 ../theme
// [OUTPUT]: 导出 ModelViewer（原生 NSH GPU View + wgpu 4× MSAA 3D 查看器：Studio IBL PBR / 白模 / 抗锯齿线框、拖拽轨道旋转、Shift 拖拽平移、滚轮与捏合缩放、预设视角与几何统计）
// [POS]: curio/components 的内置 3D 模型预览器，由 ImageDetailStage 在打开 .glb/.gltf/.obj/.stl 素材时挂载。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { cleanup, effect, keymap, PanResponder, signal, Text, token, View } from "nsh";
import { mainWindowHidden } from "../native/window-state";
import {
  clearModelCache,
  ModelViewport,
  modelViewportMode,
  modelViewportPanX,
  modelViewportPanY,
  modelViewportPitch,
  modelViewportSetClay,
  modelViewportSetPreset,
  modelViewportSetWireframe,
  modelViewportSetZoom,
  modelViewportYaw,
  modelViewportZoom,
  modelViewportZoomLevel,
  openLocalPath,
  type ModelViewportStatusEvent,
} from "../native";
import { Button } from "../../components/ui/button";
import { Icon } from "../../components/ui/icon";
import { Tooltip } from "../../components/ui/tooltip";
import { t } from "../i18n";
import { C, FONT, MONO } from "../theme";

interface ModelInfoResult {
  triangles: number;
  vertices: number;
  meshes: number;
}

const DEFAULT_YAW = 32;
const DEFAULT_PITCH = 22;
const DEFAULT_DIST = 1.0;

export function ModelViewer(props: {
  filePath: string;
  title: string;
  format: string;
  onZoomIn?: () => void;
  onZoomOut?: () => void;
  onZoomChange?: (zoom: number) => void;
  onResetZoom?: () => void;
}) {
  const stats = signal<ModelInfoResult | null>(null);
  const loadError = signal("");
  const wireframe = () => modelViewportMode() === "wireframe";
  const clay = () => modelViewportMode() === "clay";

  // 切换模型文件时重置视角与着色模式（几何统计由原生 GPU 线程 onStatus 异步回报，不阻塞 JS 主线程）
  effect(() => {
    void props.filePath;
    stats.set(null);
    loadError.set("");
    modelViewportMode.set("pbr");
    modelViewportSetPreset(DEFAULT_YAW, DEFAULT_PITCH, DEFAULT_DIST);
  });

  // 卸载 3D 查看器时主动释放 CPU 侧顶点与 RGBA 贴图缓存
  cleanup(() => {
    clearModelCache();
  });

  const applyPreset = (yaw: number, pitch: number, dist = 0) => {
    modelViewportSetPreset(yaw, pitch, dist);
  };

  const toggleWireframe = () => {
    modelViewportSetWireframe(!wireframe());
  };

  const toggleClay = () => {
    modelViewportSetClay(!clay());
  };

  const zoomIn = () => {
    if (props.onZoomIn) {
      props.onZoomIn();
      return;
    }
    modelViewportZoom(0.84);
  };

  const zoomOut = () => {
    if (props.onZoomOut) {
      props.onZoomOut();
      return;
    }
    modelViewportZoom(1.18);
  };

  const resetView = () => {
    modelViewportMode.set("pbr");
    applyPreset(DEFAULT_YAW, DEFAULT_PITCH, DEFAULT_DIST);
    props.onResetZoom?.();
  };

  // 拖拽轨道旋转（左键拖动旋转视角）
  let dragStartYaw = DEFAULT_YAW;
  let dragStartPitch = DEFAULT_PITCH;
  const orbitPan = PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderGrant: () => {
      dragStartYaw = modelViewportYaw();
      dragStartPitch = modelViewportPitch();
    },
    onPanResponderMove: (_e, g) => {
      modelViewportYaw.set(dragStartYaw - g.dx * 0.42);
      modelViewportPitch.set(Math.max(-85, Math.min(85, dragStartPitch + g.dy * 0.36)));
    },
  });

  // 快捷键支持：R 重置视角、C 切换白模、W 切换线框、+/- 缩放
  effect(() => {
    return keymap.bind(
      {
        r: () => resetView(),
        c: () => toggleClay(),
        w: () => toggleWireframe(),
        "=": () => zoomIn(),
        "-": () => zoomOut(),
      },
      { when: "notEditing" },
    );
  });

  const fmtCount = (n: number) => {
    if (n >= 1000000) return `${(n / 1000000).toFixed(1)}M`;
    if (n >= 1000) return `${(n / 1000).toFixed(1)}K`;
    return `${n}`;
  };

  const handleGpuStatus = (ev: ModelViewportStatusEvent) => {
    if (ev.ok) {
      loadError.set("");
      if (ev.triangles > 0) {
        stats.set({ triangles: ev.triangles, vertices: ev.vertices, meshes: ev.meshes });
      }
    } else if (ev.error) {
      loadError.set(ev.error);
    }
  };

  return (
    <View style={{ width: "100%", height: "100%", flexDirection: "column", overflow: "hidden" }}>
      {/* 顶部原生 3D 控制栏 */}
      <View
        style={{
          height: 40,
          flexShrink: 0,
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          paddingHorizontal: 12,
          gap: 8,
          borderBottomWidth: 1,
          borderBottomColor: C.border,
          backgroundColor: C.bg,
        }}
      >
        {/* 左侧：几何统计 */}
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flexShrink: 0 }}>
          <Text style={{ fontFamily: MONO, fontSize: 11, fontWeight: "600", color: C.text }}>
            {props.format.toUpperCase() || "3D"}
          </Text>
          {stats() ? (
            <Text style={{ fontFamily: MONO, fontSize: 11, color: C.text3 }}>
              {t("model.stats", { triangles: fmtCount(stats()!.triangles), vertices: fmtCount(stats()!.vertices) })}
            </Text>
          ) : null}
        </View>

        {/* 中间：预设视角 */}
        <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
          <Button size="xs" variant="ghost" onPress={() => applyPreset(0, 8)}>
            <Text style={{ fontFamily: FONT, fontSize: 11, color: C.text2 }}>{t("model.viewFront")}</Text>
          </Button>
          <Button size="xs" variant="ghost" onPress={() => applyPreset(90, 8)}>
            <Text style={{ fontFamily: FONT, fontSize: 11, color: C.text2 }}>{t("model.viewSide")}</Text>
          </Button>
          <Button size="xs" variant="ghost" onPress={() => applyPreset(0, 80)}>
            <Text style={{ fontFamily: FONT, fontSize: 11, color: C.text2 }}>{t("model.viewTop")}</Text>
          </Button>
          <Button size="xs" variant="ghost" onPress={() => applyPreset(DEFAULT_YAW, DEFAULT_PITCH, DEFAULT_DIST)}>
            <Text style={{ fontFamily: FONT, fontSize: 11, color: C.text2 }}>{t("model.viewIso")}</Text>
          </Button>
        </View>

        {/* 右侧：缩放、白模、线框、重置、系统打开 */}
        <View style={{ flexDirection: "row", alignItems: "center", gap: 4, flexShrink: 0 }}>
          <Tooltip
            content={t("model.zoomInTooltip")}
            trigger={
              <Button size="icon-xs" variant="ghost" accessibilityLabel={t("model.zoomIn")} onPress={zoomIn}>
                <Icon name="zoom-in" size={13} color={token("foreground")} />
              </Button>
            }
          />
          <Tooltip
            content={t("model.zoomOutTooltip")}
            trigger={
              <Button size="icon-xs" variant="ghost" accessibilityLabel={t("model.zoomOut")} onPress={zoomOut}>
                <Icon name="zoom-out" size={13} color={token("foreground")} />
              </Button>
            }
          />
          <Tooltip
            content={t("model.clayTooltip")}
            trigger={
              <Button size="xs" variant={clay() ? "secondary" : "ghost"} onPress={toggleClay}>
                <Text style={{ fontFamily: FONT, fontSize: 11, color: clay() ? C.text : C.text2 }}>{t("model.clay")}</Text>
              </Button>
            }
          />
          <Tooltip
            content={t("model.wireframeTooltip")}
            trigger={
              <Button size="xs" variant={wireframe() ? "secondary" : "ghost"} onPress={toggleWireframe}>
                <Text style={{ fontFamily: FONT, fontSize: 11, color: wireframe() ? C.text : C.text2 }}>{t("model.wireframe")}</Text>
              </Button>
            }
          />
          <Tooltip
            content={t("model.resetTooltip")}
            trigger={
              <Button size="icon-xs" variant="ghost" accessibilityLabel={t("model.reset")} onPress={resetView}>
                <Icon name="rotate-ccw" size={13} color={token("foreground")} />
              </Button>
            }
          />
          {props.filePath ? (
            <Tooltip
              content={t("model.openSystemTooltip")}
              trigger={
                <Button
                  size="icon-xs"
                  variant="ghost"
                  accessibilityLabel={t("model.openSystem")}
                  onPress={() => void openLocalPath(props.filePath)}
                >
                  <Icon name="external-link" size={13} color={token("foreground")} />
                </Button>
              }
            />
          ) : null}
        </View>
      </View>

      {/* 主 3D 原生 GPU View 硬件渲染舞台（nsh-gpu + wgpu 4× MSAA + Studio IBL PBR） */}
      <View
        {...orbitPan.panHandlers}
        onWheel={(e) => {
          const step = e.deltaMode === "lines" ? e.delta.y * 0.08 : e.delta.y * 0.0028;
          const next = Math.max(0.5, Math.min(3, +(modelViewportZoomLevel() * Math.exp(-step)).toFixed(2)));
          modelViewportSetZoom(next);
          props.onZoomChange?.(next);
        }}
        onPinch={(e) => {
          if (Math.abs(e.delta) > 0.0005) {
            const next = Math.max(0.5, Math.min(3, +(modelViewportZoomLevel() * (1 + e.delta)).toFixed(2)));
            modelViewportSetZoom(next);
            props.onZoomChange?.(next);
          }
        }}
        style={{
          flex: 1,
          width: "100%",
          position: "relative",
          backgroundColor: "#101217",
          overflow: "hidden",
        }}
      >
        {!mainWindowHidden() ? (
          <ModelViewport
            src={props.filePath}
            mode={modelViewportMode()}
            yaw={modelViewportYaw()}
            pitch={modelViewportPitch()}
            zoom={modelViewportZoomLevel()}
            panX={modelViewportPanX()}
            panY={modelViewportPanY()}
            onStatus={handleGpuStatus}
            style={{ width: "100%", height: "100%" }}
          />
        ) : null}

        {loadError() ? (
          <View
            style={{
              position: "absolute",
              top: 0,
              left: 0,
              right: 0,
              bottom: 0,
              alignItems: "center",
              justifyContent: "center",
              gap: 10,
              padding: 24,
              backgroundColor: "rgba(16, 18, 23, 0.78)",
            }}
          >
            <Icon name="box" size={28} color="#a1a1aa" />
            <Text style={{ fontFamily: FONT, fontSize: 13.5, fontWeight: "600", color: "#f4f4f5" }}>
              {props.title}
            </Text>
            <Text style={{ fontFamily: MONO, fontSize: 11, color: "#a1a1aa" }}>
              {loadError()}
            </Text>
            {props.filePath ? (
              <Button size="sm" variant="secondary" onPress={() => void openLocalPath(props.filePath)}>
                {t("model.openSystem")}
              </Button>
            ) : null}
          </View>
        ) : null}
      </View>
    </View>
  );
}

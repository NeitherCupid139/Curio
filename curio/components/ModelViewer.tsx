// [INPUT]: 依赖 nsgo 的 effect/keymap/signal/Text/token/View、curio/native 的 ModelViewport/getModelInfo/modelViewportSetPreset/modelViewportZoom/modelViewportSetWireframe/modelViewportSetClay/openExternalURL、components/ui 的 Button/Icon/Tooltip、../i18n 与 ../theme
// [OUTPUT]: 导出 ModelViewer（100% 纯 Go 原生 GPU 3D 查看器：基于 nsgo-game + nsgo/gpu 硬件 4× MSAA 与 Studio IBL PBR 渲染，原生拖拽轨道旋转、滚轮缩放、预设视角、白模/线框切换与几何统计，零 WebView）
// [POS]: curio/components 的内置 3D 模型预览器，由 ImageDetailStage 在打开 .glb/.gltf/.obj/.stl/.usdz 素材时挂载。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { effect, keymap, signal, Text, token, View } from "nsh";
import {
  getModelInfo,
  ModelViewport,
  modelViewportSetClay,
  modelViewportSetPreset,
  modelViewportSetWireframe,
  modelViewportZoom,
  openExternalURL,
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
  onResetZoom?: () => void;
}) {
  const stats = signal<ModelInfoResult | null>(null);
  const wireframe = signal(false);
  const clay = signal(false);

  // 切换模型文件时重置状态并异步拉取几何统计
  effect(() => {
    const path = props.filePath;
    stats.set(null);
    wireframe.set(false);
    clay.set(false);
    modelViewportSetWireframe(false);
    modelViewportSetClay(false);
    if (!path) return;
    let alive = true;
    void (async () => {
      try {
        const raw = await getModelInfo(path);
        if (!alive) return;
        const res = JSON.parse(raw || "{}") as ModelInfoResult;
        if (res.triangles > 0) {
          stats.set(res);
        }
      } catch {
        // 解析错误由原生 ModelViewport 内部浮层直接呈现
      }
    })();
    return () => {
      alive = false;
    };
  });

  const applyPreset = (yaw: number, pitch: number, dist = 0) => {
    modelViewportSetPreset(yaw, pitch, dist);
  };

  const toggleWireframe = () => {
    const next = !wireframe();
    wireframe.set(next);
    modelViewportSetWireframe(next);
  };

  const toggleClay = () => {
    const next = !clay();
    clay.set(next);
    modelViewportSetClay(next);
    if (next && wireframe()) {
      wireframe.set(false);
      modelViewportSetWireframe(false);
    }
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
    wireframe.set(false);
    clay.set(false);
    modelViewportSetWireframe(false);
    modelViewportSetClay(false);
    applyPreset(DEFAULT_YAW, DEFAULT_PITCH, DEFAULT_DIST);
    props.onResetZoom?.();
  };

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
                  onPress={() => void openExternalURL(props.filePath)}
                >
                  <Icon name="external-link" size={13} color={token("foreground")} />
                </Button>
              }
            />
          ) : null}
        </View>
      </View>

      {/* 主 3D 原生 GPU 硬件渲染舞台（4× MSAA + Studio IBL PBR，零 WebView） */}
      <View style={{ flex: 1, width: "100%", backgroundColor: "#111318", overflow: "hidden" }}>
        <ModelViewport src={props.filePath} mode={clay() ? "clay" : wireframe() ? "wireframe" : "pbr"} zoom={1} />
      </View>
    </View>
  );
}

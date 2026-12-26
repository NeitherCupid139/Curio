// [INPUT]: 依赖 nsh 的 createAnimatedValue/effect/Image/openUrl/reduceMotion/signal/Text/token/Video/View、nsh/desktop 的 titleBar、curio/native 的 modelViewportSetZoom、components/ui 的 Badge/Button/Icon/Popover/Slider/Tooltip/motion、./ItemContextMenu、./ModelViewer、../i18n、../store 与 ../theme
// [OUTPUT]: 导出 ImageDetailStage（画布原地共享元素放大舞台：顶栏返回、可点击打开版本历史浮层的标题区、收藏置顶、AI 整理与右侧详情栏开关、图片与 3D 模型统一底部缩放条、图片右键菜单、内置 3D 模型交互查看器、视频原生播放与 Figma 缩略图/来源打开，支持 FLIP 进退动画）
// [POS]: curio/components 的主舞台原地预览层，叠置于主岛屿画布内（非模态弹窗），可与右侧 InspectorSidebar 并排联动展示素材详细参数。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import {
  createAnimatedValue,
  effect,
  Image,
  openUrl,
  reduceMotion,
  signal,
  Text,
  token,
  Video,
  View,
} from "nsh";
import { titleBar } from "nsh/desktop";
import { modelViewportSetZoom } from "../native";
import { Badge } from "../../components/ui/badge";
import { Button } from "../../components/ui/button";
import { Icon } from "../../components/ui/icon";
import { EASE_BEZIER, MOTION } from "../../components/ui/motion";
import { Popover } from "../../components/ui/popover";
import { Slider } from "../../components/ui/slider";
import { Tooltip } from "../../components/ui/tooltip";
import { t } from "../i18n";
import { formatBytes, type CurioStore } from "../store";
import { C, FONT, MONO } from "../theme";
import { ItemContextMenu } from "./ItemContextMenu";
import { ModelViewer } from "./ModelViewer";

function toFileSrc(path: string): string {
  if (!path) return "";
  if (path.startsWith("file://") || path.startsWith("http://") || path.startsWith("https://") || path.startsWith("data:")) {
    return path;
  }
  return `file://${path}`;
}

function formatShortTime(iso: string): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  const hh = String(d.getHours()).padStart(2, "0");
  const mi = String(d.getMinutes()).padStart(2, "0");
  return `${mm}-${dd} ${hh}:${mi}`;
}

export function ImageDetailStage(props: { store: CurioStore; sidebarOpen: boolean }) {
  const { store } = props;
  const initiallyOpen = store.detailOpen();
  const keepMounted = signal(initiallyOpen);
  const mounted = () => store.detailOpen() || keepMounted();
  const stageOpacity = createAnimatedValue(initiallyOpen ? 1 : 0);
  const heroX = createAnimatedValue(0);
  const heroY = createAnimatedValue(0);
  const heroScale = createAnimatedValue(1);
  const zoomAnim = createAnimatedValue(store.detailZoom());
  const stageW = signal(900);
  const stageH = signal(680);
  const versionMenuOpen = signal(false);
  let closeTimer: ReturnType<typeof setTimeout> | null = null;
  let scrubbingZoom = false;
  let wasOpen = initiallyOpen;

  // 共享元素 FLIP 进出场动画：仅在显式打开（openDetail）与关闭返回（closeDetail）时触发，侧栏开关或重挂绝不重播
  effect(() => {
    const open = store.detailOpen();
    const reduce = reduceMotion();
    if (closeTimer) {
      clearTimeout(closeTimer);
      closeTimer = null;
    }

    if (open) {
      const shouldAnimateOpen = store.consumeDetailOpenAnim();
      wasOpen = true;
      queueMicrotask(() => {
        if (store.detailOpen() && !keepMounted()) keepMounted.set(true);
      });

      if (!shouldAnimateOpen || reduce) {
        stageOpacity.set(1);
        heroX.set(0);
        heroY.set(0);
        heroScale.set(1);
        return;
      }

      const origin = store.heroOrigin();
      const dx = origin ? origin.dx : 0;
      const dy = origin ? origin.dy : 20;
      const sc = origin ? origin.scale : 0.72;
      zoomAnim.set(1);

      stageOpacity.set(0);
      heroX.set(dx);
      heroY.set(dy);
      heroScale.set(sc);

      stageOpacity.timing(1, { duration: MOTION.fast.value, easing: EASE_BEZIER.smoothOut });
      heroX.timing(0, { duration: MOTION.panelOpen.value, easing: EASE_BEZIER.smoothOut });
      heroY.timing(0, { duration: MOTION.panelOpen.value, easing: EASE_BEZIER.smoothOut });
      heroScale.timing(1, { duration: MOTION.panelOpen.value, easing: EASE_BEZIER.smoothOut });
    } else if (wasOpen && mounted()) {
      wasOpen = false;
      versionMenuOpen.set(false);
      if (reduce) {
        queueMicrotask(() => {
          if (!store.detailOpen()) keepMounted.set(false);
        });
        return;
      }
      const origin = store.heroOrigin();
      const dx = origin ? origin.dx : 0;
      const dy = origin ? origin.dy : 18;
      const sc = origin ? origin.scale : 0.82;

      stageOpacity.timing(0, { duration: MOTION.fast.value, easing: EASE_BEZIER.smoothOut });
      heroX.timing(dx, { duration: MOTION.fast.value, easing: EASE_BEZIER.smoothOut });
      heroY.timing(dy, { duration: MOTION.fast.value, easing: EASE_BEZIER.smoothOut });
      heroScale.timing(sc, { duration: MOTION.fast.value, easing: EASE_BEZIER.smoothOut });
      zoomAnim.timing(1, { duration: MOTION.fast.value, easing: EASE_BEZIER.smoothOut });

      closeTimer = setTimeout(() => {
        keepMounted.set(false);
      }, MOTION.fast.value);
    } else {
      wasOpen = false;
    }
  });

  // 缩放过渡：图片模式下拖动滑杆 1:1 跟手、按钮平滑缓动；3D 模型模式下同步驱动原生 GPU 视口相机倍率
  effect(() => {
    const target = store.detailZoom();
    if (mounted() && isModel()) {
      modelViewportSetZoom(target);
    }
    if (scrubbingZoom || reduceMotion()) {
      zoomAnim.set(target);
      return;
    }
    zoomAnim.timing(target, { duration: 180, easing: EASE_BEZIER.smoothOut });
  });

  const item = () => store.selectedItem();
  const isModel = () => {
    const cur = item();
    if (!cur) return false;
    if (cur.kind === "model") return true;
    const fp = cur.filePath.toLowerCase();
    return fp.endsWith(".glb") || fp.endsWith(".gltf") || fp.endsWith(".obj") || fp.endsWith(".stl") || fp.endsWith(".usdz");
  };
  const zoom = () => store.detailZoom();
  const zoomPct = () => Math.round(zoom() * 100);

  const stepZoom = (delta: number) => {
    scrubbingZoom = false;
    store.detailZoom.update((z) => {
      const next = Math.max(0.5, Math.min(3, +(z + delta).toFixed(2)));
      return next;
    });
  };

  const toggleFitZoom = () => {
    scrubbingZoom = false;
    store.detailZoom.set(zoom() === 1 ? 1.5 : 1);
  };

  const videoFitSize = () => {
    const cur = item();
    const w = cur && cur.width > 0 ? cur.width : 16;
    const h = cur && cur.height > 0 ? cur.height : 9;
    const maxW = Math.max(120, stageW() - 48);
    const maxH = Math.max(120, stageH() - 48);
    const scale = Math.min(maxW / w, maxH / h);
    return {
      width: Math.max(1, Math.round(w * scale)),
      height: Math.max(1, Math.round(h * scale)),
    };
  };

  const posLabel = () => {
    const cur = item();
    const list = store.visibleItems();
    if (!cur || list.length === 0) return "";
    const idx = list.findIndex((x) => x.id === cur.id);
    return idx >= 0 ? `${idx + 1} / ${list.length}` : "";
  };

  return (
    <>
      {!mounted() || !item() ? null : (
        <View
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            flexDirection: "column",
            backgroundColor: C.bg,
            opacity: stageOpacity,
            overflow: "hidden",
          }}
        >
          {/* 顶部操作栏：返回按钮明确固宽置左，不挂 windowDrag 以防吞点击 */}
          <View
            style={{
              height: 42,
              flexShrink: 0,
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
              paddingLeft: props.sidebarOpen ? 14 : titleBar().left > 0 ? Math.max(12, titleBar().left - 2) : 14,
              paddingRight: 14,
              gap: 10,
              borderBottomWidth: 1,
              borderBottomColor: C.border,
              backgroundColor: C.bg,
            }}
          >
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flexShrink: 0 }}>
              <Button
                size="sm"
                variant="outline"
                accessibilityLabel={t("detail.backToGallery")}
                onPress={store.closeDetail}
              >
                <Icon name="arrow-left" size={14} color={token("foreground")} />
                <Text style={{ fontFamily: FONT, fontSize: 12.5, fontWeight: "500", color: C.text }}>
                  {t("common.back")}
                </Text>
              </Button>
            </View>

            {/* 中间标题区：有历史版本时点击标题或版本胶囊打开版本历史浮层，右侧留白承接窗口拖拽 */}
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 8,
                minWidth: 0,
                flexShrink: 1,
                overflow: "hidden",
              }}
            >
              {(item()!.versions?.length ?? 0) > 0 ? (
                <Popover
                  open={versionMenuOpen()}
                  onOpenChange={(open) => versionMenuOpen.set(open)}
                  placement="bottom"
                  align="start"
                  contentClass="p-2"
                  accessibilityLabel={t("detail.versionsAria")}
                  trigger={
                    <View
                      class="hover:bg-accent/60"
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 6,
                        paddingHorizontal: 8,
                        paddingVertical: 4,
                        borderRadius: 8,
                        backgroundColor: versionMenuOpen() ? C.muted : "transparent",
                        minWidth: 0,
                        flexShrink: 1,
                      }}
                    >
                      <Text
                        style={{ fontFamily: FONT, fontSize: 13.5, fontWeight: "600", color: C.text, flexShrink: 1 }}
                      >
                        {item()!.title}
                      </Text>
                      <View
                        style={{
                          flexDirection: "row",
                          alignItems: "center",
                          gap: 3,
                          paddingHorizontal: 6,
                          paddingVertical: 2,
                          borderRadius: 999,
                          backgroundColor: C.muted,
                          borderWidth: 1,
                          borderColor: C.border,
                          flexShrink: 0,
                        }}
                      >
                        <Icon name="layers" size={11} color={token("muted-foreground")} />
                        <Text style={{ fontFamily: MONO, fontSize: 10.5, fontWeight: "600", color: C.text2 }}>
                          {`v${item()!.versions.length}`}
                        </Text>
                        <Icon name="chevron-down" size={11} color={token("muted-foreground")} />
                      </View>
                    </View>
                  }
                >
                  {versionMenuOpen() ? (
                  <View style={{ width: 316, gap: 6 }}>
                    <View
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        justifyContent: "space-between",
                        paddingHorizontal: 6,
                        paddingVertical: 4,
                        borderBottomWidth: 1,
                        borderBottomColor: C.border,
                      }}
                    >
                      <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                        <Icon name="layers" size={13} color={token("muted-foreground")} />
                        <Text style={{ fontFamily: FONT, fontSize: 12.5, fontWeight: "600", color: C.text }}>
                          {t("detail.versionsTitle")}
                        </Text>
                      </View>
                      <Badge variant="secondary">{`${item()!.versions.length}`}</Badge>
                    </View>

                    <View style={{ gap: 4 }}>
                      <Each of={item()!.versions} key={(v) => v.id}>
                        {(v) => {
                          const isCurrent = () => v().filePath === item()!.filePath;
                          return (
                            <View
                              role="button"
                              class="hover:bg-accent/60"
                              onPress={() => {
                                store.restoreVersion(item()!.id, v());
                                versionMenuOpen.set(false);
                              }}
                              style={{
                                flexDirection: "row",
                                alignItems: "center",
                                gap: 10,
                                padding: 6,
                                borderRadius: 8,
                                borderWidth: 1,
                                borderColor: isCurrent() ? C.accent : "transparent",
                                backgroundColor: isCurrent() ? C.muted : "transparent",
                              }}
                            >
                              <Image
                                src={toFileSrc(v().filePath)}
                                accessibilityLabel={v().label}
                                style={{
                                  width: 38,
                                  height: 38,
                                  borderRadius: 6,
                                  objectFit: "cover",
                                  backgroundColor: C.muted,
                                  flexShrink: 0,
                                }}
                              />
                              <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                                <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                                  <Text
                                    style={{ fontFamily: FONT, fontSize: 12, fontWeight: "600", color: C.text, flexShrink: 1 }}
                                  >
                                    {v().label}
                                  </Text>
                                  {isCurrent() ? (
                                    <Badge variant="secondary">{t("detail.versionCurrent")}</Badge>
                                  ) : null}
                                </View>
                                <Text style={{ fontFamily: MONO, fontSize: 10.5, color: C.text2 }}>
                                  {`${v().format} · ${v().width}×${v().height} · ${formatBytes(v().sizeBytes)}${formatShortTime(v().createdAt) ? ` · ${formatShortTime(v().createdAt)}` : ""}`}
                                </Text>
                              </View>
                              {isCurrent() ? (
                                <Icon name="check" size={14} color={C.accent} />
                              ) : null}
                            </View>
                          );
                        }}
                      </Each>
                    </View>
                  </View>
                  ) : null}
                </Popover>
              ) : (
                <Text
                  style={{ fontFamily: FONT, fontSize: 13.5, fontWeight: "600", color: C.text, flexShrink: 1 }}
                >
                  {item()!.title}
                </Text>
              )}

              <Text style={{ fontFamily: MONO, fontSize: 11, color: C.text3, flexShrink: 0 }}>
                {item()!.kind === "figma"
                  ? item()!.width > 0 && item()!.height > 0
                    ? `${item()!.format} · ${item()!.width}×${item()!.height}`
                    : item()!.format
                  : `${item()!.format} · ${item()!.width}×${item()!.height} · ${formatBytes(item()!.sizeBytes)}`}
              </Text>
            </View>

            {/* 顶栏中段留白弹性拖动区 */}
            <View desktop={{ windowDrag: true }} style={{ flex: 1, height: "100%", minWidth: 16 }} />

            {/* 右侧快捷工具 */}
            <View style={{ flexDirection: "row", alignItems: "center", gap: 5, flexShrink: 0 }}>
              <Tooltip
                content={item()!.favorite ? t("grid.unfavorite") : t("detail.favoriteTooltip")}
                trigger={
                  <Button
                    size="icon-sm"
                    variant={item()!.favorite ? "secondary" : "ghost"}
                    accessibilityLabel={item()!.favorite ? t("grid.unfavorite") : t("grid.favorite")}
                    onPress={() => store.toggleFavorite(item()!.id)}
                  >
                    <Icon
                      name="star"
                      size={15}
                      color={item()!.favorite ? "#f59e0b" : token("foreground")}
                    />
                  </Button>
                }
              />

              <Tooltip
                content={t("grid.aiOrganize")}
                trigger={
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={Boolean(store.busyAIIds()[item()!.id])}
                    onPress={() => void store.classifyItemWithAI(item()!.id)}
                  >
                    <Icon name="sparkles" size={14} color={token("foreground")} />
                    <Text style={{ fontFamily: FONT, fontSize: 12, color: C.text }}>
                      {store.busyAIIds()[item()!.id] ? t("detail.aiBusy") : t("detail.aiShort")}
                    </Text>
                  </Button>
                }
              />

              <Tooltip
                content={store.inspectorOpen() ? t("topbar.hideInspector") : t("topbar.showInspector")}
                trigger={
                  <Button
                    size="icon-sm"
                    variant={store.inspectorOpen() ? "secondary" : "outline"}
                    accessibilityLabel={t("topbar.toggleInspector")}
                    onPress={() => store.inspectorOpen.set(!store.inspectorOpen())}
                  >
                    <Icon name="panel-right" size={15} color={token("foreground")} />
                  </Button>
                }
              />
            </View>
          </View>

          {/* 中央共享元素放大画布：图片复用常驻 Image 节点，视频使用原生 Video 播放器 */}
          <View
            onLayout={(e) => {
              const w = Math.round(e.bounds.size.width);
              const h = Math.round(e.bounds.size.height);
              if (w > 0 && h > 0) {
                stageW.set(w);
                stageH.set(h);
              }
            }}
            style={{
              flex: 1,
              minHeight: 0,
              backgroundColor: C.sidebar,
              alignItems: "center",
              justifyContent: "center",
              overflow: "hidden",
            }}
          >
            {isModel() ? (
              <View style={{ width: "100%", height: "100%" }}>
                <ModelViewer
                  filePath={item()!.filePath || item()!.previewUri}
                  title={item()!.title}
                  format={item()!.format}
                  onZoomIn={() => stepZoom(0.25)}
                  onZoomOut={() => stepZoom(-0.25)}
                  onZoomChange={(z) => {
                    scrubbingZoom = true;
                    store.detailZoom.set(z);
                    scrubbingZoom = false;
                  }}
                  onResetZoom={() => {
                    scrubbingZoom = false;
                    store.detailZoom.set(1);
                  }}
                />
              </View>
            ) : (
            <ItemContextMenu
              store={store}
              item={item()!}
              triggerClass="h-full w-full"
              trigger={
                <View
                  role={item()!.kind === "image" ? "button" : undefined}
                  accessibilityLabel={item()!.kind === "image" ? t("detail.toggleZoomAria") : undefined}
                  onPress={item()!.kind === "image" ? toggleFitZoom : undefined}
                  style={{
                    width: "100%",
                    height: "100%",
                    padding: 24,
                    alignItems: "center",
                    justifyContent: "center",
                    transform: [
                      { translateX: heroX },
                      { translateY: heroY },
                      { scale: heroScale },
                    ],
                  }}
                >
              {item()!.kind === "video" ? (
                <Video
                  src={item()!.filePath || item()!.previewUri}
                  controls
                  repeat
                  muted
                  style={{
                    width: videoFitSize().width,
                    height: videoFitSize().height,
                    borderRadius: 8,
                    backgroundColor: "#000000",
                  }}
                />
              ) : item()!.kind === "image" ? (
                <View
                  style={{
                    width: "100%",
                    height: "100%",
                    alignItems: "center",
                    justifyContent: "center",
                    transform: [{ scale: zoomAnim }],
                  }}
                >
                  <Image
                    src={item()!.previewUri}
                    accessibilityLabel={item()!.title}
                    style={{
                      width: "100%",
                      height: "100%",
                      objectFit: "contain",
                      borderRadius: 8,
                    }}
                  />
                </View>
              ) : item()!.thumbUri ? (
                <Image
                  src={item()!.thumbUri}
                  accessibilityLabel={item()!.title}
                  style={{
                    width: "100%",
                    height: "100%",
                    objectFit: "contain",
                    borderRadius: 8,
                  }}
                />
              ) : (
                <View
                  style={{
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 12,
                    paddingHorizontal: 28,
                    paddingVertical: 24,
                    borderRadius: 14,
                    borderWidth: 1,
                    borderColor: C.border,
                    backgroundColor: C.bg,
                    maxWidth: 440,
                  }}
                >
                  <Icon name="pen-tool" size={40} color={token("muted-foreground")} />
                  <Text style={{ fontFamily: FONT, fontSize: 14, fontWeight: "600", color: C.text }}>
                    {item()!.title}
                  </Text>
                  {item()!.sourceUrl ? (
                    <Text style={{ fontFamily: MONO, fontSize: 11, color: C.text2 }}>
                      {item()!.sourceUrl}
                    </Text>
                  ) : null}
                  {item()!.sourceUrl ? (
                    <Button size="sm" variant="outline" onPress={() => void openUrl(item()!.sourceUrl)}>
                      {t("detail.openFigma")}
                    </Button>
                  ) : null}
                </View>
              )}
                </View>
              }
            />
            )}
          </View>

          {/* 底部控制栏：标签 + 右侧可拖动缩放条 */}
          <View
            style={{
              height: 44,
              flexShrink: 0,
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
              paddingHorizontal: 14,
              borderTopWidth: 1,
              borderTopColor: C.border,
              backgroundColor: C.bg,
              gap: 12,
            }}
          >
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flex: 1, minWidth: 0, overflow: "hidden" }}>
              <Each of={(item()!.tags ?? []).slice(0, 4)} key={(tag) => tag}>
                {(tag) => <Badge variant="secondary">{`#${tag()}`}</Badge>}
              </Each>
            </View>

            {/* 中间：图片与 3D 模型统一使用底部缩放条；视频与 Figma 显示对应提示 */}
            {item()!.kind === "video" ? (
              <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flexShrink: 0 }}>
                <Text style={{ fontFamily: FONT, fontSize: 11.5, color: C.text2 }}>
                  {t("detail.videoHint")}
                </Text>
              </View>
            ) : item()!.kind !== "image" && !isModel() ? (
              <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flexShrink: 0 }}>
                <Text style={{ fontFamily: FONT, fontSize: 11.5, color: C.text2 }}>
                  {item()!.kind === "figma" ? t("detail.figmaHint") : t("detail.nonImageHint")}
                </Text>
              </View>
            ) : (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flexShrink: 0 }}>
              <Tooltip
                content={t("detail.zoomOutTooltip")}
                trigger={
                  <Button
                    size="icon-xs"
                    variant="ghost"
                    accessibilityLabel={t("bottom.zoomOut")}
                    onPress={() => stepZoom(-0.25)}
                  >
                    <Icon name="minus" size={14} color={token("foreground")} />
                  </Button>
                }
              />

              <View style={{ width: 160 }}>
                <Slider
                  class="min-w-0"
                  value={zoomPct()}
                  min={50}
                  max={300}
                  step={1}
                  accessibilityLabel={t("detail.zoomSliderAria")}
                  onChange={(v) => {
                    scrubbingZoom = true;
                    const num = Array.isArray(v) ? v[0] : v;
                    store.detailZoom.set(+(num / 100).toFixed(2));
                  }}
                  onChangeEnd={() => {
                    scrubbingZoom = false;
                  }}
                />
              </View>

              <Tooltip
                content={t("detail.zoomInTooltip")}
                trigger={
                  <Button
                    size="icon-xs"
                    variant="ghost"
                    accessibilityLabel={t("bottom.zoomIn")}
                    onPress={() => stepZoom(0.25)}
                  >
                    <Icon name="plus" size={14} color={token("foreground")} />
                  </Button>
                }
              />

              <Button size="xs" variant="ghost" onPress={() => store.detailZoom.set(1)}>
                <Text style={{ fontFamily: MONO, fontSize: 11, color: C.text2 }}>
                  {zoom() === 1 ? t("detail.fit") : `${zoomPct()}%`}
                </Text>
              </Button>
            </View>
            )}

            {/* 右侧：当前序号 + 上一张 / 下一张切换分段胶囊 */}
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "flex-end", gap: 8, flex: 1, minWidth: 0 }}>
              {posLabel() ? (
                <Text style={{ fontFamily: MONO, fontSize: 11, color: C.text2 }}>
                  {posLabel()}
                </Text>
              ) : null}
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  borderRadius: 999,
                  borderWidth: 1,
                  borderColor: C.border,
                  backgroundColor: C.sidebar,
                  paddingHorizontal: 2,
                  gap: 2,
                }}
              >
                <Tooltip
                  content={t("detail.prevTooltip")}
                  trigger={
                    <Button
                      size="icon-xs"
                      variant="ghost"
                      accessibilityLabel={t("morph.prev")}
                      onPress={() => {
                        store.detailZoom.set(1);
                        store.stepSelection(-1);
                      }}
                    >
                      <Icon name="chevron-left" size={14} color={token("foreground")} />
                    </Button>
                  }
                />
                <View style={{ width: 1, height: 14, backgroundColor: C.border }} />
                <Tooltip
                  content={t("detail.nextTooltip")}
                  trigger={
                    <Button
                      size="icon-xs"
                      variant="ghost"
                      accessibilityLabel={t("morph.next")}
                      onPress={() => {
                        store.detailZoom.set(1);
                        store.stepSelection(1);
                      }}
                    >
                      <Icon name="chevron-right" size={14} color={token("foreground")} />
                    </Button>
                  }
                />
              </View>
            </View>


          </View>
        </View>
      )}
    </>
  );
}

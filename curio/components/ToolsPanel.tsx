// [INPUT]: 依赖 nsh 的 effect/Scroll/signal/Text/token/View、components/ui 的 Badge/Button/Icon/Input/Slider/Tooltip、../i18n、../store、../theme 与 ../types
// [OUTPUT]: 导出 ToolsPanel（图标化新版本/新素材切换器、裁剪旋转自定义区域/调色滤镜/像素缩放圆角画框/压缩转格式四分区工具面板、体积对比条与快捷版本快照）
// [POS]: curio/components 的内置图片工具子面板，由 InspectorSidebar 挂载。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { effect, Scroll, signal, Text, token, View } from "nsh";
import { Badge } from "../../components/ui/badge";
import { Button } from "../../components/ui/button";
import { Icon } from "../../components/ui/icon";
import { Input } from "../../components/ui/input";
import { Slider } from "../../components/ui/slider";
import { Tooltip } from "../../components/ui/tooltip";
import { t } from "../i18n";
import { formatBytes, type CurioStore } from "../store";
import { C, FONT, MONO } from "../theme";
import type { ImageToolRequest, ReferenceItem } from "../types";

type ToolTab = "crop" | "adjust" | "size" | "export";

const TOOL_TABS: { id: ToolTab; icon: string; labelKey: string }[] = [
  { id: "crop", icon: "crop", labelKey: "tools.tab.crop" },
  { id: "adjust", icon: "palette", labelKey: "tools.tab.adjust" },
  { id: "size", icon: "maximize", labelKey: "tools.tab.size" },
  { id: "export", icon: "archive", labelKey: "tools.tab.export" },
];

const ASPECT_PRESETS: Array<"1:1" | "4:3" | "16:9" | "3:4" | "9:16" | "3:2"> = [
  "1:1",
  "4:3",
  "16:9",
  "3:4",
  "9:16",
  "3:2",
];

const FRAME_BG_SWATCHES = [
  { hex: "transparent", labelKey: "tools.bgTransparent" },
  { hex: "#ffffff", labelKey: "" },
  { hex: "#f4f4f5", labelKey: "" },
  { hex: "#18181b", labelKey: "" },
  { hex: "#000000", labelKey: "" },
];

const parseIntMin = (raw: string, fallback: number, min: number) => {
  const n = Math.round(Number(raw.trim()));
  return Number.isFinite(n) && n >= min ? n : fallback;
};

export function ToolsPanel(props: { store: CurioStore; current: ReferenceItem }) {
  const { store } = props;

  const outputMode = signal<"version" | "new_item">("version");
  const activeTab = signal<ToolTab>("crop");

  const cropX = signal("0");
  const cropY = signal("0");
  const cropW = signal("0");
  const cropH = signal("0");

  const brightness = signal(0);
  const contrast = signal(0);
  const hueRotate = signal(0);
  const blurSigma = signal(0);
  const sharpenSigma = signal(0);

  const scalePercent = signal(50);
  const targetW = signal("0");
  const targetH = signal("0");
  const lockAspect = signal(true);
  const borderRadius = signal(24);
  const framePadding = signal(24);
  const frameBg = signal("transparent");

  const compressQuality = signal(80);

  let lastDimKey = "";
  effect(() => {
    const cur = props.current;
    const key = `${cur.id}:${cur.width}x${cur.height}`;
    if (key === lastDimKey) return;
    lastDimKey = key;
    const w = Math.max(1, cur.width || 100);
    const h = Math.max(1, cur.height || 100);
    cropX.set("0");
    cropY.set("0");
    cropW.set(String(w));
    cropH.set(String(h));
    targetW.set(String(w));
    targetH.set(String(h));
  });

  const run = (patch: Omit<ImageToolRequest, "itemId" | "outputMode">) => {
    void store.executeImageTool({
      itemId: props.current.id,
      outputMode: outputMode(),
      ...patch,
    });
  };

  const resetAdjustments = () => {
    brightness.set(0);
    contrast.set(0);
    hueRotate.set(0);
    blurSigma.set(0);
    sharpenSigma.set(0);
  };

  const hasAdjustments = () =>
    brightness() !== 0 || contrast() !== 0 || hueRotate() !== 0 || blurSigma() > 0 || sharpenSigma() > 0;

  const fillCenterCrop = () => {
    const w = Math.max(1, props.current.width || 100);
    const h = Math.max(1, props.current.height || 100);
    const cw = Math.max(1, Math.round(w * 0.8));
    const ch = Math.max(1, Math.round(h * 0.8));
    cropX.set(String(Math.floor((w - cw) / 2)));
    cropY.set(String(Math.floor((h - ch) / 2)));
    cropW.set(String(cw));
    cropH.set(String(ch));
  };

  const resetCropRegion = () => {
    cropX.set("0");
    cropY.set("0");
    cropW.set(String(Math.max(1, props.current.width || 100)));
    cropH.set(String(Math.max(1, props.current.height || 100)));
  };

  const onWidthChange = (raw: string) => {
    targetW.set(raw);
    if (!lockAspect()) return;
    const ow = props.current.width || 0;
    const oh = props.current.height || 0;
    const nw = Number(raw.trim());
    if (ow > 0 && oh > 0 && Number.isFinite(nw) && nw > 0) {
      targetH.set(String(Math.max(1, Math.round((nw * oh) / ow))));
    }
  };

  const onHeightChange = (raw: string) => {
    targetH.set(raw);
    if (!lockAspect()) return;
    const ow = props.current.width || 0;
    const oh = props.current.height || 0;
    const nh = Number(raw.trim());
    if (ow > 0 && oh > 0 && Number.isFinite(nh) && nh > 0) {
      targetW.set(String(Math.max(1, Math.round((nh * ow) / oh))));
    }
  };

  const latestRes = () => store.lastToolResult();
  const unsupportedRaster = () =>
    !props.current.filePath || props.current.format.toUpperCase() === "SVG";
  const busy = () => store.runningTool() || unsupportedRaster();

  return (
    <Scroll class="min-h-0 flex-1" contentStyle={{ padding: 12, gap: 12 }}>
      {props.current.kind !== "image" ? (
        <View style={{ padding: 12, borderRadius: 10, backgroundColor: C.muted, gap: 6 }}>
          <Text style={{ fontFamily: FONT, fontSize: 12.5, fontWeight: "600", color: C.text }}>
            {props.current.kind === "video"
              ? t("tools.videoTitle")
              : props.current.kind === "figma"
                ? t("tools.figmaTitle")
                : t("tools.nonImageTitle")}
          </Text>
          <Text style={{ fontFamily: FONT, fontSize: 11.5, lineHeight: 17, color: C.text2 }}>
            {props.current.kind === "video" ? t("tools.videoDesc") : t("tools.nonImageDesc")}
          </Text>
        </View>
      ) : (
        <View style={{ gap: 12 }}>
          {/* 图标化「新版本 / 新素材」分段切换器 */}
          <View
            style={{
              flexDirection: "row",
              padding: 3,
              borderRadius: 10,
              backgroundColor: C.muted,
              borderWidth: 1,
              borderColor: C.border,
              gap: 3,
            }}
          >
            <ModeSegment
              icon="layers"
              label={t("tools.newVersion")}
              tip={t("tools.newVersionTip")}
              active={outputMode() === "version"}
              onPress={() => outputMode.set("version")}
            />
            <ModeSegment
              icon="image-plus"
              label={t("tools.newItem")}
              tip={t("tools.newItemTip")}
              active={outputMode() === "new_item"}
              onPress={() => outputMode.set("new_item")}
            />
          </View>

          {latestRes() ? (
            <View
              style={{
                paddingHorizontal: 10,
                paddingVertical: 8,
                borderRadius: 9,
                backgroundColor: C.muted,
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 8,
              }}
            >
              <Text style={{ fontFamily: MONO, fontSize: 11, color: C.text }}>
                {formatBytes(latestRes()!.beforeBytes)} → {formatBytes(latestRes()!.afterBytes)}
              </Text>
              <Badge variant={latestRes()!.savedPercent > 0 ? "success" : "secondary"}>
                {latestRes()!.savedPercent > 0
                  ? `-${latestRes()!.savedPercent}%`
                  : `${latestRes()!.width}×${latestRes()!.height}`}
              </Badge>
            </View>
          ) : null}

          {!props.current.filePath ? (
            <View style={{ padding: 10, borderRadius: 9, backgroundColor: C.muted }}>
              <Text style={{ fontFamily: FONT, fontSize: 11.5, lineHeight: 17, color: C.text2 }}>
                {t("tools.builtinNotice")}
              </Text>
            </View>
          ) : null}

          {/* 四分区工具图标栏 */}
          <View style={{ flexDirection: "row", gap: 4, padding: 3, borderRadius: 9, backgroundColor: C.muted }}>
            {TOOL_TABS.map((tab) => {
              const active = () => activeTab() === tab.id;
              return (
                <View
                  role="button"
                  accessibilityLabel={t(tab.labelKey)}
                  onPress={() => activeTab.set(tab.id)}
                  style={{
                    flex: 1,
                    flexDirection: "row",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 4,
                    height: 28,
                    borderRadius: 6,
                    backgroundColor: active() ? C.card : "transparent",
                  }}
                >
                  <Icon
                    name={tab.icon}
                    size={12}
                    color={active() ? token("foreground") : token("muted-foreground")}
                  />
                  <Text
                    style={{
                      fontFamily: FONT,
                      fontSize: 11.5,
                      fontWeight: active() ? "600" : "500",
                      color: active() ? C.text : C.text2,
                    }}
                  >
                    {t(tab.labelKey)}
                  </Text>
                </View>
              );
            })}
          </View>

          {activeTab() === "crop" ? (
            <View style={{ gap: 10 }}>
              <ToolSection title={t("tools.aspectCropTitle")} icon="crop">
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                  {ASPECT_PRESETS.map((aspect) => (
                    <Button
                      size="xs"
                      variant="outline"
                      disabled={busy()}
                      onPress={() => run({ action: "crop", cropAspect: aspect })}
                    >
                      {aspect}
                    </Button>
                  ))}
                </View>
              </ToolSection>

              <ToolSection
                title={t("tools.customCropTitle")}
                icon="sliders"
                right={
                  <View style={{ flexDirection: "row", gap: 4 }}>
                    <Button size="xs" variant="ghost" onPress={fillCenterCrop}>
                      {t("tools.centerCrop")}
                    </Button>
                    <Button size="xs" variant="ghost" onPress={resetCropRegion}>
                      {t("tools.resetRegion")}
                    </Button>
                  </View>
                }
              >
                <View style={{ flexDirection: "row", gap: 6 }}>
                  <NumericField label="X" value={cropX()} onChange={(v) => cropX.set(v)} />
                  <NumericField label="Y" value={cropY()} onChange={(v) => cropY.set(v)} />
                </View>
                <View style={{ flexDirection: "row", gap: 6 }}>
                  <NumericField label="W" value={cropW()} onChange={(v) => cropW.set(v)} />
                  <NumericField label="H" value={cropH()} onChange={(v) => cropH.set(v)} />
                </View>
                <Button
                  size="xs"
                  disabled={busy()}
                  onPress={() =>
                    run({
                      action: "crop",
                      cropAspect: "custom",
                      cropX: parseIntMin(cropX(), 0, 0),
                      cropY: parseIntMin(cropY(), 0, 0),
                      cropW: parseIntMin(cropW(), props.current.width || 100, 1),
                      cropH: parseIntMin(cropH(), props.current.height || 100, 1),
                    })
                  }
                >
                  <Icon name="crop" size={12} color={token("primary-foreground")} />
                  <Text style={{ fontFamily: FONT, fontSize: 12, color: token("primary-foreground") }}>
                    {t("tools.applyCrop")}
                  </Text>
                </Button>
              </ToolSection>

              <ToolSection title={t("tools.rotateFlipTitle")} icon="rotate-cw">
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                  <IconActionButton icon="rotate-cw" label={t("tools.rotateCW")} disabled={busy()} onPress={() => run({ action: "rotate", rotateDegrees: 90 })} />
                  <IconActionButton icon="rotate-ccw" label={t("tools.rotateCCW")} disabled={busy()} onPress={() => run({ action: "rotate", rotateDegrees: 270 })} />
                  <Button size="xs" variant="outline" disabled={busy()} onPress={() => run({ action: "rotate", rotateDegrees: 180 })}>
                    {t("tools.rotate180")}
                  </Button>
                  <IconActionButton icon="columns" label={t("tools.flipH")} disabled={busy()} onPress={() => run({ action: "flip", flipAxis: "horizontal" })} />
                  <IconActionButton icon="arrow-up-down" label={t("tools.flipV")} disabled={busy()} onPress={() => run({ action: "flip", flipAxis: "vertical" })} />
                </View>
              </ToolSection>
            </View>
          ) : null}

          {activeTab() === "adjust" ? (
            <View style={{ gap: 10 }}>
              <ToolSection
                title={t("tools.adjustTitle")}
                icon="palette"
                right={
                  <Button size="xs" variant="ghost" disabled={!hasAdjustments()} onPress={resetAdjustments}>
                    <Icon name="undo" size={12} color={token("muted-foreground")} />
                    <Text style={{ fontFamily: FONT, fontSize: 11, color: C.text2 }}>{t("tools.reset")}</Text>
                  </Button>
                }
              >
                <SliderRow label={t("tools.brightness")} valueText={`${brightness() > 0 ? "+" : ""}${brightness()}`} min={-50} max={50} value={brightness()} onChange={(v) => brightness.set(Math.round(v))} />
                <SliderRow label={t("tools.contrast")} valueText={`${contrast() > 0 ? "+" : ""}${contrast()}`} min={-50} max={50} value={contrast()} onChange={(v) => contrast.set(Math.round(v))} />
                <SliderRow label={t("tools.hue")} valueText={`${hueRotate() > 0 ? "+" : ""}${hueRotate()}°`} min={-180} max={180} value={hueRotate()} onChange={(v) => hueRotate.set(Math.round(v))} />
                <SliderRow label={t("tools.blur")} valueText={blurSigma().toFixed(1)} min={0} max={8} step={0.5} value={blurSigma()} onChange={(v) => blurSigma.set(+(v.toFixed(1)))} />
                <SliderRow label={t("tools.sharpen")} valueText={sharpenSigma().toFixed(1)} min={0} max={5} step={0.5} value={sharpenSigma()} onChange={(v) => sharpenSigma.set(+(v.toFixed(1)))} />
                <Button
                  size="xs"
                  disabled={busy() || !hasAdjustments()}
                  onPress={() =>
                    run({
                      action: "adjust",
                      brightness: brightness(),
                      contrast: contrast(),
                      hueRotate: hueRotate(),
                      blur: blurSigma(),
                      sharpen: sharpenSigma(),
                    })
                  }
                >
                  <Icon name="sliders" size={12} color={token("primary-foreground")} />
                  <Text style={{ fontFamily: FONT, fontSize: 12, color: token("primary-foreground") }}>
                    {t("tools.applyAdjust")}
                  </Text>
                </Button>
              </ToolSection>

              <ToolSection title={t("tools.filtersTitle")} icon="wand">
                <View style={{ flexDirection: "row", gap: 6 }}>
                  <IconActionButton icon="wand" label={t("tools.grayscale")} disabled={busy()} onPress={() => run({ action: "adjust", grayscale: true })} />
                  <IconActionButton icon="sparkles" label={t("tools.invert")} disabled={busy()} onPress={() => run({ action: "adjust", invert: true })} />
                </View>
              </ToolSection>
            </View>
          ) : null}

          {activeTab() === "size" ? (
            <View style={{ gap: 10 }}>
              <ToolSection title={t("tools.resizeTitle")} icon="maximize">
                <SliderRow
                  label={`${scalePercent()}%`}
                  valueText={`${Math.max(1, Math.round((props.current.width || 0) * (scalePercent() / 100)))}×${Math.max(1, Math.round((props.current.height || 0) * (scalePercent() / 100)))}`}
                  min={10}
                  max={200}
                  value={scalePercent()}
                  onChange={(v) => scalePercent.set(Math.round(v))}
                />
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 5 }}>
                  {[25, 50, 75, 150].map((pct) => (
                    <Button size="xs" variant={scalePercent() === pct ? "secondary" : "outline"} onPress={() => scalePercent.set(pct)}>
                      {`${pct}%`}
                    </Button>
                  ))}
                </View>
                <Button size="xs" variant="outline" disabled={busy()} onPress={() => run({ action: "resize", scalePercent: scalePercent() })}>
                  {t("tools.resizeAction")}
                </Button>
              </ToolSection>

              <ToolSection
                title={t("tools.customSizeTitle")}
                icon="sliders"
                right={
                  <Button size="xs" variant={lockAspect() ? "secondary" : "ghost"} onPress={() => lockAspect.set(!lockAspect())}>
                    <Icon name="link" size={11} color={lockAspect() ? token("foreground") : token("muted-foreground")} />
                    <Text style={{ fontFamily: FONT, fontSize: 11, color: lockAspect() ? C.text : C.text2 }}>
                      {t("tools.lockAspect")}
                    </Text>
                  </Button>
                }
              >
                <View style={{ flexDirection: "row", gap: 6 }}>
                  <NumericField label="W" value={targetW()} onChange={onWidthChange} />
                  <NumericField label="H" value={targetH()} onChange={onHeightChange} />
                </View>
                <Button
                  size="xs"
                  disabled={busy()}
                  onPress={() =>
                    run({
                      action: "resize",
                      targetWidth: parseIntMin(targetW(), props.current.width || 100, 1),
                      targetHeight: parseIntMin(targetH(), props.current.height || 100, 1),
                    })
                  }
                >
                  {t("tools.applySize")}
                </Button>
              </ToolSection>

              <ToolSection title={t("tools.frameTitle")} icon="square">
                <SliderRow label={t("tools.radius")} valueText={`${borderRadius()}px`} min={0} max={120} value={borderRadius()} onChange={(v) => borderRadius.set(Math.round(v))} />
                <SliderRow label={t("tools.padding")} valueText={`${framePadding()}px`} min={0} max={120} value={framePadding()} onChange={(v) => framePadding.set(Math.round(v))} />
                <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                  <Text style={{ fontFamily: FONT, fontSize: 11.5, color: C.text2 }}>{t("tools.bgColor")}</Text>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                    {FRAME_BG_SWATCHES.map((sw) => {
                      const active = () => frameBg() === sw.hex;
                      return (
                        <View
                          role="button"
                          accessibilityLabel={sw.labelKey ? t(sw.labelKey) : sw.hex}
                          onPress={() => frameBg.set(sw.hex)}
                          style={{
                            width: 22,
                            height: 22,
                            borderRadius: 6,
                            alignItems: "center",
                            justifyContent: "center",
                            backgroundColor: sw.hex === "transparent" ? C.muted : sw.hex,
                            borderWidth: active() ? 2 : 1,
                            borderColor: active() ? C.accent : C.border,
                          }}
                        >
                          {sw.hex === "transparent" ? <Icon name="eye-off" size={11} color={token("muted-foreground")} /> : null}
                        </View>
                      );
                    })}
                  </View>
                </View>
                <IconActionButton
                  icon="square"
                  label={t("tools.applyFrame")}
                  disabled={busy() || (borderRadius() === 0 && framePadding() === 0)}
                  onPress={() => run({ action: "frame", borderRadius: borderRadius(), padding: framePadding(), bgHex: frameBg() })}
                />
              </ToolSection>
            </View>
          ) : null}

          {activeTab() === "export" ? (
            <View style={{ gap: 10 }}>
              <ToolSection title={t("tools.compressTitle")} icon="archive">
                <SliderRow label={t("tools.compressDesc", { quality: compressQuality() })} valueText={`${compressQuality()}%`} min={40} max={95} value={compressQuality()} onChange={(v) => compressQuality.set(Math.round(v))} />
                <Button size="xs" disabled={busy()} onPress={() => run({ action: "compress", quality: compressQuality() })}>
                  {t("tools.compressAction")}
                </Button>
              </ToolSection>

              <ToolSection title={t("tools.convertTitle")} icon="image">
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                  {(["jpeg", "png", "webp"] as const).map((fmt) => (
                    <Button
                      size="xs"
                      variant="outline"
                      disabled={busy()}
                      onPress={() => run({ action: "convert", targetFormat: fmt, quality: fmt === "jpeg" ? 88 : compressQuality() })}
                    >
                      {fmt.toUpperCase()}
                    </Button>
                  ))}
                </View>
              </ToolSection>

              <ToolSection title={t("tools.exifTitle")} icon="eye-off">
                <Button size="xs" variant="outline" disabled={busy()} onPress={() => run({ action: "strip_exif" })}>
                  {t("tools.exifAction")}
                </Button>
              </ToolSection>
            </View>
          ) : null}

          {props.current.versions.length > 0 ? (
            <View style={{ gap: 6, paddingTop: 8, borderTopWidth: 1, borderTopColor: C.border }}>
              <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
                  <Icon name="layers" size={12} color={token("muted-foreground")} />
                  <Text style={{ fontFamily: FONT, fontSize: 11.5, fontWeight: "600", color: C.text2 }}>
                    {t("detail.versionsTitle")}
                  </Text>
                </View>
                <Badge variant="secondary">{`${props.current.versions.length}`}</Badge>
              </View>
              <Each of={props.current.versions} key={(v) => v.id}>
                {(v) => {
                  const isActive = () => v().filePath === props.current.filePath;
                  return (
                    <View
                      role="button"
                      onPress={() => store.restoreVersion(props.current.id, v())}
                      style={{
                        paddingHorizontal: 8,
                        paddingVertical: 7,
                        borderRadius: 8,
                        backgroundColor: C.muted,
                        borderWidth: 1,
                        borderColor: isActive() ? C.accent : "transparent",
                        flexDirection: "row",
                        justifyContent: "space-between",
                        alignItems: "center",
                        gap: 6,
                      }}
                    >
                      <View style={{ flexDirection: "row", alignItems: "center", gap: 5, flex: 1, minWidth: 0, overflow: "hidden" }}>
                        {isActive() ? <Icon name="check" size={12} color={C.accent} /> : null}
                        <Text style={{ fontFamily: FONT, fontSize: 11.5, color: C.text }}>{v().label}</Text>
                      </View>
                      <Text style={{ fontFamily: MONO, fontSize: 10.5, color: C.text2, flexShrink: 0 }}>
                        {v().width}×{v().height} · {formatBytes(v().sizeBytes)}
                      </Text>
                    </View>
                  );
                }}
              </Each>
            </View>
          ) : null}
        </View>
      )}
    </Scroll>
  );
}

function ModeSegment(props: { icon: string; label: string; tip: string; active: boolean; onPress: () => void }) {
  return (
    <View style={{ flex: 1 }}>
      <Tooltip
        content={props.tip}
        trigger={
          <View
            role="button"
            accessibilityLabel={props.label}
            onPress={props.onPress}
            style={{
              width: "100%",
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "center",
              gap: 6,
              height: 30,
              borderRadius: 7,
              backgroundColor: props.active ? C.card : "transparent",
              borderWidth: 1,
              borderColor: props.active ? C.border : "transparent",
            }}
          >
            <Icon name={props.icon} size={13} color={props.active ? token("foreground") : token("muted-foreground")} />
            <Text
              style={{
                fontFamily: FONT,
                fontSize: 12,
                fontWeight: props.active ? "600" : "500",
                color: props.active ? C.text : C.text2,
              }}
            >
              {props.label}
            </Text>
          </View>
        }
      />
    </View>
  );
}

function IconActionButton(props: { icon: string; label: string; disabled?: boolean; onPress: () => void }) {
  return (
    <Button size="xs" variant="outline" disabled={props.disabled} onPress={props.onPress}>
      <Icon name={props.icon} size={12} color={token("foreground")} />
      <Text style={{ fontFamily: FONT, fontSize: 11.5, color: C.text }}>{props.label}</Text>
    </Button>
  );
}

function ToolSection(props: { title: string; icon: string; right?: unknown; children?: unknown }) {
  return (
    <View style={{ padding: 10, borderRadius: 10, borderWidth: 1, borderColor: C.border, backgroundColor: C.card, gap: 8 }}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
          <Icon name={props.icon} size={13} color={token("muted-foreground")} />
          <Text style={{ fontFamily: FONT, fontSize: 12, fontWeight: "600", color: C.text }}>{props.title}</Text>
        </View>
        {props.right as never}
      </View>
      {props.children as never}
    </View>
  );
}

function SliderRow(props: {
  label: string;
  valueText: string;
  min: number;
  max: number;
  step?: number;
  value: number;
  onChange: (v: number) => void;
}) {
  return (
    <View style={{ gap: 3 }}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
        <Text style={{ fontFamily: FONT, fontSize: 11.5, color: C.text2 }}>{props.label}</Text>
        <Text style={{ fontFamily: MONO, fontSize: 11, color: C.text }}>{props.valueText}</Text>
      </View>
      <Slider
        min={props.min}
        max={props.max}
        step={props.step ?? 1}
        value={props.value}
        onChange={(v) => props.onChange(typeof v === "number" ? v : v[0])}
      />
    </View>
  );
}

function NumericField(props: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <View style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: 5 }}>
      <Text style={{ fontFamily: MONO, fontSize: 11, fontWeight: "600", color: C.text2, width: 14 }}>
        {props.label}
      </Text>
      <View style={{ flex: 1 }}>
        <Input size="sm" value={props.value} onChange={props.onChange} />
      </View>
    </View>
  );
}

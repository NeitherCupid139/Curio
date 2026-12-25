// [INPUT]: 依赖 nsgo 的 Scroll/signal/Text/View、components/ui 的 Badge/Button/Slider、../i18n、../store、../theme 与 ../types
// [OUTPUT]: 导出 ToolsPanel（五类内置图片处理工具、体积对比结果条与可一键回切的版本历史列表，视频素材显示专用提示）
// [POS]: curio/components 的内置图片工具子面板，由 InspectorSidebar 挂载。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { Scroll, signal, Text, View } from "nsh";
import { Badge } from "../../components/ui/badge";
import { Button } from "../../components/ui/button";
import { Slider } from "../../components/ui/slider";
import { t } from "../i18n";
import { formatBytes, type CurioStore } from "../store";
import { C, FONT, MONO } from "../theme";
import type { ReferenceItem } from "../types";


export function ToolsPanel(props: { store: CurioStore; current: ReferenceItem }) {
  const { store } = props;
  const compressQuality = signal(78);
  const scalePercent = signal(50);
  const outputMode = signal<"version" | "new_item">("version");

  const run = (patch: Omit<Parameters<CurioStore["executeImageTool"]>[0], "itemId" | "outputMode">) => {
    void store.executeImageTool({
      itemId: props.current.id,
      outputMode: outputMode(),
      ...patch,
    });
  };

  const latestRes = () => store.lastToolResult();

  return (
    <Scroll class="min-h-0 flex-1" contentStyle={{ padding: 14, gap: 13 }}>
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
            {props.current.kind === "video"
              ? t("tools.videoDesc")
              : t("tools.nonImageDesc")}
          </Text>
        </View>
      ) : (
        <View style={{ gap: 13 }}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
        <Text style={{ fontFamily: FONT, fontSize: 11.5, fontWeight: "600", color: C.text2 }}>
          {t("tools.outputMode")}
        </Text>
        <View style={{ flexDirection: "row", gap: 6 }}>
          <Button
            size="xs"
            variant={outputMode() === "version" ? "secondary" : "outline"}
            onPress={() => outputMode.set("version")}
          >
            {t("tools.newVersion")}
          </Button>
          <Button
            size="xs"
            variant={outputMode() === "new_item" ? "secondary" : "outline"}
            onPress={() => outputMode.set("new_item")}
          >
            {t("tools.newItem")}
          </Button>
        </View>
      </View>

      {latestRes() ? (
        <View
          style={{
            padding: 10,
            borderRadius: 9,
            backgroundColor: C.muted,
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <Text style={{ fontFamily: MONO, fontSize: 11.5, color: C.text }}>
            {formatBytes(latestRes()!.beforeBytes)} → {formatBytes(latestRes()!.afterBytes)}
          </Text>
          <Badge variant={latestRes()!.savedPercent > 0 ? "success" : "secondary"}>
            {latestRes()!.savedPercent > 0 ? `-${latestRes()!.savedPercent}%` : `${latestRes()!.width}×${latestRes()!.height}`}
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

      <ToolCard title={t("tools.compressTitle")} desc={t("tools.compressDesc", { quality: compressQuality() })}>
        <Slider
          min={40}
          max={95}
          value={compressQuality()}
          onChange={(v) => compressQuality.set(typeof v === "number" ? v : v[0])}
        />
        <Button
          size="xs"
          disabled={store.runningTool()}
          onPress={() => run({ action: "compress", quality: compressQuality() })}
        >
          {t("tools.compressAction")}
        </Button>
      </ToolCard>

      <ToolCard title={t("tools.convertTitle")} desc={t("tools.convertDesc")}>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
          <Button
            size="xs"
            variant="outline"
            disabled={store.runningTool()}
            onPress={() => run({ action: "convert", targetFormat: "jpeg", quality: 88 })}
          >
            {t("tools.convertTo", { fmt: "JPEG" })}
          </Button>
          <Button
            size="xs"
            variant="outline"
            disabled={store.runningTool()}
            onPress={() => run({ action: "convert", targetFormat: "png" })}
          >
            {t("tools.convertTo", { fmt: "PNG" })}
          </Button>
          <Button
            size="xs"
            variant="outline"
            disabled={store.runningTool()}
            onPress={() => run({ action: "convert", targetFormat: "webp", quality: compressQuality() })}
          >
            {t("tools.convertTo", { fmt: "WEBP" })}
          </Button>
        </View>
      </ToolCard>

      <ToolCard title={t("tools.resizeTitle")} desc={t("tools.resizeDesc", { percent: scalePercent() })}>
        <Slider
          min={25}
          max={100}
          value={scalePercent()}
          onChange={(v) => scalePercent.set(typeof v === "number" ? v : v[0])}
        />
        <Button
          size="xs"
          variant="outline"
          disabled={store.runningTool()}
          onPress={() => run({ action: "resize", scalePercent: scalePercent() })}
        >
          {t("tools.resizeAction")}
        </Button>
      </ToolCard>

      <ToolCard title={t("tools.transformTitle")} desc={t("tools.transformDesc")}>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
          <Button size="xs" variant="outline" onPress={() => run({ action: "rotate", rotateDegrees: 90 })}>
            {t("tools.rotateCW")}
          </Button>
          <Button size="xs" variant="outline" onPress={() => run({ action: "rotate", rotateDegrees: 270 })}>
            {t("tools.rotateCCW")}
          </Button>
          <Button size="xs" variant="outline" onPress={() => run({ action: "flip", flipAxis: "horizontal" })}>
            {t("tools.flipH")}
          </Button>
          <Button size="xs" variant="outline" onPress={() => run({ action: "crop", cropAspect: "1:1" })}>
            1:1
          </Button>
          <Button size="xs" variant="outline" onPress={() => run({ action: "crop", cropAspect: "4:3" })}>
            4:3
          </Button>
          <Button size="xs" variant="outline" onPress={() => run({ action: "crop", cropAspect: "16:9" })}>
            16:9
          </Button>
        </View>
      </ToolCard>

      <ToolCard title={t("tools.exifTitle")} desc={t("tools.exifDesc")}>
        <Button
          size="xs"
          variant="outline"
          disabled={store.runningTool()}
          onPress={() => run({ action: "strip_exif" })}
        >
          {t("tools.exifAction")}
        </Button>
      </ToolCard>

      {props.current.versions.length > 0 ? (
        <View style={{ gap: 6, paddingTop: 6, borderTopWidth: 1, borderTopColor: C.border }}>
          <Text style={{ fontFamily: FONT, fontSize: 11.5, fontWeight: "600", color: C.text2 }}>
            {t("tools.versionsTitle")}
          </Text>
          <Each of={props.current.versions} key={(v) => v.id}>
            {(v) => (
              <View
                role="button"
                onPress={() => store.restoreVersion(props.current.id, v())}
                style={{
                  padding: 8,
                  borderRadius: 8,
                  backgroundColor: C.muted,
                  flexDirection: "row",
                  justifyContent: "space-between",
                  alignItems: "center",
                }}
              >
                <Text style={{ fontFamily: FONT, fontSize: 11.5, color: C.text }}>{v().label}</Text>
                <Text style={{ fontFamily: MONO, fontSize: 10.5, color: C.text2 }}>
                  {v().width}×{v().height} · {formatBytes(v().sizeBytes)}
                </Text>
              </View>
            )}
          </Each>
        </View>
      ) : null}
        </View>
      )}
    </Scroll>
  );
}

function ToolCard(props: { title: string; desc: string; children?: unknown }) {
  return (
    <View
      style={{
        padding: 11,
        borderRadius: 10,
        borderWidth: 1,
        borderColor: C.border,
        backgroundColor: C.card,
        gap: 8,
      }}
    >
      <View style={{ gap: 2 }}>
        <Text style={{ fontFamily: FONT, fontSize: 12.5, fontWeight: "600", color: C.text }}>
          {props.title}
        </Text>
        <Text style={{ fontFamily: FONT, fontSize: 11, color: C.text2 }}>{props.desc}</Text>
      </View>
      {props.children as never}
    </View>
  );
}

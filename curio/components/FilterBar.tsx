// [INPUT]: 依赖 nsgo 的 Text/View、components/ui 的 Button、../store、../theme 与 ../types
// [OUTPUT]: 导出 FilterBar（按当前库实有格式动态收敛、构图比例与双环主色调色板快速过滤素材库）
// [POS]: curio/components 的多维筛选条，紧贴 TopBar 下方按需展开。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { Text, View } from "nsh";
import { Button } from "../../components/ui/button";
import { t, type I18nKey } from "../i18n";
import type { CurioStore } from "../store";
import { C, FONT } from "../theme";
import type { AspectFilter } from "../types";

const CANONICAL_FORMATS = [
  "PNG",
  "JPEG",
  "WEBP",
  "GIF",
  "HEIC",
  "AVIF",
  "TIFF",
  "SVG",
  "MP4",
  "MOV",
  "M4V",
  "WEBM",
  "GLB",
  "GLTF",
  "OBJ",
  "STL",
  "FIGMA",
  "PSD",
];
const FALLBACK_FORMATS = ["PNG", "JPEG", "WEBP", "MP4", "GLB", "FIGMA"];

const ASPECTS: { key: AspectFilter; labelKey: I18nKey }[] = [
  { key: "all", labelKey: "filter.aspect.all" },
  { key: "portrait", labelKey: "filter.aspect.portrait" },
  { key: "landscape", labelKey: "filter.aspect.landscape" },
  { key: "square", labelKey: "filter.aspect.square" },
];
const COLOR_SWATCHES = ["#111318", "#2563eb", "#dc2626", "#f59e0b", "#10b981", "#8b5cf6", "#f5f3ee"];

export function FilterBar(props: { store: CurioStore }) {
  const { store } = props;
  const f = () => store.filters();

  // 仅展示当前素材库中实际存在的格式（加上当前已选格式），避免 19 个空格式平铺溢出
  const availableFormats = () => {
    const present = new Set<string>();
    for (const it of store.items()) {
      const fmt = (it.format || "").toUpperCase();
      if (fmt) present.add(fmt);
    }
    const activeFmt = f().format;
    if (activeFmt && activeFmt !== "all") present.add(activeFmt.toUpperCase());
    if (present.size === 0) return ["all", ...FALLBACK_FORMATS];
    const ordered = CANONICAL_FORMATS.filter((fmt) => present.has(fmt));
    for (const fmt of present) {
      if (!ordered.includes(fmt)) ordered.push(fmt);
    }
    return ["all", ...ordered];
  };

  return (
    <View
      style={{
        flexShrink: 0,
        flexDirection: "row",
        flexWrap: "wrap",
        alignItems: "center",
        gap: 12,
        paddingHorizontal: 16,
        paddingVertical: 8,
        borderBottomWidth: 1,
        borderBottomColor: C.border,
        backgroundColor: C.sidebar,
      }}
    >
      <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 4 }}>
        <Text style={{ fontFamily: FONT, fontSize: 11, color: C.text2, marginRight: 2 }}>{t("filter.format")}</Text>
        <Each of={availableFormats()} key={(x) => x}>
          {(fmt) => (
            <Button
              size="xs"
              variant={f().format === fmt() ? "secondary" : "ghost"}
              onPress={() => store.filters.update((cur) => ({ ...cur, format: fmt() }))}
            >
              {fmt() === "all" ? t("common.all") : fmt()}
            </Button>
          )}
        </Each>
      </View>

      <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
        <Text style={{ fontFamily: FONT, fontSize: 11, color: C.text2, marginRight: 2 }}>{t("filter.aspect")}</Text>
        <Each of={ASPECTS} key={(x) => x.key}>
          {(a) => (
            <Button
              size="xs"
              variant={f().aspect === a().key ? "secondary" : "ghost"}
              onPress={() => store.filters.update((cur) => ({ ...cur, aspect: a().key }))}
            >
              {t(a().labelKey)}
            </Button>
          )}
        </Each>
      </View>

      <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
        <Text style={{ fontFamily: FONT, fontSize: 11, color: C.text2, marginRight: 2 }}>{t("filter.color")}</Text>
        <Each of={COLOR_SWATCHES} key={(hex) => hex}>
          {(hex) => {
            const active = () => f().colorHex.toLowerCase() === hex().toLowerCase();
            return (
              <View
                role="button"
                accessibilityLabel={t("filter.colorAria", { hex: hex() })}
                onPress={() =>
                  store.filters.update((cur) => ({
                    ...cur,
                    colorHex: cur.colorHex.toLowerCase() === hex().toLowerCase() ? "" : hex(),
                  }))
                }
                style={{
                  width: 22,
                  height: 22,
                  borderRadius: 11,
                  alignItems: "center",
                  justifyContent: "center",
                  borderWidth: 1.5,
                  borderColor: active() ? C.accent : "transparent",
                }}
              >
                <View
                  style={{
                    width: 15,
                    height: 15,
                    borderRadius: 7.5,
                    backgroundColor: hex(),
                    borderWidth: 1,
                    borderColor: C.border,
                  }}
                />
              </View>
            );
          }}
        </Each>
      </View>

      {store.hasActiveFilters() ? (
        <Button size="xs" variant="ghost" onPress={store.clearFilters}>
          {t("filter.clear")}
        </Button>
      ) : null}
    </View>
  );
}

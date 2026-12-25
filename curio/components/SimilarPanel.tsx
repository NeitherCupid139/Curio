// [INPUT]: 依赖 nsgo 的 computed/Image/Scroll/Text/token/View、components/ui 的 Icon、./ItemContextMenu 与 ../i18n、../store、../theme、../types
// [OUTPUT]: 导出 SimilarPanel（双列视觉图卡网格展示色彩与语义最相近的参考素材及匹配度百分比，支持右键上下文菜单）
// [POS]: curio/components 的相似推荐子面板，由 InspectorSidebar 挂载。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { computed, Image, Scroll, Text, token, View } from "nsh";
import { Icon } from "../../components/ui/icon";
import { ItemContextMenu } from "./ItemContextMenu";
import { t } from "../i18n";
import type { CurioStore } from "../store";
import { C, FONT, MONO } from "../theme";
import type { ReferenceItem } from "../types";

export function SimilarPanel(props: { store: CurioStore; current: ReferenceItem }) {
  const matches = computed(() => props.store.similarItems(props.current));

  return (
    <Scroll class="min-h-0 flex-1" contentStyle={{ padding: 14, gap: 12 }}>
      <Text style={{ fontFamily: FONT, fontSize: 12, color: C.text2 }}>
        {t("similar.header", { title: props.current.title })}
      </Text>

      {matches().length === 0 ? (
        <View style={{ padding: 16, borderRadius: 10, backgroundColor: C.muted }}>
          <Text style={{ fontFamily: FONT, fontSize: 12, color: C.text2 }}>
            {t("similar.empty")}
          </Text>
        </View>
      ) : (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
          <Each of={matches()} key={(m) => m.item.id}>
            {(m) => (
              <ItemContextMenu
                store={props.store}
                item={m().item}
                triggerStyle={{ width: "47.5%" }}
                trigger={
                  <View
                    role="button"
                    accessibilityLabel={t("similar.cardAria", { title: m().item.title, score: m().score })}
                    onPress={() => props.store.selectedId.set(m().item.id)}
                    style={{
                      width: "100%",
                      borderRadius: 10,
                      borderWidth: 1,
                      borderColor: C.border,
                      backgroundColor: C.card,
                      overflow: "hidden",
                    }}
                  >
                    <View style={{ width: "100%", height: 112, position: "relative", backgroundColor: C.muted }}>
                      {m().item.thumbUri || (m().item.kind === "image" ? m().item.previewUri : "") ? (
                        <Image
                          src={m().item.thumbUri || m().item.previewUri}
                          style={{ width: "100%", height: "100%", objectFit: "cover" }}
                        />
                      ) : (
                        <View style={{ width: "100%", height: "100%", alignItems: "center", justifyContent: "center" }}>
                          <Icon
                            name={m().item.kind === "video" ? "film" : m().item.kind === "figma" ? "pen-tool" : "file"}
                            size={22}
                            color={token("muted-foreground")}
                          />
                        </View>
                      )}
                      <View
                        style={{
                          position: "absolute",
                          top: 6,
                          left: 6,
                          paddingHorizontal: 6,
                          paddingVertical: 2,
                          borderRadius: 6,
                          backgroundColor: "rgba(12,12,14,0.74)",
                        }}
                      >
                        <Text style={{ fontFamily: MONO, fontSize: 10.5, fontWeight: "600", color: "#fafafa" }}>
                          {m().score}%
                        </Text>
                      </View>
                    </View>
                    <View style={{ paddingHorizontal: 8, paddingVertical: 6 }}>
                      <Text
                        style={{ fontFamily: FONT, fontSize: 11.5, fontWeight: "500", color: C.text }}
                      >
                        {m().item.title}
                      </Text>
                    </View>
                  </View>
                }
              />
            )}
          </Each>
        </View>
      )}
    </Scroll>
  );
}

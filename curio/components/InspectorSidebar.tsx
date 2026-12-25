// [INPUT]: 依赖 nsh 的 Text/View、components/ui 的 Tabs/TabsList/TabsTab、./InfoPanel、./SimilarPanel、./ToolsPanel、../store 与 ../theme
// [OUTPUT]: 导出 InspectorSidebar（右侧检查器薄壳：常规视图显示信息/相似/工具三页签；infoOnly 模式隐藏顶部页签直出 InfoPanel）
// [POS]: curio/components 的右侧详情抽屉容器，保持岛屿右侧轻面板与单层 tab 壳层。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { Text, View } from "nsh";
import { Tabs, TabsList, TabsTab } from "../../components/ui/tabs";
import { t } from "../i18n";
import type { CurioStore } from "../store";
import { C, FONT } from "../theme";
import type { InspectorTab } from "../types";
import { InfoPanel } from "./InfoPanel";
import { SimilarPanel } from "./SimilarPanel";
import { ToolsPanel } from "./ToolsPanel";

export function InspectorSidebar(props: {
  store: CurioStore;
  dragRegion?: boolean;
  topGap?: number;
  infoOnly?: boolean;
}) {
  const { store } = props;
  const item = () => store.selectedItem();
  const topGap = () => props.topGap ?? 6;
  const infoOnly = () => Boolean(props.infoOnly);

  return (
    <View
      style={{
        flex: 1,
        minHeight: 0,
        minWidth: 0,
        flexDirection: "column",
        paddingBottom: 6,
        paddingLeft: 4,
        paddingRight: 8,
        backgroundColor: "transparent",
      }}
    >
      {topGap() > 0 ? (
        <View
          desktop={props.dragRegion ? { windowDrag: true } : undefined}
          style={{ height: topGap(), flexShrink: 0 }}
        />
      ) : null}
      <View
        style={{
          flex: 1,
          minHeight: 0,
          minWidth: 0,
          flexDirection: "column",
          backgroundColor: C.bg,
          borderRadius: 12,
          borderWidth: 1,
          borderColor: C.border,
          overflow: "hidden",
          boxShadow: "0 1px 3px rgba(0,0,0,0.06), 0 1px 2px -1px rgba(0,0,0,0.04)",
        }}
      >
        {infoOnly() ? null : (
          <View
            desktop={props.dragRegion ? { windowDrag: true } : undefined}
            style={{
              height: 42,
              flexShrink: 0,
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "center",
              paddingHorizontal: 10,
              borderBottomWidth: 1,
              borderBottomColor: C.border,
            }}
          >
            <Tabs
              value={store.inspectorTab()}
              onChange={(v) => store.inspectorTab.set(v as InspectorTab)}
            >
              <TabsList>
                <TabsTab value="info">{t("inspector.tab.info")}</TabsTab>
                <TabsTab value="similar">{t("inspector.tab.similar")}</TabsTab>
                <TabsTab value="tools">{t("inspector.tab.tools")}</TabsTab>
              </TabsList>
            </Tabs>
          </View>
        )}

        {!item() ? (
          <View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 24 }}>
            <Text style={{ fontFamily: FONT, fontSize: 12.5, color: C.text2 }}>
              {t("inspector.empty")}
            </Text>
          </View>
        ) : infoOnly() || store.inspectorTab() === "info" ? (
          <InfoPanel store={store} current={item()!} />
        ) : store.inspectorTab() === "similar" ? (
          <SimilarPanel store={store} current={item()!} />
        ) : (
          <ToolsPanel store={store} current={item()!} />
        )}
      </View>
    </View>
  );
}

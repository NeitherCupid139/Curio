// [INPUT]: 依赖 nsh 的 Text/token/View、nsh/desktop 的 titleBar、components/ui 的 Button/ButtonFace/Icon/Input/Popover/Tabs/TabsList/TabsTab/Tooltip、../store、../theme 与 ../types
// [OUTPUT]: 导出 TopBar（单行顶栏：侧栏展开钮、视图标题与计数；非待审核视图展示搜索框、筛选、排布与排序双行菜单、纯图切换与右侧详情栏开关）
// [POS]: curio/components 的主舞台顶栏，待审核视图隐藏无意义的搜索/筛选/排布/纯图控件保持聚焦。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { Text, token, View } from "nsh";
import { titleBar } from "nsh/desktop";
import { Button, ButtonFace } from "../../components/ui/button";
import { Icon } from "../../components/ui/icon";
import { Input } from "../../components/ui/input";
import { Popover } from "../../components/ui/popover";
import { Tabs, TabsList, TabsTab } from "../../components/ui/tabs";
import { Tooltip } from "../../components/ui/tooltip";
import { t } from "../i18n";
import type { CurioStore } from "../store";
import { C, FONT } from "../theme";
import type { LayoutMode, SortKey } from "../types";

const LAYOUT_ICON: Record<LayoutMode, string> = {
  masonry: "columns",
  grid: "grid",
  list: "list",
};

export function TopBar(props: {
  store: CurioStore;
  title: string;
  count: number;
  sidebarOpen: boolean;
  onToggleSidebar: () => void;
}) {
  const { store } = props;
  const inReview = () => store.activeNav() === "sys:to_review";
  const currentLayoutIcon = () => LAYOUT_ICON[store.layoutMode()];
  const currentSort = (): SortKey => {
    const s = store.sortBy();
    return s === "title" || s === "size" ? s : "newest";
  };

  return (
    <View
      desktop={{ windowDrag: true }}
      style={{
        height: 42,
        flexShrink: 0,
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        paddingLeft: props.sidebarOpen ? 16 : titleBar().left > 0 ? titleBar().left + 12 : 12,
        paddingRight: 14,
        gap: 10,
        borderBottomWidth: 1,
        borderBottomColor: C.border,
      }}
    >
      <View
        desktop={{ windowDrag: true }}
        style={{ flexDirection: "row", alignItems: "center", gap: 8, minWidth: 0, flexShrink: 1 }}
      >
        {props.sidebarOpen ? null : (
          <Tooltip
            content={t("topbar.expandSidebar")}
            trigger={
              <Button
                size="icon-sm"
                variant="ghost"
                accessibilityLabel={t("topbar.expandSidebar")}
                onPress={props.onToggleSidebar}
              >
                <Icon name="panel-left" size={16} color={token("foreground")} />
              </Button>
            }
          />
        )}
        <Text
          style={{ fontFamily: FONT, fontSize: 14, fontWeight: "600", color: C.text }}
        >
          {props.title}
        </Text>
        <Text style={{ fontFamily: FONT, fontSize: 12, color: C.text2 }}>
          {props.count}
        </Text>
      </View>

      {/* 顶栏中段留白弹性拖动区 */}
      <View desktop={{ windowDrag: true }} style={{ flex: 1, height: "100%", minWidth: 16 }} />

      {inReview() ? null : (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flexShrink: 0 }}>
          <View style={{ width: 224, position: "relative", justifyContent: "center" }}>
            <Input
              size="sm"
              value={store.searchQuery()}
              onChange={(v) => store.searchQuery.set(v)}
              placeholder={t("topbar.searchPlaceholder")}
            />
            {store.searchQuery().trim() ? (
              <View
                style={{
                  position: "absolute",
                  right: 3,
                  top: 0,
                  bottom: 0,
                  justifyContent: "center",
                }}
              >
                <Tooltip
                  content={t("topbar.clearSearch")}
                  trigger={
                    <Button
                      size="icon-xs"
                      variant="ghost"
                      accessibilityLabel={t("topbar.clearSearch")}
                      onPress={() => store.searchQuery.set("")}
                    >
                      <Icon name="x" size={12} color={token("foreground")} />
                    </Button>
                  }
                />
              </View>
            ) : null}
          </View>

          <Tooltip
            content={t("topbar.filterTooltip")}
            trigger={
              <Button
                size="sm"
                variant={store.filterOpen() || store.hasActiveFilters() ? "secondary" : "ghost"}
                onPress={() => store.filterOpen.set(!store.filterOpen())}
              >
                <Icon name="sliders-horizontal" size={14} color={token("foreground")} />
                <Text style={{ fontFamily: FONT, fontSize: 12, color: C.text }}>{t("topbar.filter")}</Text>
                {store.hasActiveFilters() ? (
                  <View
                    style={{
                      width: 6,
                      height: 6,
                      borderRadius: 3,
                      backgroundColor: C.accent,
                    }}
                  />
                ) : null}
              </Button>
            }
          />

          {/* 视图排布 + 排序方式双行弹出菜单 */}
          <Popover
            placement="bottom"
            align="end"
            accessibilityLabel={t("topbar.viewAndSort")}
            contentClass="p-3"
            trigger={
              <ButtonFace size="sm" variant="ghost">
                <Icon name={currentLayoutIcon()} size={14} color={token("foreground")} />
                <Text style={{ fontFamily: FONT, fontSize: 12, color: C.text }}>{t("topbar.view")}</Text>
                <Icon name="chevron-down" size={12} color={token("muted-foreground")} />
              </ButtonFace>
            }
          >
            <View style={{ width: 292, gap: 12 }}>
              {/* 第一行：排布方式 Tab */}
              <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
                <Text style={{ fontFamily: FONT, fontSize: 12, fontWeight: "500", color: C.text2, minWidth: 38 }}>
                  {t("topbar.layout")}
                </Text>
                <Tabs
                  value={store.layoutMode()}
                  onChange={(v) => store.layoutMode.set(v as LayoutMode)}
                >
                  <TabsList>
                    <TabsTab value="masonry">
                      <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                        <Icon name="columns" size={13} color={token("foreground")} />
                        <Text style={{ fontFamily: FONT, fontSize: 11.5 }}>{t("topbar.layout.masonry")}</Text>
                      </View>
                    </TabsTab>
                    <TabsTab value="grid">
                      <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                        <Icon name="grid" size={13} color={token("foreground")} />
                        <Text style={{ fontFamily: FONT, fontSize: 11.5 }}>{t("topbar.layout.grid")}</Text>
                      </View>
                    </TabsTab>
                    <TabsTab value="list">
                      <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                        <Icon name="list" size={13} color={token("foreground")} />
                        <Text style={{ fontFamily: FONT, fontSize: 11.5 }}>{t("topbar.layout.list")}</Text>
                      </View>
                    </TabsTab>
                  </TabsList>
                </Tabs>
              </View>

              {/* 第二行：排序方式 Tab */}
              <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
                <Text style={{ fontFamily: FONT, fontSize: 12, fontWeight: "500", color: C.text2, minWidth: 38 }}>
                  {t("topbar.sort")}
                </Text>
                <Tabs
                  value={currentSort()}
                  onChange={(v) => store.sortBy.set(v as SortKey)}
                >
                  <TabsList>
                    <TabsTab value="newest">{t("topbar.sort.newest")}</TabsTab>
                    <TabsTab value="title">{t("topbar.sort.title")}</TabsTab>
                    <TabsTab value="size">{t("topbar.sort.size")}</TabsTab>
                  </TabsList>
                </Tabs>
              </View>
            </View>
          </Popover>

          <Tooltip
            content={store.cardMinimal() ? t("topbar.cardMinimalOff") : t("topbar.cardMinimalOn")}
            trigger={
              <Button
                size="icon-sm"
                variant={store.cardMinimal() ? "secondary" : "ghost"}
                accessibilityLabel={t("topbar.toggleMinimal")}
                onPress={() => store.cardMinimal.set(!store.cardMinimal())}
              >
                <Icon name="image" size={15} color={token("foreground")} />
              </Button>
            }
          />

          {store.detailOpen() || store.inspectorOpen() ? (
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
          ) : null}
        </View>
      )}
    </View>
  );
}

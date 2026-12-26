// [INPUT]: 依赖 nsh 的 Text/token/View、nsh/desktop 的 titleBar、components/ui 的 Button/ButtonFace/Icon/Input/Popover/Tabs/TabsList/TabsTab/Tooltip、../store、../theme 与 ../types
// [OUTPUT]: 导出 TopBar（单行顶栏：侧栏展开钮、视图标题与计数、搜索框、筛选、排布与排序双行视图菜单（待审核视图附带转盘模式）、信息卡片/纯图切换与右侧详情栏开关）
// [POS]: curio/components 的主舞台顶栏，全视图统一提供检索、筛选、排布排序与信息卡片切换。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { signal, Text, token, View, type InputRef } from "nsh";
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
  searchInputRef?: (ref: InputRef) => void;
}) {
  const { store } = props;
  const viewMenuOpen = signal(false);
  const inReview = () => store.activeNav() === "sys:to_review";
  const inReviewDeck = () => inReview() && store.reviewViewMode() === "deck";
  const activeLayoutKey = () => (inReviewDeck() ? "deck" : store.layoutMode());
  const currentLayoutIcon = () => (inReviewDeck() ? "layers" : LAYOUT_ICON[store.layoutMode()]);
  const currentSort = (): SortKey => {
    const s = store.sortBy();
    return s === "title" || s === "size" ? s : "newest";
  };

  return (
    <View
      style={{
        height: 42,
        flexShrink: 0,
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        paddingLeft: props.sidebarOpen ? 16 : titleBar().left > 0 ? Math.max(12, titleBar().left - 2) : 12,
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

      <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flexShrink: 0 }}>
          <View style={{ width: 224, position: "relative", justifyContent: "center" }}>
            <Input
              size="sm"
              inputRef={props.searchInputRef}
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
            open={viewMenuOpen()}
            onOpenChange={(open) => viewMenuOpen.set(open)}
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
            {viewMenuOpen() ? (
            <View style={{ width: inReview() ? 356 : 292, gap: 12 }}>
              {/* 第一行：排布方式 Tab（待审核视图附加转盘模式） */}
              <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
                <Text style={{ fontFamily: FONT, fontSize: 12, fontWeight: "500", color: C.text2, minWidth: 38 }}>
                  {t("topbar.layout")}
                </Text>
                <Tabs
                  value={activeLayoutKey()}
                  onChange={(v) => {
                    if (v === "deck") {
                      store.reviewViewMode.set("deck");
                    } else {
                      store.reviewViewMode.set("grid");
                      store.layoutMode.set(v as LayoutMode);
                    }
                  }}
                >
                  <TabsList>
                    {inReview() ? (
                      <TabsTab value="deck">
                        <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                          <Icon name="layers" size={13} color={token("foreground")} />
                          <Text style={{ fontFamily: FONT, fontSize: 11.5 }}>{t("grid.reviewDeck")}</Text>
                        </View>
                      </TabsTab>
                    ) : null}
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
            ) : null}
          </Popover>

          <Tooltip
            content={store.cardMinimal() || inReviewDeck() ? t("topbar.cardMinimalOff") : t("topbar.cardMinimalOn")}
            trigger={
              <Button
                size="icon-sm"
                variant={!store.cardMinimal() && !inReviewDeck() ? "secondary" : "ghost"}
                accessibilityLabel={t("topbar.toggleMinimal")}
                onPress={() => {
                  if (inReviewDeck()) {
                    store.reviewViewMode.set("grid");
                    store.cardMinimal.set(false);
                  } else {
                    store.cardMinimal.set(!store.cardMinimal());
                  }
                }}
              >
                <Icon name="image" size={15} color={token("foreground")} />
              </Button>
            }
          />

          {inReview() || store.detailOpen() || store.inspectorOpen() ? (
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
    </View>
  );
}

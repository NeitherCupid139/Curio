// [INPUT]: 依赖 nsgo 的 signal/Text/token/View、components/ui 的 Sidebar/Dialog/DialogPopup/Icon/Input/Button/hasIcon、../store、../folderPresets 与 ../types
// [OUTPUT]: 导出 Sidebar（Curio 精简左侧导航栏：3 项核心视图 + 置顶用户文件夹区 + 底部设置按钮，支持文件夹图标/颜色创建与编辑）
// [POS]: curio/components 的侧栏装配层，100% 沿用既有 UiSidebar 骨架与设计令牌，突出用户自建文件夹空间，并供 gallery 复用。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { signal, Text, token, View } from "nsh";
import { Button } from "../../components/ui/button";
import { Dialog, DialogPopup } from "../../components/ui/dialog";
import { hasIcon, Icon } from "../../components/ui/icon";
import { Input } from "../../components/ui/input";
import { Sidebar as UiSidebar, type SidebarGroup, type SidebarItem } from "../../components/ui/sidebar";
import {
  DEFAULT_FOLDER_COLORS,
  DEFAULT_FOLDER_ICON,
  FOLDER_COLOR_OPTIONS,
  FOLDER_ICON_OPTIONS,
} from "../folderPresets";
import { t, type I18nKey } from "../i18n";
import type { CurioStore } from "../store";
import { C, FONT } from "../theme";
import type { Folder, NavKey, SystemViewKey } from "../types";

const CORE_VIEWS: { key: SystemViewKey; labelKey: I18nKey; icon: string }[] = [
  { key: "sys:all", labelKey: "nav.all", icon: "layout-grid" },
  { key: "sys:uncategorized", labelKey: "nav.uncategorized", icon: "inbox" },
  { key: "sys:to_review", labelKey: "nav.toReview", icon: "sparkles" },
];

function resolveFolderIcon(f: Folder): string {
  if (f.icon && hasIcon(f.icon)) return f.icon;
  return f.source === "ai" ? "sparkles" : DEFAULT_FOLDER_ICON;
}

export function Sidebar(props: {
  open: boolean;
  onCollapse: () => void;
  onSearch?: () => void;
  onOpenSettings?: () => void;
  store?: CurioStore;
  activeId?: string;
  onSelect?: (id: string) => void;
  dragRegion?: boolean;
  borderless?: boolean;
  headerPaddingLeft?: number;
  headerHeight?: number;
  width?: number;
}) {
  const foldersOpen = signal(true);
  const folderDialogOpen = signal(false);
  const editingFolderId = signal("");
  const folderName = signal("");
  const folderIcon = signal(DEFAULT_FOLDER_ICON);
  const folderColor = signal(DEFAULT_FOLDER_COLORS[0]);

  const activeNav = (): string => (props.store ? props.store.activeNav() : (props.activeId ?? "sys:all"));
  const selectNav = (key: NavKey) => {
    if (props.store) {
      props.store.activeNav.set(key);
      // 切换视图时若目标视图本身有素材但被旧搜索词/筛选条件隐藏，则自动清空旧筛选，避免出现“侧栏有数量但画布为空”
      if (props.store.countForNav(key) > 0 && props.store.visibleItems().length === 0) {
        props.store.clearFilters();
        props.store.searchQuery.set("");
      }
    }
    props.onSelect?.(key);
  };

  const countSuffix = (key: NavKey): string => {
    if (!props.store) return "";
    const n = props.store.countForNav(key);
    return n > 0 ? `  ${n}` : "";
  };

  const openNewFolder = () => {
    const list = props.store ? props.store.folders() : [];
    editingFolderId.set("");
    folderName.set("");
    folderIcon.set(DEFAULT_FOLDER_ICON);
    folderColor.set(DEFAULT_FOLDER_COLORS[list.length % DEFAULT_FOLDER_COLORS.length]);
    folderDialogOpen.set(true);
  };

  const openEditFolder = (f: Folder) => {
    editingFolderId.set(f.id);
    folderName.set(f.name);
    folderIcon.set(resolveFolderIcon(f));
    folderColor.set(f.color || DEFAULT_FOLDER_COLORS[0]);
    folderDialogOpen.set(true);
  };

  const submitFolder = () => {
    const name = folderName().trim();
    if (!name) return;
    if (editingFolderId()) {
      if (props.store?.updateFolder(editingFolderId(), { name, icon: folderIcon(), color: folderColor() })) {
        folderDialogOpen.set(false);
      }
      return;
    }
    if (props.store) {
      if (props.store.createFolder(name, folderIcon(), folderColor())) {
        folderDialogOpen.set(false);
      }
      return;
    }
    folderDialogOpen.set(false);
  };

  const groups = (): SidebarGroup[] => {
    const libraryGroup: SidebarGroup = {
      key: "library",
      label: t("nav.library"),
      items: CORE_VIEWS.map((v) => ({
        key: v.key,
        label: `${t(v.labelKey)}${countSuffix(v.key)}`,
        icon: v.icon,
        active: activeNav() === v.key,
        onPress: () => selectNav(v.key),
      })),
    };

    const folderList = props.store ? props.store.folders() : [];
    const folderItems: SidebarItem[] = folderList.map((f) => {
      const key: NavKey = `folder:${f.id}`;
      const isAI = f.source === "ai";
      return {
        key,
        label: `${f.name}${countSuffix(key)}`,
        icon: resolveFolderIcon(f),
        iconColor: f.color || undefined,
        badge: isAI ? "AI" : undefined,
        active: activeNav() === key,
        onPress: () => selectNav(key),
        onEdit: () => openEditFolder(f),
      };
    });
    folderItems.push({
      key: "action:new-folder",
      label: t("nav.newFolder"),
      icon: "folder-plus",
      onPress: openNewFolder,
    });

    const folderGroup: SidebarGroup = {
      key: "folders",
      label: t("nav.folders"),
      expanded: foldersOpen(),
      onLabelPress: () => foldersOpen.set(!foldersOpen()),
      items: foldersOpen() ? folderItems : [],
    };

    return [libraryGroup, folderGroup];
  };

  const settingsHovered = signal(false);

  return (
    <>
      <UiSidebar
        open={props.open}
        width={props.width}
        borderless={props.borderless}
        headerPaddingLeft={props.headerPaddingLeft}
        headerHeight={props.headerHeight}
        dragRegion={props.dragRegion}
        onSearch={props.onSearch ?? (() => props.store?.jumpPaletteOpen.set(true))}
        onCollapse={props.onCollapse}
        groups={groups()}
        footerSlot={
          <View class="shrink-0 px-2 pb-2.5 pt-1.5">
            <View
              role="button"
              accessibilityLabel={t("nav.settings")}
              onPress={() => {
                if (props.onOpenSettings) props.onOpenSettings();
                else props.store?.openSettings("vlm");
              }}
              onMouseEnter={() => settingsHovered.set(true)}
              onMouseLeave={() => settingsHovered.set(false)}
              class="flex h-[34px] w-full cursor-pointer flex-row items-center gap-[7px] rounded-lg pl-[13px] pr-3 hover:bg-sidebar-accent"
            >
              <Icon name="settings" size={18} color={token("sidebar-foreground")} hovered={settingsHovered()} />
              <Text class="min-w-0 flex-1 text-sm text-foreground" style={{ numberOfLines: 1 }}>
                {t("nav.settings")}
              </Text>
            </View>
          </View>
        }
      />

      <Dialog open={folderDialogOpen()} onOpenChange={(o) => folderDialogOpen.set(o)}>
        <DialogPopup class="max-w-[400px] p-5">
          <View class="flex flex-col gap-4">
            <Text style={{ fontFamily: FONT, fontSize: 15, fontWeight: "600", color: C.text }}>
              {editingFolderId() ? t("nav.editFolder") : t("nav.newFolder")}
            </Text>

            <Input
              value={folderName()}
              onChange={(v) => folderName.set(v)}
              placeholder={t("folder.namePlaceholder")}
              onSubmit={submitFolder}
            />

            <View style={{ gap: 7 }}>
              <Text style={{ fontFamily: FONT, fontSize: 12, fontWeight: "600", color: C.text2 }}>{t("common.icon")}</Text>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                <Each of={FOLDER_ICON_OPTIONS} key={(o) => o.name}>
                  {(opt) => {
                    const active = () => folderIcon() === opt().name;
                    return (
                      <View
                        role="button"
                        accessibilityLabel={opt().label}
                        accessibilityState={{ selected: active() }}
                        onPress={() => folderIcon.set(opt().name)}
                        style={{
                          width: 36,
                          height: 36,
                          borderRadius: 8,
                          alignItems: "center",
                          justifyContent: "center",
                          borderWidth: 1,
                          borderColor: active() ? folderColor() : C.border,
                          backgroundColor: active() ? `${folderColor()}1f` : "transparent",
                        }}
                      >
                        <Icon name={opt().name} size={18} accent={folderColor()} />
                      </View>
                    );
                  }}
                </Each>
              </View>
            </View>

            <View style={{ gap: 7 }}>
              <Text style={{ fontFamily: FONT, fontSize: 12, fontWeight: "600", color: C.text2 }}>{t("common.color")}</Text>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                <Each of={FOLDER_COLOR_OPTIONS} key={(c) => c.hex}>
                  {(c) => {
                    const active = () => folderColor().toLowerCase() === c().hex.toLowerCase();
                    return (
                      <View
                        role="button"
                        accessibilityLabel={c().label}
                        accessibilityState={{ selected: active() }}
                        onPress={() => folderColor.set(c().hex)}
                        style={{
                          width: 26,
                          height: 26,
                          borderRadius: 13,
                          alignItems: "center",
                          justifyContent: "center",
                          backgroundColor: c().hex,
                          borderWidth: 2,
                          borderColor: active() ? C.text : "transparent",
                        }}
                      >
                        {active() ? <Icon name="check" size={12} color="#ffffff" /> : null}
                      </View>
                    );
                  }}
                </Each>
              </View>
            </View>

            <View class="flex flex-row justify-end gap-2 pt-1">
              <Button size="sm" variant="ghost" onPress={() => folderDialogOpen.set(false)}>
                {t("common.cancel")}
              </Button>
              <Button size="sm" onPress={submitFolder}>
                {editingFolderId() ? t("common.save") : t("common.create")}
              </Button>
            </View>
          </View>
        </DialogPopup>
      </Dialog>
    </>
  );
}

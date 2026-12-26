// [INPUT]: 依赖 nsgo 的 effect/keymap/signal/Text/View、nsgo/base 的 ResizablePanelGroup/ResizablePanel、nsgo/desktop 的 titleBar、curio/theme 的 ThemeScope、components/ui 的 CommandPalette/Icon/ToastProvider、./store、./theme 与 ./components 全家桶
// [OUTPUT]: 导出 CurioApp（Curio 参考素材库主工作台：默认隐藏右栏的极简岛屿壳层、画布原地共享元素放大舞台与完整快捷键，含 ⌘O 导入与 ⌘, 设置；灵动岛由独立常驻 Go Panel 承载）
// [POS]: curio/ 的顶层页面入口，由根 App.tsx 默认挂载。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { effect, Keyboard, keymap, signal, Text, View, type Bounds, type InputRef } from "nsh";
import { ResizablePanel, ResizablePanelGroup } from "nsh/base";
import { titleBar } from "nsh/desktop";
import { ThemeScope } from "./native/theme-scope";
import { publishRecentThumbUris, registerAppMenuActions } from "./native/window-state";
import { CommandPalette, type CommandEntryItem } from "../components/ui/command";
import { Icon } from "../components/ui/icon";
import { dismissInputFocus } from "../components/ui/input";
import { ToastProvider } from "../components/ui/toast";
import { BottomBar } from "./components/BottomBar";
import { FilterBar } from "./components/FilterBar";
import { ImageDetailStage } from "./components/ImageDetailStage";
import { ImportDialog } from "./components/ImportDialog";
import { InspectorSidebar } from "./components/InspectorSidebar";
import { ItemActionDialogs } from "./components/ItemActionDialogs";
import { MasonryGrid, type CardClickOrigin } from "./components/MasonryGrid";
import { OnboardingOverlay } from "./components/OnboardingOverlay";
import { SettingsDialog } from "./components/SettingsDialog";
import { Sidebar } from "./components/Sidebar";
import { TopBar } from "./components/TopBar";
import { t, type I18nKey } from "./i18n";
import { createCurioStore } from "./store";
import { activeThemeJSON, C, FONT } from "./theme";
import type { NavKey } from "./types";

const NAV_TITLE_KEYS: Record<string, I18nKey> = {
  "sys:all": "nav.all",
  "sys:uncategorized": "nav.uncategorized",
  "sys:untagged": "nav.untagged",
  "sys:recent": "nav.recent",
  "sys:random": "nav.random",
  "sys:to_review": "nav.toReview",
  "sys:duplicates": "nav.duplicates",
};

export function CurioApp() {
  const store = createCurioStore();
  const windowDragActive = signal(false);
  const stageBounds = signal<Bounds>({ origin: { x: 240, y: 6 }, size: { width: 1180, height: 888 } });
  let searchInputRef: InputRef | null = null;
  const inReviewPage = () => store.activeNav() === "sys:to_review";

  registerAppMenuActions({
    openSettings: (tab = "library") => store.openSettings(tab),
    openImport: () => store.importDialogOpen.set(true),
    openQuickJump: () => store.jumpPaletteOpen.set(true),
    toggleSidebar: () => store.sidebarOpen.set(!store.sidebarOpen()),
    importDroppedUris: (uris) => store.importDroppedUris(uris),
    importFromClipboard: () => store.importFromClipboard(),
    captureScreenRegion: () => store.captureScreenRegion(),
    importLocalFiles: () => store.importLocalFiles(),
  });

  // 实时把最近 3 张素材缩略图同步给灵动岛扇形预览（优先 240px 小档 + O(1) 短路扫描 + 去重发布）
  effect(() => {
    const all = store.items();
    const uris: string[] = [];
    for (let i = 0; i < all.length && uris.length < 3; i++) {
      const u = all[i].thumbSmallUri || all[i].thumbUri || all[i].previewUri;
      if (u) uris.push(u);
    }
    publishRecentThumbUris(uris);
  });
  const inspectorVisible = () => store.inspectorOpen();

  const openDetailFromCard = (itemId: string, card?: CardClickOrigin) => {
    if (!card) {
      store.openDetail(itemId, null);
      return;
    }
    const sb = stageBounds();
    const stageCenterX = sb.origin.x + sb.size.width / 2;
    const stageCenterY = sb.origin.y + sb.size.height / 2;
    const dx = Math.max(-440, Math.min(440, Math.round(card.centerX - stageCenterX)));
    const dy = Math.max(-340, Math.min(340, Math.round(card.centerY - stageCenterY)));
    const scale = Math.max(0.28, Math.min(0.76, card.width / Math.max(320, sb.size.width * 0.72)));
    store.openDetail(itemId, { dx, dy, scale });
  };

  // 全局快捷键：mod+V 粘贴直存、mod+O 导入素材、mod+, 设置、Space 原地放大、mod+=/mod+-/mod+0 缩放、mod+F 搜索、mod+J 跳转、mod+K 工具、⇧mod+S 筛选、I 右栏、←/→ 切图、Esc 返回
  effect(() => {
    return keymap.bind(
      {
        "mod+v": () => void store.importFromClipboard(),
        "mod+o": () => store.importDialogOpen.set(true),
        "mod+,": () => store.openSettings("vlm"),
        space: () => {
          if (store.detailOpen()) {
            store.closeDetail();
          } else if (store.selectedItem()) {
            store.openDetail(store.selectedItem()!.id, null);
          }
        },
        "mod+=": () => {
          if (store.detailOpen()) {
            store.detailZoom.update((z) => Math.min(3, +(z + 0.25).toFixed(2)));
          } else {
            store.galleryScale.update((v) => Math.min(100, v + 15));
          }
        },
        "mod+-": () => {
          if (store.detailOpen()) {
            store.detailZoom.update((z) => Math.max(0.5, +(z - 0.25).toFixed(2)));
          } else {
            store.galleryScale.update((v) => Math.max(0, v - 15));
          }
        },
        "mod+0": () => {
          if (store.detailOpen()) {
            store.detailZoom.set(1);
          } else {
            store.galleryScale.set(50);
          }
        },
        "mod+f": () => {
          if (!store.detailOpen() && searchInputRef) {
            searchInputRef.focus();
          } else {
            store.jumpPaletteOpen.set(true);
          }
        },
        "mod+j": () => store.jumpPaletteOpen.set(!store.jumpPaletteOpen()),
        "mod+k": () => {
          if (inReviewPage()) return;
          store.inspectorOpen.set(true);
          store.inspectorTab.set("tools");
        },
        "shift+mod+s": () => {
          store.filterOpen.set(!store.filterOpen());
        },
        i: () => {
          if (inReviewPage() || store.detailOpen() || store.inspectorOpen()) {
            store.inspectorOpen.set(!store.inspectorOpen());
          }
        },
        ArrowLeft: () => {
          if (store.activeNav() === "sys:to_review" && store.reviewViewMode() === "deck" && !store.detailOpen()) return;
          store.detailZoom.set(1);
          store.stepSelection(-1);
        },
        ArrowRight: () => {
          if (store.activeNav() === "sys:to_review" && store.reviewViewMode() === "deck" && !store.detailOpen()) return;
          store.detailZoom.set(1);
          store.stepSelection(1);
        },
        Escape: () => {
          if (store.detailOpen()) {
            store.closeDetail();
          }
        },
      },
      { when: "notEditing" },
    );
  });

  // 编辑态按 Esc 立即取消输入框聚焦
  effect(() => {
    return keymap.bind(
      {
        Escape: () => {
          Keyboard.dismiss();
        },
      },
      { when: "always" },
    );
  });

  const activeTitle = (): string => {
    const nav = store.activeNav();
    const titleKey = NAV_TITLE_KEYS[nav];
    if (titleKey) return t(titleKey);
    if (nav.startsWith("folder:")) {
      const fid = nav.slice("folder:".length);
      return store.folders().find((f) => f.id === fid)?.name ?? t("nav.folder");
    }
    return "Curio";
  };

  const paletteItems = (): CommandEntryItem[] => {
    if (!store.jumpPaletteOpen()) return [];
    const entries: CommandEntryItem[] = [];
    const folderNameById = new Map(store.folders().map((f) => [f.id, f.name]));
    for (const [k, titleKey] of Object.entries(NAV_TITLE_KEYS)) {
      entries.push({ id: k, label: t(titleKey), icon: "layout-grid", group: t("nav.group.views") });
    }
    for (const f of store.folders()) {
      entries.push({
        id: `folder:${f.id}`,
        label: f.source === "ai" ? `${f.name} · AI` : f.name,
        icon: f.source === "ai" ? "sparkles" : "folder",
        group: t("nav.group.folders"),
        keywords: [f.name],
      });
    }
    for (const tag of store.allTags()) {
      entries.push({
        id: `tag:${tag}`,
        label: `#${tag}`,
        icon: "tag",
        group: t("nav.group.tags"),
        keywords: [tag],
      });
    }
    for (const it of store.items()) {
      const fnames = it.folderIds.map((fid) => folderNameById.get(fid) ?? "").filter(Boolean);
      const tagPreview = it.tags.slice(0, 3).map((tg) => `#${tg}`).join(" ");
      entries.push({
        id: `item:${it.id}`,
        label: it.title,
        description: tagPreview ? `${it.format} · ${tagPreview}` : it.format,
        icon: it.kind === "video" ? "video" : it.kind === "model" ? "box" : "image",
        group: t("nav.group.items"),
        keywords: [
          it.format,
          it.kind,
          ...it.tags,
          ...it.suggestedTags,
          ...fnames,
          ...(it.summary ? [it.summary] : []),
          ...(it.note ? [it.note] : []),
        ],
      });
    }
    return entries;
  };

  const handlePaletteSelect = (id: string) => {
    if (id.startsWith("tag:")) {
      const tag = id.slice(4);
      store.activeNav.set("sys:all");
      store.filters.update((f) => ({ ...f, tag }));
      store.filterOpen.set(true);
    } else if (id.startsWith("item:")) {
      const itemId = id.slice(5);
      store.activeNav.set("sys:all");
      store.openDetail(itemId, null);
    } else {
      store.closeDetail();
      store.activeNav.set(id as NavKey);
    }
    store.jumpPaletteOpen.set(false);
  };

  return (
    <ThemeScope themeJson={activeThemeJSON()}>
      <ToastProvider position="bottom-right">
        <View
          onFileDragEnter={() => windowDragActive.set(true)}
          onFileDragLeave={() => windowDragActive.set(false)}
          onFileDrop={(e) => {
            windowDragActive.set(false);
            void store.importDroppedUris(e.uris);
          }}
          style={{
            width: "100%",
            height: "100%",
            flexDirection: "column",
            position: "relative",
            backgroundColor: C.sidebar,
            overflow: "hidden",
          }}
        >
          {/* Windows / 右侧窗口控制按钮平台：顶部独立 38px 标题栏条，为右上角最小化/最大化/关闭按钮预留 titleBar().right 安全区，避免遮挡 TopBar 或右侧检查器标签 */}
          {titleBar().right > 0 ? (
            <View
              desktop={{ windowDrag: true }}
              style={{
                height: Math.max(36, titleBar().height),
                flexShrink: 0,
                flexDirection: "row",
                alignItems: "center",
                paddingLeft: 14,
                paddingRight: titleBar().right + 8,
                backgroundColor: C.sidebar,
              }}
            >
              <Text style={{ fontFamily: FONT, fontSize: 12.5, fontWeight: "600", color: C.text2 }}>
                Curio
              </Text>
              <View desktop={{ windowDrag: true }} style={{ flex: 1, height: "100%" }} />
            </View>
          ) : null}

          <View style={{ flex: 1, minHeight: 0, minWidth: 0, flexDirection: "row" }}>
            <Sidebar
              open={store.sidebarOpen()}
              borderless
              dragRegion={titleBar().right <= 0}
              headerHeight={titleBar().right > 0 ? 42 : 56}
              headerPaddingLeft={titleBar().left > 0 ? 8 + titleBar().left : 16}
              onCollapse={() => store.sidebarOpen.set(false)}
              onSelect={() => {
                if (store.detailOpen()) store.closeDetail();
              }}
              store={store}
            />

            <ResizablePanelGroup
              axis="horizontal"
              handleAccessibilityLabel={t("app.resizeInspector")}
              style={{ flexGrow: 1, flexBasis: 0, minHeight: 0, minWidth: 0 }}
              handleStyle={{ width: 6, backgroundColor: "transparent" }}
              handleThumbStyle={{ width: 3, height: 32, borderRadius: 2, backgroundColor: C.border }}
            >
              <ResizablePanel
                minSize={420}
                style={{
                  flexDirection: "column",
                  minWidth: 0,
                  minHeight: 0,
                  position: "relative",
                  backgroundColor: "transparent",
                  paddingBottom: 6,
                  paddingLeft: 8,
                  paddingRight: inspectorVisible() ? 4 : 8,
                }}
              >
                {/* macOS 窗口最顶沿 6px 留白区承接窗口拖动；Windows 已有顶部独立标题栏则省去 */}
                {titleBar().right <= 0 ? (
                  <View desktop={{ windowDrag: true }} style={{ height: 6, flexShrink: 0 }} />
                ) : null}
                <View
                  onLayout={(e) => stageBounds.set(e.bounds)}
                  style={{
                    flex: 1,
                    minHeight: 0,
                    minWidth: 0,
                    flexDirection: "column",
                    position: "relative",
                    backgroundColor: C.bg,
                    borderRadius: 12,
                    borderWidth: 1,
                    borderColor: C.border,
                    overflow: "hidden",
                    boxShadow: "0 1px 3px rgba(0,0,0,0.06), 0 1px 2px -1px rgba(0,0,0,0.04)",
                  }}
                >
                  <TopBar
                    store={store}
                    title={activeTitle()}
                    count={store.visibleTotalCount()}
                    sidebarOpen={store.sidebarOpen()}
                    onToggleSidebar={() => store.sidebarOpen.set(true)}
                    searchInputRef={(r) => {
                      searchInputRef = r;
                    }}
                  />
                  <View
                    onPressDown={dismissInputFocus}
                    style={{ flex: 1, minHeight: 0, minWidth: 0, flexDirection: "column" }}
                  >
                    {store.filterOpen() ? <FilterBar store={store} /> : null}
                    <MasonryGrid store={store} onOpenDetail={openDetailFromCard} />
                    <BottomBar store={store} />
                  </View>

                  {/* 原地共享元素放大舞台（叠置在主画布内，可与右侧详情栏并排联动） */}
                  <ImageDetailStage store={store} sidebarOpen={store.sidebarOpen()} />
                </View>
              </ResizablePanel>

              {inspectorVisible() ? (
                <ResizablePanel size={336} minSize={280} maxSize={460}>
                  <InspectorSidebar
                    dragRegion={titleBar().right <= 0}
                    topGap={titleBar().right > 0 ? 0 : 6}
                    infoOnly={inReviewPage()}
                    store={store}
                  />
                </ResizablePanel>
              ) : null}
            </ResizablePanelGroup>
          </View>

          {windowDragActive() ? (
            <View
              style={{
                position: "absolute",
                top: 12,
                left: 12,
                right: 12,
                bottom: 12,
                borderRadius: 16,
                borderWidth: 2,
                borderColor: C.accent,
                backgroundColor: "rgba(12,12,14,0.68)",
                alignItems: "center",
                justifyContent: "center",
                gap: 10,
              }}
            >
              <Icon name="upload" size={32} color="#ffffff" />
              <Text style={{ fontFamily: FONT, fontSize: 16, fontWeight: "600", color: "#ffffff" }}>
                {t("app.dropTitle")}
              </Text>
              <Text style={{ fontFamily: FONT, fontSize: 12.5, color: "#d4d4d8" }}>
                {t("app.dropDesc")}
              </Text>
            </View>
          ) : null}

          <ImportDialog store={store} />
          <ItemActionDialogs store={store} />
          <SettingsDialog
            open={store.settingsDialogOpen()}
            onOpenChange={(o) => store.settingsDialogOpen.set(o)}
            store={store}
          />
          <CommandPalette
            open={store.jumpPaletteOpen()}
            onOpenChange={(o) => store.jumpPaletteOpen.set(o)}
            shortcut={false}
            placeholder={t("topbar.searchPlaceholder")}
            items={paletteItems()}
            onSelect={handlePaletteSelect}
          />
          <OnboardingOverlay store={store} />
        </View>
      </ToastProvider>
    </ThemeScope>
  );
}

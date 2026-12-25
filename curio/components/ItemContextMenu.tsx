// [INPUT]: 依赖 nsgo 的 openUrl/Text/token/View/JSX、curio/native 的 copyImageToClipboard、components/ui 的 ContextMenu 全家桶/Icon/hasIcon/toastManager、../folderPresets、../i18n、../store 与 ../types
// [OUTPUT]: 导出 ItemContextMenu（素材右键菜单：顶部直接复制真实图片到剪贴板、预览、收藏置顶、AI 整理、重命名、移动到文件夹子菜单、多分类、标签、访达定位、来源打开与删除确认）
// [POS]: curio/components 的共享素材上下文菜单，供 MasonryGrid 卡片/列表行与 SimilarPanel 复用。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { openUrl, signal, Text, token, View, type JSX } from "nsh";
import { copyImageToClipboard } from "../native";
import {
  ContextMenu,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuSub,
  ContextMenuSubTrigger,
} from "../../components/ui/context-menu";
import { hasIcon, Icon } from "../../components/ui/icon";
import { toastManager } from "../../components/ui/toast";
import { DEFAULT_FOLDER_ICON } from "../folderPresets";
import { t } from "../i18n";
import type { CurioStore } from "../store";
import type { Folder, ReferenceItem } from "../types";

function resolveFolderIcon(f: Folder): string {
  if (f.icon && hasIcon(f.icon)) return f.icon;
  return f.source === "ai" ? "sparkles" : DEFAULT_FOLDER_ICON;
}

export function ItemContextMenu(props: {
  store: CurioStore;
  item: ReferenceItem;
  trigger: JSX.Element;
  triggerClass?: string;
  triggerStyle?: Record<string, unknown>;
  onOpenDetail?: () => void;
}) {
  const { store } = props;
  const it = () => props.item;
  const menuOpen = signal(false);

  const openInspector = (tab: "info" | "tools") => {
    store.selectedId.set(it().id);
    store.inspectorOpen.set(true);
    store.inspectorTab.set(tab);
  };

  const copyImage = async () => {
    const cur = it();
    const src = cur.filePath || cur.previewUri || cur.thumbUri;
    if (!src) {
      toastManager.add({ title: t("menu.copyImageFailed"), type: "error" });
      return;
    }
    try {
      const ok = await copyImageToClipboard(src);
      if (ok) {
        toastManager.add({ title: t("menu.copiedImage"), type: "info" });
      } else {
        toastManager.add({ title: t("menu.copyImageFailed"), type: "error" });
      }
    } catch (err) {
      toastManager.add({ title: String(err instanceof Error ? err.message : err), type: "error" });
    }
  };

  return (
    <ContextMenu
      trigger={props.trigger}
      triggerClass={props.triggerClass}
      triggerStyle={props.triggerStyle}
      popupClass="min-w-44"
      onOpenChange={(open) => {
        menuOpen.set(open);
        if (open) store.selectedId.set(it().id);
      }}
    >
      {menuOpen() ? (<>
      <ContextMenuItem icon="copy" onSelect={() => void copyImage()}>
        {t("menu.copy")}
      </ContextMenuItem>

      <ContextMenuItem
        icon="maximize"
        onSelect={() => {
          if (props.onOpenDetail) props.onOpenDetail();
          else store.openDetail(it().id, null);
        }}
      >
        {t("menu.openPreview")}
      </ContextMenuItem>

      <ContextMenuItem icon="star" onSelect={() => store.toggleFavorite(it().id)}>
        {it().favorite ? t("grid.unfavorite") : t("grid.favorite")}
      </ContextMenuItem>

      <ContextMenuItem
        icon="sparkles"
        onSelect={() => {
          store.selectedId.set(it().id);
          void store.classifyItemWithAI(it().id);
        }}
      >
        {t("grid.aiOrganize")}
      </ContextMenuItem>

      {it().reviewStatus === "pending" ? (
        <ContextMenuItem icon="check" onSelect={() => store.acceptAllPendingForItem(it().id)}>
          {t("menu.acceptSuggestions")}
        </ContextMenuItem>
      ) : null}

      <ContextMenuItem icon="panel-right" onSelect={() => openInspector("info")}>
        {t("menu.viewDetails")}
      </ContextMenuItem>

      {it().kind === "image" ? (
        <ContextMenuItem icon="sliders-horizontal" onSelect={() => openInspector("tools")}>
          {t("menu.imageTools")}
        </ContextMenuItem>
      ) : null}

      <ContextMenuSeparator />

      <ContextMenuItem icon="pencil" onSelect={() => store.openItemDialog("rename", it().id)}>
        {t("menu.rename")}
      </ContextMenuItem>

      <ContextMenuSub
        class="min-w-44"
        trigger={<ContextMenuSubTrigger icon="folder">{t("menu.moveToFolder")}</ContextMenuSubTrigger>}
      >
        <Each of={store.folders()} key={(f) => f.id}>
          {(folder) => {
            const inFolder = () => it().folderIds.includes(folder().id);
            return (
              <ContextMenuItem onSelect={() => store.moveItemToFolder(it().id, folder().id)}>
                <View class="flex flex-1 flex-row items-center gap-2">
                  <Icon
                    name={resolveFolderIcon(folder())}
                    size={15}
                    accent={folder().color || undefined}
                  />
                  <Text class="flex-1 text-sm text-foreground" style={{ numberOfLines: 1 }}>
                    {folder().name}
                  </Text>
                  {inFolder() ? <Icon name="check" size={14} color={token("foreground")} /> : null}
                </View>
              </ContextMenuItem>
            );
          }}
        </Each>

        {store.folders().length > 0 ? <ContextMenuSeparator /> : null}

        {it().folderIds.length > 0 ? (
          <ContextMenuItem icon="inbox" onSelect={() => store.moveItemToFolder(it().id, "")}>
            {t("menu.moveToUncategorized")}
          </ContextMenuItem>
        ) : null}

        <ContextMenuItem icon="folder-plus" onSelect={() => store.openItemDialog("newFolder", it().id)}>
          {t("menu.newFolderAndMove")}
        </ContextMenuItem>
      </ContextMenuSub>

      <ContextMenuItem icon="folder-open" onSelect={() => store.openItemDialog("folders", it().id)}>
        {t("menu.setCategories")}
      </ContextMenuItem>

      <ContextMenuItem icon="tag" onSelect={() => store.openItemDialog("tags", it().id)}>
        {t("menu.manageTags")}
      </ContextMenuItem>

      {it().filePath || it().sourceUrl ? <ContextMenuSeparator /> : null}

      {it().filePath ? (
        <ContextMenuItem icon="folder-open" onSelect={() => void store.revealItemInFinder(it())}>
          {t("info.revealInFinder")}
        </ContextMenuItem>
      ) : null}

      {it().sourceUrl ? (
        <ContextMenuItem icon="external-link" onSelect={() => void openUrl(it().sourceUrl)}>
          {t("menu.openSourceWeb")}
        </ContextMenuItem>
      ) : null}

      <ContextMenuSeparator />

      <ContextMenuItem
        variant="destructive"
        icon="trash-2"
        onSelect={() => store.openItemDialog("delete", it().id)}
      >
        {t("common.delete")}
      </ContextMenuItem>
      </>) : null}
    </ContextMenu>
  );
}

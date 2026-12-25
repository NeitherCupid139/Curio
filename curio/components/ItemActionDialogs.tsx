// [INPUT]: 依赖 nsgo 的 effect/signal/Text/View、components/ui 的 AlertDialog 全家桶/Badge/Button/Dialog 全家桶/Icon/Input、../folderPresets、../i18n、../store 与 ../theme
// [OUTPUT]: 导出 ItemActionDialogs（全局单例素材操作弹窗宿主：重命名、多选分类、管理标签、新建文件夹并移入、删除确认）
// [POS]: curio/components 的共享操作弹窗层，由 CurioApp 挂载一次，供 ItemContextMenu 与 InfoPanel 共同驱动，避免在每张素材卡片内重复挂载弹窗。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { effect, signal, Text, View } from "nsh";
import {
  AlertDialog,
  AlertDialogClose,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogPopup,
  AlertDialogTitle,
} from "../../components/ui/alert-dialog";
import { Badge } from "../../components/ui/badge";
import { Button } from "../../components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "../../components/ui/dialog";
import { Icon } from "../../components/ui/icon";
import { Input } from "../../components/ui/input";
import {
  DEFAULT_FOLDER_COLORS,
  DEFAULT_FOLDER_ICON,
  FOLDER_COLOR_OPTIONS,
  FOLDER_ICON_OPTIONS,
} from "../folderPresets";
import { t } from "../i18n";
import type { CurioStore } from "../store";
import { C, FONT } from "../theme";

export function ItemActionDialogs(props: { store: CurioStore }) {
  const { store } = props;
  const active = () => store.itemActionDialog();
  const target = () => {
    const req = active();
    if (!req) return null;
    return store.items().find((i) => i.id === req.itemId) ?? null;
  };

  const draftTitle = signal("");
  const draftTagInput = signal("");
  const draftTags = signal<string[]>([]);
  const draftFolderIds = signal<string[]>([]);
  const newFolderName = signal("");
  const newFolderIcon = signal(DEFAULT_FOLDER_ICON);
  const newFolderColor = signal(DEFAULT_FOLDER_COLORS[0]);

  effect(() => {
    const req = active();
    if (!req) return;
    const it = store.items().find((i) => i.id === req.itemId);
    if (!it) return;
    if (req.kind === "rename") {
      draftTitle.set(it.title);
    } else if (req.kind === "tags") {
      draftTags.set([...it.tags]);
      draftTagInput.set("");
    } else if (req.kind === "folders") {
      draftFolderIds.set([...it.folderIds]);
    } else if (req.kind === "newFolder") {
      newFolderName.set("");
      newFolderIcon.set(DEFAULT_FOLDER_ICON);
      newFolderColor.set(
        DEFAULT_FOLDER_COLORS[store.folders().length % DEFAULT_FOLDER_COLORS.length],
      );
    }
  });

  const close = () => store.closeItemDialog();

  const submitRename = () => {
    const it = target();
    const clean = draftTitle().trim();
    if (!it || !clean) return;
    close();
    void store.renameItem(it.id, clean);
  };

  const appendDraftTag = () => {
    const clean = draftTagInput().trim().replace(/^#/, "");
    if (!clean) return;
    if (!draftTags().includes(clean)) {
      draftTags.set([...draftTags(), clean]);
    }
    draftTagInput.set("");
  };

  const toggleDraftTag = (tag: string) => {
    if (draftTags().includes(tag)) {
      draftTags.set(draftTags().filter((t) => t !== tag));
    } else {
      draftTags.set([...draftTags(), tag]);
    }
  };

  const submitTags = () => {
    const it = target();
    if (!it) return;
    const pending = draftTagInput().trim().replace(/^#/, "");
    const next = pending && !draftTags().includes(pending) ? [...draftTags(), pending] : draftTags();
    store.updateItem(it.id, { tags: next });
    draftTagInput.set("");
    close();
  };

  const toggleDraftFolder = (folderId: string) => {
    if (draftFolderIds().includes(folderId)) {
      draftFolderIds.set(draftFolderIds().filter((id) => id !== folderId));
    } else {
      draftFolderIds.set([...draftFolderIds(), folderId]);
    }
  };

  const submitFolders = () => {
    const it = target();
    if (!it) return;
    store.updateItem(it.id, { folderIds: draftFolderIds() });
    close();
  };

  const submitNewFolder = () => {
    const it = target();
    if (!it) return;
    if (store.createFolderAndMoveItem(it.id, newFolderName(), newFolderIcon(), newFolderColor())) {
      close();
    }
  };

  const confirmDelete = () => {
    const it = target();
    if (!it) return;
    store.deleteItem(it.id);
    close();
  };

  return (
    <>
      {/* 重命名 */}
      <Dialog open={active()?.kind === "rename"} onOpenChange={(o) => !o && close()}>
        <DialogPopup class="max-w-md">
          <DialogHeader>
            <DialogTitle>{t("menu.rename")}</DialogTitle>
          </DialogHeader>
          <DialogPanel>
            <Input
              size="sm"
              autoFocus
              value={draftTitle()}
              onChange={(v) => draftTitle.set(v)}
              placeholder={t("dialog.renamePlaceholder")}
              onSubmit={submitRename}
            />
          </DialogPanel>
          <DialogFooter>
            <DialogClose size="sm" variant="outline">
              {t("common.cancel")}
            </DialogClose>
            <Button size="sm" disabled={!draftTitle().trim()} onPress={submitRename}>
              {t("common.save")}
            </Button>
          </DialogFooter>
        </DialogPopup>
      </Dialog>

      {/* 多选分类 */}
      <Dialog open={active()?.kind === "folders"} onOpenChange={(o) => !o && close()}>
        <DialogPopup class="max-w-md">
          <DialogHeader>
            <DialogTitle>{t("menu.setCategories")}</DialogTitle>
          </DialogHeader>
          <DialogPanel>
            {store.folders().length > 0 ? (
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                <Each of={store.folders()} key={(f) => f.id}>
                  {(folder) => {
                    const selected = () => draftFolderIds().includes(folder().id);
                    return (
                      <Button
                        size="sm"
                        variant={selected() ? "secondary" : "outline"}
                        onPress={() => toggleDraftFolder(folder().id)}
                      >
                        {`${selected() ? "✓ " : ""}${folder().name}${folder().source === "ai" ? " · AI" : ""}`}
                      </Button>
                    );
                  }}
                </Each>
              </View>
            ) : (
              <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
                <Text style={{ fontFamily: FONT, fontSize: 12.5, color: C.text3 }}>
                  {t("dialog.noFolders")}
                </Text>
                <Button
                  size="sm"
                  variant="outline"
                  onPress={() => {
                    const it = target();
                    if (it) store.openItemDialog("newFolder", it.id);
                  }}
                >
                  {t("nav.newFolder")}
                </Button>
              </View>
            )}
          </DialogPanel>
          <DialogFooter>
            <Button
              size="sm"
              variant="ghost"
              onPress={() => {
                const it = target();
                if (it) store.openItemDialog("newFolder", it.id);
              }}
            >
              {t("nav.newFolder")}
            </Button>
            <DialogClose size="sm" variant="outline">
              {t("common.cancel")}
            </DialogClose>
            <Button size="sm" onPress={submitFolders}>
              {t("common.save")}
            </Button>
          </DialogFooter>
        </DialogPopup>
      </Dialog>

      {/* 管理标签 */}
      <Dialog open={active()?.kind === "tags"} onOpenChange={(o) => !o && close()}>
        <DialogPopup class="max-w-md">
          <DialogHeader>
            <DialogTitle>{t("menu.manageTags")}</DialogTitle>
          </DialogHeader>
          <DialogPanel>
            <View style={{ gap: 14 }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <View style={{ flex: 1 }}>
                  <Input
                    size="sm"
                    autoFocus
                    value={draftTagInput()}
                    onChange={(v) => draftTagInput.set(v)}
                    placeholder={t("dialog.tagPlaceholder")}
                    onSubmit={appendDraftTag}
                  />
                </View>
                <Button size="sm" variant="secondary" disabled={!draftTagInput().trim()} onPress={appendDraftTag}>
                  {t("common.add")}
                </Button>
              </View>

              {draftTags().length > 0 ? (
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                  <Each of={draftTags()} key={(tag) => tag}>
                    {(tag) => (
                      <View role="button" onPress={() => toggleDraftTag(tag())}>
                        <Badge variant="secondary">{`#${tag()} ×`}</Badge>
                      </View>
                    )}
                  </Each>
                </View>
              ) : (
                <Text style={{ fontFamily: FONT, fontSize: 12, color: C.text3 }}>{t("dialog.noTagsYet")}</Text>
              )}

              {store.allTags().length > 0 ? (
                <View style={{ gap: 6 }}>
                  <Text style={{ fontFamily: FONT, fontSize: 11.5, fontWeight: "600", color: C.text2 }}>
                    {t("dialog.existingTags")}
                  </Text>
                  <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                    <Each of={store.allTags()} key={(tag) => tag}>
                      {(tag) => {
                        const selected = () => draftTags().includes(tag());
                        return (
                          <Button
                            size="xs"
                            variant={selected() ? "secondary" : "outline"}
                            onPress={() => toggleDraftTag(tag())}
                          >
                            {`${selected() ? "✓ " : "+ "}#${tag()}`}
                          </Button>
                        );
                      }}
                    </Each>
                  </View>
                </View>
              ) : null}
            </View>
          </DialogPanel>
          <DialogFooter>
            <DialogClose size="sm" variant="outline">
              {t("common.cancel")}
            </DialogClose>
            <Button size="sm" onPress={submitTags}>
              {t("common.save")}
            </Button>
          </DialogFooter>
        </DialogPopup>
      </Dialog>

      {/* 新建文件夹并移入 */}
      <Dialog open={active()?.kind === "newFolder"} onOpenChange={(o) => !o && close()}>
        <DialogPopup class="max-w-[400px] p-5">
          <View class="flex flex-col gap-4">
            <Text style={{ fontFamily: FONT, fontSize: 15, fontWeight: "600", color: C.text }}>
              {t("menu.newFolderAndMove")}
            </Text>

            <Input
              autoFocus
              value={newFolderName()}
              onChange={(v) => newFolderName.set(v)}
              placeholder={t("folder.namePlaceholder")}
              onSubmit={submitNewFolder}
            />

            <View style={{ gap: 7 }}>
              <Text style={{ fontFamily: FONT, fontSize: 12, fontWeight: "600", color: C.text2 }}>{t("common.icon")}</Text>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                <Each of={FOLDER_ICON_OPTIONS} key={(o) => o.name}>
                  {(opt) => {
                    const selected = () => newFolderIcon() === opt().name;
                    return (
                      <View
                        role="button"
                        accessibilityLabel={opt().label}
                        accessibilityState={{ selected: selected() }}
                        onPress={() => newFolderIcon.set(opt().name)}
                        style={{
                          width: 36,
                          height: 36,
                          borderRadius: 8,
                          alignItems: "center",
                          justifyContent: "center",
                          borderWidth: 1,
                          borderColor: selected() ? newFolderColor() : C.border,
                          backgroundColor: selected() ? `${newFolderColor()}1f` : "transparent",
                        }}
                      >
                        <Icon name={opt().name} size={18} accent={newFolderColor()} />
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
                    const selected = () => newFolderColor().toLowerCase() === c().hex.toLowerCase();
                    return (
                      <View
                        role="button"
                        accessibilityLabel={c().label}
                        accessibilityState={{ selected: selected() }}
                        onPress={() => newFolderColor.set(c().hex)}
                        style={{
                          width: 26,
                          height: 26,
                          borderRadius: 13,
                          alignItems: "center",
                          justifyContent: "center",
                          backgroundColor: c().hex,
                          borderWidth: 2,
                          borderColor: selected() ? C.text : "transparent",
                        }}
                      >
                        {selected() ? <Icon name="check" size={12} color="#ffffff" /> : null}
                      </View>
                    );
                  }}
                </Each>
              </View>
            </View>

            <View class="flex flex-row justify-end gap-2 pt-1">
              <Button size="sm" variant="ghost" onPress={close}>
                {t("common.cancel")}
              </Button>
              <Button size="sm" disabled={!newFolderName().trim()} onPress={submitNewFolder}>
                {t("dialog.createAndMove")}
              </Button>
            </View>
          </View>
        </DialogPopup>
      </Dialog>

      {/* 删除确认 */}
      <AlertDialog open={active()?.kind === "delete"} onOpenChange={(o) => !o && close()}>
        <AlertDialogPopup>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("dialog.deleteTitle")}</AlertDialogTitle>
            <AlertDialogDescription>
              {t("dialog.deleteDesc", { title: target()?.title ?? "" })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogClose variant="outline">{t("common.cancel")}</AlertDialogClose>
            <AlertDialogClose variant="destructive" onPress={confirmDelete}>
              {t("common.remove")}
            </AlertDialogClose>
          </AlertDialogFooter>
        </AlertDialogPopup>
      </AlertDialog>
    </>
  );
}

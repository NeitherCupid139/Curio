// [INPUT]: 依赖 nsgo 的 Clipboard/openUrl/Scroll/signal/Text/token/View、components/ui 的 Badge/Button/Dialog 全家桶/Icon/Input/Textarea/toastManager、../i18n、../store、../theme 与 ../types
// [OUTPUT]: 导出 InfoPanel（右侧检查器「信息」页签：纯展示型详情流，标题/分类/标签复用全局 ItemActionDialogs，备注/来源链接保留局部 Dialog）
// [POS]: curio/components 的信息详情子面板，由 InspectorSidebar 挂载；侧栏仅负责只读展示，所有编辑与添加操作通过 Dialog 弹窗完成。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { Clipboard, openUrl, Scroll, signal, Text, token, View } from "nsh";
import { Badge } from "../../components/ui/badge";
import { Button } from "../../components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "../../components/ui/dialog";
import { Icon } from "../../components/ui/icon";
import { Input } from "../../components/ui/input";
import { Textarea } from "../../components/ui/textarea";
import { toastManager } from "../../components/ui/toast";
import { t } from "../i18n";
import { formatBytes, type CurioStore } from "../store";
import { C, FONT, MONO } from "../theme";
import type { ReferenceItem } from "../types";

type EditDialogKind = null | "note" | "sourceUrl";

export function InfoPanel(props: { store: CurioStore; current: ReferenceItem }) {
  const { store } = props;
  const it = () => props.current;

  const activeDialog = signal<EditDialogKind>(null);
  const draftNote = signal("");
  const draftSourceUrl = signal("");

  const openTitleDialog = () => store.openItemDialog("rename", it().id);
  const openTagsDialog = () => store.openItemDialog("tags", it().id);
  const openFoldersDialog = () => store.openItemDialog("folders", it().id);

  const openNoteDialog = () => {
    draftNote.set(it().note);
    activeDialog.set("note");
  };

  const openSourceUrlDialog = () => {
    draftSourceUrl.set(it().sourceUrl);
    activeDialog.set("sourceUrl");
  };

  const saveNote = () => {
    store.updateItem(it().id, { note: draftNote() });
    activeDialog.set(null);
  };

  const saveSourceUrl = () => {
    store.updateItem(it().id, { sourceUrl: draftSourceUrl().trim() });
    activeDialog.set(null);
  };

  const assignedFolders = () =>
    store.folders().filter((f) => it().folderIds.includes(f.id));

  return (
    <View style={{ flex: 1, minHeight: 0, flexDirection: "column" }}>
      <Scroll class="min-h-0 flex-1" contentStyle={{ padding: 14, gap: 15 }}>
        {/* 标题与主动作（只读展示，点击编辑打开弹窗） */}
        <View style={{ gap: 8 }}>
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
            <Text style={{ fontFamily: FONT, fontSize: 14, fontWeight: "600", color: C.text, flex: 1 }}>
              {it().title}
            </Text>
            <Button
              size="icon-xs"
              variant={it().favorite ? "secondary" : "ghost"}
              accessibilityLabel={it().favorite ? t("grid.unfavorite") : t("grid.favorite")}
              onPress={() => store.toggleFavorite(it().id)}
            >
              <Icon
                name="star"
                size={13}
                color={it().favorite ? "#f59e0b" : token("muted-foreground")}
              />
            </Button>
            <Button size="xs" variant="ghost" onPress={openTitleDialog}>
              <Icon name="pencil" size={12} color={token("muted-foreground")} />
              <Text style={{ fontFamily: FONT, fontSize: 11.5, color: C.text2 }}>{t("common.edit")}</Text>
            </Button>
          </View>

          <View style={{ flexDirection: "row", gap: 6 }}>
            <Button
              size="sm"
              variant="secondary"
              disabled={Boolean(store.busyAIIds()[it().id])}
              onPress={() => void store.classifyItemWithAI(it().id)}
            >
              <Icon name="sparkles" size={13} color={token("foreground")} />
              <Text style={{ fontFamily: FONT, fontSize: 12, color: C.text }}>
                {store.busyAIIds()[it().id] ? t("grid.classifying") : t("grid.aiOrganize")}
              </Text>
            </Button>
            <Button
              size="sm"
              variant="outline"
              onPress={() => store.openDetail(it().id)}
            >
              <Icon name="maximize" size={13} color={token("foreground")} />
              <Text style={{ fontFamily: FONT, fontSize: 12, color: C.text }}>{t("info.quickPreview")}</Text>
            </Button>
          </View>
        </View>

        {/* 画面理解 */}
        {it().summary ? (
          <View style={{ padding: 10, borderRadius: 9, backgroundColor: C.muted, gap: 4 }}>
            <Text style={{ fontFamily: FONT, fontSize: 11, fontWeight: "600", color: C.text2 }}>
              {t("info.summary")}
            </Text>
            <Text style={{ fontFamily: FONT, fontSize: 12, lineHeight: 18, color: C.text }}>
              {it().summary}
            </Text>
          </View>
        ) : null}

        {/* 待审核建议 */}
        {it().suggestedTags.length > 0 || it().suggestedFolder ? (
          <View
            style={{
              padding: 10,
              borderRadius: 10,
              borderWidth: 1,
              borderColor: C.border,
              backgroundColor: C.sidebar,
              gap: 8,
            }}
          >
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
              <Text style={{ fontFamily: FONT, fontSize: 11.5, fontWeight: "600", color: C.text }}>
                {t("info.suggestions")}
              </Text>
              <Button size="xs" variant="ghost" onPress={() => store.acceptAllPendingForItem(it().id)}>
                {t("info.acceptAll")}
              </Button>
            </View>

            {it().suggestedFolder ? (
              <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                <Text style={{ fontFamily: FONT, fontSize: 12, color: C.text2 }}>
                  {t("info.suggestedFolder", { name: it().suggestedFolder })}
                </Text>
                <Button size="xs" variant="secondary" onPress={() => store.acceptSuggestedFolder(it().id)}>
                  {t("info.accept")}
                </Button>
              </View>
            ) : null}

            {it().suggestedTags.length > 0 ? (
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                <Each of={it().suggestedTags} key={(tag) => tag}>
                  {(tag) => (
                    <View
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 4,
                        paddingHorizontal: 8,
                        paddingVertical: 3,
                        borderRadius: 999,
                        borderWidth: 1,
                        borderColor: C.border,
                        backgroundColor: C.bg,
                      }}
                    >
                      <View role="button" onPress={() => store.acceptSuggestedTag(it().id, tag())}>
                        <Text style={{ fontFamily: FONT, fontSize: 11.5, color: C.text }}>+ {tag()}</Text>
                      </View>
                      <View
                        role="button"
                        accessibilityLabel={t("info.dismissTagAria", { tag: tag() })}
                        onPress={() => store.dismissSuggestedTag(it().id, tag())}
                      >
                        <Icon name="x" size={11} color={token("muted-foreground")} />
                      </View>
                    </View>
                  )}
                </Each>
              </View>
            ) : null}
          </View>
        ) : null}

        {/* 标签（只读展示 + 添加/管理弹窗按钮） */}
        <View style={{ gap: 7 }}>
          <SectionHeader label={t("info.tags")} actionLabel={t("info.addTag")} actionIcon="plus" onAction={openTagsDialog} />
          {it().tags.length > 0 ? (
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
              <Each of={it().tags} key={(tag) => tag}>
                {(tag) => <Badge variant="secondary">{`#${tag()}`}</Badge>}
              </Each>
            </View>
          ) : (
            <Text style={{ fontFamily: FONT, fontSize: 12, color: C.text3 }}>{t("info.noTags")}</Text>
          )}
        </View>

        {/* 分类 / 文件夹（只读展示 + 设置分类弹窗按钮） */}
        <View style={{ gap: 7 }}>
          <SectionHeader
            label={t("info.categories")}
            actionLabel={assignedFolders().length > 0 ? t("info.editCategories") : t("info.addCategories")}
            actionIcon={assignedFolders().length > 0 ? "pencil" : "plus"}
            onAction={openFoldersDialog}
          />
          {assignedFolders().length > 0 ? (
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
              <Each of={assignedFolders()} key={(f) => f.id}>
                {(folder) => (
                  <Badge variant="outline">
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
                      <View
                        style={{
                          width: 7,
                          height: 7,
                          borderRadius: 3.5,
                          backgroundColor: folder().color || C.accent,
                        }}
                      />
                      <Text style={{ fontFamily: FONT, fontSize: 11, fontWeight: "500", color: C.text }}>
                        {`${folder().name}${folder().source === "ai" ? " · AI" : ""}`}
                      </Text>
                    </View>
                  </Badge>
                )}
              </Each>
            </View>
          ) : (
            <Text style={{ fontFamily: FONT, fontSize: 12, color: C.text3 }}>{t("info.uncategorized")}</Text>
          )}
        </View>

        {/* 备注（只读展示 + 添加/编辑备注弹窗按钮） */}
        <View style={{ gap: 7 }}>
          <SectionHeader
            label={t("info.note")}
            actionLabel={it().note.trim() ? t("info.editNote") : t("info.addNote")}
            actionIcon={it().note.trim() ? "pencil" : "plus"}
            onAction={openNoteDialog}
          />
          {it().note.trim() ? (
            <View
              style={{
                padding: 10,
                borderRadius: 9,
                borderWidth: 1,
                borderColor: C.border,
                backgroundColor: C.sidebar,
              }}
            >
              <Text style={{ fontFamily: FONT, fontSize: 12, lineHeight: 18, color: C.text }}>
                {it().note}
              </Text>
            </View>
          ) : (
            <Text style={{ fontFamily: FONT, fontSize: 12, color: C.text3 }}>{t("info.noNote")}</Text>
          )}
        </View>

        {/* 主色调 */}
        <View style={{ gap: 6 }}>
          <Text style={{ fontFamily: FONT, fontSize: 11.5, fontWeight: "600", color: C.text2 }}>
            {t("info.colors")}
          </Text>
          <View style={{ flexDirection: "row", gap: 8 }}>
            <Each of={it().colors} key={(c) => c}>
              {(hex) => (
                <View
                  role="button"
                  accessibilityLabel={t("info.copyColorAria", { hex: hex() })}
                  onPress={() => {
                    void Clipboard.writeText(hex());
                    store.filters.update((f) => ({ ...f, colorHex: hex() }));
                    store.filterOpen.set(true);
                    toastManager.add({ title: t("info.copiedColorToast", { hex: hex() }), type: "info" });
                  }}
                  style={{ alignItems: "center", gap: 4 }}
                >
                  <View
                    style={{
                      width: 36,
                      height: 24,
                      borderRadius: 6,
                      backgroundColor: hex(),
                      borderWidth: 1,
                      borderColor: C.border,
                    }}
                  />
                  <Text style={{ fontFamily: MONO, fontSize: 9.5, color: C.text3 }}>
                    {hex().toUpperCase()}
                  </Text>
                </View>
              )}
            </Each>
          </View>
        </View>

        {/* 来源链接（只读展示 + 编辑弹窗按钮） */}
        <View style={{ gap: 6 }}>
          <SectionHeader
            label={t("info.sourceUrl")}
            actionLabel={it().sourceUrl ? t("common.edit") : t("info.addSourceUrl")}
            actionIcon={it().sourceUrl ? "pencil" : "plus"}
            onAction={openSourceUrlDialog}
          />
          {it().sourceUrl ? (
            <View style={{ gap: 4 }}>
              <Text style={{ fontFamily: MONO, fontSize: 11.5, color: C.text2 }}>
                {it().sourceUrl}
              </Text>
              <View style={{ flexDirection: "row" }}>
                <Button size="xs" variant="ghost" onPress={() => void openUrl(it().sourceUrl)}>
                  {t("info.openSource")}
                </Button>
              </View>
            </View>
          ) : (
            <Text style={{ fontFamily: FONT, fontSize: 12, color: C.text3 }}>{t("common.unset")}</Text>
          )}
        </View>

        {/* 文件信息 */}
        <View style={{ paddingTop: 10, borderTopWidth: 1, borderTopColor: C.border, gap: 6 }}>
          <Text style={{ fontFamily: FONT, fontSize: 11.5, fontWeight: "600", color: C.text2 }}>
            {t("info.fileInfo")}
          </Text>
          <MetaRow label={t("info.meta.format")} value={`${it().format} · ${it().mimeType}`} />
          <MetaRow label={t("info.meta.dimensions")} value={it().width > 0 && it().height > 0 ? `${it().width} × ${it().height}` : "—"} />
          <MetaRow label={t("info.meta.size")} value={formatBytes(it().sizeBytes)} />
          <MetaRow label={t("info.meta.addedAt")} value={it().addedAt} />
          <MetaRow label={t("info.meta.versions")} value={t("info.meta.versionsCount", { count: it().versions.length })} />

          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 6 }}>
            <Button
              size="xs"
              variant="outline"
              onPress={() => {
                void Clipboard.writeText(it().filePath || it().sourceUrl || it().title);
                toastManager.add({ title: t("info.copiedPathToast"), type: "info" });
              }}
            >
              {t("info.copyPath")}
            </Button>
            {it().filePath ? (
              <Button size="xs" variant="outline" onPress={() => void store.revealItemInFinder(it())}>
                {t("info.revealInFinder")}
              </Button>
            ) : null}
            <Button size="xs" variant="destructive-outline" onPress={() => store.deleteItem(it().id)}>
              {t("common.remove")}
            </Button>
          </View>
        </View>
      </Scroll>

      {/* 编辑备注 Dialog */}
      <Dialog open={activeDialog() === "note"} onOpenChange={(o) => !o && activeDialog.set(null)}>
        <DialogPopup class="max-w-md">
          <DialogHeader>
            <DialogTitle>{it().note.trim() ? t("info.editNote") : t("info.addNote")}</DialogTitle>
            <DialogDescription>{t("info.noteDesc")}</DialogDescription>
          </DialogHeader>
          <DialogPanel>
            <Textarea
              value={draftNote()}
              onChange={(v) => draftNote.set(v)}
              placeholder={t("info.notePlaceholder")}
            />
          </DialogPanel>
          <DialogFooter>
            <DialogClose size="sm" variant="outline">
              {t("common.cancel")}
            </DialogClose>
            <Button size="sm" onPress={saveNote}>
              {t("common.save")}
            </Button>
          </DialogFooter>
        </DialogPopup>
      </Dialog>

      {/* 编辑来源链接 Dialog */}
      <Dialog open={activeDialog() === "sourceUrl"} onOpenChange={(o) => !o && activeDialog.set(null)}>
        <DialogPopup class="max-w-md">
          <DialogHeader>
            <DialogTitle>{it().sourceUrl ? t("info.editSourceTitle") : t("info.addSourceTitle")}</DialogTitle>
            <DialogDescription>{t("info.sourceDesc")}</DialogDescription>
          </DialogHeader>
          <DialogPanel>
            <Input
              size="sm"
              value={draftSourceUrl()}
              onChange={(v) => draftSourceUrl.set(v)}
              placeholder="https://..."
              onSubmit={saveSourceUrl}
            />
          </DialogPanel>
          <DialogFooter>
            <DialogClose size="sm" variant="outline">
              {t("common.cancel")}
            </DialogClose>
            <Button size="sm" onPress={saveSourceUrl}>
              {t("common.save")}
            </Button>
          </DialogFooter>
        </DialogPopup>
      </Dialog>
    </View>
  );
}

function SectionHeader(props: {
  label: string;
  actionLabel: string;
  actionIcon: string;
  onAction: () => void;
}) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
      <Text style={{ fontFamily: FONT, fontSize: 11.5, fontWeight: "600", color: C.text2 }}>
        {props.label}
      </Text>
      <Button size="xs" variant="ghost" onPress={props.onAction}>
        <Icon name={props.actionIcon} size={12} color={token("muted-foreground")} />
        <Text style={{ fontFamily: FONT, fontSize: 11.5, color: C.text2 }}>{props.actionLabel}</Text>
      </Button>
    </View>
  );
}

function MetaRow(props: { label: string; value: string }) {
  return (
    <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 8 }}>
      <Text style={{ fontFamily: FONT, fontSize: 11.5, color: C.text2 }}>{props.label}</Text>
      <Text style={{ fontFamily: MONO, fontSize: 11.5, color: C.text }}>
        {props.value}
      </Text>
    </View>
  );
}

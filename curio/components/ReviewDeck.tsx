// [INPUT]: 依赖 nsh 的 computed/effect/keymap/signal/token/View、components/ui 的 Button/Icon/Tooltip、./MorphSlider、../store、../theme 与 ../types
// [OUTPUT]: 导出 ReviewDeck（占满全区域的 GPU 融化 MorphSlider 轮播舞台 + 无阴影扁平一体式底部操作栏，仅按钮可放大预览，与右侧纯信息检查器联动）
// [POS]: curio/components 的待审核交互核心视图，在 sys:to_review 视图默认挂载，也可与网格模式一键切换。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import {
  computed,
  effect,
  keymap,
  signal,
  token,
  View,
} from "nsh";
import { Button } from "../../components/ui/button";
import { Icon } from "../../components/ui/icon";
import { Tooltip } from "../../components/ui/tooltip";
import { t } from "../i18n";
import type { CurioStore } from "../store";
import { C } from "../theme";
import type { ReferenceItem } from "../types";
import {
  MorphSlider,
  type MorphSliderAPI,
  type MorphSliderItem,
} from "./MorphSlider";

interface ReviewHistoryEntry {
  itemId: string;
  snap: Pick<ReferenceItem, "tags" | "suggestedTags" | "folderIds" | "suggestedFolder" | "reviewStatus">;
}

function makeSnapshot(item: ReferenceItem): ReviewHistoryEntry["snap"] {
  return {
    tags: [...item.tags],
    suggestedTags: [...item.suggestedTags],
    folderIds: [...item.folderIds],
    suggestedFolder: item.suggestedFolder,
    reviewStatus: item.reviewStatus,
  };
}

export function ReviewDeck(props: {
  store: CurioStore;
  items: ReferenceItem[];
  onOpenDetail: (itemId: string) => void;
}) {
  const { store } = props;
  const activeIdx = signal(0);
  const history = signal<ReviewHistoryEntry[]>([]);

  let sliderApi: MorphSliderAPI | null = null;

  const slides = computed((): MorphSliderItem[] =>
    props.items.map((item) => ({
      id: item.id,
      image: (item.kind === "image" ? item.previewUri || item.thumbUri : item.thumbUri) || "",
      caption: item.title,
      width: item.width,
      height: item.height,
      fallbackKind: item.kind,
      format: item.format,
      pendingCount: item.suggestedTags.length + (item.suggestedFolder ? 1 : 0),
    })),
  );

  const frontItem = computed((): ReferenceItem | null => {
    const list = props.items;
    if (list.length === 0) return null;
    const idx = ((activeIdx() % list.length) + list.length) % list.length;
    return list[idx] ?? list[0] ?? null;
  });

  // 切换前景卡片时同步 store.selectedId，驱动右侧检查器实时展示当前待审核素材
  effect(() => {
    const cur = frontItem();
    if (cur && store.selectedId() !== cur.id) {
      const id = cur.id;
      queueMicrotask(() => {
        if (store.selectedId() !== id) store.selectedId.set(id);
      });
    }
  });

  const pushHistory = (item: ReferenceItem) => {
    history.update((h) => [{ itemId: item.id, snap: makeSnapshot(item) }, ...h.slice(0, 29)]);
  };

  const acceptAllCurrent = () => {
    const cur = frontItem();
    if (!cur) return;
    pushHistory(cur);
    store.acceptAllPendingForItem(cur.id);
  };

  const dismissAllCurrent = () => {
    const cur = frontItem();
    if (!cur) return;
    pushHistory(cur);
    store.dismissAllPendingForItem(cur.id);
  };

  const reclassifyCurrent = () => {
    const cur = frontItem();
    if (!cur || store.busyAIIds()[cur.id]) return;
    void store.classifyItemWithAI(cur.id);
  };

  const undoLast = () => {
    const list = history();
    if (list.length === 0) return;
    const [last, ...rest] = list;
    history.set(rest);
    store.restoreReviewSnapshot(last.itemId, last.snap);
    store.selectedId.set(last.itemId);
    const restoredIdx = props.items.findIndex((it) => it.id === last.itemId);
    if (restoredIdx >= 0) {
      activeIdx.set(restoredIdx);
      sliderApi?.goTo(restoredIdx);
    }
  };

  // 键盘快捷键：←/→ 切换轮播，Enter/E 采纳全部，X/Backspace 忽略建议，R 重新 AI 识别，Z 撤销（详情大舞台打开时暂停响应）
  effect(() => {
    const guard = (fn: () => void) => () => {
      if (store.detailOpen()) return;
      fn();
    };
    return keymap.bind(
      {
        ArrowLeft: guard(() => sliderApi?.prev()),
        a: guard(() => sliderApi?.prev()),
        h: guard(() => sliderApi?.prev()),
        ArrowRight: guard(() => sliderApi?.next()),
        d: guard(() => sliderApi?.next()),
        l: guard(() => sliderApi?.next()),
        Enter: guard(acceptAllCurrent),
        e: guard(acceptAllCurrent),
        x: guard(dismissAllCurrent),
        Backspace: guard(dismissAllCurrent),
        r: guard(reclassifyCurrent),
        z: guard(undoLast),
      },
      { when: "notEditing" },
    );
  });

  const cur = () => frontItem();
  const isBusyAI = () => {
    const item = cur();
    return item ? Boolean(store.busyAIIds()[item.id]) : false;
  };

  return (
    <View
      style={{
        flex: 1,
        minHeight: 0,
        minWidth: 0,
        width: "100%",
        position: "relative",
        overflow: "hidden",
      }}
    >
      <MorphSlider
        items={slides()}
        transition="melt"
        duration={0.95}
        intensity={0.55}
        scale={2.4}
        aberration={0.35}
        drift={0}
        radius={0}
        showCaptions={false}
        showControls
        showIndicators
        indicatorsBottom={70}
        onReady={(api) => {
          sliderApi = api;
        }}
        onIndexChange={(idx) => {
          activeIdx.set(idx);
        }}
      />

      {/* 贴底扁平一体式操作栏（无阴影、克制中性配色，复用全局 Button 设计体系） */}
      {cur() ? (
        <View
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            bottom: 14,
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "center",
            pointerEvents: "box-none",
            zIndex: 20,
          }}
        >
          <View
            style={{
              height: 40,
              borderRadius: 10,
              borderWidth: 1,
              borderColor: C.border,
              backgroundColor: C.bg,
              paddingHorizontal: 5,
              flexDirection: "row",
              alignItems: "center",
              gap: 2,
            }}
          >
            <Tooltip
              content={t("review.addOrManageTags")}
              trigger={
                <Button
                  size="icon-sm"
                  variant="ghost"
                  accessibilityLabel={t("review.addOrManageTags")}
                  onPress={() => store.openItemDialog("tags", cur()!.id)}
                >
                  <Icon name="tag" size={15} color={token("foreground")} />
                </Button>
              }
            />
            <Tooltip
              content={t("review.selectFolder")}
              trigger={
                <Button
                  size="icon-sm"
                  variant="ghost"
                  accessibilityLabel={t("review.selectFolder")}
                  onPress={() => store.openItemDialog("folders", cur()!.id)}
                >
                  <Icon name="folder-open" size={15} color={token("foreground")} />
                </Button>
              }
            />
            <Tooltip
              content={t("review.zoomIn")}
              trigger={
                <Button
                  size="icon-sm"
                  variant="ghost"
                  accessibilityLabel={t("review.zoomIn")}
                  onPress={() => {
                    const item = cur();
                    if (item) props.onOpenDetail(item.id);
                  }}
                >
                  <Icon name="maximize-2" size={15} color={token("foreground")} />
                </Button>
              }
            />
            <Tooltip
              content={t("review.undo")}
              trigger={
                <Button
                  size="icon-sm"
                  variant="ghost"
                  disabled={history().length === 0}
                  accessibilityLabel={t("review.undo")}
                  onPress={undoLast}
                >
                  <Icon name="rotate-ccw" size={15} color={token("muted-foreground")} />
                </Button>
              }
            />

            <View
              style={{
                width: 1,
                height: 18,
                backgroundColor: C.border,
                marginHorizontal: 4,
              }}
            />

            <Tooltip
              content={t("review.acceptAllTooltip")}
              trigger={
                <Button
                  size="icon-sm"
                  variant="ghost"
                  accessibilityLabel={t("review.acceptAll")}
                  onPress={acceptAllCurrent}
                >
                  <Icon name="circle-check" size={18} accent="#10B981" />
                </Button>
              }
            />
            <Tooltip
              content={t("review.dismissAllTooltip")}
              trigger={
                <Button
                  size="icon-sm"
                  variant="ghost"
                  accessibilityLabel={t("review.dismissAll")}
                  onPress={dismissAllCurrent}
                >
                  <Icon name="circle-x" size={18} accent="#EF4444" />
                </Button>
              }
            />

            <View
              style={{
                width: 1,
                height: 18,
                backgroundColor: C.border,
                marginHorizontal: 4,
              }}
            />

            <Tooltip
              content={isBusyAI() ? t("review.reclassifyBusy") : t("review.reclassifyTooltip")}
              trigger={
                <Button
                  size="icon-sm"
                  variant="ghost"
                  disabled={isBusyAI()}
                  accessibilityLabel={t("review.reclassifyTooltip")}
                  onPress={reclassifyCurrent}
                >
                  <Icon
                    name="sparkles"
                    size={15}
                    color={isBusyAI() ? token("muted-foreground") : token("foreground")}
                  />
                </Button>
              }
            />
          </View>
        </View>
      ) : null}
    </View>
  );
}

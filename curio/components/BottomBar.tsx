// [INPUT]: 依赖 nsh 的 Text/token/View、components/ui 的 Button/Icon/Slider/Tooltip、../store 与 ../theme
// [OUTPUT]: 导出 BottomBar（主画布底栏：左侧素材计数、居中缩略图缩放滑杆，未分类视图右下角提供全部 AI 识别按钮，待审核视图右下角提供全部采纳按钮）
// [POS]: curio/components 的主画布底部控制栏，未分类视图右下角提供一键全部 AI 识别，待审核视图右下角提供一键全部采纳。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { Text, token, View } from "nsh";
import { Button } from "../../components/ui/button";
import { Icon } from "../../components/ui/icon";
import { Slider } from "../../components/ui/slider";
import { Tooltip } from "../../components/ui/tooltip";
import { t } from "../i18n";
import type { CurioStore } from "../store";
import { C, FONT, MONO } from "../theme";

export function BottomBar(props: { store: CurioStore }) {
  const { store } = props;

  const stepScale = (delta: number) => {
    store.galleryScale.update((v) => Math.max(0, Math.min(100, v + delta)));
  };

  const showUncategorizedAI = () =>
    store.activeNav() === "sys:uncategorized" && store.visibleItems().length > 0;
  const showReviewAcceptAll = () =>
    store.activeNav() === "sys:to_review" && store.visibleItems().length > 0;
  const inReviewDeck = () =>
    store.activeNav() === "sys:to_review" && store.reviewViewMode() === "deck";

  const aiButtonLabel = () => {
    if (!store.batchClassifying()) return t("bottom.aiClassifyAll");
    const prog = store.batchClassifyProgress();
    return prog
      ? t("bottom.aiClassifyingProgress", { done: prog.done, total: prog.total })
      : t("bottom.aiClassifying");
  };

  return (
    <View
      style={{
        height: 44,
        flexShrink: 0,
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        paddingHorizontal: 14,
        borderTopWidth: 1,
        borderTopColor: C.border,
        backgroundColor: C.bg,
        gap: 12,
      }}
    >
      {/* 左侧计数 */}
      <View style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: 6 }}>
        <Text style={{ fontFamily: FONT, fontSize: 12, color: C.text2 }}>
          {t("bottom.itemCount", { count: store.visibleItems().length })}
        </Text>
      </View>

      {/* 中间：缩小 / 可拖动缩放条 / 放大（待审核转盘模式下隐藏） */}
      {inReviewDeck() ? null : (
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flexShrink: 0 }}>
        <Tooltip
          content={t("bottom.zoomOut")}
          trigger={
            <Button
              size="icon-xs"
              variant="ghost"
              accessibilityLabel={t("bottom.zoomOut")}
              onPress={() => stepScale(-20)}
            >
              <Icon name="minus" size={14} color={token("foreground")} />
            </Button>
          }
        />

        <View style={{ width: 160 }}>
          <Slider
            class="min-w-0"
            value={store.galleryScale()}
            min={0}
            max={100}
            step={1}
            accessibilityLabel={t("bottom.scaleLabel")}
            onChange={(v) => {
              const num = Array.isArray(v) ? v[0] : v;
              store.galleryScale.set(num);
            }}
          />
        </View>

        <Tooltip
          content={t("bottom.zoomIn")}
          trigger={
            <Button
              size="icon-xs"
              variant="ghost"
              accessibilityLabel={t("bottom.zoomIn")}
              onPress={() => stepScale(20)}
            >
              <Icon name="plus" size={14} color={token("foreground")} />
            </Button>
          }
        />

        <Tooltip
          content="50% (⌘0)"
          trigger={
            <Button
              size="xs"
              variant="ghost"
              accessibilityLabel={t("bottom.scaleLabel")}
              onPress={() => store.galleryScale.set(50)}
            >
              <Text style={{ fontFamily: MONO, fontSize: 11, color: C.text2, width: 32, textAlign: "right" }}>
                {store.galleryScale()}%
              </Text>
            </Button>
          }
        />
      </View>
      )}

      {/* 右侧：未分类视图提供「全部 AI 识别」、待审核视图提供「全部采纳」，其余视图对称占位 */}
      <View style={{ flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "flex-end", gap: 6 }}>
        {showUncategorizedAI() ? (
          <Tooltip
            content={t("bottom.aiClassifyAllTooltip")}
            trigger={
              <Button
                size="xs"
                variant="secondary"
                disabled={store.batchClassifying()}
                onPress={() => void store.classifyAllUncategorized()}
              >
                <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
                  <Icon
                    name="sparkles"
                    size={12.5}
                    color={store.batchClassifying() ? "#f59e0b" : token("foreground")}
                  />
                  <Text style={{ fontFamily: FONT, fontSize: 12, fontWeight: "500", color: C.text }}>
                    {aiButtonLabel()}
                  </Text>
                </View>
              </Button>
            }
          />
        ) : showReviewAcceptAll() ? (
          <Tooltip
            content={t("bottom.acceptAllPendingTooltip")}
            trigger={
              <Button
                size="xs"
                variant="secondary"
                onPress={store.acceptAllPendingInLibrary}
              >
                <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
                  <Icon name="circle-check" size={13} accent="#10B981" />
                  <Text style={{ fontFamily: FONT, fontSize: 12, fontWeight: "500", color: C.text }}>
                    {t("grid.acceptAll")}
                  </Text>
                </View>
              </Button>
            }
          />
        ) : null}
      </View>
    </View>
  );
}

// [INPUT]: 依赖 nsgo 的 computed/effect/Image/Scroll/signal/Text/token/View/YNode、components/ui 的 Badge/Button/Icon/motion、./ItemContextMenu、../i18n、../store、../theme 与 ../types
// [OUTPUT]: 导出 MasonryGrid（瀑布流 / 网格共享扁平绝对定位舞台与原生布局重排动画 + 列表视图，卡片与列表行统一挂载右键上下文菜单）
// [POS]: curio/components 的主画布核心视图，随 TopBar 排布菜单、BottomBar 缩放条与排序筛选实时做平滑重排序动画。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { computed, effect, Image, Scroll, signal, Text, token, View } from "nsh";
import { Badge } from "../../components/ui/badge";
import { Button } from "../../components/ui/button";
import { Icon } from "../../components/ui/icon";
import { MOTION } from "../../components/ui/motion";
import { t } from "../i18n";
import { mainWindowHidden } from "../native/window-state";
import { formatBytes, pickThumbUri, type CurioStore } from "../store";
import { C, FONT, MONO } from "../theme";
import type { ReferenceItem } from "../types";
import { ItemContextMenu } from "./ItemContextMenu";
import { ReviewDeck } from "./ReviewDeck";

export interface CardClickOrigin {
  centerX: number;
  centerY: number;
  width: number;
}

const VIRTUAL_THRESHOLD = 24;
const OVERSCAN_AHEAD = 840;
const OVERSCAN_BEHIND = 360;
const SCROLL_QUANTUM_PX = 48;
const STAGE_PAD = 14;
const MASONRY_GAP = 12;
const GRID_GAP = 12;
const LIST_GAP = 4;
const LIST_MIN_HEIGHT = 58;
const CARD_CHROME_H = 56;
const DEFAULT_STAGE_W = 1040;

interface CardPlacement {
  item: ReferenceItem;
  x: number;
  y: number;
  w: number;
  h: number;
}

interface StageLayout {
  placements: CardPlacement[];
  totalHeight: number;
  maxCardH: number;
}

function masonryCardHeight(item: ReferenceItem, colWidth: number, minimal: boolean): number {
  const ratio = item.width > 0 && item.height > 0 ? Math.min(1.65, Math.max(0.62, item.height / item.width)) : 0.85;
  return Math.round(colWidth * ratio) + (minimal ? 2 : CARD_CHROME_H);
}

function buildMasonryLayout(
  items: ReferenceItem[],
  colCount: number,
  stageWidth: number,
  minimal: boolean,
): StageLayout {
  const cols = Math.max(1, colCount);
  const gap = MASONRY_GAP;
  const colW = Math.max(80, Math.floor((stageWidth - gap * (cols - 1)) / cols));
  const colHeights: number[] = Array.from({ length: cols }, () => 0);
  const placements: CardPlacement[] = new Array(items.length);
  let maxCardH = 0;

  for (let idx = 0; idx < items.length; idx++) {
    const item = items[idx];
    let best = 0;
    for (let i = 1; i < cols; i++) {
      if (colHeights[i] < colHeights[best]) best = i;
    }
    const h = masonryCardHeight(item, colW, minimal);
    if (h > maxCardH) maxCardH = h;
    const y = colHeights[best];
    const x = best * (colW + gap);
    placements[idx] = { item, x, y, w: colW, h };
    colHeights[best] = y + h + gap;
  }

  let totalHeight = 0;
  for (const h of colHeights) {
    if (h > gap) totalHeight = Math.max(totalHeight, h - gap);
  }
  return { placements, totalHeight, maxCardH };
}

function buildGridLayout(
  items: ReferenceItem[],
  colCount: number,
  stageWidth: number,
  minimal: boolean,
): StageLayout {
  const cols = Math.max(1, colCount);
  const gap = GRID_GAP;
  const colW = Math.max(80, Math.floor((stageWidth - gap * (cols - 1)) / cols));
  const cellH = Math.round(colW * 0.82);
  const cardH = cellH + (minimal ? 2 : CARD_CHROME_H);
  const placements: CardPlacement[] = new Array(items.length);

  for (let i = 0; i < items.length; i++) {
    const col = i % cols;
    const row = Math.floor(i / cols);
    placements[i] = {
      item: items[i],
      x: col * (colW + gap),
      y: row * (cardH + gap),
      w: colW,
      h: cardH,
    };
  }

  const rows = Math.ceil(items.length / cols);
  const totalHeight = rows > 0 ? rows * cardH + (rows - 1) * gap : 0;
  return { placements, totalHeight, maxCardH: cardH };
}

// placements 的 y 坐标按放置顺序单调非减，利用二分查找将可见窗口裁剪从 O(N) 降至 O(log N + K)
function sliceVisiblePlacements(placements: CardPlacement[], minY: number, maxY: number, maxCardH: number): CardPlacement[] {
  const n = placements.length;
  if (n === 0) return [];
  const lowerBoundY = minY - maxCardH;
  let lo = 0;
  let hi = n;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (placements[mid].y < lowerBoundY) lo = mid + 1;
    else hi = mid;
  }
  const out: CardPlacement[] = [];
  for (let i = lo; i < n; i++) {
    const p = placements[i];
    if (p.y > maxY) break;
    if (p.y + p.h >= minY) out.push(p);
  }
  return out;
}

function ReferenceCard(props: {
  store: CurioStore;
  item: ReferenceItem;
  minimal: boolean;
  thumbTier: "sm" | "lg";
  showPendingBadge: boolean;
  onOpenDetail: (origin?: CardClickOrigin) => void;
  onClassify: () => void;
  onToggleFavorite: () => void;
}) {
  const hovered = signal(false);
  const selected = () => props.store.selectedId() === props.item.id;
  const busyAI = () => Boolean(props.store.busyAIIds()[props.item.id]);
  // 几何尺寸只用于点击瞬间的 FLIP 坐标计算，使用普通变量避免 onLayout 引发响应式闭环闪烁
  let cardW = 220;
  let cardH = 200;

  return (
    <ItemContextMenu
      store={props.store}
      item={props.item}
      triggerClass="h-full w-full"
      onOpenDetail={() => props.onOpenDetail()}
      trigger={
        <View
      role="button"
      accessibilityLabel={props.item.title}
      onLayout={(e) => {
        cardW = e.bounds.size.width;
        cardH = e.bounds.size.height;
      }}
      onMouseEnter={() => hovered.set(true)}
      onMouseLeave={() => hovered.set(false)}
      onPress={(e) => {
        const left = e.pagePosition.x - e.position.x;
        const top = e.pagePosition.y - e.position.y;
        props.onOpenDetail({
          centerX: left + cardW / 2,
          centerY: top + cardH / 2,
          width: cardW,
        });
      }}
      style={{
        width: "100%",
        height: "100%",
        flexDirection: "column",
        borderRadius: 11,
        borderWidth: 1,
        borderColor: selected() ? C.accent : hovered() ? C.text3 : C.border,
        boxShadow: selected() ? "0 0 0 1px rgba(59,130,246,0.65)" : "none",
        backgroundColor: C.card,
        overflow: "hidden",
      }}
    >
      <View
        style={{
          width: "100%",
          flex: 1,
          minHeight: 0,
          position: "relative",
          backgroundColor: C.muted,
          overflow: "hidden",
        }}
      >
        {pickThumbUri(props.item, props.thumbTier) ? (
          <Image
            src={pickThumbUri(props.item, props.thumbTier)}
            placeholder={props.thumbTier === "lg" && props.item.thumbSmallUri ? props.item.thumbSmallUri : undefined}
            fadeDuration={0}
            accessibilityLabel={props.item.title}
            style={{ width: "100%", height: "100%", objectFit: "cover" }}
          />
        ) : (
          <View style={{ width: "100%", height: "100%", alignItems: "center", justifyContent: "center" }}>
            <Icon
              name={props.item.kind === "video" ? "film" : props.item.kind === "figma" ? "pen-tool" : props.item.kind === "model" ? "box" : "file"}
              size={28}
              color={token("muted-foreground")}
            />
          </View>
        )}

        {props.item.kind === "video" || props.item.kind === "figma" || props.item.kind === "document" || props.item.kind === "model" ? (
          <View
            style={{
              position: "absolute",
              left: 8,
              bottom: 8,
              paddingHorizontal: 6,
              paddingVertical: 3,
              borderRadius: 6,
              backgroundColor: "rgba(12,12,14,0.72)",
              flexDirection: "row",
              alignItems: "center",
              gap: 3,
            }}
          >
            <Icon
              name={props.item.kind === "video" ? "play" : props.item.kind === "figma" ? "pen-tool" : props.item.kind === "model" ? "box" : "file"}
              size={10}
              color="#ffffff"
            />
            <Text style={{ fontFamily: MONO, fontSize: 10, fontWeight: "600", color: "#fafafa" }}>
              {props.item.format}
            </Text>
          </View>
        ) : null}

        {props.showPendingBadge && props.item.reviewStatus === "pending" ? (
          <View
            style={{
              position: "absolute",
              top: 8,
              left: 8,
              paddingHorizontal: 7,
              paddingVertical: 3,
              borderRadius: 999,
              backgroundColor: "rgba(15,23,42,0.8)",
              flexDirection: "row",
              alignItems: "center",
              gap: 4,
            }}
          >
            <Icon name="sparkles" size={11} color="#fbbf24" />
            <Text style={{ fontFamily: FONT, fontSize: 10, fontWeight: "600", color: "#fafafa" }}>
              {t("grid.pendingBadge")}
            </Text>
          </View>
        ) : props.item.favorite ? (
          <View
            role="button"
            accessibilityLabel={t("grid.unfavorite")}
            onPress={props.onToggleFavorite}
            style={{
              position: "absolute",
              top: 8,
              left: 8,
              width: 24,
              height: 24,
              borderRadius: 7,
              backgroundColor: "rgba(17,17,17,0.72)",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Icon name="star" size={12} color="#fbbf24" />
          </View>
        ) : null}

        {hovered() || busyAI() ? (
          <View
            style={{
              position: "absolute",
              top: 8,
              right: 8,
              flexDirection: "row",
              gap: 4,
            }}
          >
            {hovered() ? (
              <View
                role="button"
                accessibilityLabel={props.item.favorite ? t("grid.unfavorite") : t("grid.favorite")}
                onPress={props.onToggleFavorite}
                style={{
                  width: 26,
                  height: 26,
                  borderRadius: 7,
                  backgroundColor: "rgba(17,17,17,0.78)",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Icon name="star" size={13} color={props.item.favorite ? "#fbbf24" : "#ffffff"} />
              </View>
            ) : null}
            <View
              role="button"
              accessibilityLabel={t("grid.aiOrganize")}
              onPress={props.onClassify}
              style={{
                width: 26,
                height: 26,
                borderRadius: 7,
                backgroundColor: "rgba(17,17,17,0.78)",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Icon name="sparkles" size={13} color={busyAI() ? "#fbbf24" : "#ffffff"} />
            </View>
          </View>
        ) : null}

        {props.minimal && (hovered() || selected()) ? (
          <View
            style={{
              position: "absolute",
              left: 0,
              right: 0,
              bottom: 0,
              paddingHorizontal: 10,
              paddingVertical: 7,
              backgroundColor: "rgba(12,12,14,0.74)",
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 6,
            }}
          >
            <Text
              style={{ fontFamily: FONT, fontSize: 11.5, fontWeight: "500", color: "#fafafa", flex: 1 }}
            >
              {props.item.title}
            </Text>
            <Text style={{ fontFamily: MONO, fontSize: 10, color: "#a1a1aa" }}>
              {props.item.format}
            </Text>
          </View>
        ) : null}
      </View>

      {props.minimal ? null : (
        <View
          style={{
            height: CARD_CHROME_H,
            flexShrink: 0,
            paddingHorizontal: 10,
            paddingVertical: 8,
            justifyContent: "space-between",
          }}
        >
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
            <Text
              style={{ fontFamily: FONT, fontSize: 12.5, fontWeight: "500", color: C.text, flex: 1, numberOfLines: 1 }}
            >
              {props.item.title}
            </Text>
          </View>

          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 6, overflow: "hidden" }}>
            {props.showPendingBadge && (props.item.suggestedFolder || (props.item.suggestedTags?.length ?? 0) > 0) ? (
              <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flex: 1, minWidth: 0, overflow: "hidden" }}>
                {props.item.suggestedFolder ? (
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 3, flexShrink: 0 }}>
                    <Icon name="folder" size={11} color={C.accent} />
                    <Text style={{ fontFamily: FONT, fontSize: 10.5, fontWeight: "500", color: C.text2 }}>
                      {props.item.suggestedFolder}
                    </Text>
                  </View>
                ) : null}
                {(props.item.suggestedTags?.length ?? 0) > 0 ? (
                  <Text style={{ fontFamily: FONT, fontSize: 10.5, color: C.text3, flex: 1 }}>
                    {props.item.suggestedTags.slice(0, 3).map((tg) => `#${tg}`).join(" ")}
                  </Text>
                ) : null}
              </View>
            ) : (
              <>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                  <Each of={(props.item.colors ?? []).slice(0, 4)} key={(c) => c}>
                    {(hex) => (
                      <View
                        style={{
                          width: 10,
                          height: 10,
                          borderRadius: 5,
                          backgroundColor: hex(),
                          borderWidth: 1,
                          borderColor: C.border,
                        }}
                      />
                    )}
                  </Each>
                </View>
                <Text style={{ fontFamily: MONO, fontSize: 10.5, color: C.text3 }}>
                  {props.item.width > 0 && props.item.height > 0
                    ? `${props.item.format} · ${props.item.width}×${props.item.height}`
                    : props.item.format}
                </Text>
              </>
            )}
          </View>
        </View>
      )}
    </View>
      }
    />
  );
}

function ReferenceListRow(props: {
  store: CurioStore;
  item: ReferenceItem;
  showPendingBadge: boolean;
  thumbSize: number;
  onOpenDetail: (origin?: CardClickOrigin) => void;
  onInspect: () => void;
  onToggleFavorite: () => void;
}) {
  const hovered = signal(false);
  const selected = () => props.store.selectedId() === props.item.id;
  return (
    <ItemContextMenu
      store={props.store}
      item={props.item}
      triggerClass="h-full w-full"
      onOpenDetail={() => props.onOpenDetail()}
      trigger={
        <View
      role="button"
      accessibilityLabel={props.item.title}
      onMouseEnter={() => hovered.set(true)}
      onMouseLeave={() => hovered.set(false)}
      onPress={(e) => {
        props.onOpenDetail({
          centerX: e.pagePosition.x,
          centerY: e.pagePosition.y,
          width: props.thumbSize,
        });
      }}
      style={{
        width: "100%",
        height: "100%",
        flexDirection: "row",
        alignItems: "center",
        paddingHorizontal: 10,
        paddingVertical: 8,
        borderRadius: 10,
        borderWidth: 1,
        borderColor: selected() ? C.accent : hovered() ? C.border : "transparent",
        backgroundColor: selected() ? C.sidebar : hovered() ? C.sidebar : "transparent",
        gap: 12,
        overflow: "hidden",
      }}
    >
      <View
        style={{
          width: props.thumbSize,
          height: Math.round(props.thumbSize * 0.72),
          position: "relative",
          borderRadius: 7,
          overflow: "hidden",
          backgroundColor: C.muted,
          borderWidth: 1,
          borderColor: C.border,
          flexShrink: 0,
        }}
      >
        {pickThumbUri(props.item, "sm") ? (
          <Image
            src={pickThumbUri(props.item, "sm")}
            fadeDuration={0}
            accessibilityLabel={props.item.title}
            style={{ width: "100%", height: "100%", objectFit: "cover" }}
          />
        ) : (
          <View style={{ width: "100%", height: "100%", alignItems: "center", justifyContent: "center" }}>
            <Icon
              name={props.item.kind === "video" ? "film" : props.item.kind === "figma" ? "pen-tool" : props.item.kind === "model" ? "box" : "file"}
              size={18}
              color={token("muted-foreground")}
            />
          </View>
        )}
        {props.item.kind === "video" || props.item.kind === "figma" || props.item.kind === "model" ? (
          <View
            style={{
              position: "absolute",
              left: 4,
              bottom: 4,
              paddingHorizontal: 4,
              paddingVertical: 2,
              borderRadius: 4,
              backgroundColor: "rgba(12,12,14,0.72)",
              flexDirection: "row",
              alignItems: "center",
              gap: 2,
            }}
          >
            <Icon name={props.item.kind === "video" ? "play" : props.item.kind === "figma" ? "pen-tool" : "box"} size={8} color="#ffffff" />
          </View>
        ) : null}
      </View>

      <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <Text style={{ fontFamily: FONT, fontSize: 13, fontWeight: "500", color: C.text, numberOfLines: 1 }}>
            {props.item.title}
          </Text>
          {props.item.favorite ? <Icon name="star" size={12} color="#f59e0b" /> : null}
          {props.showPendingBadge && props.item.reviewStatus === "pending" ? <Badge variant="info">{t("grid.pendingBadge")}</Badge> : null}
        </View>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 5 }}>
          <Each of={(props.item.tags ?? []).slice(0, 5)} key={(tag) => tag}>
            {(tag) => <Badge variant="secondary">{`#${tag()}`}</Badge>}
          </Each>
        </View>
      </View>

      <View style={{ flexDirection: "row", alignItems: "center", gap: 12, flexShrink: 0 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 3 }}>
          <Each of={(props.item.colors ?? []).slice(0, 4)} key={(c) => c}>
            {(hex) => (
              <View
                style={{
                  width: 10,
                  height: 10,
                  borderRadius: 5,
                  backgroundColor: hex(),
                  borderWidth: 1,
                  borderColor: C.border,
                }}
              />
            )}
          </Each>
        </View>

        <Text style={{ fontFamily: MONO, fontSize: 11, color: C.text2, width: 112, textAlign: "right" }}>
          {props.item.width > 0 && props.item.height > 0
            ? `${props.item.format} · ${props.item.width}×${props.item.height}`
            : props.item.format}
        </Text>

        <Text style={{ fontFamily: MONO, fontSize: 11, color: C.text3, width: 64, textAlign: "right" }}>
          {formatBytes(props.item.sizeBytes)}
        </Text>

        <Button
          size="icon-xs"
          variant="ghost"
          accessibilityLabel={props.item.favorite ? t("grid.unfavorite") : t("grid.favorite")}
          onPress={props.onToggleFavorite}
        >
          <Icon
            name="star"
            size={14}
            color={props.item.favorite ? "#f59e0b" : token("muted-foreground")}
          />
        </Button>

        <Button size="icon-xs" variant="ghost" accessibilityLabel={t("grid.inspect")} onPress={props.onInspect}>
          <Icon name="panel-right" size={14} color={token("muted-foreground")} />
        </Button>
      </View>
    </View>
      }
    />
  );
}

export function MasonryGrid(props: {
  store: CurioStore;
  onOpenDetail: (itemId: string, origin?: CardClickOrigin) => void;
}) {
  const { store } = props;
  const list = () => store.visibleItems();
  const mode = () => store.layoutMode();
  const colCount = () => store.columns();
  const listThumbSize = computed(() => Math.round(52 + (store.galleryScale() / 100) * 56));
  const listRowHeight = computed(() => Math.max(Math.round(listThumbSize() * 0.72) + 16, LIST_MIN_HEIGHT));

  const scrollY = signal(0);
  const scrollDir = signal<1 | -1>(1);
  const viewportH = signal(900);
  const stageWidth = signal(DEFAULT_STAGE_W);
  let lastRawScrollY = 0;
  // 窗口缩放期间抑制卡片位移动画，避免重排时节点抖动
  const resizing = signal(false);
  let resizeTimer: ReturnType<typeof setTimeout> | null = null;
  let masonryScrollRef: { scrollTo?: (opts: { x: number; y: number; animated: boolean }) => void } | null = null;
  let listScrollRef: { scrollTo?: (opts: { x: number; y: number; animated: boolean }) => void } | null = null;

  // 切换左侧导航视图或排布模式时归零滚动位置，避免从已滚动长列表切到短视图（如仅 2 张的未分类）时卡片停留在可视区上方
  effect(() => {
    void store.activeNav();
    void store.layoutMode();
    queueMicrotask(() => scrollY.set(0));
    masonryScrollRef?.scrollTo?.({ x: 0, y: 0, animated: false });
    listScrollRef?.scrollTo?.({ x: 0, y: 0, animated: false });
  });

  const handleScroll = (e: { offset: { y: number }; size: { height: number } }) => {
    const y = Math.max(0, Math.round(e.offset.y));
    const h = Math.round(e.size.height);
    const dy = y - lastRawScrollY;
    lastRawScrollY = y;
    if (dy > 4 && scrollDir() !== 1) scrollDir.set(1);
    else if (dy < -4 && scrollDir() !== -1) scrollDir.set(-1);

    if (list().length > VIRTUAL_THRESHOLD) {
      if (Math.abs(y - scrollY()) >= SCROLL_QUANTUM_PX || y === 0) {
        scrollY.set(y);
      }
    }
    if (h > 0 && Math.abs(h - viewportH()) >= 8) {
      viewportH.set(h);
    }
    if (store.pagedMode()) {
      const totalH = mode() === "list" ? listWindow().totalHeight : stageLayout().totalHeight;
      if (totalH > 0 && y + (h || viewportH()) >= totalH - 1200 && store.pagedHasMore()) {
        store.loadMorePagedWindow();
      } else if (y < 600 && store.pagedOffset() > 0) {
        store.loadPrevPagedWindow();
      }
    }
  };

  // 瀑布流与网格共用扁平绝对定位坐标表：跨列缩放/切换排布/排序时同一卡片实例不卸载，原生 TransitionLayout 丝滑重排
  const stageLayout = computed((): StageLayout => {
    const items = list();
    const cols = colCount();
    const w = stageWidth();
    const minimal = store.cardMinimal();
    if (mode() === "grid") {
      return buildGridLayout(items, cols, w, minimal);
    }
    return buildMasonryLayout(items, cols, w, minimal);
  });

  const stageWindow = computed(() => {
    const layout = stageLayout();
    if (mainWindowHidden()) {
      return {
        placements: [] as CardPlacement[],
        totalHeight: layout.totalHeight,
      };
    }
    const total = layout.placements.length;
    if (total <= VIRTUAL_THRESHOLD) {
      return {
        placements: layout.placements,
        totalHeight: layout.totalHeight,
      };
    }
    const y = Math.min(scrollY(), Math.max(0, layout.totalHeight - 1));
    const topPad = scrollDir() < 0 ? OVERSCAN_AHEAD : OVERSCAN_BEHIND;
    const botPad = scrollDir() > 0 ? OVERSCAN_AHEAD : OVERSCAN_BEHIND;
    const minY = y - topPad;
    const maxY = y + viewportH() + botPad;
    return {
      placements: sliceVisiblePlacements(layout.placements, minY, maxY, layout.maxCardH),
      totalHeight: layout.totalHeight,
    };
  });

  const listWindow = computed(() => {
    const items = list();
    const total = items.length;
    const rowH = listRowHeight();
    const stride = rowH + LIST_GAP;
    const totalHeight = total > 0 ? total * rowH + (total - 1) * LIST_GAP : 0;
    if (mainWindowHidden()) {
      return { rows: [] as Array<{ item: ReferenceItem; y: number; h: number }>, totalHeight };
    }
    let start = 0;
    let end = total;
    if (total > VIRTUAL_THRESHOLD) {
      const y = Math.min(scrollY(), Math.max(0, totalHeight - 1));
      const topPad = scrollDir() < 0 ? OVERSCAN_AHEAD : OVERSCAN_BEHIND;
      const botPad = scrollDir() > 0 ? OVERSCAN_AHEAD : OVERSCAN_BEHIND;
      start = Math.max(0, Math.floor((y - topPad) / stride));
      end = Math.min(total, Math.ceil((y + viewportH() + botPad) / stride));
    }
    const rows = items.slice(start, end).map((item, i) => ({
      item,
      y: (start + i) * stride,
      h: rowH,
    }));
    return { rows, totalHeight };
  });

  const inReview = () => store.activeNav() === "sys:to_review";
  const f = () => store.filters();

  return (
    <View
      onLayout={(e) => {
        const h = Math.round(e.bounds.size.height);
        if (h > 0 && Math.abs(h - viewportH()) >= 8) viewportH.set(h);
        const w = Math.round(e.bounds.size.width - STAGE_PAD * 2);
        if (w >= 120 && Math.abs(w - stageWidth()) >= 2) {
          resizing.set(true);
          if (resizeTimer) clearTimeout(resizeTimer);
          resizeTimer = setTimeout(() => {
            resizing.set(false);
            resizeTimer = null;
          }, 220);
          stageWidth.set(w);
        }
      }}
      style={{ flex: 1, minHeight: 0, flexDirection: "column" }}
    >
      {store.hasActiveFilters() && !store.filterOpen() ? (
        <View
          style={{
            flexShrink: 0,
            flexDirection: "row",
            flexWrap: "wrap",
            alignItems: "center",
            paddingHorizontal: 16,
            paddingVertical: 7,
            borderBottomWidth: 1,
            borderBottomColor: C.border,
            backgroundColor: C.sidebar,
            gap: 6,
          }}
        >
          <Text style={{ fontFamily: FONT, fontSize: 11.5, color: C.text2 }}>{t("filter.activePrefix")}</Text>
          {f().format !== "all" ? <Badge variant="secondary">{t("filter.activeFormat", { val: f().format })}</Badge> : null}
          {f().aspect !== "all" ? <Badge variant="secondary">{t("filter.activeAspect", { val: f().aspect })}</Badge> : null}
          {f().colorHex ? <Badge variant="secondary">{t("filter.activeColor", { val: f().colorHex })}</Badge> : null}
          {f().tag ? <Badge variant="secondary">{`#${f().tag}`}</Badge> : null}
          <Button size="xs" variant="ghost" onPress={store.clearFilters}>
            {t("filter.clearAll")}
          </Button>
        </View>
      ) : null}

      {inReview() && list().length > 0 && store.reviewViewMode() === "deck" ? (
        <ReviewDeck
          store={store}
          items={list()}
          onOpenDetail={(itemId) => props.onOpenDetail(itemId)}
        />
      ) : list().length === 0 ? (
        <View
          style={{
            flex: 1,
            alignItems: "center",
            justifyContent: "center",
            padding: 32,
            gap: 12,
          }}
        >
          <Icon name="images" size={32} color={token("muted-foreground")} />
          <Text style={{ fontFamily: FONT, fontSize: 15, fontWeight: "600", color: C.text }}>
            {t("grid.emptyTitle")}
          </Text>
          <Text style={{ fontFamily: FONT, fontSize: 12.5, color: C.text2 }}>
            {t("grid.emptyDesc")}
          </Text>
          <View style={{ flexDirection: "row", gap: 8, marginTop: 4 }}>
            {store.hasActiveFilters() || store.searchQuery().trim() ? (
              <Button
                size="sm"
                variant="outline"
                onPress={() => {
                  store.clearFilters();
                  store.searchQuery.set("");
                }}
              >
                {t("grid.clearSearchAndFilter")}
              </Button>
            ) : null}
            <Button size="sm" onPress={() => store.importDialogOpen.set(true)}>
              {t("grid.import")}
            </Button>
            {!store.hasActiveFilters() && !store.searchQuery().trim() ? (
              <View style={{ flexDirection: "row", gap: 8 }}>
                <Button size="sm" variant="outline" onPress={() => void store.importFromClipboard()}>
                  {t("grid.pasteClipboard")}
                </Button>
                <Button size="sm" variant="outline" onPress={() => void store.captureScreenRegion()}>
                  {t("grid.captureRegion")}
                </Button>
              </View>
            ) : null}
          </View>
        </View>
      ) : mode() === "list" ? (
        <Scroll
          ref={(el) => {
            listScrollRef = el;
          }}
          class="min-h-0 flex-1"
          contentStyle={{ padding: 12 }}
          scrollEventThrottle={16}
          onScroll={handleScroll}
        >
          <View
            style={{ position: "relative", width: "100%", height: Math.max(listWindow().totalHeight, 1) }}
          >
            <Each of={listWindow().rows} key={(row) => row.item.id}>
              {(row) => (
                <View
                  style={{
                    position: "absolute",
                    left: 0,
                    right: 0,
                    top: row().y,
                    height: row().h,
                    transitionProperty: "none",
                    transitionDuration: resizing() ? "0ms" : MOTION.fast.ms,
                    transitionTimingFunction: MOTION.smoothOut,
                  }}
                >
                  <ReferenceListRow
                    store={store}
                    item={row().item}
                    showPendingBadge={inReview()}
                    thumbSize={listThumbSize()}
                    onOpenDetail={(origin) => props.onOpenDetail(row().item.id, origin)}
                    onToggleFavorite={() => store.toggleFavorite(row().item.id)}
                    onInspect={() => {
                      store.selectedId.set(row().item.id);
                      store.inspectorOpen.set(true);
                      store.inspectorTab.set("info");
                    }}
                  />
                </View>
              )}
            </Each>
          </View>
        </Scroll>
      ) : (
        <Scroll
          ref={(el) => {
            masonryScrollRef = el;
          }}
          class="min-h-0 flex-1"
          contentStyle={{ padding: STAGE_PAD }}
          scrollEventThrottle={16}
          onScroll={handleScroll}
        >
          <View
            style={{
              position: "relative",
              width: "100%",
              height: Math.max(stageWindow().totalHeight, 1),
            }}
          >
            <Each of={stageWindow().placements} key={(p) => p.item.id}>
              {(p) => (
                <View
                  style={{
                    position: "absolute",
                    left: p().x,
                    top: p().y,
                    width: p().w,
                    height: p().h,
                    transitionProperty: "none",
                    transitionDuration: resizing() ? "0ms" : MOTION.fast.ms,
                    transitionTimingFunction: MOTION.smoothOut,
                  }}
                >
                  <ReferenceCard
                    store={store}
                    item={p().item}
                    minimal={store.cardMinimal()}
                    thumbTier={colCount() >= 5 ? "sm" : "lg"}
                    showPendingBadge={inReview()}
                    onOpenDetail={(origin) => props.onOpenDetail(p().item.id, origin)}
                    onToggleFavorite={() => store.toggleFavorite(p().item.id)}
                    onClassify={() => {
                      store.selectedId.set(p().item.id);
                      void store.classifyItemWithAI(p().item.id);
                    }}
                  />
                </View>
              )}
            </Each>
          </View>
        </Scroll>
      )}
    </View>
  );
}

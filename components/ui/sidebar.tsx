// [INPUT]: 依赖 nsgo 的 Image/List/signal/Text/token/untracked/View 与 JSX 类型，依赖 ./avatar、./badge、./icon、./utils、./motion
// [OUTPUT]: 导出 Sidebar 与类型 SidebarItem/SidebarGroup/SidebarFooterProps/SidebarProps
// [POS]: components/ui 的侧栏。唯一侧栏真相源：260px 宽、顶部搜索与收起钮、固定主操作行、分组滚动列表（按 rowType 分池复用 cell，kubai 图标/圆点/头像前导，支持自定义图标色、行尾 Badge 标签与 hover 行内编辑钮，整行/整钮 hover 联动图标动效）、底部用户区与未读红点；open=false 时宽度 200ms smooth-out 收到 0，画廊与 Mavis 首页完全共用。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { Image, List, signal, Text, token, untracked, View, type JSX } from "nsh";
import { Avatar } from "./avatar";
import { Badge, type BadgeVariant } from "./badge";
import { Icon } from "./icon";
import { MOTION } from "./motion";
import { cn } from "./utils";

export interface SidebarItem {
  key: string;
  label: string;
  /** kubai / 别名图标名，走 ./icon 渲染。 */
  icon?: string;
  /** 可选图标着色（如文件夹自定义颜色）；省略时按图标名自动取色。 */
  iconColor?: string;
  /** 行内编辑回调；传入时悬停显示铅笔编辑钮。 */
  onEdit?: () => void;
  /** 任务前导形态：dot 空心圆点，avatar 图片头像；省略时按 icon 渲染。 */
  leading?: "dot" | "avatar";
  /** leading 为 avatar 时的图片地址。 */
  avatar?: string;
  /** 行尾轻量徽标（如 AI 自动创建的文件夹标记），使用 Badge 组件渲染并固定靠右。 */
  badge?: string;
  /** 行尾徽标变体，默认 outline。 */
  badgeVariant?: BadgeVariant;
  /** 折叠态：传入布尔值时行右侧显示展开/收起箭头。 */
  expanded?: boolean;
  /** 子项缩进（如项目下挂会话）。 */
  indent?: boolean;
  active?: boolean;
  onPress?: () => void;
  accessibilityLabel?: string;
}

export interface SidebarGroup {
  key: string;
  /** 分组标题；省略时不显示标题行。 */
  label?: string;
  /** 分组标题可点击时的回调（如折叠/展开分组）。 */
  onLabelPress?: () => void;
  /** 标题箭头朝向：false 为收起（右箭头），默认展开（下箭头）；仅在给了 onLabelPress 时显示。 */
  expanded?: boolean;
  items: SidebarItem[];
}

export interface SidebarFooterProps {
  name: string;
  avatarSrc?: string;
  fallback?: string;
  /** 通知钮未读红点。 */
  unread?: boolean;
  bellLabel?: string;
  onBell?: () => void;
  settingsLabel?: string;
  onSettings?: () => void;
}

export interface SidebarProps {
  /** 默认 true；false 时侧栏收到 0 宽，由调用方在顶栏提供展开入口。 */
  open?: boolean;
  /** 侧栏宽度，默认 260。 */
  width?: number;
  /** 头行左侧内边距，默认 16（窗口顶层接 titleBar 偏移时另传）。 */
  headerPaddingLeft?: number;
  /** 头行高度，默认 56（macOS 与交通灯对齐；Windows 顶栏独立时可传 42 对齐顶栏）。 */
  headerHeight?: number;
  /** 头行可拖拽窗口（仅桌面窗口壳）。 */
  dragRegion?: boolean;
  /** 头行左侧内容：标题文字或搜索输入框。 */
  headerLeft?: JSX.Element;
  onSearch?: () => void;
  onCollapse?: () => void;
  /** 固定在滚动区上方的主操作行（如“新建任务”）。 */
  primary?: SidebarItem[];
  groups: SidebarGroup[];
  footer?: SidebarFooterProps;
  /** 自定义底部区（传入时替代默认头像+名称底栏）。 */
  footerSlot?: JSX.Element;
  /** 隐藏右侧分隔线（中栏为独立悬浮 island 卡片时使用）。 */
  borderless?: boolean;
  class?: string;
  accessibilityLabel?: string;
}

type ItemRowKind = "item-dot" | "item-avatar" | "item-icon" | "item-icon-toggle" | "item-plain";
type HeaderRowKind = "header" | "header-toggle";
type RowKind = HeaderRowKind | ItemRowKind;

function itemKindOf(item: SidebarItem): ItemRowKind {
  if (item.leading === "dot") return "item-dot";
  if (item.leading === "avatar" && item.avatar) return "item-avatar";
  if (item.icon) return item.expanded !== undefined ? "item-icon-toggle" : "item-icon";
  return "item-plain";
}

function Row(props: { item: () => SidebarItem; kind: ItemRowKind }) {
  const hovered = signal(false);
  const active = () => Boolean(props.item().active);
  const iconColor = () =>
    props.item().iconColor ?? token(active() ? "sidebar-accent-foreground" : "foreground");
  return (
    <View
      role="button"
      accessibilityLabel={props.item().accessibilityLabel ?? props.item().label}
      accessibilityState={{
        selected: active(),
        ...(props.kind === "item-icon-toggle" ? { expanded: Boolean(props.item().expanded) } : {}),
      }}
      onPress={() => props.item().onPress?.()}
      onMouseEnter={() => hovered.set(true)}
      onMouseLeave={() => hovered.set(false)}
      class={cn(
        "flex h-[34px] w-full shrink-0 cursor-pointer flex-row items-center gap-[7px] rounded-lg pr-3",
        props.item().indent ? "pl-[26px]" : "pl-[13px]",
        active() ? "bg-sidebar-accent" : "hover:bg-sidebar-accent",
      )}
    >
      {props.kind === "item-dot" ? (
        <View class="h-[18px] w-[18px] shrink-0 items-center justify-center">
          <View
            style={{
              width: 7,
              height: 7,
              borderRadius: 4,
              borderWidth: 1,
              borderColor: token("muted-foreground"),
            }}
          />
        </View>
      ) : props.kind === "item-avatar" ? (
        <View class="h-[18px] w-[18px] shrink-0 items-center justify-center">
          <Image src={props.item().avatar ?? ""} accessibilityLabel="" style={{ width: 18, height: 18 }} />
        </View>
      ) : props.kind === "item-icon" || props.kind === "item-icon-toggle" ? (
        <Icon name={props.item().icon ?? ""} size={18} color={iconColor()} hovered={hovered()} />
      ) : null}
      <Text
        class={cn("min-w-0 flex-1 text-sm text-foreground", active() && "font-medium")}
        style={{ numberOfLines: 1 }}
      >
        {props.item().label}
      </Text>
      {props.item().onEdit && hovered() ? (
        <View
          role="button"
          accessibilityLabel={`编辑 ${props.item().label}`}
          onPress={() => props.item().onEdit?.()}
          class="flex h-[22px] w-[22px] shrink-0 cursor-pointer items-center justify-center rounded-md hover:bg-background/70"
        >
          <Icon name="pencil" size={13} color={token("muted-foreground")} hovered={hovered()} />
        </View>
      ) : null}
      {props.item().badge ? (
        <Badge variant={props.item().badgeVariant ?? "outline"} size="sm" class="px-1.5">
          {props.item().badge}
        </Badge>
      ) : null}
      {props.kind === "item-icon-toggle" ? (
        <Icon
          name={props.item().expanded ? "chevron-down" : "chevron-right"}
          size={12}
          color={token("muted-foreground")}
          hovered={hovered()}
        />
      ) : null}
    </View>
  );
}

interface HeaderData {
  label: string;
  onPress?: () => void;
  expanded?: boolean;
}

function SectionLabel(props: { header: () => HeaderData; clickable: boolean }) {
  const hovered = signal(false);
  return (
    <View
      role={props.clickable ? "button" : undefined}
      accessibilityLabel={props.clickable ? props.header().label : undefined}
      accessibilityState={props.clickable ? { expanded: props.header().expanded !== false } : undefined}
      onPress={props.clickable ? () => props.header().onPress?.() : undefined}
      onMouseEnter={props.clickable ? () => hovered.set(true) : undefined}
      onMouseLeave={props.clickable ? () => hovered.set(false) : undefined}
      class={cn("flex h-8 flex-row items-center gap-1 rounded-lg px-2", props.clickable && "cursor-pointer hover:bg-sidebar-accent")}
    >
      {props.clickable ? (
        <Icon name={props.header().expanded === false ? "chevron-right" : "chevron-down"} size={12} color={token("muted-foreground")} hovered={hovered()} />
      ) : null}
      <Text class="text-sm text-muted-foreground" style={{ numberOfLines: 1 }}>
        {props.header().label}
      </Text>
    </View>
  );
}

const ROW_GAP = 4;

type FlatRow =
  | { key: string; kind: HeaderRowKind; label: string; onPress?: () => void; expanded?: boolean }
  | { key: string; kind: ItemRowKind; item: SidebarItem };

export function Sidebar(props: SidebarProps) {
  const open = () => props.open !== false;
  const width = props.width ?? 260;
  const searchHovered = signal(false);
  const collapseHovered = signal(false);
  const bellHovered = signal(false);
  const settingsHovered = signal(false);
  const rows = (): FlatRow[] => {
    const out: FlatRow[] = [];
    props.groups.forEach((group) => {
      if (group.label) {
        out.push({
          key: `label-${group.key}`,
          kind: group.onLabelPress ? "header-toggle" : "header",
          label: group.label,
          onPress: group.onLabelPress,
          expanded: group.expanded,
        });
      }
      for (const item of group.items) {
        out.push({ key: `item-${group.key}-${item.key}`, kind: itemKindOf(item), item });
      }
    });
    return out;
  };
  return (
    <View
      accessibilityLabel={props.accessibilityLabel}
      class={cn(
        "flex h-full shrink-0 flex-col overflow-hidden bg-sidebar",
        !props.borderless && "border-r border-sidebar-border",
        props.class,
      )}
      style={{
        width: open() ? width : 0,
        borderRightWidth: !props.borderless && open() ? 1 : 0,
        transitionProperty: "opacity",
        transitionDuration: MOTION.panel.ms,
        transitionTimingFunction: MOTION.smoothOut,
      }}
    >
      <View
        desktop={{ windowDrag: Boolean(props.dragRegion) }}
        class="flex shrink-0 flex-row items-center gap-1"
        style={{ height: props.headerHeight ?? 56, paddingLeft: props.headerPaddingLeft ?? 16, paddingRight: 8 }}
      >
        {props.headerLeft ? <View class="min-w-0 flex-1 pr-1">{props.headerLeft}</View> : <View class="min-w-0 flex-1" />}
        <View
          role="button"
          accessibilityLabel="搜索"
          onPress={props.onSearch}
          onMouseEnter={() => searchHovered.set(true)}
          onMouseLeave={() => searchHovered.set(false)}
          class="flex h-[30px] w-[30px] shrink-0 cursor-pointer items-center justify-center rounded-lg hover:bg-sidebar-accent"
        >
          <Icon name="search" size={18} color={token("sidebar-foreground")} hovered={searchHovered()} />
        </View>
        <View
          role="button"
          accessibilityLabel="收起侧栏"
          onPress={props.onCollapse}
          onMouseEnter={() => collapseHovered.set(true)}
          onMouseLeave={() => collapseHovered.set(false)}
          class="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg hover:bg-sidebar-accent"
        >
          <Icon name="panel-left" size={18} color={token("sidebar-foreground")} hovered={collapseHovered()} />
        </View>
      </View>

      {props.primary && props.primary.length > 0 ? (
        <View class="flex shrink-0 flex-col gap-1" style={{ paddingLeft: 8, paddingRight: 8, paddingTop: 8, paddingBottom: ROW_GAP }}>
          <Each of={props.primary} key={(item) => item.key}>
            {(item) => <Row item={item} kind={untracked(() => itemKindOf(item()))} />}
          </Each>
        </View>
      ) : null}

      <List
        each={rows()}
        keyExtractor={(r) => r.key}
        estimatedItemSize={34}
        class="min-h-0 flex-1"
        contentStyle={{
          gap: ROW_GAP,
          paddingLeft: 8,
          paddingRight: 8,
          paddingBottom: 8,
          paddingTop: props.primary && props.primary.length > 0 ? 0 : 8,
        }}
      >
        {(row) => {
          const kind = untracked(() => row().kind);
          if (kind === "header" || kind === "header-toggle") {
            return (
              <SectionLabel
                clickable={kind === "header-toggle"}
                header={() => row() as Extract<FlatRow, { kind: HeaderRowKind }>}
              />
            );
          }
          return (
            <Row
              kind={kind}
              item={() => (row() as Extract<FlatRow, { kind: ItemRowKind }>).item}
            />
          );
        }}
      </List>

      {props.footerSlot ? (
        props.footerSlot
      ) : props.footer ? (
        <View class="flex h-[60px] shrink-0 flex-row items-center gap-2 pl-4 pr-4">
          <Avatar size={28} name={props.footer.name} src={props.footer.avatarSrc} fallback={props.footer.fallback} />
          <Text class="min-w-0 flex-1 text-sm text-foreground" style={{ numberOfLines: 1 }}>
            {props.footer.name}
          </Text>
          {props.footer.onSettings ? (
            <View
              role="button"
              accessibilityLabel={props.footer.settingsLabel ?? "设置"}
              onPress={props.footer.onSettings}
              onMouseEnter={() => settingsHovered.set(true)}
              onMouseLeave={() => settingsHovered.set(false)}
              class="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg hover:bg-sidebar-accent"
            >
              <Icon name="settings" size={18} color={token("sidebar-foreground")} hovered={settingsHovered()} />
            </View>
          ) : null}
          <View
            role="button"
            accessibilityLabel={props.footer.bellLabel ?? "通知"}
            onPress={props.footer.onBell}
            onMouseEnter={() => bellHovered.set(true)}
            onMouseLeave={() => bellHovered.set(false)}
            class="relative flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg hover:bg-sidebar-accent"
          >
            <Icon name="bell" size={18} color={token("sidebar-foreground")} hovered={bellHovered()} />
            {props.footer.unread ? (
              <View class="absolute right-[5px] top-[5px] h-[6px] w-[6px] rounded-full bg-destructive" />
            ) : null}
          </View>
        </View>
      ) : null}
    </View>
  );
}

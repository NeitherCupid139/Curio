// [INPUT]: 依赖 nsgo/base 的 HoverCard，依赖 ./overlay 与 ./utils
// [OUTPUT]: 导出 PreviewCard 组件（悬停预览卡）
// [POS]: components/ui 的悬停卡片。hover 延迟打开，256px 白面描边（lg/5 投影加顶部内高光），内容由调用方排版；进场 250ms、出场 150ms 淡入淡出缩放。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { View, type JSX } from "nsh";
import { HoverCard } from "nsh/base";
import { OVERLAY_POPUP } from "./overlay";
import { cn } from "./utils";
import { MOTION } from "./motion";

export interface PreviewCardProps {
  trigger: JSX.Element;
  placement?: "top" | "bottom" | "left" | "right";
  align?: "start" | "center" | "end";
  openDelay?: number;
  closeDelay?: number;
  class?: string;
  children?: JSX.Element;
}

export function PreviewCard(props: PreviewCardProps) {
  return (
    <HoverCard
      trigger={props.trigger}
      placement={props.placement ?? OVERLAY_POPUP.placement}
      align={props.align ?? OVERLAY_POPUP.align}
      offset={OVERLAY_POPUP.offset}
      margin={OVERLAY_POPUP.margin}
      openDelay={props.openDelay ?? 400}
      closeDelay={props.closeDelay ?? 200}
      popupStartingClass="opacity-0 scale-97"
      popupEndingClass="opacity-0 scale-99"
      popupClass={cn(
        "relative w-64 rounded-lg border border-border bg-popover p-4 text-popover-foreground text-sm shadow-[0_10px_15px_-3px_rgba(0,0,0,0.05),0_4px_6px_-4px_rgba(0,0,0,0.05),0_1px_0_0_rgba(0,0,0,0.04)_inset] outline-none transition dark:shadow-[0_10px_15px_-3px_rgba(0,0,0,0.05),0_4px_6px_-4px_rgba(0,0,0,0.05),0_-1px_0_0_rgba(255,255,255,0.06)_inset]", MOTION.fast.className,
        props.class,
      )}
    >
      <View class="flex flex-col gap-2">{props.children}</View>
    </HoverCard>
  );
}

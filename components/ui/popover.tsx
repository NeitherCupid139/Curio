// [INPUT]: 依赖 nsgo/base 的 Popover，依赖 nsgo 的 Scroll/Text/View，依赖 ./button、./overlay 与 ./utils
// [OUTPUT]: 导出 Popover/PopoverTitle/PopoverDescription 组件
// [POS]: components/ui 的浮层卡。白面描边圆角（lg/5 投影加顶部内高光），内边距 16px 可滚；触发面由调用方传入且须为被动面（如 ButtonFace），原生外层触发 View 接管按压开关，内层 Button 自带按压会截走点击；受控 open 仅在显式传入时下发，未传保持原生非受控；进场 250ms、出场 150ms 淡入淡出缩放。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { Scroll, Text, View, type JSX } from "nsh";
import { Popover as BasePopover } from "nsh/base";
import { OVERLAY_POPUP } from "./overlay";
import { cn } from "./utils";

export interface PopoverProps {
  trigger: JSX.Element;
  open?: boolean;
  defaultOpen?: boolean;
  placement?: "top" | "bottom" | "left" | "right";
  align?: "start" | "center" | "end";
  class?: string;
  popupClass?: string;
  contentClass?: string;
  testID?: string;
  accessibilityLabel?: string;
  onOpenChange?: (open: boolean) => void;
  children?: JSX.Element;
}

export function Popover(props: PopoverProps) {
  return (
    <BasePopover
      {...(props.open !== undefined ? { open: props.open } : {})}
      {...(props.defaultOpen !== undefined ? { defaultOpen: props.defaultOpen } : {})}
      trigger={props.trigger}
      placement={props.placement ?? OVERLAY_POPUP.placement}
      align={props.align ?? OVERLAY_POPUP.align}
      offset={OVERLAY_POPUP.offset}
      margin={OVERLAY_POPUP.margin}
      accessibilityLabel={props.accessibilityLabel}
      testID={props.testID}
      onOpenChange={(e) => props.onOpenChange?.(e.open)}
      popupClass={cn(
        "relative flex flex-col rounded-lg border border-border bg-popover text-popover-foreground shadow-[0_10px_15px_-3px_rgba(0,0,0,0.05),0_4px_6px_-4px_rgba(0,0,0,0.05),0_1px_0_0_rgba(0,0,0,0.04)_inset] outline-none dark:shadow-[0_10px_15px_-3px_rgba(0,0,0,0.05),0_4px_6px_-4px_rgba(0,0,0,0.05),0_-1px_0_0_rgba(255,255,255,0.06)_inset]",
        props.popupClass,
      )}
      class={cn(props.class)}
    >
      <Scroll class="max-h-[480px]">
        <View class={cn("p-4", props.contentClass)}>{props.children}</View>
      </Scroll>
    </BasePopover>
  );
}

export function PopoverTitle(props: { class?: string; children?: JSX.Element }) {
  return (
    <Text class={cn("font-semibold leading-none text-lg text-popover-foreground", props.class)}>
      {typeof props.children === "string" || typeof props.children === "number" ? String(props.children) : props.children}
    </Text>
  );
}

export function PopoverDescription(props: { class?: string; children?: JSX.Element }) {
  return (
    <Text class={cn("text-sm text-muted-foreground", props.class)}>
      {typeof props.children === "string" || typeof props.children === "number" ? String(props.children) : props.children}
    </Text>
  );
}

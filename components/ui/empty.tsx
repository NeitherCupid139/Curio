// [INPUT]: 依赖 nsgo 的 View/Text/colorScheme，依赖 ./utils、./motion 与 ./entrance
// [OUTPUT]: 导出 Empty/EmptyHeader/EmptyMedia/EmptyTitle/EmptyDescription/EmptyContent
// [POS]: components/ui 的空状态。容器纵距 80px；Media icon 变体带两页展开（旋转 10°、缩放 84%）的衬底方块，sm/5 投影与顶部内高光；整体按 transitions.dev texts-reveal 错峰淡入上移（40ms 错峰，400ms smoothOut）。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { colorScheme, Text, View, type JSX } from "nsh";
import { cn } from "./utils";
import { MOTION, MOTION_DISTANCE } from "./motion";
import { enterStyle } from "./entrance";

interface BoxProps {
  class?: string;
  children?: JSX.Element;
}

export function Empty(props: BoxProps) {
  return (
    <View class={cn("flex min-w-0 flex-1 flex-col items-center justify-center gap-6 px-6 py-20 text-center", props.class)}>
      {props.children}
    </View>
  );
}

export function EmptyHeader(props: BoxProps) {
  const enter = enterStyle({ distance: MOTION_DISTANCE.medium, duration: MOTION.panelOpen.value, delay: MOTION.staggerMs });
  return <View style={enter} class={cn("flex max-w-sm flex-col items-center text-center", props.class)}>{props.children}</View>;
}

export function EmptyMedia(props: BoxProps & { variant?: "default" | "icon" }) {
  const variant = props.variant ?? "default";
  const enter = enterStyle({ distance: MOTION_DISTANCE.medium, duration: MOTION.panelOpen.value });
  const mediaShadow =
    colorScheme() === "dark"
      ? "0 1px 3px 0 rgba(0,0,0,0.05), 0 1px 2px -1px rgba(0,0,0,0.05), 0 -1px 0 0 rgba(255,255,255,0.06) inset"
      : "0 1px 3px 0 rgba(0,0,0,0.05), 0 1px 2px -1px rgba(0,0,0,0.05), 0 1px 0 0 rgba(0,0,0,0.04) inset";
  const box =
    variant === "icon"
      ? "relative flex size-9 shrink-0 items-center justify-center rounded-md border border-border bg-card text-foreground"
      : "flex shrink-0 items-center justify-center bg-transparent";
  return (
    <View style={enter} class="relative mb-6">
      {variant === "icon" ? (
        <>
          <View
            class={cn(box, "absolute bottom-px left-0 shadow-none")}
            style={{ transform: [{ translateX: -2 }, { rotate: "-10deg" }, { scale: 0.84 }], transformOrigin: "bottom left" }}
          />
          <View
            class={cn(box, "absolute bottom-px right-0 shadow-none")}
            style={{ transform: [{ translateX: 2 }, { rotate: "10deg" }, { scale: 0.84 }], transformOrigin: "bottom right" }}
          />
        </>
      ) : null}
      <View class={cn(box, props.class)} style={variant === "icon" ? { boxShadow: mediaShadow } : undefined}>{props.children}</View>
    </View>
  );
}

export function EmptyTitle(props: BoxProps) {
  return (
    <Text class={cn("font-bold text-xl text-foreground", props.class)}>
      {typeof props.children === "string" || typeof props.children === "number" ? String(props.children) : props.children}
    </Text>
  );
}

export function EmptyDescription(props: BoxProps) {
  return (
    <Text class={cn("mt-1 text-sm text-muted-foreground", props.class)}>     
      {typeof props.children === "string" || typeof props.children === "number" ? String(props.children) : props.children}
    </Text>
  );
}

export function EmptyContent(props: BoxProps) {
  const enter = enterStyle({ distance: MOTION_DISTANCE.medium, duration: MOTION.panelOpen.value, delay: MOTION.staggerMs * 2 });
  return <View style={enter} class={cn("flex w-full min-w-0 max-w-sm flex-col items-center gap-4 text-sm", props.class)}>{props.children}</View>;
}

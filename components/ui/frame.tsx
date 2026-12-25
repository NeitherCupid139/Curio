// [INPUT]: 依赖 nsgo 的 View/Text/colorScheme 与 signal，依赖 ./utils 与 ./motion
// [OUTPUT]: 导出 Frame/FramePanel/FrameHeader/FrameTitle/FrameDescription/FrameFooter
// [POS]: components/ui 的框中框容器。外层 muted 衬底 4px 内衬，Panel 白面（xs/5 投影加顶部内高光）承载内容，悬停上浮 2px 并过渡投影（250ms smoothOut）。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { colorScheme, signal, Text, View, type JSX } from "nsh";
import { cn } from "./utils";
import { MOTION } from "./motion";

interface BoxProps {
  class?: string;
  children?: JSX.Element;
}

export function Frame(props: BoxProps) {
  return <View class={cn("relative flex flex-col gap-1 rounded-2xl bg-muted/72 p-1", props.class)}>{props.children}</View>;
}

export function FramePanel(props: BoxProps) {
  const hovered = signal(false);
  return (
    <View
      onMouseEnter={() => hovered.set(true)}
      onMouseLeave={() => hovered.set(false)}
      class={cn("relative rounded-xl border border-border bg-background p-5", props.class)}
      style={{
        boxShadow:
          colorScheme() === "dark"
            ? "0 1px 2px 0 rgba(0,0,0,0.05), 0 -1px 0 0 rgba(255,255,255,0.06) inset"
            : "0 1px 2px 0 rgba(0,0,0,0.05), 0 1px 0 0 rgba(0,0,0,0.04) inset",
        transform: [{ translateY: hovered() ? -2 : 0 }],
        transitionProperty: "transform",
        transitionDuration: MOTION.fast.ms,
        transitionTimingFunction: MOTION.smoothOut,
      }}
    >
      {props.children}
    </View>
  );
}

export function FrameHeader(props: BoxProps) {
  return <View class={cn("flex flex-col px-5 py-4", props.class)}>{props.children}</View>;
}

export function FrameTitle(props: BoxProps) {
  return (
    <Text class={cn("font-semibold text-sm", props.class)}>
      {typeof props.children === "string" || typeof props.children === "number" ? String(props.children) : props.children}
    </Text>
  );
}

export function FrameDescription(props: BoxProps) {
  return (
    <Text class={cn("text-sm text-muted-foreground", props.class)}>
      {typeof props.children === "string" || typeof props.children === "number" ? String(props.children) : props.children}
    </Text>
  );
}

export function FrameFooter(props: BoxProps) {
  return <View class={cn("px-5 py-4", props.class)}>{props.children}</View>;
}

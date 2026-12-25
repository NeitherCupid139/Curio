// [INPUT]: 依赖 nsgo 的 View，依赖 ./toggle、./separator、./utils 与 ./motion
// [OUTPUT]: 导出 Toolbar/ToolbarGroup/ToolbarSeparator/ToolbarButton 组件
// [POS]: components/ui 的工具条。白面描边圆角容器（无投影），组内控件横排，组间竖线上下收 6px，容器状态变更走 MOTION.quick 过渡。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { View, type JSX } from "nsh";
import { Toggle, type ToggleProps } from "./toggle";
import { Separator } from "./separator";
import { cn } from "./utils";
import { MOTION } from "./motion";

export function Toolbar(props: { class?: string; children?: JSX.Element }) {
  return (
    <View
      role="toolbar"
      class={cn("relative flex flex-row gap-2 rounded-xl border border-border bg-card p-1 text-card-foreground transition", MOTION.quick.className, props.class)}
    >
      {props.children}
    </View>
  );
}

export function ToolbarGroup(props: { class?: string; children?: JSX.Element }) {
  return <View class={cn("flex flex-row items-center gap-1", props.class)}>{props.children}</View>;
}

export function ToolbarSeparator(props: { class?: string }) {
  return <Separator orientation="vertical" class={cn("my-1.5", props.class)} />;
}

export function ToolbarButton(props: ToggleProps) {
  return <Toggle {...props} />;
}

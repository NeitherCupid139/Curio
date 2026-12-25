// [INPUT]: 依赖 nsgo 的 View/Text，依赖 ./utils 与 ./motion
// [OUTPUT]: 导出 Fieldset 与 FieldsetLegend 组件
// [POS]: components/ui 的字段分组。Legend 为分组标题（颜色/透明变更走 MOTION.quick 过渡），子项归 Field 排列。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { Text, View, type JSX } from "nsh";
import { cn } from "./utils";
import { MOTION } from "./motion";

export function Fieldset(props: { class?: string; children?: JSX.Element }) {
  return <View class={cn(props.class)}>{props.children}</View>;
}

export function FieldsetLegend(props: { class?: string; children?: JSX.Element }) {
  return (
    <Text class={cn("font-semibold text-foreground transition", MOTION.quick.className, props.class)}>
      {typeof props.children === "string" || typeof props.children === "number" ? String(props.children) : props.children}
    </Text>
  );
}

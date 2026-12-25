// [INPUT]: 依赖 nsgo 的 Text，依赖 ./utils 与 ./motion
// [OUTPUT]: 导出 Label 组件
// [POS]: components/ui 的表单标签。14px 中等字重、16px 行高，与输入框配对使用，颜色/透明变更走 MOTION.quick 过渡。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { Text, type JSX } from "nsh";
import { cn } from "./utils";
import { MOTION } from "./motion";

export function Label(props: { class?: string; children?: JSX.Element }) {
  return (
    <Text class={cn("font-medium leading-4 text-foreground text-sm transition", MOTION.quick.className, props.class)}>
      {typeof props.children === "string" || typeof props.children === "number" ? String(props.children) : props.children}
    </Text>
  );
}

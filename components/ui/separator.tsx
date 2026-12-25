// [INPUT]: 依赖 nsgo 的 View，依赖 ./utils 与 ./motion
// [OUTPUT]: 导出 Separator 组件
// [POS]: components/ui 的分隔线。横向占满宽，纵向拉满高，颜色/透明变更走 MOTION.quick 过渡。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { View } from "nsh";
import { cn } from "./utils";
import { MOTION } from "./motion";

export function Separator(props: { orientation?: "horizontal" | "vertical"; class?: string }) {
  const vertical = (props.orientation ?? "horizontal") === "vertical";
  return (
    <View
      class={cn(
        "shrink-0 bg-border transition",
        MOTION.quick.className,
        vertical ? "w-px self-stretch" : "h-px w-full",
        props.class,
      )}
    />
  );
}

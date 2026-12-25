// [INPUT]: 依赖 nsgo 的 View/Text，依赖 ./utils 与 ./motion
// [OUTPUT]: 导出 Kbd 与 KbdGroup 组件
// [POS]: components/ui 的键盘键帽。快捷键提示的最小单元，状态变更走 MOTION.quick 过渡。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { Text, View, type JSX } from "nsh";
import { cn } from "./utils";
import { MOTION } from "./motion";

export function Kbd(props: { class?: string; children?: JSX.Element }) {
  return (
    <View
      class={cn(
        "pointer-events-none inline-flex h-5 min-w-5 select-none items-center justify-center gap-1 rounded-[4px] bg-muted px-1 transition",
        MOTION.quick.className,
        props.class,
      )}
    >
      {typeof props.children === "string" || typeof props.children === "number" ? (
        <Text class="font-medium text-muted-foreground text-xs">{String(props.children)}</Text>
      ) : (
        props.children
      )}
    </View>
  );
}

export function KbdGroup(props: { class?: string; children?: JSX.Element }) {
  return <View class={cn("inline-flex items-center gap-1", props.class)}>{props.children}</View>;
}

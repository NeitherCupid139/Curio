// [INPUT]: 依赖 nsgo 的 Text/token/View，依赖 ./motion、./utils
// [OUTPUT]: 导出 ContextMeter 组件
// [POS]: components/ui 的上下文计量条。按 65%/85% 阈值切换语义色并走 MOTION.fill 宽度过渡。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { Text, token, View } from "nsh";
import { MOTION } from "./motion";
import { cn } from "./utils";

export function ContextMeter(props: { used: number; total: number; class?: string }) {
  const ratio = Math.min(Math.max(props.total > 0 ? props.used / props.total : 0, 0), 1);
  const pct = Math.round(ratio * 100);
  return (
    <View class={cn("flex flex-row items-center gap-2", props.class)}>
      <View class="h-1 w-16 overflow-hidden rounded-full bg-muted">
        <View
          class={cn("h-full rounded-full transition", MOTION.fill.className)}
          style={{
            width: `${pct}%`,
            backgroundColor: pct >= 85 ? token("destructive") : pct >= 65 ? token("warning") : token("info"),
          }}
        />
      </View>
      <Text class="font-mono text-[11px] text-muted-foreground/72">
        {`${pct}% · ${Math.round(props.used / 1000)}k/${Math.round(props.total / 1000)}k`}
      </Text>
    </View>
  );
}

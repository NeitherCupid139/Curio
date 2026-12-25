// [INPUT]: 依赖 nsgo 的 signal/Text/token/View，依赖 ./icon、./motion、./utils
// [OUTPUT]: 导出 ApprovalCard 组件
// [POS]: components/ui 的命令确认卡。展示待执行命令及允许/拒绝双态操作，统一 MOTION.quick 过渡与按压缩放 95%。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { signal, Text, token, View } from "nsh";
import { Icon } from "./icon";
import { MOTION } from "./motion";
import { cn } from "./utils";

export function ApprovalCard(props: {
  title: string;
  command: string;
  onApprove?: () => void;
  onReject?: () => void;
  class?: string;
}) {
  const decision = signal<"pending" | "approved" | "rejected">("pending");
  return (
    <View class={cn("flex w-full flex-col gap-2.5 rounded-xl border border-border bg-sidebar p-3", props.class)}>
      <View class="flex flex-row items-center justify-between gap-2">
        <View class="flex min-w-0 flex-1 flex-row items-center gap-1.5">
          <Icon name="terminal" size={14} color={token("foreground")} />
          <Text class="text-[13px] font-medium text-foreground" style={{ numberOfLines: 1 }}>
            {props.title}
          </Text>
        </View>
        {decision() === "pending" ? (
          <View class="flex flex-row items-center gap-1.5">
            <View
              role="button"
              accessibilityLabel="拒绝"
              onPress={() => {
                decision.set("rejected");
                props.onReject?.();
              }}
              class={cn(
                "flex h-7 cursor-pointer items-center justify-center rounded-lg border border-border bg-card px-2.5 transition hover:bg-accent active:scale-95",
                MOTION.quick.className,
              )}
            >
              <Text class="text-xs text-muted-foreground">拒绝</Text>
            </View>
            <View
              role="button"
              accessibilityLabel="允许"
              onPress={() => {
                decision.set("approved");
                props.onApprove?.();
              }}
              class={cn(
                "flex h-7 cursor-pointer items-center justify-center rounded-lg bg-primary px-2.5 transition hover:opacity-90 active:scale-95",
                MOTION.quick.className,
              )}
            >
              <Text class="text-xs font-medium text-primary-foreground">允许</Text>
            </View>
          </View>
        ) : (
          <Text
            class={cn(
              "text-xs font-medium",
              decision() === "approved" ? "text-success-foreground" : "text-muted-foreground",
            )}
          >
            {decision() === "approved" ? "已允许" : "已拒绝"}
          </Text>
        )}
      </View>
      <View class="rounded-lg bg-muted/60 px-2.5 py-1.5">
        <Text class="font-mono text-xs leading-[18px] text-foreground">{props.command}</Text>
      </View>
    </View>
  );
}

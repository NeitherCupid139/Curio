// [INPUT]: 依赖 nsgo 的 Clipboard/signal/token/View，依赖 ./icon、./motion、./utils
// [OUTPUT]: 导出 MessageActions 组件
// [POS]: components/ui 的消息操作条。提供复制（接通 Clipboard.writeText）、赞/踩切换与重试按钮，统一 MOTION.quick 过渡与按压缩放 95%。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { Clipboard, signal, token, View } from "nsh";
import { Icon } from "./icon";
import { MOTION } from "./motion";
import { cn } from "./utils";

export function MessageActions(props: {
  copyText?: string;
  onCopy?: () => void;
  onRetry?: () => void;
  align?: "start" | "end";
  class?: string;
}) {
  const copied = signal(false);
  const vote = signal<"up" | "down" | null>(null);

  const handleCopy = () => {
    if (props.copyText) void Clipboard.writeText(props.copyText);
    copied.set(true);
    props.onCopy?.();
    setTimeout(() => copied.set(false), 1500);
  };

  return (
    <View
      class={cn(
        "flex h-[26px] flex-row items-center gap-0.5",
        props.align === "end" ? "justify-end" : "justify-start",
        props.class,
      )}
    >
      <View
        role="button"
        accessibilityLabel="复制"
        onPress={handleCopy}
        class={cn(
          "flex h-6 w-6 cursor-pointer items-center justify-center rounded-md transition hover:bg-accent active:scale-95",
          MOTION.quick.className,
        )}
      >
        {copied() ? (
          <Icon name="check" size={13} color={token("success")} />
        ) : (
          <Icon name="copy" size={13} color={token("muted-foreground")} />
        )}
      </View>
      {props.align !== "end" ? (
        <>
          <View
            role="button"
            accessibilityLabel="赞"
            onPress={() => vote.set(vote() === "up" ? null : "up")}
            class={cn(
              "flex h-6 w-6 cursor-pointer items-center justify-center rounded-md transition hover:bg-accent active:scale-95",
              MOTION.quick.className,
            )}
          >
            <Icon name="thumbs-up" size={13} color={token(vote() === "up" ? "foreground" : "muted-foreground")} />
          </View>
          <View
            role="button"
            accessibilityLabel="踩"
            onPress={() => vote.set(vote() === "down" ? null : "down")}
            class={cn(
              "flex h-6 w-6 cursor-pointer items-center justify-center rounded-md transition hover:bg-accent active:scale-95",
              MOTION.quick.className,
            )}
          >
            <Icon name="thumbs-down" size={13} color={token(vote() === "down" ? "foreground" : "muted-foreground")} />
          </View>
          <View
            role="button"
            accessibilityLabel="重试"
            onPress={props.onRetry}
            class={cn(
              "flex h-6 w-6 cursor-pointer items-center justify-center rounded-md transition hover:bg-accent active:scale-95",
              MOTION.quick.className,
            )}
          >
            <Icon name="refresh-cw" size={13} color={token("muted-foreground")} />
          </View>
        </>
      ) : null}
    </View>
  );
}

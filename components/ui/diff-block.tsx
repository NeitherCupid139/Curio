// [INPUT]: 依赖 nsgo 的 Clipboard/signal/Text/token/View，依赖 ./icon、./motion、./utils
// [OUTPUT]: 导出 DiffBlockCard 与 DiffLine 类型
// [POS]: components/ui 的代码差异块。展示文件名、+N/-M 行统计、红绿着色行与一键复制，统一 MOTION.quick 过渡。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { Clipboard, signal, Text, token, View } from "nsh";
import { Icon } from "./icon";
import { MOTION } from "./motion";
import { cn } from "./utils";

export interface DiffLine {
  kind: "context" | "add" | "del";
  text: string;
}

export function DiffBlockCard(props: { filename: string; lines: DiffLine[]; class?: string }) {
  const copied = signal(false);
  const added = props.lines.filter((l) => l.kind === "add").length;
  const removed = props.lines.filter((l) => l.kind === "del").length;
  const copy = () => {
    const raw = props.lines
      .map((l) => `${l.kind === "add" ? "+" : l.kind === "del" ? "-" : " "} ${l.text}`)
      .join("\n");
    void Clipboard.writeText(raw);
    copied.set(true);
    setTimeout(() => copied.set(false), 1600);
  };

  return (
    <View class={cn("w-full overflow-hidden rounded-xl border border-border bg-sidebar", props.class)}>
      <View class="flex h-9 flex-row items-center justify-between border-b border-border/60 pl-3 pr-2">
        <View class="flex min-w-0 flex-1 flex-row items-center gap-2">
          <Text class="font-mono text-[11.5px] text-foreground" style={{ numberOfLines: 1 }}>
            {props.filename}
          </Text>
          <View class="flex flex-row items-center gap-1">
            {added > 0 ? <Text class="font-mono text-[11px] text-success-foreground">{`+${added}`}</Text> : null}
            {removed > 0 ? <Text class="font-mono text-[11px] text-destructive-foreground">{`-${removed}`}</Text> : null}
          </View>
        </View>
        <View
          role="button"
          accessibilityLabel={copied() ? "已复制" : "复制差异"}
          onPress={copy}
          class={cn(
            "flex h-6 cursor-pointer flex-row items-center gap-1 rounded-md px-2 transition hover:bg-accent active:scale-95",
            MOTION.quick.className,
          )}
        >
          {copied() ? (
            <Icon name="check" size={12} color={token("success")} />
          ) : (
            <Icon name="copy" size={12} color={token("muted-foreground")} />
          )}
          <Text class={cn("text-[11.5px]", copied() ? "text-success-foreground" : "text-muted-foreground")}>
            {copied() ? "已复制" : "复制"}
          </Text>
        </View>
      </View>
      <View class="flex flex-col py-1.5">
        {props.lines.map((line) => (
          <View
            class="flex flex-row items-start px-3"
            style={{
              backgroundColor:
                line.kind === "add"
                  ? "rgba(16, 185, 129, 0.1)"
                  : line.kind === "del"
                    ? "rgba(239, 68, 68, 0.1)"
                    : "transparent",
            }}
          >
            <Text
              class="w-3.5 font-mono text-xs leading-5"
              style={{
                color:
                  line.kind === "add"
                    ? token("success")
                    : line.kind === "del"
                      ? token("destructive")
                      : token("muted-foreground"),
              }}
            >
              {line.kind === "add" ? "+" : line.kind === "del" ? "-" : " "}
            </Text>
            <Text class="flex-1 font-mono text-xs leading-5 text-foreground">{line.text}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

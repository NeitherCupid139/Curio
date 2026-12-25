// [INPUT]: 依赖 nsgo 的 Clipboard/signal/Text/token/View，依赖 ./icon、./motion、./utils
// [OUTPUT]: 导出 CodeBlockCard 与 CodeBlockCardProps
// [POS]: components/ui 的代码块卡片。顶部含文件名/语言与一键复制钮（接通 Clipboard.writeText，成功态切换勾图标），统一 MOTION.quick 过渡。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { Clipboard, signal, Text, token, View } from "nsh";
import { Icon } from "./icon";
import { MOTION } from "./motion";
import { cn } from "./utils";

export interface CodeBlockCardProps {
  filename?: string;
  language: string;
  code: string;
  onCopy?: (code: string) => void;
  class?: string;
}

export function CodeBlockCard(props: CodeBlockCardProps) {
  const copied = signal(false);
  const copy = () => {
    void Clipboard.writeText(props.code);
    copied.set(true);
    props.onCopy?.(props.code);
    setTimeout(() => copied.set(false), 1600);
  };

  return (
    <View class={cn("w-full overflow-hidden rounded-xl border border-border bg-sidebar", props.class)}>
      <View class="flex h-9 flex-row items-center justify-between border-b border-border/60 pl-3 pr-2">
        <Text class="font-mono text-[11.5px] text-muted-foreground" style={{ numberOfLines: 1 }}>
          {props.filename ? `${props.filename} · ${props.language}` : props.language}
        </Text>
        <View
          role="button"
          accessibilityLabel={copied() ? "已复制" : "复制代码"}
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
      <View class="p-3">
        <Text class="font-mono text-xs leading-5 text-foreground">{props.code}</Text>
      </View>
    </View>
  );
}

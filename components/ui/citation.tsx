// [INPUT]: 依赖 nsgo 的 Text/View，依赖 ./motion、./utils
// [OUTPUT]: 导出 CitationRow 与 CitationItem 类型
// [POS]: components/ui 的来源引用行。以紧凑胶囊展示编号、标题与页码/元信息，统一 MOTION.quick 过渡与按压缩放 95%。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { Text, View } from "nsh";
import { MOTION } from "./motion";
import { cn } from "./utils";

export interface CitationItem {
  index: number;
  label: string;
  meta?: string;
}

export function CitationRow(props: { items: CitationItem[]; onSelect?: (item: CitationItem) => void; class?: string }) {
  return (
    <View class={cn("flex flex-row flex-wrap items-center gap-1.5", props.class)}>
      {props.items.map((item) => (
        <View
          role="button"
          accessibilityLabel={`引用 ${item.index}: ${item.label}`}
          onPress={() => props.onSelect?.(item)}
          class={cn(
            "flex h-6 cursor-pointer flex-row items-center gap-1.5 rounded-full border border-border bg-card px-2 transition hover:bg-accent active:scale-95",
            MOTION.quick.className,
          )}
        >
          <Text class="font-mono text-[10.5px] font-semibold text-muted-foreground">{String(item.index)}</Text>
          <Text class="text-[11.5px] text-foreground" style={{ numberOfLines: 1 }}>
            {item.label}
          </Text>
          {item.meta ? <Text class="font-mono text-[10.5px] text-muted-foreground/72">{item.meta}</Text> : null}
        </View>
      ))}
    </View>
  );
}

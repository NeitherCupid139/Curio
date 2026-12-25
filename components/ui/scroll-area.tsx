// [INPUT]: 依赖 nsgo 的 Scroll/View 与 nsgo/base 的 Scrollbar，依赖 ./utils 与 ./motion
// [OUTPUT]: 导出 ScrollArea 与 ScrollBar 组件
// [POS]: components/ui 的滚动区。原生滚动面加 6px 细滚动条（四周 4px 边距、前景 20% 滑块），内容最小宽为 0 防溢出，滚动条滑块走 MOTION.quick 过渡。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { Scroll, View, type JSX } from "nsh";
import { Scrollbar } from "nsh/base";
import { cn } from "./utils";
import { MOTION } from "./motion";

export function ScrollArea(props: {
  horizontal?: boolean;
  class?: string;
  contentClass?: string;
  children?: JSX.Element;
}) {
  return (
    <View class={cn("size-full min-h-0 flex-1", props.class)}>
      <Scroll
        horizontal={props.horizontal}
        scrollbar
        class="flex-1"
        contentClass={cn("min-w-0", props.contentClass)}
      >
        {props.children}
      </Scroll>
    </View>
  );
}

export function ScrollBar(props: {
  orientation?: "horizontal" | "vertical";
  class?: string;
}) {
  return (
    <Scrollbar
      axis={props.orientation ?? "vertical"}
      class={cn("m-1", props.orientation === "horizontal" ? "h-1.5" : "w-1.5", props.class)}
      thumbClass={cn("rounded-full bg-foreground/20 transition", MOTION.quick.className)}
    />
  );
}

// [INPUT]: 依赖 nsgo 的 Scroll/View/Text，依赖 ./utils 与 ./motion
// [OUTPUT]: 导出 Table/TableHeader/TableBody/TableFooter/TableRow/TableHead/TableCell/TableCaption 与 TableVariant 类型
// [POS]: components/ui 的表格。横向可滚，外框描边圆角，行底边线，表头高 40px 灰底，行悬停/选中态走 MOTION.quick 过渡。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { Scroll, Text, View, type JSX } from "nsh";
import { cn } from "./utils";
import { MOTION } from "./motion";

export type TableVariant = "default" | "card";

interface BoxProps {
  class?: string;
  children?: JSX.Element;
}

export function Table(props: BoxProps & { variant?: TableVariant }) {
  const card = (props.variant ?? "default") === "card";
  return (
    <View class={cn("relative w-full overflow-hidden rounded-xl border border-border bg-card", card && "shadow-xs")}>
      <Scroll horizontal scrollbar={false} class="w-full">
        <View class={cn("w-full text-sm", props.class)}>{props.children}</View>
      </Scroll>
    </View>
  );
}

export function TableHeader(props: BoxProps) {
  return <View class={cn("border-b border-border bg-muted", props.class)}>{props.children}</View>;
}

export function TableBody(props: BoxProps) {
  return <View class={cn(props.class)}>{props.children}</View>;
}

export function TableFooter(props: BoxProps) {
  return <View class={cn("border-t border-border bg-muted/50 font-medium dark:bg-muted/50", props.class)}>{props.children}</View>;
}

export function TableRow(props: BoxProps & { selected?: boolean }) {
  return (
    <View
      class={cn(
        "relative flex-row items-center border-b border-border transition",
        MOTION.quick.className,
        props.selected ? "bg-muted/70 dark:bg-muted/70" : "hover:bg-muted/40",
        props.class,
      )}
    >
      {props.children}
    </View>
  );
}

export function TableHead(props: BoxProps) {
  return (
    <View class={cn("h-10 min-w-0 flex-1 justify-center px-2.5", props.class)}>
      {typeof props.children === "string" || typeof props.children === "number" ? (
        <Text class="text-left font-medium leading-none text-muted-foreground" style={{ numberOfLines: 1 }}>{String(props.children)}</Text>
      ) : (
        props.children
      )}
    </View>
  );
}

export function TableCell(props: BoxProps) {
  return (
    <View class={cn("min-w-0 flex-1 justify-center px-2.5 py-2.5", props.class)}>
      {typeof props.children === "string" || typeof props.children === "number" ? (
        <Text class="text-sm leading-none text-foreground" style={{ numberOfLines: 1 }}>{String(props.children)}</Text>
      ) : (
        props.children
      )}
    </View>
  );
}

export function TableCaption(props: BoxProps) {
  return (
    <View class={cn("mt-4 items-center", props.class)}>
      {typeof props.children === "string" || typeof props.children === "number" ? (
        <Text class="text-center text-sm text-muted-foreground">{String(props.children)}</Text>
      ) : (
        props.children
      )}
    </View>
  );
}

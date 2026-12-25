// [INPUT]: 依赖 nsgo 的 View/Text/colorScheme，依赖 ./separator、./utils 与 ./motion
// [OUTPUT]: 导出 Group/GroupText/GroupSeparator 及 ButtonGroup 别名
// [POS]: components/ui 的同排控件组。子项直接相邻（内部钮须自带去角边 class），Text 段落作组内固定文本，xs/5 投影加顶部内高光，统一 MOTION.quick 过渡。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { colorScheme, Text, View, type JSX } from "nsh";
import { Separator } from "./separator";
import { cn } from "./utils";
import { MOTION } from "./motion";

export function Group(props: {
  orientation?: "horizontal" | "vertical";
  class?: string;
  children?: JSX.Element;
}) {
  const vertical = (props.orientation ?? "horizontal") === "vertical";
  return (
    <View role="toolbar" class={cn("flex w-auto", vertical && "flex-col", props.class)}>
      {props.children}
    </View>
  );
}

export function GroupText(props: { class?: string; children?: JSX.Element }) {
  return (
    <View
      class={cn(
        "relative inline-flex items-center gap-2 whitespace-nowrap rounded-lg border border-input bg-muted px-[11px] text-sm text-muted-foreground outline-none transition-shadow dark:bg-input/64",
        MOTION.quick.className,
        props.class,
      )}
      style={{
        boxShadow:
          colorScheme() === "dark"
            ? "0 1px 2px 0 rgba(0,0,0,0.05), 0 -1px 0 0 rgba(255,255,255,0.06) inset"
            : "0 1px 2px 0 rgba(0,0,0,0.05), 0 1px 0 0 rgba(0,0,0,0.06) inset",
      }}
    >
      {typeof props.children === "string" || typeof props.children === "number" ? (
        <Text class="text-muted-foreground text-sm">{String(props.children)}</Text>
      ) : (
        props.children
      )}
    </View>
  );
}

export function GroupSeparator(props: { orientation?: "horizontal" | "vertical"; class?: string }) {
  return <Separator orientation={props.orientation ?? "vertical"} class={cn("relative z-10 bg-input", props.class)} />;
}

export const ButtonGroup = Group;
export const ButtonGroupText = GroupText;
export const ButtonGroupSeparator = GroupSeparator;

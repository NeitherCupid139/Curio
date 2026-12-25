// [INPUT]: 依赖 nsgo 的 View/Text/colorScheme，依赖 ./input 与 ./textarea、./utils
// [OUTPUT]: 导出 InputGroup/InputGroupAddon/InputGroupText/InputGroupInput/InputGroupTextarea
// [POS]: components/ui 的输入组合框。边框在外框，xs/5 投影聚焦时消失（留顶部内高光），前/后附加件贴边，内嵌输入无边框；附加件按 JSX 书写顺序排布（NSGo 无 flex order）；边框与底色 150ms 过渡。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { colorScheme, Text, View, type JSX } from "nsh";
import { Input, type InputProps } from "./input";
import { Textarea, type TextareaProps } from "./textarea";
import { cn } from "./utils";
import { MOTION } from "./motion";

export type InputGroupAddonAlign = "inline-start" | "inline-end" | "block-start" | "block-end";

const ADDON_CLASS: Record<InputGroupAddonAlign, string> = {
  "inline-start": "pl-[11px]",
  "inline-end": "pr-[11px]",
  "block-start": "w-full justify-start px-[11px] pt-[11px]",
  "block-end": "w-full justify-start px-[11px] pb-[11px]",
};

export function InputGroup(props: {
  invalid?: boolean;
  disabled?: boolean;
  class?: string;
  children?: JSX.Element;
}) {
  const shadow =
    colorScheme() === "dark"
      ? "0 1px 2px 0 rgba(0,0,0,0.05), 0 -1px 0 0 rgba(255,255,255,0.06) inset"
      : "0 1px 2px 0 rgba(0,0,0,0.05), 0 1px 0 0 rgba(0,0,0,0.04) inset";
  return (
    <View
      role="group"
      class={cn(
        `relative inline-flex w-full min-w-0 items-center rounded-lg border border-input bg-background text-foreground text-sm transition ${MOTION.quick.className} focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/24 dark:bg-input/32`,
        props.invalid && "border-destructive/36 focus-within:border-destructive/64 focus-within:ring-destructive/16",
        props.disabled && "opacity-64",
        props.class,
      )}
      style={{ boxShadow: props.disabled || props.invalid ? "none" : shadow }}
      focusWithinStyle={{ boxShadow: "none" }}
    >
      {props.children}
    </View>
  );
}

export function InputGroupAddon(props: {
  align?: InputGroupAddonAlign;
  class?: string;
  children?: JSX.Element;
}) {
  const align = props.align ?? "inline-start";
  return (
    <View class={cn("flex shrink-0 select-none items-center justify-center gap-2", ADDON_CLASS[align], props.class)}>
      {props.children}
    </View>
  );
}

export function InputGroupText(props: { class?: string; children?: JSX.Element }) {
  const child = props.children;
  return (
    <View class={cn("flex items-center gap-2", props.class)}>
      {typeof child === "string" || typeof child === "number" ? (
        <Text class="text-sm text-muted-foreground">{String(child)}</Text>
      ) : (
        child
      )}
    </View>
  );
}

export function InputGroupInput(props: InputProps) {
  return <Input {...props} unstyled class={cn("min-w-0 flex-1", props.class)} />;
}

export function InputGroupTextarea(props: TextareaProps) {
  const { class: groupClass, ...rest } = props;
  return <Textarea {...rest} unstyled class={cn("min-h-[82px] py-[11px]", groupClass)} />;
}

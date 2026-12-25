// [INPUT]: 依赖 nsgo 的 View/Text 与 context，依赖 ./utils、./motion 与 ./entrance
// [OUTPUT]: 导出 Field/FieldLabel/FieldItem/FieldDescription/FieldError
// [POS]: components/ui 的表单骨架。Field 纵排标签-控件-说明-错误，禁用时标签 150ms 降至 64% 透明；FieldError 出现时水平抖动 ±6px（280ms）并淡入。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { context, Text, View, type JSX } from "nsh";
import { cn } from "./utils";
import { MOTION, MOTION_DISTANCE } from "./motion";
import { enterValues, shakeOn } from "./entrance";

interface BoxProps {
  class?: string;
  children?: JSX.Element;
}

const FieldCtx = context<{ disabledOf: () => boolean }>({ disabledOf: () => false });

export function Field(props: BoxProps & { disabled?: boolean }) {
  return (
    <FieldCtx.Provider value={{ disabledOf: () => Boolean(props.disabled) }}>
      <View class={cn("flex flex-col items-start gap-2", props.class)}>{props.children}</View>
    </FieldCtx.Provider>
  );
}

export function FieldLabel(props: BoxProps) {
  const disabled = FieldCtx().disabledOf();
  return (
    <Text class={cn("font-medium leading-4 text-foreground text-sm transition", MOTION.quick.className, disabled && "opacity-64", props.class)}>
      {typeof props.children === "string" || typeof props.children === "number" ? String(props.children) : props.children}
    </Text>
  );
}

export function FieldItem(props: BoxProps) {
  return <View class={cn("flex", props.class)}>{props.children}</View>;
}

export function FieldDescription(props: BoxProps) {
  return (
    <Text class={cn("text-xs text-muted-foreground", props.class)}>
      {typeof props.children === "string" || typeof props.children === "number" ? String(props.children) : props.children}
    </Text>
  );
}

export function FieldError(props: BoxProps & { children?: JSX.Element }) {
  if (props.children === undefined || props.children === null) return null;
  const enter = enterValues({ distance: MOTION_DISTANCE.micro, duration: MOTION.quick.value });
  const shake = shakeOn(() => Boolean(props.children), { immediate: true });
  return (
    <Text
      style={{
        opacity: enter.opacity,
        transform: [{ translateX: shake }, { translateY: enter.translateY }],
      }}
      class={cn("text-xs text-destructive-foreground", props.class)}
    >
      {typeof props.children === "string" || typeof props.children === "number" ? String(props.children) : props.children}
    </Text>
  );
}


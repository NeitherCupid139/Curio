// [INPUT]: 依赖 nsgo 的 View/Text 与 token({suffixIcon})/colorScheme、context({suffixGroup})，依赖 ./icon 与 ./utils
// [OUTPUT]: 导出 Toggle 与 ToggleGroup、ToggleGroupItem 组件及 ToggleVariant/ToggleSize 类型
// [POS]: components/ui 的双态钮。描边可选（outline 带 xs/5 投影与顶部内高光），悬停 accent、按下填 input/64 并转前景字；Group 拼接成组并管理多/单选集合；按下整钮缩至 95%。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { colorScheme, context, signal, Text, token, View, type JSX } from "nsh";
import { Icon } from "./icon";
import { cn } from "./utils";
import { MOTION } from "./motion";

export type ToggleVariant = "default" | "outline";
export type ToggleSize = "sm" | "default" | "lg";

interface ToggleGroupState {
  isPressed: (v: string) => boolean;
  toggle: (v: string) => void;
  claim?: () => number;
  total?: () => number;
  variantOf?: () => ToggleVariant;
  sizeOf?: () => ToggleSize;
  orientationOf?: () => "horizontal" | "vertical";
}

const ToggleGroupCtx = context<ToggleGroupState>({ isPressed: () => false, toggle: () => {} });

const SIZE_CLASS: Record<ToggleSize, string> = {
  default: "h-8 min-w-8 px-[7px] text-sm",
  lg: "h-9 min-w-9 px-[9px] text-sm",
  sm: "h-7 min-w-7 px-[5px] text-sm",
};

export interface ToggleProps {
  pressed?: boolean;
  defaultPressed?: boolean;
  value?: string;
  variant?: ToggleVariant;
  size?: ToggleSize;
  icon?: string;
  disabled?: boolean;
  class?: string;
  testID?: string;
  accessibilityLabel?: string;
  onPressedChange?: (pressed: boolean) => void;
  onChange?: (pressed: boolean) => void;
  children?: JSX.Element;
}

export function Toggle(props: ToggleProps) {
  const groupCtx = ToggleGroupCtx();
  const groupIndex = props.value !== undefined ? (groupCtx.claim?.() ?? -1) : -1;
  const internal = signal(props.defaultPressed ?? false);
  const isPressed = () => {
    if (props.value !== undefined) return ToggleGroupCtx().isPressed(props.value);
    if (props.pressed !== undefined) return props.pressed;
    return internal();
  };
  const flip = () => {
    if (props.disabled) return;
    const next = !isPressed();
    internal.set(next);
    if (props.value !== undefined) ToggleGroupCtx().toggle(props.value);
    props.onPressedChange?.(next);
    props.onChange?.(next);
  };
  const variantOf = () => props.variant ?? groupCtx.variantOf?.() ?? "default";
  const sizeOf = () => props.size ?? groupCtx.sizeOf?.() ?? "default";
  const orientationOf = () => groupCtx.orientationOf?.() ?? "horizontal";
  return (
    <View
      role="button"
      disabled={props.disabled}
      accessibilityState={{ pressed: isPressed(), disabled: props.disabled }}
      accessibilityLabel={props.accessibilityLabel}
      testID={props.testID}
      onPress={flip}
      class={cn(
        `relative inline-flex shrink-0 cursor-pointer select-none items-center justify-center gap-2 whitespace-nowrap rounded-lg border font-medium text-foreground outline-none transition ${MOTION.quick.className} hover:bg-accent active:scale-95 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background disabled:pointer-events-none disabled:opacity-64`,
        props.class,
      )}
      classList={{
        [SIZE_CLASS[sizeOf()]]: true,
        "border-transparent": variantOf() === "default",
        "border-input bg-background dark:bg-input/32 dark:hover:bg-input/64": variantOf() === "outline",
        "bg-input/64 text-accent-foreground": isPressed(),
        "dark:bg-input": isPressed() && variantOf() === "outline",
        "rounded-r-none border-r-0": groupIndex >= 0 && orientationOf() === "horizontal" && groupIndex < (groupCtx.total?.() ?? 1) - 1,
        "rounded-l-none border-l-0": groupIndex > 0 && orientationOf() === "horizontal",
        "rounded-b-none border-b-0": groupIndex >= 0 && orientationOf() === "vertical" && groupIndex < (groupCtx.total?.() ?? 1) - 1,
        "rounded-t-none border-t-0": groupIndex > 0 && orientationOf() === "vertical",
      }}
      style={{
        boxShadow:
          variantOf() === "outline" && !isPressed() && !props.disabled
            ? colorScheme() === "dark"
              ? "0 1px 2px 0 rgba(0,0,0,0.05), 0 -1px 0 0 rgba(255,255,255,0.06) inset"
              : "0 1px 2px 0 rgba(0,0,0,0.05), 0 1px 0 0 rgba(0,0,0,0.04) inset"
            : "none",
      }}
    >
      {props.icon ? (
        <Icon
          name={props.icon}
          size={16}
          color={token(isPressed() ? "accent-foreground" : "foreground")}
          style={{ opacity: 0.8, marginHorizontal: -2 }}
        />
      ) : null}
      {typeof props.children === "string" || typeof props.children === "number" ? (
        <Text
          class="font-medium text-sm text-foreground"
          classList={{ "text-accent-foreground": isPressed() }}
        >
          {String(props.children)}
        </Text>
      ) : (
        props.children
      )}
    </View>
  );
}

export function ToggleGroup(props: {
  value?: string[];
  defaultValue?: string[];
  multiple?: boolean;
  disabled?: boolean;
  variant?: ToggleVariant;
  size?: ToggleSize;
  orientation?: "horizontal" | "vertical";
  class?: string;
  onChange?: (value: string[]) => void;
  children?: JSX.Element;
}) {
  const current = signal<string[]>(props.defaultValue ?? []);
  const total = signal(0);
  const valueOf = () => props.value ?? current();
  const toggle = (v: string) => {
    if (props.disabled) return;
    const cur = valueOf();
    const next = cur.includes(v)
      ? props.multiple
        ? cur.filter((x) => x !== v)
        : []
      : props.multiple
        ? [...cur, v]
        : [v];
    current.set(next);
    props.onChange?.(next);
  };
  const vertical = () => (props.orientation ?? "horizontal") === "vertical";
  return (
    <ToggleGroupCtx.Provider
      value={{
        isPressed: (v) => valueOf().includes(v),
        toggle,
        claim: () => {
          const idx = total();
          total.set(idx + 1);
          return idx;
        },
        total,
        variantOf: () => props.variant ?? "default",
        sizeOf: () => props.size ?? "default",
        orientationOf: () => props.orientation ?? "horizontal",
      }}
    >
      <View
        role="group"
        class={cn("flex w-auto items-center", vertical() ? "flex-col gap-0.5" : "flex-row", props.class)}
      >
        {props.children}
      </View>
    </ToggleGroupCtx.Provider>
  );
}

export const ToggleGroupItem = Toggle;

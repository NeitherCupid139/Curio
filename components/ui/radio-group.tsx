// [INPUT]: 依赖 nsgo 的 View/Text 与 context/colorScheme，依赖 ./utils
// [OUTPUT]: 导出 RadioGroup 与 Radio 组件
// [POS]: components/ui 的单选。Group 纵向 12px 间距并向 Radio 分发当前值；Radio 16px 圆框、6px 选中点，未选态 xs/5 投影加顶部内高光；选中点 150ms 缩放弹出，按下整圈缩至 90%。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { colorScheme, context, signal, Text, View, type JSX } from "nsh";
import { cn } from "./utils";
import { MOTION } from "./motion";

interface RadioGroupState {
  valueOf: () => string | undefined;
  onChange?: (value: string) => void;
}

const RadioContext = context<RadioGroupState>({ valueOf: () => undefined });

export function RadioGroup(props: {
  value?: string;
  defaultValue?: string;
  disabled?: boolean;
  class?: string;
  onChange?: (value: string) => void;
  children?: JSX.Element;
}) {
  const internal = signal(props.defaultValue);
  const change = (v: string) => {
    internal.set(v);
    props.onChange?.(v);
  };
  return (
    <RadioContext.Provider value={{ valueOf: () => props.value ?? internal(), onChange: change }}>
      <View role="radiogroup" class={cn("flex flex-col gap-3", props.class)}>
        {props.children}
      </View>
    </RadioContext.Provider>
  );
}

export interface RadioProps {
  value: string;
  label?: string;
  checked?: boolean;
  disabled?: boolean;
  invalid?: boolean;
  class?: string;
  testID?: string;
  accessibilityLabel?: string;
  onChange?: (value: string) => void;
  children?: JSX.Element;
}

export function Radio(props: RadioProps) {
  const isSelected = () => {
    const group = RadioContext();
    if (props.checked !== undefined) return props.checked;
    const gv = group.valueOf();
    return gv !== undefined ? gv === props.value : false;
  };
  const select = () => {
    if (props.disabled) return;
    props.onChange?.(props.value);
    RadioContext().onChange?.(props.value);
  };
  const labelOf = () => props.label;
  return (
    <View
      role="radio"
      disabled={props.disabled}
      accessibilityState={{ checked: isSelected(), disabled: props.disabled }}
      accessibilityLabel={props.accessibilityLabel ?? props.label}
      testID={props.testID}
      onPress={select}
      class={cn("inline-flex shrink-0 cursor-pointer flex-row items-center gap-2", props.class)}
    >
      <View
        class={cn(
          `relative inline-flex size-4 shrink-0 items-center justify-center rounded-full border border-input bg-background outline-none transition ${MOTION.quick.className} active:scale-90 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background dark:bg-input/32`,
          props.invalid && "border-destructive/36",
          props.disabled && "cursor-not-allowed opacity-64",
        )}
        classList={{ "border-primary bg-primary shadow-none": isSelected() }}
        style={{
          boxShadow:
            isSelected() || props.disabled || props.invalid
              ? "none"
              : colorScheme() === "dark"
                ? "0 1px 2px 0 rgba(0,0,0,0.05), 0 -1px 0 0 rgba(255,255,255,0.06) inset"
                : "0 1px 2px 0 rgba(0,0,0,0.05), 0 1px 0 0 rgba(0,0,0,0.04) inset",
        }}
      >
        <View
          class="size-[6px] rounded-full bg-primary-foreground"
          style={{
            transform: [{ scale: isSelected() ? 1 : 0.5 }],
            opacity: isSelected() ? 1 : 0,
            transitionProperty: "transform, opacity",
            transitionDuration: MOTION.quick.ms,
            transitionTimingFunction: MOTION.bounce,
          }}
        />
      </View>
      {typeof props.children === "string" ? (
        <Text class="text-sm text-foreground">{props.children}</Text>
      ) : labelOf() ? (
        <Text class="text-sm text-foreground">{labelOf()}</Text>
      ) : (
        props.children
      )}
    </View>
  );
}

export const RadioGroupItem = Radio;

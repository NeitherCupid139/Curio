// [INPUT]: 依赖 nsgo 的 View/token/colorScheme，依赖 ./icon 与 ./utils
// [OUTPUT]: 导出 Checkbox 与 CheckboxGroup 组件
// [POS]: components/ui 的勾选框。16px 方框，选中填主色白勾，不确定态白底前景横杠；未选态 xs/5 投影加顶部内高光，选中/禁用/无效时投影消失；勾选图标 150ms 缩放淡入，按下整框缩至 90%。Group 纵向间距 12px。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { colorScheme, token, View, type JSX } from "nsh";
import { Icon } from "./icon";
import { cn } from "./utils";
import { MOTION } from "./motion";

export type CheckboxChecked = boolean | "indeterminate";

export interface CheckboxProps {
  checked?: CheckboxChecked;
  disabled?: boolean;
  invalid?: boolean;
  class?: string;
  testID?: string;
  accessibilityLabel?: string;
  onChange?: (checked: boolean) => void;
}

export function Checkbox(props: CheckboxProps) {
  const isOn = () => props.checked === true;
  const isIndeterminate = () => props.checked === "indeterminate";
  const isActive = () => isOn() || isIndeterminate();
  return (
    <View
      role="checkbox"
      disabled={props.disabled}
      accessibilityState={{ checked: isIndeterminate() ? "mixed" : isOn(), disabled: props.disabled }}
      accessibilityLabel={props.accessibilityLabel}
      testID={props.testID}
      onPress={() => {
        if (!props.disabled) props.onChange?.(!isOn());
      }}
      class={cn(
        `relative inline-flex size-4 shrink-0 cursor-pointer items-center justify-center rounded-[4px] border border-input bg-background outline-none transition ${MOTION.quick.className} active:scale-90 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background dark:bg-input/32`,
        props.invalid && "border-destructive/36",
        props.disabled && "cursor-not-allowed opacity-64",
        props.class,
      )}
      classList={{
        "border-primary bg-primary shadow-none": isOn(),
      }}
      style={{
        boxShadow:
          isOn() || props.disabled || props.invalid
            ? "none"
            : colorScheme() === "dark"
              ? "0 1px 2px 0 rgba(0,0,0,0.05), 0 -1px 0 0 rgba(255,255,255,0.06) inset"
              : "0 1px 2px 0 rgba(0,0,0,0.05), 0 1px 0 0 rgba(0,0,0,0.04) inset",
      }}
    >
      <View
        style={{
          transform: [{ scale: isActive() ? 1 : 0.5 }],
          opacity: isActive() ? 1 : 0,
          transitionProperty: "transform, opacity",
          transitionDuration: MOTION.quick.ms,
          transitionTimingFunction: MOTION.bounce,
        }}
      >
        <Icon
          name={isIndeterminate() ? "minus-bold" : "check-bold"}
          size={12}
          color={isIndeterminate() ? token("foreground") : token("primary-foreground")}
        />
      </View>
    </View>
  );
}

export function CheckboxGroup(props: { class?: string; children?: JSX.Element }) {
  return <View class={cn("flex flex-col items-start gap-3", props.class)}>{props.children}</View>;
}

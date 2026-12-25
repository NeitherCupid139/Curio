// [INPUT]: 依赖 nsgo/base 的 Input（multiline）与 nsgo 的 token/View，依赖 ./input 的 markInputPointerDown 与 ./utils
// [OUTPUT]: 导出 Textarea 组件
// [POS]: components/ui 的多行输入。最小高度按尺寸档 66/70/74px；极简扁平边框、无阴影、无聚焦边框变色与光晕，聚焦仅展示 foreground 令牌光标，配合点击空白失焦。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { Input as BaseInput } from "nsh/base";
import { token, View } from "nsh";
import { markInputPointerDown } from "./input";
import { cn } from "./utils";

export type TextareaSize = "sm" | "default" | "lg";

export interface TextareaProps {
  value?: string;
  defaultValue?: string;
  placeholder?: string;
  disabled?: boolean;
  invalid?: boolean;
  readOnly?: boolean;
  size?: TextareaSize;
  unstyled?: boolean;
  rows?: number;
  class?: string;
  testID?: string;
  accessibilityLabel?: string;
  onChange?: (text: string) => void;
  onSubmit?: (text: string) => void;
}

const SIZE_CLASS: Record<TextareaSize, string> = {
  sm: "min-h-[66px] px-[9px] py-[3px]",
  default: "min-h-[70px] px-[11px] py-[5px]",
  lg: "min-h-[74px] px-[11px] py-[7px]",
};

export function Textarea(props: TextareaProps) {
  const size = props.size ?? "default";
  return (
    <View class="w-full" onPressDown={markInputPointerDown}>
      <BaseInput
        multiline
        value={props.value}
        defaultValue={props.defaultValue}
        placeholder={props.placeholder}
        disabled={props.disabled}
        readonly={props.readOnly}
        accessibilityLabel={props.accessibilityLabel}
        testID={props.testID}
        onChange={(e) => props.onChange?.(e.value)}
        onSubmit={(e) => props.onSubmit?.(e.text)}
        onFocus={markInputPointerDown}
        class={cn(
          props.unstyled
            ? "w-full rounded-lg bg-transparent text-foreground text-sm outline-none placeholder:text-muted-foreground/72"
            : "w-full rounded-lg border bg-background text-foreground text-sm outline-none placeholder:text-muted-foreground/72 dark:bg-input/32",
          !props.unstyled && (props.invalid ? "border-destructive/40" : "border-input"),
          props.disabled && "opacity-64",
          SIZE_CLASS[size],
          props.class,
        )}
        style={{ boxShadow: "none", caretColor: token("foreground") }}
      />
    </View>
  );
}

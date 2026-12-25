// [INPUT]: 依赖 nsgo/base 的 Input 与 nsgo 的 Keyboard/token/View，依赖 ./utils
// [OUTPUT]: 导出 Input、UNSTYLED_FIELD_CLASS 以及 markInputPointerDown/dismissInputFocus 失焦协调工具
// [POS]: components/ui 的单行输入。极简扁平边框、无阴影、无聚焦高亮边框与光晕，聚焦仅展示 foreground 令牌光标；配合外层延迟失焦协调，避免点击输入框时焦点往返抖动。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { Input as BaseInput } from "nsh/base";
import { Keyboard, token, View, type InputRef } from "nsh";
import { cn } from "./utils";

let _lastInputInteractAt = 0;
let _dismissTimer: ReturnType<typeof setTimeout> | null = null;

/** 标记当前交互落在输入控件内部（按下或聚焦），取消待执行的失焦调用，避免焦点抖动。 */
export function markInputPointerDown() {
  _lastInputInteractAt = Date.now();
  if (_dismissTimer) {
    clearTimeout(_dismissTimer);
    _dismissTimer = null;
  }
}

/** 点击空白区域或其他非输入控件时取消当前输入框聚焦（延迟一帧避开原生 NSTextField 同步抢焦冲突）。 */
export function dismissInputFocus() {
  if (Date.now() - _lastInputInteractAt < 120) return;
  if (_dismissTimer) clearTimeout(_dismissTimer);
  _dismissTimer = setTimeout(() => {
    _dismissTimer = null;
    if (Date.now() - _lastInputInteractAt >= 120) {
      Keyboard.dismiss();
    }
  }, 24);
}

export type InputSize = "sm" | "default" | "lg";

/** 无框字段面：边框/底色/内边距由容器承担（Command 搜索行、Select 搜索行共用），与 Input 的文字、占位与光标色同轨。 */
export const UNSTYLED_FIELD_CLASS =
  "bg-transparent text-sm text-foreground caret-foreground placeholder:text-muted-foreground/72";

export interface InputProps {
  value?: string;
  defaultValue?: string;
  placeholder?: string;
  disabled?: boolean;
  invalid?: boolean;
  readOnly?: boolean;
  autoFocus?: boolean;
  masked?: boolean;
  size?: InputSize;
  unstyled?: boolean;
  class?: string;
  testID?: string;
  accessibilityLabel?: string;
  inputRef?: InputRef | ((ref: InputRef) => void);
  onChange?: (text: string) => void;
  onSubmit?: (text: string) => void;
  onFocus?: () => void;
  onBlur?: () => void;
}

const OUTER_SIZE: Record<InputSize, string> = {
  default: "h-[30px]",
  sm: "h-[26px]",
  lg: "h-[34px]",
};

const X_SIZE: Record<InputSize, string> = {
  default: "px-[11px]",
  sm: "px-[9px]",
  lg: "px-[11px]",
};

export function Input(props: InputProps) {
  const size = props.size ?? "default";

  return (
    <View class="w-full" onPressDown={markInputPointerDown}>
      <BaseInput
        ref={props.inputRef}
        value={props.value}
        defaultValue={props.defaultValue}
        placeholder={props.placeholder}
        disabled={props.disabled}
        readonly={props.readOnly}
        autoFocus={props.autoFocus}
        masked={props.masked}
        accessibilityLabel={props.accessibilityLabel}
        testID={props.testID}
        onChange={(e) => props.onChange?.(e.value)}
        onSubmit={(e) => props.onSubmit?.(e.text)}
        onFocus={() => {
          markInputPointerDown();
          props.onFocus?.();
        }}
        onBlur={() => props.onBlur?.()}
        class={cn(
          props.unstyled
            ? "w-full rounded-lg bg-transparent text-foreground outline-none placeholder:text-muted-foreground/72"
            : "w-full rounded-lg border bg-background text-foreground text-sm outline-none placeholder:text-muted-foreground/72 dark:bg-input/32",
          !props.unstyled && (props.invalid ? "border-destructive/40" : "border-input"),
          props.disabled && "opacity-64",
          props.unstyled ? cn(OUTER_SIZE[size], "px-2 text-sm") : cn(OUTER_SIZE[size], X_SIZE[size]),
          props.class,
        )}
        style={{
          boxShadow: "none",
          caretColor: token("foreground"),
        }}
      />
    </View>
  );
}

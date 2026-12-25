// [INPUT]: 依赖 nsgo/base 的 DatePicker，依赖 ./icon、./overlay 与 ./utils
// [OUTPUT]: 导出 DatePicker 组件
// [POS]: components/ui 的日期选择。输入框形态触发（日历图标在左，文字中等字重），弹出日历在触发框下方 8px 打开、水平居中于触发框不遮挡（252px 定宽），白面（xl 圆角、p-2、lg/5 投影，进场 250ms、出场 150ms 淡入淡出缩放）。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { Text, token, View } from "nsh";
import { DatePicker as BaseDatePicker, type DatePickerValue } from "nsh/base";
import { Icon } from "./icon";
import { OVERLAY_DATE_PICKER } from "./overlay";
import { cn } from "./utils";
import { MOTION } from "./motion";

export interface DatePickerProps {
  value?: DatePickerValue;
  defaultValue?: DatePickerValue;
  range?: boolean;
  placeholder?: string;
  dateFormat?: string;
  disabled?: boolean;
  invalid?: boolean;
  cleanable?: boolean;
  class?: string;
  testID?: string;
  accessibilityLabel?: string;
  onChange?: (value: DatePickerValue) => void;
}

function valueText(value: DatePickerValue | undefined): string {
  if (!value) return "";
  if (Array.isArray(value)) {
    const [a, b] = value;
    if (a && b) return `${a} – ${b}`;
    return a ?? b ?? "";
  }
  return value;
}

export function DatePicker(props: DatePickerProps) {
  const labelOf = () => valueText(props.value) || props.placeholder || "选择日期";
  const hasValue = () => Boolean(valueText(props.value));
  return (
    <BaseDatePicker
      value={props.value}
      defaultValue={props.defaultValue}
      range={props.range}
      dateFormat={props.dateFormat}
      disabled={props.disabled}
      cleanable={props.cleanable}
      accessibilityLabel={props.accessibilityLabel}
      testID={props.testID}
      onChange={(e) => props.onChange?.(e.value)}
      {...OVERLAY_DATE_PICKER}
      class={cn(
        `relative inline-flex min-h-8 w-full min-w-44 items-center gap-2 rounded-lg border border-input bg-background px-[11px] text-left text-sm text-foreground shadow-[0_1px_2px_0_rgba(0,0,0,0.05),0_1px_0_0_rgba(0,0,0,0.04)_inset] outline-none transition ${MOTION.quick.className} dark:bg-input/32 dark:shadow-[0_1px_2px_0_rgba(0,0,0,0.05),0_-1px_0_0_rgba(255,255,255,0.06)_inset]`,
        props.invalid && "border-destructive/36",
        props.disabled && "pointer-events-none opacity-64",
        props.class,
      )}
      popupStartingClass="opacity-0 scale-97"
      popupEndingClass="opacity-0 scale-99"
      popupClass={cn("overflow-hidden rounded-xl border border-border bg-popover text-popover-foreground p-2 shadow-[0_10px_15px_-3px_rgba(0,0,0,0.08),0_4px_6px_-4px_rgba(0,0,0,0.06)] outline-none transition dark:shadow-[0_10px_15px_-3px_rgba(0,0,0,0.35),0_4px_6px_-4px_rgba(0,0,0,0.25)]", MOTION.fast.className)}
      calendarClass="w-[252px]"
      itemClass="size-9 items-center justify-center rounded-lg text-sm text-foreground"
      trigger={
        <View class="min-w-0 flex-1 flex-row items-center gap-2">
          <Icon name="calendar" size={16} color={token("foreground")} style={{ opacity: 0.8, marginHorizontal: -2 }} />
          <Text
            class="flex-1 text-sm font-medium"
            classList={{
              "text-foreground": hasValue(),
              "text-muted-foreground/72": !hasValue(),
            }}
            style={{ numberOfLines: 1 }}
          >
            {labelOf()}
          </Text>
        </View>
      }
    />
  );
}

// [INPUT]: 依赖 nsgo/base 的 Calendar，依赖 ./utils
// [OUTPUT]: 导出 Calendar 组件与 CalendarValue 类型
// [POS]: components/ui 的日历。按月份数定宽（每图 7×36px，日格 36px 不被收缩包裹压窄），选中日主色底白字，范围态中段 accent 底；格子悬停 accent 底并放大 105%、按下缩至 90%（150ms）。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { View } from "nsh";
import { Calendar as BaseCalendar, type DatePickerValue } from "nsh/base";
import { cn } from "./utils";
import { MOTION } from "./motion";

export type CalendarValue = DatePickerValue;

export interface CalendarProps {
  value?: DatePickerValue;
  defaultValue?: DatePickerValue;
  range?: boolean;
  numberOfMonths?: number;
  disabled?: boolean;
  class?: string;
  testID?: string;
  onChange?: (value: DatePickerValue) => void;
}

export function Calendar(props: CalendarProps) {
  const months = Math.max(props.numberOfMonths ?? 1, 1);
  return (
    <View class={cn("shrink-0", props.class)} style={{ width: months * 252 + (months - 1) * 16 }}>
      <BaseCalendar
        value={props.value}
        defaultValue={props.defaultValue}
        range={props.range}
        numberOfMonths={months}
        testID={props.testID}
        onChange={(e) => props.onChange?.(e.value)}
        class="w-full"
        itemClass={`size-9 items-center justify-center rounded-lg text-sm text-foreground transition ${MOTION.quick.className} hover:scale-105 hover:bg-accent active:scale-90`}
        headerClass="items-center justify-center px-1 py-1"
        bodyClass="gap-4"
      />
    </View>
  );
}

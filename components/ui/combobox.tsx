// [INPUT]: 依赖 nsgo/base 的 Combobox，依赖 ./icon、./overlay 与 ./utils
// [OUTPUT]: 导出 Combobox 组件
// [POS]: components/ui 的可搜索下拉。输入框形态触发（xs/5 投影加顶部内高光），弹出列表在输入框下方 8px 打开不遮挡、与触发框同宽齐左缘、选中行带勾，支持多选；空结果仅 8px 内边距；进场 250ms、出场 150ms 淡入淡出缩放。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { Text, token, View } from "nsh";
import { Combobox as BaseCombobox, type SelectItem } from "nsh/base";
import { Icon } from "./icon";
import { OVERLAY_DROPDOWN } from "./overlay";
import { cn } from "./utils";
import { MOTION } from "./motion";

export interface ComboboxProps {
  items: SelectItem[];
  value?: string[];
  defaultValue?: string[];
  query?: string;
  placeholder?: string;
  multiple?: boolean;
  disabled?: boolean;
  invalid?: boolean;
  class?: string;
  testID?: string;
  accessibilityLabel?: string;
  onChange?: (value: string[]) => void;
  onQueryChange?: (query: string) => void;
  emptyText?: string;
}

export function Combobox(props: ComboboxProps) {
  return (
    <BaseCombobox
      items={props.items}
      value={props.value}
      defaultValue={props.defaultValue}
      query={props.query}
      placeholder={props.placeholder}
      multiple={props.multiple ?? false}
      disabled={props.disabled}
      accessibilityLabel={props.accessibilityLabel}
      testID={props.testID}
      onChange={(e) => props.onChange?.(e.value)}
      onQueryChange={(e) => props.onQueryChange?.(e.query)}
      {...OVERLAY_DROPDOWN}
      class={cn("relative w-full", props.class)}
      inputClass={cn(
        `min-h-8 min-w-0 flex-1 rounded-lg border border-input bg-background pl-2 pr-7 text-sm text-foreground caret-foreground shadow-[0_1px_2px_0_rgba(0,0,0,0.05),0_1px_0_0_rgba(0,0,0,0.04)_inset] outline-none transition ${MOTION.quick.className} placeholder:text-muted-foreground/72 focus:border-ring focus:ring-[3px] focus:ring-ring/24 dark:bg-input/32 dark:shadow-[0_1px_2px_0_rgba(0,0,0,0.05),0_-1px_0_0_rgba(255,255,255,0.06)_inset]`,
        props.invalid && "border-destructive/36 focus:border-destructive/64 focus:ring-destructive/16",
        props.disabled && "opacity-64",
      )}
      popupStartingClass="opacity-0 scale-97"
      popupEndingClass="opacity-0 scale-99"
      popupClass={cn("min-w-36 overflow-hidden rounded-lg border border-border bg-popover text-popover-foreground shadow-[0_10px_15px_-3px_rgba(0,0,0,0.08),0_4px_6px_-4px_rgba(0,0,0,0.06)] outline-none transition dark:shadow-[0_10px_15px_-3px_rgba(0,0,0,0.35),0_4px_6px_-4px_rgba(0,0,0,0.25)]", MOTION.fast.className)}
      listClass="p-1"
      itemClass="min-h-7 cursor-default items-center gap-2 rounded-sm py-1 pl-2 pr-4 text-sm text-foreground"
      triggerButton={
        <Icon name="chevrons-up-down" size={16} color={token("foreground")} style={{ opacity: 0.8 }} />
      }
      empty={
        <View class="p-2 text-center">
          <Text class="text-sm text-muted-foreground">{props.emptyText ?? "无匹配项"}</Text>
        </View>
      }
    />
  );
}

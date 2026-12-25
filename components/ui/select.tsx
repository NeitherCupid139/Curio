// [INPUT]: 依赖 nsh/base 的 Select 与 nsh 的 Image/Text/token/View，依赖 ./icon、./input、./overlay、./motion 与 ./utils
// [OUTPUT]: 导出 Select 组件与 SelectOption 类型（支持左对齐文本、响应式品牌图标/系统图标渲染与选项上下间距）
// [POS]: components/ui 的下拉单选。触发器为输入框形态，显式 cover=false 确保 macOS 下拉在触发框下方 8px 对齐展开不遮挡且不滞留关闭态。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { Image, Text, token, View } from "nsh";
import { Select as BaseSelect, type SelectItem } from "nsh/base";
import { Icon } from "./icon";
import { markInputPointerDown, UNSTYLED_FIELD_CLASS } from "./input";
import { OVERLAY_DROPDOWN } from "./overlay";
import { cn } from "./utils";
import { MOTION } from "./motion";

export type { SelectItem };
export interface SelectOption extends SelectItem {
  iconUri?: string;
  iconName?: string;
}
export type SelectSize = "sm" | "default" | "lg";

export interface SelectProps {
  items: SelectOption[];
  value?: string | null;
  defaultValue?: string;
  placeholder?: string;
  size?: SelectSize;
  disabled?: boolean;
  invalid?: boolean;
  searchable?: boolean;
  searchPlaceholder?: string;
  class?: string;
  testID?: string;
  accessibilityLabel?: string;
  onChange?: (value: string | null) => void;
}

const TRIGGER_MINH: Record<SelectSize, string> = {
  default: "min-h-8",
  lg: "min-h-9",
  sm: "min-h-7",
};

const TRIGGER_PAD: Record<SelectSize, string> = {
  default: "px-[11px]",
  lg: "px-[11px]",
  sm: "px-[9px]",
};

function OptionLeadingIcon(props: { item?: SelectOption }) {
  return (
    <>
      {props.item?.iconUri ? (
        <Image
          src={props.item?.iconUri ?? ""}
          accessibilityLabel={props.item?.title ?? props.item?.value ?? ""}
          style={{ width: 16, height: 16, borderRadius: 4, flexShrink: 0, objectFit: "contain" }}
        />
      ) : props.item?.iconName ? (
        <Icon name={props.item?.iconName ?? ""} size={15} color={token("muted-foreground")} />
      ) : null}
    </>
  );
}

export function Select(props: SelectProps) {
  const size = props.size ?? "default";
  const currentItem = () => props.items.find((i) => i.value === props.value);
  return (
    <View class="w-full" onPressDown={markInputPointerDown}>
      <BaseSelect
        items={props.items}
        value={props.value ?? null}
        defaultValue={props.defaultValue}
        disabled={props.disabled}
        searchable={props.searchable}
        searchPlaceholder={props.searchPlaceholder}
        accessibilityLabel={props.accessibilityLabel}
        testID={props.testID}
        onChange={(e) => props.onChange?.(e.value)}
        {...OVERLAY_DROPDOWN}
        cover={false}
        class={cn(
          `relative inline-flex w-full min-w-36 items-center justify-between gap-2 rounded-lg border border-input bg-background text-left text-foreground shadow-[0_1px_2px_0_rgba(0,0,0,0.05),0_1px_0_0_rgba(0,0,0,0.04)_inset] outline-none transition ${MOTION.quick.className} dark:bg-input/32 dark:shadow-[0_1px_2px_0_rgba(0,0,0,0.05),0_-1px_0_0_rgba(255,255,255,0.06)_inset]`,
          TRIGGER_MINH[size],
          props.invalid && "border-destructive/36",
          props.disabled && "pointer-events-none opacity-64",
          props.class,
        )}
        popupClass="overflow-hidden rounded-lg border border-border bg-popover text-popover-foreground shadow-[0_10px_15px_-3px_rgba(0,0,0,0.08),0_4px_6px_-4px_rgba(0,0,0,0.06)] outline-none dark:shadow-[0_10px_15px_-3px_rgba(0,0,0,0.35),0_4px_6px_-4px_rgba(0,0,0,0.25)]"
        listClass="p-1.5"
        listStyle={{ paddingVertical: 6, paddingHorizontal: 6 }}
        itemClass="min-h-8 w-full cursor-default items-center justify-start rounded-md px-2.5 py-1.5 text-left text-sm text-foreground focus:bg-accent selected:bg-accent hover:bg-accent"
        itemStyle={{ marginVertical: 3 }}
        searchClass={cn("border-b border-border px-2.5 py-1.5 outline-none", UNSTYLED_FIELD_CLASS)}
        trigger={
          <View class={cn("min-w-0 flex-1 flex-row items-center justify-between gap-2", TRIGGER_PAD[size])}>
            <View class="min-w-0 flex-1 flex-row items-center justify-start gap-2">
              <OptionLeadingIcon item={currentItem()} />
              <Text
                class="min-w-0 flex-1 text-left text-sm"
                classList={{
                  "text-foreground": Boolean(props.value),
                  "text-muted-foreground/72": !props.value,
                }}
                style={{ numberOfLines: 1, textAlign: "left" }}
              >
                {currentItem()?.title ?? props.placeholder ?? "请选择"}
              </Text>
            </View>
            <Icon name="chevrons-up-down" size={16} color={token("foreground")} style={{ opacity: 0.8, marginRight: -4 }} />
          </View>
        }
        renderItem={(entry) => {
          const opt = () => props.items.find((i) => i.value === entry.value);
          return (
            <View class={cn("w-full cursor-default flex-row items-center justify-start gap-2", entry.disabled && "pointer-events-none opacity-64")}>
              <OptionLeadingIcon item={opt()} />
              <Text class="min-w-0 flex-1 text-left text-sm text-foreground" style={{ numberOfLines: 1, textAlign: "left" }}>
                {entry.title ?? entry.value}
              </Text>
            </View>
          );
        }}
      />
    </View>
  );
}

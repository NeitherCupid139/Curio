// [INPUT]: 依赖 ./combobox 的 Combobox 与 ./utils
// [OUTPUT]: 导出 Autocomplete 组件
// [POS]: components/ui 的自动补全。自由输入加建议列表，是 Combobox 的单选自由形态。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { Combobox } from "./combobox";
import type { SelectItem } from "nsh/base";

export interface AutocompleteProps {
  items: SelectItem[];
  value?: string;
  defaultValue?: string;
  placeholder?: string;
  disabled?: boolean;
  invalid?: boolean;
  class?: string;
  testID?: string;
  accessibilityLabel?: string;
  onValueChange?: (value: string) => void;
  onQueryChange?: (query: string) => void;
}

export function Autocomplete(props: AutocompleteProps) {
  const selected = props.value ? [props.value] : undefined;
  return (
    <Combobox
      items={props.items}
      value={selected}
      placeholder={props.placeholder}
      disabled={props.disabled}
      invalid={props.invalid}
      class={props.class}
      testID={props.testID}
      accessibilityLabel={props.accessibilityLabel}
      onChange={(values) => props.onValueChange?.(values[0] ?? "")}
      onQueryChange={(q) => {
        props.onQueryChange?.(q);
      }}
    />
  );
}

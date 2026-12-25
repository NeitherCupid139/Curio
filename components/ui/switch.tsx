// [INPUT]: 依赖 nsgo 的 View，依赖 ./utils
// [OUTPUT]: 导出 Switch 组件
// [POS]: components/ui 的开关。36x18 轨道，20x16 椭圆拇指（sm/5 投影），选中 info 蓝、未选输入色，白拇指以 transform 250ms 位移。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { View } from "nsh";
import { cn } from "./utils";
import { MOTION } from "./motion";

export interface SwitchProps {
  checked?: boolean;
  disabled?: boolean;
  class?: string;
  testID?: string;
  accessibilityLabel?: string;
  onChange?: (checked: boolean) => void;
}

export function Switch(props: SwitchProps) {
  const isOn = () => props.checked ?? false;
  return (
    <View
      role="switch"
      disabled={props.disabled}
      accessibilityState={{ checked: isOn(), disabled: props.disabled }}
      accessibilityLabel={props.accessibilityLabel}
      testID={props.testID}
      onPress={() => {
        if (!props.disabled) props.onChange?.(!isOn());
      }}
      class={cn(
        `inline-flex h-[18px] w-[36px] shrink-0 cursor-pointer items-center rounded-full p-px outline-none transition-colors ${MOTION.fast.className} focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background`,
        props.disabled && "cursor-not-allowed opacity-64",
        props.class,
      )}
      classList={{
        "bg-info": isOn(),
        "bg-input": !isOn(),
      }}
    >
      <View
        class="h-4 w-[20px] shrink-0 rounded-full bg-white"
        style={{
          transform: [{ translateX: isOn() ? 14 : 0 }],
          transitionProperty: "transform",
          transitionDuration: MOTION.fast.ms,
          transitionTimingFunction: MOTION.smoothOut,
          boxShadow: "0 1px 3px 0 rgba(0,0,0,0.05), 0 1px 2px -1px rgba(0,0,0,0.05)",
        }}
      />
    </View>
  );
}

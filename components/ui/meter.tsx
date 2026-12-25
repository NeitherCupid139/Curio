// [INPUT]: 依赖 nsgo 的 View/Text，依赖 ./utils
// [OUTPUT]: 导出 Meter/MeterLabel/MeterValue/MeterTrack/MeterIndicator 组件
// [POS]: components/ui 的计量条。8px 输入色轨道、主色填充（按值比例），500ms 宽度过渡。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { Text, View, type JSX } from "nsh";
import { cn } from "./utils";
import { MOTION } from "./motion";

interface BoxProps {
  class?: string;
  children?: JSX.Element;
}

export function Meter(props: {
  value?: number;
  min?: number;
  max?: number;
  class?: string;
  children?: JSX.Element;
}) {
  const pctOf = () => {
    const min = props.min ?? 0;
    const max = props.max ?? 100;
    const v = props.value ?? 0;
    if (max === min) return 0;
    return Math.min(100, Math.max(0, ((v - min) / (max - min)) * 100));
  };
  return (
    <View role="progressbar" accessibilityValue={{ min: props.min ?? 0, max: props.max ?? 100, now: props.value ?? 0 }} class={cn("flex w-full flex-col gap-2", props.class)}>
      {props.children ?? (
        <MeterTrack>
          <MeterIndicator percent={pctOf()} />
        </MeterTrack>
      )}
    </View>
  );
}

export function MeterLabel(props: BoxProps) {
  return (
    <Text class={cn("font-medium text-foreground text-sm", props.class)}>
      {typeof props.children === "string" || typeof props.children === "number" ? String(props.children) : props.children}
    </Text>
  );
}

export function MeterValue(props: { value?: number; format?: (v: number) => string; class?: string }) {
  return <Text class={cn("text-foreground text-sm tabular-nums", props.class)}>{props.format ? props.format(props.value ?? 0) : String(props.value ?? 0)}</Text>;
}

export function MeterTrack(props: BoxProps) {
  return <View class={cn("block h-2 w-full overflow-hidden bg-input", props.class)}>{props.children}</View>;
}

export function MeterIndicator(props: { percent?: number; class?: string }) {
  return (
    <View
      class={cn("h-full bg-primary", props.class)}
      style={{ width: `${props.percent ?? 0}%`, transitionProperty: "opacity", transitionDuration: MOTION.fill.ms, transitionTimingFunction: MOTION.smoothOut }}
    />
  );
}

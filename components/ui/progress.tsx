// [INPUT]: 依赖 nsgo 的 View/Text，依赖 ./motion 与 ./utils
// [OUTPUT]: 导出 Progress/ProgressLabel/ProgressValue/ProgressTrack/ProgressIndicator 组件
// [POS]: components/ui 的进度条。6px 圆角轨道、主色填充（按值比例），500ms 宽度过渡。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { Text, View, type JSX } from "nsh";
import { cn } from "./utils";
import { MOTION, MOTION_LOOP } from "./motion";

interface BoxProps {
  class?: string;
  children?: JSX.Element;
}

export function Progress(props: {
  value?: number;
  min?: number;
  max?: number;
  indeterminate?: boolean;
  class?: string;
  children?: JSX.Element;
}) {
  const pctOf = () => {
    if (props.indeterminate) return 40;
    const min = props.min ?? 0;
    const max = props.max ?? 100;
    const v = props.value ?? 0;
    if (max === min) return 0;
    return Math.min(100, Math.max(0, ((v - min) / (max - min)) * 100));
  };
  return (
    <View role="progressbar" accessibilityValue={{ min: props.min ?? 0, max: props.max ?? 100, now: props.value ?? 0 }} class={cn("flex w-full flex-col gap-2", props.class)}>
      {props.children ?? (
        <ProgressTrack>
          <ProgressIndicator percent={pctOf()} indeterminate={props.indeterminate} />
        </ProgressTrack>
      )}
    </View>
  );
}

export function ProgressLabel(props: BoxProps) {
  return (
    <Text class={cn("font-medium text-sm", props.class)}>
      {typeof props.children === "string" || typeof props.children === "number" ? String(props.children) : props.children}
    </Text>
  );
}

export function ProgressValue(props: { value?: number; format?: (v: number) => string; class?: string }) {
  return <Text class={cn("text-sm tabular-nums", props.class)}>{props.format ? props.format(props.value ?? 0) : `${props.value ?? 0}%`}</Text>;
}

export function ProgressTrack(props: BoxProps) {
  return <View class={cn("block h-1.5 w-full overflow-hidden rounded-full bg-input", props.class)}>{props.children}</View>;
}

export function ProgressIndicator(props: { percent?: number; indeterminate?: boolean; class?: string }) {
  return (
    <View
      class={cn("h-full rounded-full bg-primary", props.class)}
      style={{
        width: `${props.percent ?? 0}%`,
        transitionProperty: "opacity",
        transitionDuration: MOTION.fill.ms,
        transitionTimingFunction: MOTION.smoothOut,
        ...(props.indeterminate
          ? { animationName: "pulse", animationDuration: `${MOTION_LOOP.indeterminate}ms`, animationIterationCount: "infinite" }
          : {}),
      }}
    />
  );
}

// [INPUT]: 依赖 nsgo 的 View 与 reduceMotion，依赖 ./utils 与 ./motion
// [OUTPUT]: 导出 Skeleton 组件
// [POS]: components/ui 的加载占位。muted 底以平台内置 pulse 键帧 2s 往返呼吸（与 Progress 不定态同范式），phase 换算为动画延迟（0..1）使多块错峰成波浪；尺寸由 class 给定。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { reduceMotion, View } from "nsh";
import { cn } from "./utils";
import { MOTION_LOOP } from "./motion";

const PULSE_MS = MOTION_LOOP.skeleton;

export function Skeleton(props: { class?: string; style?: Record<string, unknown>; phase?: number }) {
  const phase = Math.min(Math.max(props.phase ?? 0, 0), 0.999);
  return (
    <View
      class={cn("rounded-sm bg-muted", props.class)}
      style={{
        ...(props.style ?? {}),
        ...(reduceMotion()
          ? {}
          : {
              animationName: "pulse",
              animationDuration: `${PULSE_MS}ms`,
              animationIterationCount: "infinite",
              animationDelay: `${Math.round(phase * PULSE_MS)}ms`,
            }),
      }}
    />
  );
}

// [INPUT]: 依赖 nsgo 的 reduceMotion/signal/Text/token/View，依赖 ./entrance、./icon、./motion、./utils
// [OUTPUT]: 导出 ToolCallRow 与 ToolCallRowProps
// [POS]: components/ui 的工具调用行。展示状态点（running 态呼吸闪烁）、工具名、目标、耗时与可展开输出详情（展开淡入上移），统一 MOTION.quick 过渡。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { reduceMotion, signal, Text, token, View } from "nsh";
import { enterStyle } from "./entrance";
import { Icon } from "./icon";
import { MOTION, MOTION_DISTANCE, MOTION_LOOP } from "./motion";
import { cn } from "./utils";

export interface ToolCallRowProps {
  name: string;
  target: string;
  duration?: string;
  status?: "done" | "running" | "error";
  output?: string;
  defaultOpen?: boolean;
  class?: string;
}

function ToolOutput(props: { text: string }) {
  const enter = enterStyle({ distance: MOTION_DISTANCE.micro, duration: MOTION.fast.value });
  return (
    <View style={enter} class="ml-2.5 mt-1 rounded-r-lg border-l border-border bg-muted/60 py-1.5 pl-3 pr-2.5">
      <Text class="font-mono text-[11.5px] leading-[18px] text-muted-foreground">{props.text}</Text>
    </View>
  );
}

export function ToolCallRow(props: ToolCallRowProps) {
  const reduce = reduceMotion();
  const open = signal(props.defaultOpen ?? false);
  const hovered = signal(false);
  const status = props.status ?? "done";
  const statusColor = () =>
    status === "error" ? token("destructive") : status === "running" ? token("info") : token("success");

  return (
    <View class={cn("flex max-w-full flex-col", props.class)}>
      <View
        role="button"
        accessibilityLabel={`${props.name} ${props.target}`}
        onPress={() => open.set(!open())}
        onMouseEnter={() => hovered.set(true)}
        onMouseLeave={() => hovered.set(false)}
        class={cn(
          "flex min-h-7 cursor-pointer flex-row items-center gap-2 self-start rounded-lg px-2 py-1 transition",
          MOTION.quick.className,
          hovered() && "bg-accent",
        )}
      >
        <View
          style={{
            width: 6,
            height: 6,
            borderRadius: 3,
            backgroundColor: statusColor(),
            flexShrink: 0,
            ...(status === "running" && !reduce
              ? { animationName: "pulse", animationDuration: `${MOTION_LOOP.dotPulse}ms`, animationIterationCount: "infinite" }
              : {}),
          }}
        />
        <Text class="font-mono text-xs font-medium text-foreground">{props.name}</Text>
        <Text class="font-mono text-xs text-muted-foreground" style={{ numberOfLines: 1 }}>
          {props.target}
        </Text>
        {props.duration ? (
          <Text class="font-mono text-[11px] text-muted-foreground/72">{props.duration}</Text>
        ) : null}
        <Icon
          name={open() ? "chevron-down" : "chevron-right"}
          size={12}
          color={token("muted-foreground")}
          hovered={hovered()}
        />
      </View>

      {open() && props.output ? <ToolOutput text={props.output} /> : null}
    </View>
  );
}

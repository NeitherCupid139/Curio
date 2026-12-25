// [INPUT]: 依赖 nsgo 的 createAnimatedValue/effect/reduceMotion/signal/Text/token/View，依赖 ./icon、./motion、./spinner、./utils
// [OUTPUT]: 导出 ThinkingReasoning 与 ThinkingReasoningProps
// [POS]: components/ui 的思考推理轨迹组件。live 模式下逐条播放思考步骤（150ms 上移淡入切换 + 头部文字闪烁呼吸），头部以 Spinner ring 变体提示思考中；完成后平滑收束为已思考状态并保留左侧细线可展开轨迹；全程遵循 reduceMotion。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { createAnimatedValue, effect, reduceMotion, signal, Text, token, View } from "nsh";
import { Icon } from "./icon";
import { EASE_BEZIER, MOTION, MOTION_DISTANCE, MOTION_LOOP } from "./motion";
import { Spinner } from "./spinner";
import { cn } from "./utils";

export interface ThinkingReasoningProps {
  verb?: string;
  thinkingVerb?: string;
  suffix?: string;
  steps: string[];
  defaultOpen?: boolean;
  live?: boolean;
  stepDurationMs?: number;
  class?: string;
}

export function ThinkingReasoning(props: ThinkingReasoningProps) {
  const reduce = reduceMotion();
  const shouldPlay = () => Boolean(props.live) && !reduce && props.steps.length > 0;
  const open = signal(props.defaultOpen ?? false);
  const hovered = signal(false);
  const phase = signal<"thinking" | "done">(shouldPlay() ? "thinking" : "done");
  const stepIndex = signal(0);

  const swapY = createAnimatedValue(0);
  const swapOpacity = createAnimatedValue(1);
  const verb = props.verb ?? "Thought";
  const thinkingVerb = props.thinkingVerb ?? "Thinking";
  const suffix = props.suffix ?? `for ${Math.max(1, props.steps.length)}s`;
  const stepDuration = props.stepDurationMs ?? 1300;

  const animateSwap = () => {
    if (reduce) return;
    swapY.set(MOTION_DISTANCE.base);
    swapOpacity.set(0);
    swapY.timing(0, { duration: MOTION.quick.value, easing: EASE_BEZIER.smoothOut });
    swapOpacity.timing(1, { duration: MOTION.quick.value, easing: EASE_BEZIER.smoothOut });
  };

  effect(() => {
    if (!shouldPlay()) {
      phase.set("done");
      return;
    }
    phase.set("thinking");
    stepIndex.set(0);
    animateSwap();

    let cancelled = false;
    let idx = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const tick = () => {
      if (cancelled) return;
      idx += 1;
      if (idx < props.steps.length) {
        stepIndex.set(idx);
        animateSwap();
        timer = setTimeout(tick, stepDuration);
      } else {
        phase.set("done");
        animateSwap();
      }
    };

    timer = setTimeout(tick, stepDuration);
    return () => {
      cancelled = true;
      if (timer !== undefined) clearTimeout(timer);
    };
  });

  const isThinking = () => phase() === "thinking";
  const currentStep = () => props.steps[Math.min(stepIndex(), Math.max(0, props.steps.length - 1))] ?? "";

  return (
    <View class={cn("flex max-w-full flex-col", props.class)}>
      <View
        role="button"
        accessibilityLabel={isThinking() ? `${thinkingVerb} ${currentStep()}` : `${verb} ${suffix}`}
        onPress={() => {
          if (!isThinking()) open.set(!open());
        }}
        onMouseEnter={() => hovered.set(true)}
        onMouseLeave={() => hovered.set(false)}
        class={cn("flex min-h-5 cursor-pointer flex-row items-center self-start transition", MOTION.quick.className)}
      >
        {isThinking() ? (
          <View class="mr-1.5 h-3.5 w-3.5 shrink-0 items-center justify-center">
            <Spinner variant="ring" size={13} color={token("info")} />
          </View>
        ) : null}

        <View
          style={{
            opacity: swapOpacity,
            transform: [{ translateY: swapY }],
          }}
        >
          {isThinking() ? (
            <Text
              class="text-[13px] font-medium leading-[18px] text-foreground"
              style={{
                numberOfLines: 1,
                ...(reduce
                  ? {}
                  : {
                      animationName: "pulse",
                      animationDuration: `${MOTION_LOOP.textPulse}ms`,
                      animationIterationCount: "infinite",
                    }),
              }}
            >
              {`${thinkingVerb} · ${currentStep()}`}
            </Text>
          ) : (
            <Text class="text-[13px] font-medium leading-[18px] text-muted-foreground/72" style={{ numberOfLines: 1 }}>
              <Text class="font-medium text-muted-foreground">{verb}</Text>
              {suffix ? ` ${suffix}` : ""}
            </Text>
          )}
        </View>

        {!isThinking() ? (
          <View class="ml-1.5 flex h-3 w-3 shrink-0 items-center justify-center">
            <Icon
              name={open() ? "chevron-down" : "chevron-right"}
              size={12}
              color={token(hovered() ? "foreground" : "muted-foreground")}
              hovered={hovered()}
            />
          </View>
        ) : null}
      </View>

      {!isThinking() && open() ? (
        <View class="mt-1.5 flex flex-col gap-1 border-l border-border pl-3">
          <Each of={props.steps.map((text, idx) => ({ id: `${idx}`, text }))} key={(item) => item.id}>
            {(item) => <Text class="text-[13px] leading-5 text-muted-foreground">{item().text}</Text>}
          </Each>
        </View>
      ) : null}
    </View>
  );
}

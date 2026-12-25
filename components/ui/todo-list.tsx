// [INPUT]: 依赖 nsgo 的 colorScheme/createAnimatedValue/effect/reduceMotion/Scroll/signal/Text/token/View，依赖 ./icon、./motion、./spinner、./utils
// [OUTPUT]: 导出 TodoList 与 TodoStatus/TodoStep/TodoGroup/TodoListProps 类型
// [POS]: components/ui 的任务待办卡。沿用 Card 的 18px 圆角、描边与明暗顶部内高光阴影；支持分组折叠、点击循环切换状态及 live 逐项推进动画（pending → active 环形进度旋转 → done 延迟从左到右划线），统一 MOTION 令牌与 reduceMotion 守卫；画廊组件页与右侧工作区浮层同源共用。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { colorScheme, createAnimatedValue, effect, reduceMotion, Scroll, signal, Text, token, View } from "nsh";
import { Icon } from "./icon";
import { EASE_BEZIER, MOTION } from "./motion";
import { Spinner } from "./spinner";
import { cn } from "./utils";

export type TodoStatus = "pending" | "active" | "done" | "failed" | "skipped";

export interface TodoStep {
  id: string;
  label: string;
  status: TodoStatus;
}

export interface TodoGroup {
  id: string;
  label: string;
  open: boolean;
  steps: TodoStep[];
}

export interface TodoListProps {
  title?: string;
  groups: TodoGroup[];
  live?: boolean;
  stepIntervalMs?: number;
  maxHeight?: number;
  class?: string;
}

function groupStatusOf(steps: TodoStep[]): TodoStatus {
  if (steps.length === 0) return "pending";
  if (steps.some((s) => s.status === "failed")) return "failed";
  if (steps.some((s) => s.status === "active")) return "active";
  if (steps.every((s) => s.status === "done" || s.status === "skipped")) return "done";
  if (steps.some((s) => s.status === "done")) return "active";
  return "pending";
}

function completedCount(steps: TodoStep[]): number {
  return steps.filter((s) => s.status === "done" || s.status === "skipped").length;
}

const CARD_SHADOW_LIGHT = "0 1px 2px 0 rgba(0,0,0,0.05), 0 1px 0 0 rgba(0,0,0,0.04) inset";
const CARD_SHADOW_DARK = "0 1px 2px 0 rgba(0,0,0,0.05), 0 -1px 0 0 rgba(255,255,255,0.06) inset";

function nextStatus(cur: TodoStatus): TodoStatus {
  if (cur === "done") return "pending";
  if (cur === "pending") return "active";
  return "done";
}

function StatusIcon(props: { status: TodoStatus }) {
  if (props.status === "done") {
    return <Icon name="circle-check" size={14} color={token("success")} />;
  }
  if (props.status === "failed") {
    return <Icon name="x-circle" size={14} color={token("destructive")} />;
  }
  if (props.status === "active") {
    return <Spinner variant="ring" size={13} color={token("info")} />;
  }
  return <View class="h-2.5 w-2.5 rounded-full border border-muted-foreground/50" />;
}

const STRIKE_LINE_HEIGHT = 18;

function StrikethroughText(props: {
  label: string;
  done: () => boolean;
  muted: () => boolean;
  reduce: boolean;
}) {
  const lines = signal(1);
  const strike = createAnimatedValue(props.done() ? 1 : 0);
  let wasDone = props.done();

  effect(() => {
    const on = props.done();
    if (props.reduce) {
      strike.set(on ? 1 : 0);
      wasDone = on;
      return;
    }
    if (on === wasDone) return;
    wasDone = on;
    if (on) {
      strike.timing(1, {
        duration: MOTION.panelClose.value,
        delay: MOTION.micro.value,
        easing: EASE_BEZIER.smoothOut,
      });
    } else {
      strike.timing(0, {
        duration: MOTION.quick.value,
        delay: 0,
        easing: EASE_BEZIER.smoothOut,
      });
    }
  });

  const lineItems = () => {
    const n = lines();
    return Array.from({ length: n }, (_, i) => ({ id: `${n}-${i}`, idx: i, n }));
  };

  return (
    <View class="min-w-0 flex-1 flex-row">
      <View
        class="relative max-w-full"
        onLayout={(e) => {
          const next = Math.max(1, Math.round(e.bounds.size.height / STRIKE_LINE_HEIGHT));
          if (next !== lines()) lines.set(next);
        }}
      >
        <Text
          class={cn(
            "text-[13px] leading-[18px] transition",
            MOTION.quick.className,
            props.muted() ? "text-muted-foreground" : "text-foreground",
          )}
        >
          {props.label}
        </Text>
        <Each of={lineItems()} key={(item) => item.id}>
          {(item) => {
            const { idx, n } = item();
            const scaleX =
              n <= 1
                ? strike
                : strike.interpolate({
                    inputRange: [idx / n, (idx + 1) / n],
                    outputRange: [0, 1],
                    extrapolate: "clamp",
                  });
            return (
              <View
                style={{
                  position: "absolute",
                  left: 0,
                  right: 0,
                  top: idx * STRIKE_LINE_HEIGHT + STRIKE_LINE_HEIGHT / 2 - 0.5,
                  height: 1,
                  borderRadius: 0.5,
                  backgroundColor: token("muted-foreground"),
                  opacity: 0.65,
                  pointerEvents: "none",
                  transformOrigin: "left center",
                  transform: [{ scaleX }],
                }}
              />
            );
          }}
        </Each>
      </View>
    </View>
  );
}

export function TodoList(props: TodoListProps) {
  const reduce = reduceMotion();
  const shouldAnimate = Boolean(props.live) && !reduce;
  const intervalMs = props.stepIntervalMs ?? 850;
  const cardOpen = signal(true);
  const headHover = signal(false);
  const hoveredGroup = signal<string | null>(null);

  const groups = signal<TodoGroup[]>(
    shouldAnimate
      ? props.groups.map((g, gi) => ({
          ...g,
          steps: g.steps.map((s, si) => ({
            ...s,
            status: gi === 0 && si === 0 ? "active" : "pending",
          })),
        }))
      : props.groups,
  );

  effect(() => {
    if (!shouldAnimate) return;
    const flat: { gId: string; sId: string }[] = [];
    for (const g of props.groups) {
      for (const s of g.steps) flat.push({ gId: g.id, sId: s.id });
    }
    if (flat.length === 0) return;

    let cancelled = false;
    let cursor = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const advance = () => {
      if (cancelled) return;
      const doneItem = flat[cursor];
      cursor += 1;
      const nextItem = flat[cursor];
      groups.update((list) =>
        list.map((g) => ({
          ...g,
          steps: g.steps.map((s) => {
            if (g.id === doneItem.gId && s.id === doneItem.sId) return { ...s, status: "done" };
            if (nextItem && g.id === nextItem.gId && s.id === nextItem.sId) return { ...s, status: "active" };
            return s;
          }),
        })),
      );
      if (nextItem) timer = setTimeout(advance, intervalMs);
    };

    timer = setTimeout(advance, intervalMs);
    return () => {
      cancelled = true;
      if (timer !== undefined) clearTimeout(timer);
    };
  });

  const doneGroupCount = () => groups().filter((g) => groupStatusOf(g.steps) === "done").length;
  const allDone = () => {
    const list = groups();
    return list.length > 0 && doneGroupCount() === list.length;
  };
  const toggleGroup = (id: string) => {
    groups.update((list) => list.map((g) => (g.id === id ? { ...g, open: !g.open } : g)));
  };
  const cycleStep = (groupId: string, stepId: string) => {
    groups.update((list) =>
      list.map((g) =>
        g.id === groupId
          ? {
              ...g,
              steps: g.steps.map((s) => (s.id === stepId ? { ...s, status: nextStatus(s.status) } : s)),
            }
          : g,
      ),
    );
  };

  const title = props.title ?? "To-dos";

  return (
    <Scroll style={{ maxHeight: props.maxHeight ?? 460 }} contentStyle={{ padding: 2, paddingBottom: 4 }}>
      <View
        accessibilityLabel={title}
        style={{ boxShadow: colorScheme() === "dark" ? CARD_SHADOW_DARK : CARD_SHADOW_LIGHT }}
        class={cn(
          "flex flex-col rounded-2xl border border-border bg-card px-3 pt-1.5",
          cardOpen() ? "pb-3" : "pb-1.5",
          props.class,
        )}
      >
        <View
          role="button"
          accessibilityLabel={`Toggle ${title}`}
          onPress={() => cardOpen.set(!cardOpen())}
          onMouseEnter={() => headHover.set(true)}
          onMouseLeave={() => headHover.set(false)}
          class={cn(
            "flex min-h-[22px] w-full cursor-pointer flex-row items-center gap-2 rounded-md transition",
            MOTION.quick.className,
          )}
        >
          <View class="flex h-4 w-4 shrink-0 items-center justify-center">
            {headHover() ? (
              <Icon
                name={cardOpen() ? "chevron-down" : "chevron-right"}
                size={13}
                color={token("muted-foreground")}
              />
            ) : allDone() ? (
              <Icon name="circle-check" size={15} color={token("success")} />
            ) : (
              <Icon name="list-todo" size={13} color={token("muted-foreground")} />
            )}
          </View>
          <Text class="text-[13px] font-medium leading-5 text-foreground" style={{ numberOfLines: 1 }}>
            {title}
          </Text>
          <View class="flex-1" />
          <Text class="font-mono text-xs text-muted-foreground">
            {`${doneGroupCount()}/${groups().length}`}
          </Text>
        </View>

        {cardOpen() ? (
          <View class="mt-2 flex flex-col gap-1.5">
            <Each of={groups()} key={(g) => g.id}>
              {(g) => {
                const status = () => groupStatusOf(g().steps);
                const isDone = () => status() === "done";
                const isHovered = () => hoveredGroup() === g().id;
                return (
                  <View class="flex flex-col">
                    <View
                      role="button"
                      accessibilityLabel={g().label}
                      onPress={() => toggleGroup(g().id)}
                      onMouseEnter={() => hoveredGroup.set(g().id)}
                      onMouseLeave={() => {
                        if (hoveredGroup() === g().id) hoveredGroup.set(null);
                      }}
                      class={cn(
                        "-mx-1.5 flex cursor-pointer flex-row items-start gap-2 rounded-md px-1.5 py-0.5 transition",
                        MOTION.quick.className,
                        isHovered() && "bg-accent",
                      )}
                    >
                      <View class="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center">
                        <StatusIcon status={status()} />
                      </View>
                      <StrikethroughText label={g().label} done={isDone} muted={isDone} reduce={reduce} />
                      <Text class="shrink-0 font-mono text-xs leading-[18px] text-muted-foreground">
                        {`${completedCount(g().steps)}/${g().steps.length}`}
                      </Text>
                      <View class="flex h-[18px] w-3.5 shrink-0 items-center justify-center">
                        <Icon
                          name={g().open ? "chevron-down" : "chevron-right"}
                          size={12}
                          color={token(isHovered() ? "foreground" : "muted-foreground")}
                        />
                      </View>
                    </View>

                    {g().open ? (
                      <View class="flex flex-col gap-2 pb-1 pl-6 pt-1">
                        <Each of={g().steps} key={(s) => s.id}>
                          {(s) => {
                            const stepDone = () => s().status === "done";
                            return (
                              <View
                                role="button"
                                accessibilityLabel={s().label}
                                onPress={() => cycleStep(g().id, s().id)}
                                class="flex cursor-pointer flex-row items-start gap-2"
                              >
                                <View class="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center">
                                  <StatusIcon status={s().status} />
                                </View>
                                <StrikethroughText
                                  label={s().label}
                                  done={stepDone}
                                  muted={() => s().status !== "active"}
                                  reduce={reduce}
                                />
                              </View>
                            );
                          }}
                        </Each>
                      </View>
                    ) : null}
                  </View>
                );
              }}
            </Each>
          </View>
        ) : null}
      </View>
    </Scroll>
  );
}

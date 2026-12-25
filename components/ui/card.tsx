// [INPUT]: 依赖 nsgo 的 View/Text/colorScheme 与 context/signal/effect，依赖 ./utils 与 ./motion
// [OUTPUT]: 导出 Card/CardHeader/CardTitle/CardDescription/CardAction/CardPanel(CardContent)/CardFooter 与 CardFrame 全家
// [POS]: components/ui 的内容容器。18px 圆角、描边、xs/5 投影与顶部内高光（暗色转顶部白光）；各区内边距按同卡存在性联动收紧，CardFrame 为 muted 衬底承载叠放卡片；Card 悬停上浮 2px（250ms smoothOut），CardFrame 悬停投影加深并同步过渡。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { colorScheme, context, effect, signal, Text, View, type JSX } from "nsh";
import { cn } from "./utils";
import { MOTION } from "./motion";

interface BoxProps {
  class?: string;
  children?: JSX.Element;
}

const CARD_SHADOW_LIGHT = "0 1px 2px 0 rgba(0,0,0,0.05), 0 1px 0 0 rgba(0,0,0,0.04) inset";
const CARD_SHADOW_DARK = "0 1px 2px 0 rgba(0,0,0,0.05), 0 -1px 0 0 rgba(255,255,255,0.06) inset";

interface CardParts {
  headerPlain: boolean;
  panel: boolean;
  footerPlain: boolean;
}

const CardCtx = context<{
  parts: () => CardParts;
  mark: (key: keyof CardParts) => void;
} | null>(null);

export function Card(props: BoxProps) {
  const parts = signal<CardParts>({ headerPlain: false, panel: false, footerPlain: false });
  const hovered = signal(false);
  const mark = (key: keyof CardParts) => {
    if (!parts()[key]) parts.set({ ...parts(), [key]: true });
  };
  return (
    <CardCtx.Provider value={{ parts, mark }}>
      <View
        onMouseEnter={() => hovered.set(true)}
        onMouseLeave={() => hovered.set(false)}
        style={{
          boxShadow: colorScheme() === "dark" ? CARD_SHADOW_DARK : CARD_SHADOW_LIGHT,
          transform: [{ translateY: hovered() ? -2 : 0 }],
          transitionProperty: "transform",
          transitionDuration: MOTION.fast.ms,
          transitionTimingFunction: MOTION.smoothOut,
        }}
        class={cn(
          "relative flex flex-col rounded-2xl border border-border bg-card text-card-foreground",
          props.class,
        )}
      >
        {props.children}
      </View>
    </CardCtx.Provider>
  );
}

export function CardFrame(props: BoxProps) {
  const hovered = signal(false);
  return (
    <View
      onMouseEnter={() => hovered.set(true)}
      onMouseLeave={() => hovered.set(false)}
      style={{
        boxShadow: hovered() ? "0 4px 12px 0 rgba(0,0,0,0.08)" : "0 0 0 0 rgba(0,0,0,0)",
        transitionProperty: "box-shadow",
        transitionDuration: MOTION.fast.ms,
        transitionTimingFunction: MOTION.smoothOut,
      }}
      class={cn(
        "relative flex flex-col gap-px overflow-hidden rounded-2xl border border-border bg-muted/72 p-1 text-card-foreground",
        props.class,
      )}
    >
      {props.children}
    </View>
  );
}

export function CardHeader(props: BoxProps) {
  const ctx = CardCtx();
  effect(() => {
    if (ctx && !props.class?.includes("border-b")) ctx.mark("headerPlain");
  });
  return (
    <View
      class={cn(
        "flex flex-row items-start justify-between gap-4 px-6 pt-6",
        ctx?.parts().panel ? "pb-4" : "pb-6",
        props.class,
      )}
    >
      {props.children}
    </View>
  );
}

export function CardFrameHeader(props: BoxProps) {
  return (
    <View class={cn("flex flex-row items-start justify-between gap-4 px-6 py-4", props.class)}>
      {props.children}
    </View>
  );
}

export function CardTitle(props: BoxProps) {
  return (
    <Text class={cn("font-semibold text-lg leading-none", props.class)}>
      {typeof props.children === "string" || typeof props.children === "number" ? String(props.children) : props.children}
    </Text>
  );
}

export function CardFrameTitle(props: BoxProps) {
  return (
    <Text class={cn("self-center font-semibold text-sm", props.class)}>
      {typeof props.children === "string" || typeof props.children === "number" ? String(props.children) : props.children}
    </Text>
  );
}

export function CardDescription(props: BoxProps) {
  return (
    <Text class={cn("text-sm text-muted-foreground", props.class)}>
      {typeof props.children === "string" || typeof props.children === "number" ? String(props.children) : props.children}
    </Text>
  );
}

export function CardFrameDescription(props: BoxProps) {
  return (
    <Text class={cn("self-center text-sm text-muted-foreground", props.class)}>
      {typeof props.children === "string" || typeof props.children === "number" ? String(props.children) : props.children}
    </Text>
  );
}

export function CardAction(props: BoxProps) {
  return <View class={cn("inline-flex shrink-0 items-start justify-end self-start", props.class)}>{props.children}</View>;
}

export function CardFrameAction(props: BoxProps) {
  return <View class={cn("inline-flex shrink-0 items-center justify-end self-center", props.class)}>{props.children}</View>;
}

export function CardPanel(props: BoxProps) {
  const ctx = CardCtx();
  effect(() => {
    ctx?.mark("panel");
  });
  const parts = ctx?.parts();
  return (
    <View
      class={cn(
        "flex-1 p-6",
        parts?.headerPlain && "pt-0",
        parts?.footerPlain && "pb-0",
        props.class,
      )}
    >
      {props.children}
    </View>
  );
}

export const CardContent = CardPanel;

export function CardFooter(props: BoxProps) {
  const ctx = CardCtx();
  effect(() => {
    if (ctx && !props.class?.includes("border-t")) ctx.mark("footerPlain");
  });
  return (
    <View class={cn("flex flex-row items-center p-6", ctx?.parts().panel && "pt-4", props.class)}>
      {props.children}
    </View>
  );
}

export function CardFrameFooter(props: BoxProps) {
  return <View class={cn("px-6 py-4", props.class)}>{props.children}</View>;
}

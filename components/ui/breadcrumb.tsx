// [INPUT]: 依赖 nsgo 的 View/Text/signal 与 token({suffixColor})，依赖 ./icon、./utils 与 ./motion
// [OUTPUT]: 导出 Breadcrumb/BreadcrumbList/BreadcrumbItem/BreadcrumbLink/BreadcrumbPage/BreadcrumbSeparator/BreadcrumbEllipsis
// [POS]: components/ui 的路径导航。muted-foreground 小字、桌面 gap-2.5，当前页前景色，分隔符为右箭头图标；链接悬停右移 2px 并 150ms smoothOut 过渡变色。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { signal, token, Text, View, type JSX } from "nsh";
import { Icon } from "./icon";
import { cn } from "./utils";
import { MOTION } from "./motion";

interface BoxProps {
  class?: string;
  children?: JSX.Element;
}

export function Breadcrumb(props: BoxProps) {
  return <View accessibilityLabel="breadcrumb" class={cn(props.class)}>{props.children}</View>;
}

export function BreadcrumbList(props: BoxProps) {
  return <View class={cn("flex flex-row flex-wrap items-center gap-2.5 text-sm text-muted-foreground", props.class)}>{props.children}</View>;
}

export function BreadcrumbItem(props: BoxProps) {
  return <View class={cn("inline-flex flex-row items-center gap-1.5", props.class)}>{props.children}</View>;
}

export function BreadcrumbLink(props: BoxProps & { onPress?: () => void }) {
  const hovered = signal(false);
  return (
    <View
      role={props.onPress ? "link" : undefined}
      onPress={props.onPress}
      onMouseEnter={() => hovered.set(true)}
      onMouseLeave={() => hovered.set(false)}
      style={{
        transform: [{ translateX: hovered() && props.onPress ? 2 : 0 }],
        transitionProperty: "transform",
        transitionDuration: MOTION.quick.ms,
        transitionTimingFunction: MOTION.smoothOut,
      }}
      class={cn("cursor-pointer transition-colors hover:text-foreground", MOTION.quick.className, props.class)}
    >
      {typeof props.children === "string" || typeof props.children === "number" ? (
        <Text class={cn("text-sm text-muted-foreground transition-colors hover:text-foreground", MOTION.quick.className)}>{String(props.children)}</Text>
      ) : (
        props.children
      )}
    </View>
  );
}

export function BreadcrumbPage(props: BoxProps) {
  return (
    <View accessibilityState={{ selected: true }} class={cn(props.class)}>
      {typeof props.children === "string" || typeof props.children === "number" ? (
        <Text class="text-sm font-normal text-foreground">{String(props.children)}</Text>
      ) : (
        props.children
      )}
    </View>
  );
}

export function BreadcrumbSeparator(props: BoxProps) {
  return (
    <View class={cn("opacity-80", props.class)}>
      {props.children ?? <Icon name="chevron-right" size={16} color={token("muted-foreground")} />}
    </View>
  );
}

export function BreadcrumbEllipsis(props: BoxProps) {
  return (
    <View class={cn(props.class)} accessibilityLabel="更多">
      {props.children ?? <Icon name="ellipsis" size={16} color={token("muted-foreground")} />}
    </View>
  );
}

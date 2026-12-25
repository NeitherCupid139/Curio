// [INPUT]: 依赖 nsgo/base 的 Avatar，依赖 nsgo 的 View/Text/context/signal 与 ./utils、./motion
// [OUTPUT]: 导出 Avatar/AvatarGroup/AvatarGroupCount 组件
// [POS]: components/ui 的人像。字重 500，回落首字母（bg-border），字号为尺寸的 0.375 倍；组内自第二枚起按尺寸 30% 负边距重叠；组内悬停按距离衰减上浮（-4px×0.45^距离，最大 1.04 倍，320ms，进场 bounce 出场 smoothOut），单枚悬停放大 105%。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { context, signal, Text, View, type JSX } from "nsh";
import { Avatar as BaseAvatar } from "nsh/base";
import { cn } from "./utils";
import { MOTION } from "./motion";

const AvatarGroupCtx = context<{ claim: () => number; hovered: () => number | null; setHovered: (i: number | null) => void } | null>(null);

export interface AvatarProps {
  src?: string;
  name?: string;
  fallback?: string;
  size?: number;
  class?: string;
  fallbackClass?: string;
  children?: JSX.Element;
}

export function Avatar(props: AvatarProps) {
  const size = props.size ?? 32;
  const group = AvatarGroupCtx();
  const groupIndex = group ? group.claim() : 0;
  const initials =
    props.fallback ??
    (props.name ? props.name.trim().slice(0, 1).toUpperCase() : undefined) ??
    (typeof props.children === "string" ? props.children : undefined);
  const fontSize = Math.round(size * 0.375);
  const hovered = group ? group.hovered() : null;
  const factor = group && hovered !== null ? Math.pow(0.45, Math.abs(hovered - groupIndex)) : 0;
  const lift = factor > 0.001 ? -4 * factor : 0;
  const scale = 1 + 0.04 * factor;
  return (
    <BaseAvatar
      src={props.src}
      name={props.name}
      onMouseEnter={group ? () => group.setHovered(groupIndex) : undefined}
      onMouseLeave={group ? () => { if (group.hovered() === groupIndex) group.setHovered(null); } : undefined}
      class={cn(
        "relative inline-flex shrink-0 select-none items-center justify-center overflow-hidden rounded-full align-middle",
        group ? "" : cn("transition-transform hover:scale-105", MOTION.fast.className),
        props.class,
      )}
      style={{
        width: size,
        height: size,
        ...(group && groupIndex > 0 ? { marginLeft: -size * 0.3 } : {}),
        ...(group
          ? {
              zIndex: group && hovered === groupIndex ? 1 : 0,
              transform: [{ translateY: lift }, { scale }],
              transitionProperty: "transform",
              transitionDuration: MOTION.avatar.ms,
              transitionTimingFunction: group && hovered === groupIndex ? MOTION.bounce : MOTION.smoothOut,
            }
          : {}),
      }}
      fallback={
        initials ? (
          <View class="absolute inset-0 items-center justify-center rounded-full bg-border">
            <Text class={cn("font-medium text-foreground leading-none", props.fallbackClass)} style={{ fontSize }}>{initials}</Text>
          </View>
        ) : undefined
      }
    />
  );
}

export function AvatarGroup(props: { class?: string; children?: JSX.Element }) {
  let claimed = 0;
  const hovered = signal<number | null>(null);
  return (
    <AvatarGroupCtx.Provider value={{ claim: () => claimed++, hovered, setHovered: (i) => hovered.set(i) }}>
      <View class={cn("flex w-auto flex-row items-center", props.class)} onMouseLeave={() => hovered.set(null)}>
        {props.children}
      </View>
    </AvatarGroupCtx.Provider>
  );
}

export function AvatarGroupCount(props: { class?: string; children?: JSX.Element; size?: number }) {
  const child = props.children;
  return (
    <Avatar
      size={props.size ?? 32}
      class={props.class}
      fallbackClass="text-muted-foreground"
      fallback={typeof child === "string" || typeof child === "number" ? String(child) : undefined}
    />
  );
}

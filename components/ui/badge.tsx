// [INPUT]: 依赖 nsgo 的 View/Text，依赖 ./utils、./motion 与 ./entrance
// [OUTPUT]: 导出 Badge 组件与 BadgeVariant/BadgeSize 类型
// [POS]: components/ui 的状态小标。桌面尺寸 default h-4.5、lg h-5.5、sm h-4，全圆角 pill，内部图标 12px 八成透明；挂载从 0.6 倍弹入（500ms bounce + 淡入），可点标记按变体在悬停时压暗背景、按下缩至 95%（150ms）。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { Text, View, type JSX } from "nsh";
import { cn } from "./utils";
import { EASE_BEZIER, MOTION, MOTION_SCALE } from "./motion";
import { enterStyle } from "./entrance";

export type BadgeVariant =
  | "default"
  | "destructive"
  | "error"
  | "info"
  | "outline"
  | "secondary"
  | "success"
  | "warning";
export type BadgeSize = "default" | "lg" | "sm";

const SIZE_CLASS: Record<BadgeSize, string> = {
  default: "h-4.5 min-w-4.5 px-[3px] text-xs",
  lg: "h-5.5 min-w-5.5 px-[5px] text-sm",
  sm: "h-4 min-w-4 px-[3px] text-[10px]",
};

const VARIANT_CLASS: Record<BadgeVariant, string> = {
  default: "bg-primary text-primary-foreground",
  destructive: "bg-destructive text-white",
  error: "bg-destructive/8 text-destructive-foreground dark:bg-destructive/16",
  info: "bg-info/8 text-info-foreground dark:bg-info/16",
  outline: "border-input bg-background text-foreground dark:bg-input/32",
  secondary: "bg-secondary text-secondary-foreground",
  success: "bg-success/8 text-success-foreground dark:bg-success/16",
  warning: "bg-warning/8 text-warning-foreground dark:bg-warning/16",
};

const SIZE_TEXT: Record<BadgeSize, string> = {
  default: "text-xs",
  lg: "text-sm",
  sm: "text-[10px]",
};

const VARIANT_HOVER: Record<BadgeVariant, string> = {
  default: "hover:bg-primary/90",
  destructive: "hover:bg-destructive/90",
  error: "",
  info: "",
  outline: "hover:bg-accent/50 dark:hover:bg-input/48",
  secondary: "hover:bg-secondary/90",
  success: "",
  warning: "",
};

const VARIANT_TEXT: Record<BadgeVariant, string> = {
  default: "text-primary-foreground",
  destructive: "text-white",
  error: "text-destructive-foreground",
  info: "text-info-foreground",
  outline: "text-foreground",
  secondary: "text-secondary-foreground",
  success: "text-success-foreground",
  warning: "text-warning-foreground",
};

export interface BadgeProps {
  variant?: BadgeVariant;
  size?: BadgeSize;
  class?: string;
  onPress?: () => void;
  children?: JSX.Element;
}

export function Badge(props: BadgeProps) {
  const variantOf = () => props.variant ?? "default";
  const sizeOf = () => props.size ?? "default";
  const enter = enterStyle({ scaleFrom: MOTION_SCALE.badge, duration: MOTION.fill.value, easing: EASE_BEZIER.bounce });
  return (
    <View
      role={props.onPress ? "button" : undefined}
      onPress={props.onPress}
      style={enter}
      class={cn(
        "relative inline-flex shrink-0 items-center justify-center gap-1 whitespace-nowrap rounded-full border border-transparent font-medium outline-none transition focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background disabled:pointer-events-none disabled:opacity-64",
        MOTION.quick.className,
        SIZE_CLASS[sizeOf()],
        VARIANT_CLASS[variantOf()],
        props.onPress ? VARIANT_HOVER[variantOf()] : "",
        props.onPress ? "active:scale-95" : "",
        props.class,
      )}
    >
      {typeof props.children === "string" || typeof props.children === "number" ? (
        <Text class={cn("font-medium", VARIANT_TEXT[variantOf()], SIZE_TEXT[sizeOf()])}>{String(props.children)}</Text>
      ) : (
        props.children
      )}
    </View>
  );
}

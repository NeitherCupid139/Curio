// [INPUT]: 依赖 nsgo 的 View/Text/token(图标色) 与 context/signal/effect，依赖 ./icon、./utils 与 ./entrance
// [OUTPUT]: 导出 Alert/AlertTitle/AlertDescription/AlertAction 与 AlertVariant 类型
// [POS]: components/ui 的行内提示条。图标单独着色占首列（16px 宽、20px 高），标题/描述纵向堆叠，动作经上下文槽位靠右整列居中；挂载淡入上移 8px（250ms smoothOut），error 变体挂载即水平抖动 ±6px（280ms）。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { context, effect, signal, Text, token, View, type JSX } from "nsh";
import { Icon } from "./icon";
import { cn } from "./utils";
import { enterValues, shakeOn } from "./entrance";

export type AlertVariant = "default" | "error" | "info" | "success" | "warning";

const VARIANT_CLASS: Record<AlertVariant, string> = {
  default: "border-border bg-transparent dark:bg-input/32",
  error: "border-destructive/32 bg-destructive/4",
  info: "border-info/32 bg-info/4",
  success: "border-success/32 bg-success/4",
  warning: "border-warning/32 bg-warning/4",
};

const VARIANT_ICON: Record<AlertVariant, string> = {
  default: "info",
  error: "octagon-alert",
  info: "info",
  success: "circle-check",
  warning: "triangle-alert",
};

const VARIANT_ICON_TOKEN: Record<AlertVariant, string> = {
  default: "muted-foreground",
  error: "destructive",
  info: "info",
  success: "success",
  warning: "warning",
};

const AlertCtx = context<{ setAction: (el: JSX.Element) => void } | null>(null);

export interface AlertProps {
  variant?: AlertVariant;
  icon?: string;
  class?: string;
  children?: JSX.Element;
}

export function Alert(props: AlertProps) {
  const variant = props.variant ?? "default";
  const iconName = props.icon ?? VARIANT_ICON[variant];
  const iconColor = token(VARIANT_ICON_TOKEN[variant] as never);
  const action = signal<JSX.Element | null>(null);
  const enter = enterValues();
  const shake = shakeOn(() => props.variant === "error", { immediate: true });
  return (
    <AlertCtx.Provider value={{ setAction: (el) => action.set(el) }}>
      <View
        role="alert"
        style={{
          opacity: enter.opacity,
          transform: [{ translateX: shake }, { translateY: enter.translateY }, { scale: enter.scale }],
        }}
        class={cn(
          "relative flex w-full flex-row items-start gap-x-2 gap-y-0.5 rounded-xl border px-[14px] py-3 text-card-foreground text-sm",
          VARIANT_CLASS[variant],
          props.class,
        )}
      >
        <View class="shrink-0" style={{ height: 20 }}>
          <Icon name={iconName} size={16} color={iconColor} />
        </View>
        <View class="min-w-0 flex-1 flex-col gap-y-0.5">{props.children}</View>
        {action()}
      </View>
    </AlertCtx.Provider>
  );
}

export function AlertTitle(props: { class?: string; children?: JSX.Element }) {
  return (
    <Text class={cn("font-medium text-sm", props.class)}>
      {typeof props.children === "string" || typeof props.children === "number" ? String(props.children) : props.children}
    </Text>
  );
}

export function AlertDescription(props: { class?: string; children?: JSX.Element }) {
  return (
    <View class={cn("flex flex-col gap-2.5 text-sm text-muted-foreground", props.class)}>
      {typeof props.children === "string" || typeof props.children === "number" ? (
        <Text class="text-sm text-muted-foreground">{String(props.children)}</Text>
      ) : (
        props.children
      )}
    </View>
  );
}

export function AlertAction(props: { class?: string; children?: JSX.Element }) {
  const ctx = AlertCtx();
  const node = <View class={cn("flex shrink-0 flex-row gap-1 self-center", props.class)}>{props.children}</View>;
  if (!ctx) return node;
  effect(() => {
    ctx.setAction(node);
  });
  return null;
}

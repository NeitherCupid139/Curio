// [INPUT]: 依赖 nsgo 的 View/Text/token，依赖 ./icon 与 ./spinner、./utils
// [OUTPUT]: 导出 Button/ButtonFace 组件与 ButtonVariant/ButtonSize 类型
// [POS]: components/ui 的动作入口。全圆角 pill，default/destructive 顶部白色内高光 + 投影，按下转黑色内阴影并整钮缩放，loading 时 Spinner 覆盖保持宽度；文本与图标混合 children 时字符串自动包 Text。ButtonFace 与 Button 同形但无按压与按钮角色，供 Menu/Popover 这类外层接管按压的弹层作触发面。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { colorScheme, Text, token, View, type JSX } from "nsh";
import { Icon } from "./icon";
import { Spinner } from "./spinner";
import { cn } from "./utils";
import { MOTION } from "./motion";

export type ButtonVariant =
  | "default"
  | "destructive"
  | "destructive-outline"
  | "ghost"
  | "link"
  | "outline"
  | "secondary";
export type ButtonSize =
  | "default"
  | "icon"
  | "icon-lg"
  | "icon-sm"
  | "icon-xl"
  | "icon-xs"
  | "lg"
  | "sm"
  | "xl"
  | "xs";

const SIZE_CLASS: Record<ButtonSize, string> = {
  default: "h-8 px-[11px]",
  icon: "size-8",
  "icon-lg": "size-9",
  "icon-sm": "size-7",
  "icon-xl": "size-10",
  "icon-xs": "size-6",
  lg: "h-9 px-[13px]",
  sm: "h-7 gap-1.5 px-[9px]",
  xl: "h-10 px-[15px]",
  xs: "h-6 gap-1 px-[7px]",
};

const SIZE_TEXT: Record<ButtonSize, string> = {
  default: "text-sm",
  icon: "text-sm",
  "icon-lg": "text-sm",
  "icon-sm": "text-sm",
  "icon-xl": "text-sm",
  "icon-xs": "text-sm",
  lg: "text-sm",
  sm: "text-sm",
  xl: "text-base",
  xs: "text-xs",
};

const SIZE_ICON: Record<ButtonSize, number> = {
  default: 16,
  icon: 16,
  "icon-lg": 16,
  "icon-sm": 16,
  "icon-xl": 18,
  "icon-xs": 14,
  lg: 16,
  sm: 16,
  xl: 18,
  xs: 14,
};

const VARIANT_CLASS: Record<ButtonVariant, string> = {
  default:
    "border-primary bg-primary text-primary-foreground hover:bg-primary/90 active:bg-primary/90",
  destructive:
    "border-destructive bg-destructive text-white hover:bg-destructive/90 active:bg-destructive/90",
  "destructive-outline":
    "border-input bg-popover text-destructive-foreground hover:border-destructive/32 hover:bg-destructive/4 active:border-destructive/32 active:bg-destructive/4 dark:bg-input/32 dark:hover:bg-input/64",
  ghost: "border-transparent text-foreground hover:bg-accent active:bg-accent",
  link: "border-transparent text-foreground underline-offset-4 hover:underline active:underline",
  outline:
    "border-input bg-popover text-foreground hover:bg-accent/50 active:bg-accent/50 dark:bg-input/32 dark:hover:bg-input/64",
  secondary:
    "border-transparent bg-secondary text-secondary-foreground hover:bg-secondary/90 active:bg-secondary/80",
};

const VARIANT_TEXT: Record<ButtonVariant, string> = {
  default: "text-primary-foreground",
  destructive: "text-white",
  "destructive-outline": "text-destructive-foreground",
  ghost: "text-foreground",
  link: "text-foreground",
  outline: "text-foreground",
  secondary: "text-secondary-foreground",
};

const VARIANT_ICON_TOKEN: Record<ButtonVariant, string> = {
  default: "primary-foreground",
  destructive: "",
  "destructive-outline": "destructive-foreground",
  ghost: "foreground",
  link: "foreground",
  outline: "foreground",
  secondary: "secondary-foreground",
};

function withAlpha(color: string, alpha: number): string {
  const a = Math.round(alpha * 255).toString(16).padStart(2, "0");
  if (color.startsWith("#")) {
    const hex = color.slice(0, 7);
    return hex.length === 7 ? hex + a : color;
  }
  return color;
}

function baseShadow(variant: ButtonVariant, disabled: boolean): string {
  if (disabled) return "none";
  switch (variant) {
    case "default":
      return `0 1px 0 0 rgba(255,255,255,0.16) inset, 0 1px 2px 0 ${withAlpha(token("primary"), 0.24)}`;
    case "destructive":
      return `0 1px 0 0 rgba(255,255,255,0.16) inset, 0 1px 2px 0 ${withAlpha(token("destructive"), 0.24)}`;
    case "outline":
    case "destructive-outline":
      return colorScheme() === "dark"
        ? "0 -1px 0 0 rgba(255,255,255,0.06) inset, 0 1px 2px 0 rgba(0,0,0,0.05)"
        : "0 1px 0 0 rgba(0,0,0,0.04) inset, 0 1px 2px 0 rgba(0,0,0,0.05)";
    default:
      return "none";
  }
}

function pressedShadow(variant: ButtonVariant): string {
  switch (variant) {
    case "default":
    case "destructive":
      return "0 1px 0 0 rgba(0,0,0,0.08) inset";
    case "outline":
    case "destructive-outline":
      return colorScheme() === "dark" ? "0 -1px 0 0 rgba(255,255,255,0.02) inset" : "none";
    default:
      return "none";
  }
}

export interface ButtonProps {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  disabled?: boolean;
  icon?: string;
  iconSize?: number;
  onPress?: () => void;
  class?: string;
  testID?: string;
  accessibilityLabel?: string;
  children?: JSX.Element;
}

export type ButtonFaceProps = Omit<ButtonProps, "onPress">;

export function Button(props: ButtonProps) {
  return buttonRoot(props, false);
}

export function ButtonFace(props: ButtonFaceProps) {
  return buttonRoot(props, true);
}

function buttonRoot(props: ButtonProps, face: boolean) {
  const variantOf = () => props.variant ?? "default";
  const sizeOf = () => props.size ?? "default";
  const disabledOf = () => Boolean(props.loading || props.disabled);
  const iconColorOf = () =>
    VARIANT_ICON_TOKEN[variantOf()] ? token(VARIANT_ICON_TOKEN[variantOf()] as never) : "#ffffff";
  const iconPxOf = () => props.iconSize ?? SIZE_ICON[sizeOf()];
  const renderLabel = () => {
    const child = props.children;
    const labelText = (c: string | number) => (
      <Text class={cn("font-medium", VARIANT_TEXT[variantOf()], SIZE_TEXT[sizeOf()])}>{String(c)}</Text>
    );
    return Array.isArray(child)
      ? child.map((c: string | number | JSX.Element) => (typeof c === "string" || typeof c === "number" ? labelText(c) : c))
      : typeof child === "string" || typeof child === "number"
        ? labelText(child)
        : child;
  };
  return (
    <View
      role={face ? undefined : "button"}
      disabled={disabledOf()}
      onPress={face ? undefined : () => {
        if (!disabledOf()) props.onPress?.();
      }}
      accessibilityLabel={props.accessibilityLabel}
      testID={props.testID}
      style={{ boxShadow: baseShadow(variantOf(), disabledOf()) }}
      pressedStyle={face ? undefined : { boxShadow: pressedShadow(variantOf()) }}
      class={cn(
        `relative inline-flex shrink-0 cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-full border font-medium outline-none transition ${MOTION.quick.className} active:scale-95 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background disabled:pointer-events-none disabled:opacity-64`,
        SIZE_CLASS[sizeOf()],
        SIZE_TEXT[sizeOf()],
        VARIANT_CLASS[variantOf()],
        props.class,
      )}
      classList={{
        "select-none": Boolean(props.loading),
      }}
    >
      <View class="flex-row items-center justify-center gap-2" classList={{ "opacity-0": Boolean(props.loading) }}>
        {props.icon ? (
          <Icon name={props.icon} size={iconPxOf()} color={iconColorOf()} style={{ opacity: 0.8, marginHorizontal: -2 }} />
        ) : null}
        {renderLabel()}
      </View>
      {props.loading ? (
        <View class="pointer-events-none absolute inset-0 items-center justify-center">
          <Spinner size={iconPxOf()} color={iconColorOf()} />
        </View>
      ) : null}
    </View>
  );
}

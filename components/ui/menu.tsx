// [INPUT]: 依赖 nsgo/base 的 Menu/MenuItem/Submenu，依赖 nsgo 的 View/Text 与 token({suffixIcon})，依赖 ./icon、./overlay 与 ./utils
// [OUTPUT]: 导出 Menu/MenuItem/MenuCheckboxItem/MenuRadioGroup/MenuRadioItem/MenuGroup/MenuGroupLabel/MenuSeparator/MenuShortcut/MenuSub/MenuSubTrigger/MenuSubPopup
// [POS]: components/ui 的下拉菜单。白面小圆角（lg/5 投影加顶部内高光），行高 28px，危险变体红字，勾选/单选行左侧 16px 打勾，悬停/键盘焦点行 accent 底；触发面由调用方传入且须为被动面（如 ButtonFace），原生外层触发 View 接管按压开关，内层 Button 自带按压会截走点击；popupStyle 透传基座弹出层样式（如同宽菜单的 width）；进场 250ms、出场 150ms 淡入淡出缩放。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { context, Text, token, View, type JSX } from "nsh";
import { Menu as BaseMenu, MenuItem as BaseMenuItem, MenuSeparator as BaseMenuSeparator, Submenu } from "nsh/base";
import { Icon } from "./icon";
import { OVERLAY_POPUP } from "./overlay";
import { cn } from "./utils";
import { MOTION } from "./motion";

export interface MenuProps {
  trigger: JSX.Element;
  placement?: "top" | "bottom" | "left" | "right";
  align?: "start" | "center" | "end";
  class?: string;
  popupClass?: string;
  popupStyle?: { width?: number };
  testID?: string;
  accessibilityLabel?: string;
  onOpenChange?: (open: boolean) => void;
  children?: JSX.Element;
}

export function Menu(props: MenuProps) {
  return (
    <BaseMenu
      trigger={props.trigger}
      placement={props.placement ?? OVERLAY_POPUP.placement}
      align={props.align ?? OVERLAY_POPUP.align}
      offset={OVERLAY_POPUP.offset}
      margin={OVERLAY_POPUP.margin}
      accessibilityLabel={props.accessibilityLabel}
      testID={props.testID}
      onOpenChange={(e) => props.onOpenChange?.(e.open)}
      popupStartingClass="opacity-0 scale-97"
      popupEndingClass="opacity-0 scale-99"
      popupStyle={props.popupStyle}
      popupClass={cn(
        "relative min-w-32 rounded-lg border border-border bg-popover text-foreground shadow-[0_10px_15px_-3px_rgba(0,0,0,0.05),0_4px_6px_-4px_rgba(0,0,0,0.05),0_1px_0_0_rgba(0,0,0,0.04)_inset] outline-none transition dark:shadow-[0_10px_15px_-3px_rgba(0,0,0,0.05),0_4px_6px_-4px_rgba(0,0,0,0.05),0_-1px_0_0_rgba(255,255,255,0.06)_inset]", MOTION.fast.className,
        props.popupClass,
      )}
    >
      <View class={cn("flex flex-col p-1", props.class)}>{props.children}</View>
    </BaseMenu>
  );
}

export interface MenuItemProps {
  icon?: string;
  inset?: boolean;
  variant?: "default" | "destructive";
  disabled?: boolean;
  class?: string;
  testID?: string;
  accessibilityLabel?: string;
  onSelect?: () => void;
  children?: JSX.Element;
}

export function MenuItem(props: MenuItemProps) {
  const destructive = () => (props.variant ?? "default") === "destructive";
  return (
    <BaseMenuItem
      disabled={props.disabled}
      testID={props.testID}
      accessibilityLabel={props.accessibilityLabel}
      onSelect={() => props.onSelect?.()}
      class={cn(
        "flex min-h-7 cursor-default select-none flex-row items-center gap-2 rounded-sm px-2 py-1 text-sm outline-none hover:bg-accent focus-visible:bg-accent",
        destructive() ? "text-destructive-foreground" : "text-foreground",
        props.inset && "pl-8",
        props.disabled && "pointer-events-none opacity-64",
        props.class,
      )}
    >
      {props.icon ? (
        <Icon
          name={props.icon}
          size={16}
          color={token(destructive() ? "destructive-foreground" : "foreground")}
          style={{ opacity: 0.8, marginHorizontal: -2 }}
        />
      ) : null}
      {typeof props.children === "string" || typeof props.children === "number" ? (
        <Text class={cn("flex-1 text-sm", destructive() ? "text-destructive-foreground" : "text-foreground")}>{String(props.children)}</Text>
      ) : (
        props.children
      )}
    </BaseMenuItem>
  );
}

export function MenuCheckboxItem(props: MenuItemProps & { checked?: boolean }) {
  return (
    <BaseMenuItem
      disabled={props.disabled}
      checked={Boolean(props.checked)}
      role="menuitemcheckbox"
      testID={props.testID}
      accessibilityLabel={props.accessibilityLabel}
      onSelect={() => props.onSelect?.()}
      class={cn(
        "flex min-h-7 cursor-default select-none flex-row items-center gap-2 rounded-sm py-1 pl-2 pr-2 text-sm text-foreground outline-none hover:bg-accent focus-visible:bg-accent",
        props.disabled && "pointer-events-none opacity-64",
        props.class,
      )}
    >
      <View class="w-3 items-center justify-center">
        {props.checked ? <Icon name="check-bold" size={16} color={token("foreground")} /> : null}
      </View>
      {typeof props.children === "string" || typeof props.children === "number" ? (
        <Text class="flex-1 text-sm text-foreground">{String(props.children)}</Text>
      ) : (
        props.children
      )}
    </BaseMenuItem>
  );
}

interface RadioGroupState {
  valueOf: () => string | undefined;
  onChange?: (value: string) => void;
}

const MenuRadioCtx = context<RadioGroupState>({ valueOf: () => undefined });

export function MenuRadioGroup(props: {
  value?: string;
  defaultValue?: string;
  onChange?: (value: string) => void;
  children?: JSX.Element;
}) {
  return (
    <MenuRadioCtx.Provider value={{ valueOf: () => props.value ?? props.defaultValue, onChange: props.onChange }}>
      <View>{props.children}</View>
    </MenuRadioCtx.Provider>
  );
}

export function MenuRadioItem(props: { value: string; disabled?: boolean; class?: string; onSelect?: () => void; children?: JSX.Element }) {
  const selected = () => MenuRadioCtx().valueOf() === props.value;
  return (
    <BaseMenuItem
      disabled={props.disabled}
      checked={selected()}
      role="menuitemradio"
      onSelect={() => {
        MenuRadioCtx().onChange?.(props.value);
        props.onSelect?.();
      }}
      class={cn(
        "flex min-h-7 cursor-default select-none flex-row items-center gap-2 rounded-sm py-1 pl-2 pr-2 text-sm text-foreground outline-none hover:bg-accent focus-visible:bg-accent",
        props.disabled && "pointer-events-none opacity-64",
        props.class,
      )}
    >
      <View class="w-3 items-center justify-center">
        {selected() ? <Icon name="check-bold" size={16} color={token("foreground")} /> : null}
      </View>
      {typeof props.children === "string" || typeof props.children === "number" ? (
        <Text class="flex-1 text-sm text-foreground">{String(props.children)}</Text>
      ) : (
        props.children
      )}
    </BaseMenuItem>
  );
}

export function MenuGroup(props: { class?: string; children?: JSX.Element }) {
  return <View class={cn(props.class)}>{props.children}</View>;
}

export function MenuGroupLabel(props: { inset?: boolean; class?: string; children?: JSX.Element }) {
  return (
    <View class={cn("py-1.5", props.inset ? "pl-8 pr-2" : "px-2", props.class)}>
      {typeof props.children === "string" || typeof props.children === "number" ? (
        <Text class="text-xs font-medium text-muted-foreground">{String(props.children)}</Text>
      ) : (
        props.children
      )}
    </View>
  );
}

export function MenuSeparator(props: { class?: string }) {
  return <BaseMenuSeparator class={cn("mx-2 my-1 h-px bg-border", props.class)} />;
}

export function MenuShortcut(props: { class?: string; children?: JSX.Element }) {
  return (
    <Text class={cn("ml-auto font-medium font-sans text-xs tracking-widest text-muted-foreground/72", props.class)}>
      {typeof props.children === "string" || typeof props.children === "number" ? String(props.children) : ""}
    </Text>
  );
}

export function MenuSub(props: { trigger: JSX.Element; class?: string; children?: JSX.Element }) {
  return (
    <Submenu
      trigger={props.trigger}
    >
      <View class={cn("flex flex-col p-1", props.class)}>{props.children}</View>
    </Submenu>
  );
}

export function MenuSubTrigger(props: MenuItemProps) {
  return <MenuItem {...props} />;
}

export function MenuSubPopup(props: { class?: string; children?: JSX.Element }) {
  return <View class={cn("flex flex-col p-1", props.class)}>{props.children}</View>;
}

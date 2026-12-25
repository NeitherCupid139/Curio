// [INPUT]: 依赖 nsgo/base 的 Sheet，依赖 nsgo 的 View/Text 与 context/signal/effect/token，依赖 ./button、./icon 与 ./utils
// [OUTPUT]: 导出 Sheet/SheetTrigger/SheetClose/SheetPopup/SheetHeader/SheetFooter/SheetTitle/SheetDescription/SheetPanel 与 SheetSide 类型
// [POS]: components/ui 的侧滑面板。Popup 按 side 贴边成面（lg/5 投影），inset 变体四周留白圆角，根组件汇总各区存在性联动内边距；按贴边方向原生滑入滑出（进场 280ms、出场 200ms，基座 sheet motion 驱动）。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { context, effect, Scroll, signal, Text, token, View, type JSX } from "nsh";
import { Sheet as BaseSheet } from "nsh/base";
import { Button, type ButtonProps } from "./button";
import { Icon } from "./icon";
import { cn } from "./utils";

export type SheetSide = "right" | "left" | "top" | "bottom";

interface SheetParts {
  header: boolean;
  panel: boolean;
  footerPlain: boolean;
}

interface SheetState {
  openOf: () => boolean;
  close: () => void;
  toggle: () => void;
  parts: () => SheetParts;
  mark: (key: keyof SheetParts) => void;
}

const SheetCtx = context<SheetState>({
  openOf: () => false,
  close: () => {},
  toggle: () => {},
  parts: () => ({ header: false, panel: false, footerPlain: false }),
  mark: () => {},
});

export function Sheet(props: {
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  children?: JSX.Element;
}) {
  const internal = signal(props.defaultOpen ?? false);
  const parts = signal<SheetParts>({ header: false, panel: false, footerPlain: false });
  const openOf = () => props.open ?? internal();
  const setOpen = (v: boolean) => {
    internal.set(v);
    props.onOpenChange?.(v);
  };
  const mark = (key: keyof SheetParts) => {
    if (!parts()[key]) parts.set({ ...parts(), [key]: true });
  };
  return (
    <SheetCtx.Provider value={{ openOf, close: () => setOpen(false), toggle: () => setOpen(!openOf()), parts, mark }}>
      <View>{props.children}</View>
    </SheetCtx.Provider>
  );
}

export function SheetTrigger(props: ButtonProps) {
  const ctx = SheetCtx();
  return (
    <Button
      {...props}
      onPress={() => {
        props.onPress?.();
        ctx.toggle();
      }}
    />
  );
}

export function SheetClose(props: ButtonProps) {
  const ctx = SheetCtx();
  return (
    <Button
      {...props}
      onPress={() => {
        props.onPress?.();
        ctx.close();
      }}
    />
  );
}

const SIDE_CLASS: Record<SheetSide, string> = {
  bottom: "border-t border-border",
  top: "border-b border-border",
  left: "max-w-md border-e border-border",
  right: "max-w-md border-s border-border",
};

export function SheetPopup(props: {
  side?: SheetSide;
  inset?: boolean;
  showCloseButton?: boolean;
  class?: string;
  testID?: string;
  children?: JSX.Element;
}) {
  const ctx = SheetCtx();
  const side = props.side ?? "right";
  return (
    <BaseSheet
      open={ctx.openOf()}
      side={side}
      onOpenChange={(e) => {
        if (!e.open) ctx.close();
      }}
      testID={props.testID}
      backdropClass="bg-black/32"
      popupClass={cn(
        "relative flex max-h-full min-h-0 flex-col bg-popover text-popover-foreground shadow-lg/5 outline-none",
        SIDE_CLASS[side],
        props.inset && "m-4 rounded-2xl border border-border",
        props.class,
      )}
      accessibilityLabel="抽屉面板"
    >
      {props.children}
      {props.showCloseButton ?? true ? (
        <View class="absolute right-2 top-2">
          <Button size="icon" variant="ghost" accessibilityLabel="关闭" onPress={() => ctx.close()}>
            <Icon name="x" size={16} color={token("foreground")} />
          </Button>
        </View>
      ) : null}
    </BaseSheet>
  );
}

interface BoxProps {
  class?: string;
  children?: JSX.Element;
}

export function SheetHeader(props: BoxProps) {
  const ctx = SheetCtx();
  effect(() => {
    ctx.mark("header");
  });
  return (
    <View class={cn("flex flex-col gap-2 px-6 pt-6", ctx.parts().panel ? "pb-3" : "pb-6", props.class)}>
      {props.children}
    </View>
  );
}

export function SheetFooter(props: BoxProps & { variant?: "default" | "bare" }) {
  const variant = props.variant ?? "default";
  const ctx = SheetCtx();
  effect(() => {
    if (variant === "bare" && !props.class?.includes("border-t")) ctx.mark("footerPlain");
  });
  return (
    <View
      class={cn(
        "flex flex-row items-center justify-end gap-2 px-6",
        variant === "default"
          ? "border-t border-border bg-muted/72 py-4"
          : cn("pb-6", ctx.parts().panel ? "pt-3" : "pt-4"),
        props.class,
      )}
    >
      {props.children}
    </View>
  );
}

export function SheetTitle(props: BoxProps) {
  return (
    <Text class={cn("text-xl font-bold leading-none text-popover-foreground", props.class)}>
      {typeof props.children === "string" || typeof props.children === "number" ? String(props.children) : props.children}
    </Text>
  );
}

export function SheetDescription(props: BoxProps) {
  return (
    <Text class={cn("text-sm text-muted-foreground", props.class)}>
      {typeof props.children === "string" || typeof props.children === "number" ? String(props.children) : props.children}
    </Text>
  );
}

export function SheetPanel(props: BoxProps) {
  const ctx = SheetCtx();
  effect(() => {
    ctx.mark("panel");
  });
  const parts = ctx.parts();
  return (
    <Scroll class="min-h-0 flex-1">
      <View
        class={cn("px-6", parts.header ? "pt-1" : "pt-6", parts.footerPlain ? "pb-1" : "pb-6", props.class)}
      >
        {props.children}
      </View>
    </Scroll>
  );
}

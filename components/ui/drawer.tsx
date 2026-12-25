// [INPUT]: 依赖 nsgo/base 的 Sheet，依赖 nsgo 的 View/Text 与 context/signal/effect，依赖 ./button 与 ./utils
// [OUTPUT]: 导出 Drawer/DrawerTrigger/DrawerClose/DrawerPopup/DrawerBar/DrawerHeader/DrawerFooter/DrawerTitle/DrawerDescription/DrawerPanel 与 DrawerPosition 类型
// [POS]: components/ui 的抽屉。按 position 贴边成面（默认底），抓手条绝对悬浮于对应边，根组件汇总各区存在性联动内边距，lg/5 投影；按贴边方向原生滑入滑出（进场 280ms、出场 200ms，基座 sheet motion 驱动）。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { context, effect, Scroll, signal, Text, View, type JSX } from "nsh";
import { Sheet as BaseSheet } from "nsh/base";
import { Button, type ButtonProps } from "./button";
import { cn } from "./utils";

export type DrawerPosition = "bottom" | "top" | "left" | "right";

interface DrawerParts {
  header: boolean;
  panel: boolean;
  footerPlain: boolean;
}

interface DrawerState {
  openOf: () => boolean;
  close: () => void;
  toggle: () => void;
  parts: () => DrawerParts;
  mark: (key: keyof DrawerParts) => void;
}

const DrawerCtx = context<DrawerState>({
  openOf: () => false,
  close: () => {},
  toggle: () => {},
  parts: () => ({ header: false, panel: false, footerPlain: false }),
  mark: () => {},
});

export function Drawer(props: {
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  children?: JSX.Element;
}) {
  const internal = signal(props.defaultOpen ?? false);
  const parts = signal<DrawerParts>({ header: false, panel: false, footerPlain: false });
  const openOf = () => props.open ?? internal();
  const setOpen = (v: boolean) => {
    internal.set(v);
    props.onOpenChange?.(v);
  };
  const mark = (key: keyof DrawerParts) => {
    if (!parts()[key]) parts.set({ ...parts(), [key]: true });
  };
  return (
    <DrawerCtx.Provider value={{ openOf, close: () => setOpen(false), toggle: () => setOpen(!openOf()), parts, mark }}>
      <View>{props.children}</View>
    </DrawerCtx.Provider>
  );
}

export function DrawerTrigger(props: ButtonProps) {
  const ctx = DrawerCtx();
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

export function DrawerClose(props: ButtonProps) {
  const ctx = DrawerCtx();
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

const BAR_PLACE: Record<DrawerPosition, string> = {
  bottom: "inset-x-0 top-0",
  top: "inset-x-0 bottom-0",
  left: "inset-y-0 right-0",
  right: "inset-y-0 left-0",
};

export function DrawerBar(props: { position?: DrawerPosition; class?: string }) {
  const position = props.position ?? "bottom";
  const horizontal = position === "bottom" || position === "top";
  return (
    <View
      accessibilityLabel=""
      class={cn(
        "pointer-events-none absolute flex items-center justify-center p-3",
        BAR_PLACE[position],
        props.class,
      )}
    >
      <View class={cn("rounded-full bg-input", horizontal ? "h-1 w-12" : "h-12 w-1")} />
    </View>
  );
}

const POSITION_CLASS: Record<DrawerPosition, string> = {
  bottom: "rounded-t-2xl border-t border-border",
  top: "rounded-b-2xl border-b border-border",
  left: "max-w-md rounded-e-2xl border-e border-border",
  right: "max-w-md rounded-s-2xl border-s border-border",
};

export function DrawerPopup(props: {
  position?: DrawerPosition;
  showBar?: boolean;
  class?: string;
  testID?: string;
  children?: JSX.Element;
}) {
  const ctx = DrawerCtx();
  const position = props.position ?? "bottom";
  return (
    <BaseSheet
      open={ctx.openOf()}
      side={position}
      onOpenChange={(e) => {
        if (!e.open) ctx.close();
      }}
      testID={props.testID}
      backdropClass="bg-black/32"
      popupClass={cn(
        "relative flex max-h-full min-h-0 flex-col bg-popover text-popover-foreground shadow-lg/5 outline-none",
        POSITION_CLASS[position],
        props.class,
      )}
      accessibilityLabel="抽屉"
    >
      {props.showBar ?? true ? <DrawerBar position={position} /> : null}
      {props.children}
    </BaseSheet>
  );
}

interface BoxProps {
  class?: string;
  children?: JSX.Element;
}

export function DrawerHeader(props: BoxProps) {
  const ctx = DrawerCtx();
  effect(() => {
    ctx.mark("header");
  });
  return (
    <View class={cn("flex flex-col gap-2 px-6 pt-6", ctx.parts().panel ? "pb-3" : "pb-6", props.class)}>
      {props.children}
    </View>
  );
}

export function DrawerFooter(props: BoxProps & { variant?: "default" | "bare" }) {
  const variant = props.variant ?? "default";
  const ctx = DrawerCtx();
  effect(() => {
    if (variant === "bare" && !props.class?.includes("border-t")) ctx.mark("footerPlain");
  });
  return (
    <View
      class={cn(
        "flex flex-row items-center justify-end gap-2 px-6",
        variant === "default"
          ? "border-t border-border bg-muted/72 pt-4 pb-4"
          : cn("pb-6", ctx.parts().panel ? "pt-3" : "pt-4"),
        props.class,
      )}
    >
      {props.children}
    </View>
  );
}

export function DrawerTitle(props: BoxProps) {
  return (
    <Text class={cn("text-xl font-bold leading-none text-popover-foreground", props.class)}>
      {typeof props.children === "string" || typeof props.children === "number" ? String(props.children) : props.children}
    </Text>
  );
}

export function DrawerDescription(props: BoxProps) {
  return (
    <Text class={cn("text-sm text-muted-foreground", props.class)}>
      {typeof props.children === "string" || typeof props.children === "number" ? String(props.children) : props.children}
    </Text>
  );
}

export function DrawerPanel(props: BoxProps) {
  const ctx = DrawerCtx();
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

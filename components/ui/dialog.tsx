// [INPUT]: 依赖 nsh/base 的 Dialog，依赖 nsh 的 View/Text 与 context/signal/effect，依赖 ./button、./icon 与 ./utils
// [OUTPUT]: 导出 Dialog/DialogTrigger/DialogClose/DialogPopup(DialogContent)/DialogHeader/DialogFooter/DialogTitle/DialogDescription/DialogPanel
// [POS]: components/ui 的模态框。根组件管开关状态并汇总各区存在性；Popup 承载白面圆角容器与关闭钮，各区内边距按存在性联动，页脚带 muted 底条；由 BaseDialog 原生淡入淡出进出场，纯半透明暗色遮罩保留主窗口背景内容。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { context, effect, Scroll, signal, Text, token, View, type JSX } from "nsh";
import { Dialog as BaseDialog } from "nsh/base";
import { Button, type ButtonProps } from "./button";
import { Icon } from "./icon";
import { dismissInputFocus } from "./input";
import { cn } from "./utils";

interface DialogParts {
  header: boolean;
  panel: boolean;
  footerPlain: boolean;
}

interface DialogState {
  openOf: () => boolean;
  close: () => void;
  toggle: () => void;
  parts: () => DialogParts;
  mark: (key: keyof DialogParts) => void;
}

const DialogCtx = context<DialogState>({
  openOf: () => false,
  close: () => {},
  toggle: () => {},
  parts: () => ({ header: false, panel: false, footerPlain: false }),
  mark: () => {},
});

export function Dialog(props: {
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  class?: string;
  children?: JSX.Element;
}) {
  const internal = signal(props.defaultOpen ?? false);
  const parts = signal<DialogParts>({ header: false, panel: false, footerPlain: false });
  const openOf = () => props.open ?? internal();
  const setOpen = (v: boolean) => {
    internal.set(v);
    props.onOpenChange?.(v);
  };
  const mark = (key: keyof DialogParts) => {
    if (!parts()[key]) parts.set({ ...parts(), [key]: true });
  };
  return (
    <DialogCtx.Provider value={{ openOf, close: () => setOpen(false), toggle: () => setOpen(!openOf()), parts, mark }}>
      <View class={props.class}>{props.children}</View>
    </DialogCtx.Provider>
  );
}

export function DialogTrigger(props: ButtonProps) {
  const ctx = DialogCtx();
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

export function DialogClose(props: ButtonProps) {
  const ctx = DialogCtx();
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

export function DialogPopup(props: {
  showCloseButton?: boolean;
  class?: string;
  testID?: string;
  children?: JSX.Element;
}) {
  const ctx = DialogCtx();
  const mounted = signal(ctx.openOf());
  effect(() => {
    if (ctx.openOf() && !mounted()) {
      mounted.set(true);
    }
  });
  return (
    <BaseDialog
      open={ctx.openOf()}
      onOpenChange={(e) => {
        if (!e.open) ctx.close();
      }}
      onClose={() => {
        if (!ctx.openOf()) mounted.set(false);
      }}
      testID={props.testID}
      animation="fade"
      class={cn(
        "relative m-auto flex max-h-full min-h-0 w-full min-w-0 max-w-lg flex-col rounded-2xl border border-border bg-popover text-popover-foreground shadow-lg/5 outline-none",
        props.class,
      )}
      backdropClass="bg-black/32"
      accessibilityLabel="对话框"
    >
      {mounted() ? (
        <>
          <View class="flex min-h-0 flex-1 flex-col" onPressDown={dismissInputFocus}>
            {props.children}
          </View>
          {props.showCloseButton ?? true ? (
            <View class="absolute right-2 top-2">
              <Button
                size="icon"
                variant="ghost"
                accessibilityLabel="关闭"
                onPress={() => ctx.close()}
              >
                <Icon name="x" size={16} color={token("foreground")} />
              </Button>
            </View>
          ) : null}
        </>
      ) : null}
    </BaseDialog>
  );
}

export const DialogContent = DialogPopup;

interface BoxProps {
  class?: string;
  children?: JSX.Element;
}

export function DialogHeader(props: BoxProps) {
  const ctx = DialogCtx();
  effect(() => {
    ctx.mark("header");
  });
  return (
    <View class={cn("flex flex-col gap-2 px-6 pt-6", ctx.parts().panel ? "pb-3" : "pb-6", props.class)}>
      {props.children}
    </View>
  );
}

export function DialogFooter(props: BoxProps & { variant?: "default" | "bare" }) {
  const variant = props.variant ?? "default";
  const ctx = DialogCtx();
  effect(() => {
    if (variant === "bare" && !props.class?.includes("border-t")) ctx.mark("footerPlain");
  });
  return (
    <View
      class={cn(
        "flex flex-row items-center justify-end gap-2 px-6",
        variant === "default"
          ? "rounded-b-[15px] border-t border-border bg-muted/72 py-4"
          : cn("pb-6", ctx.parts().panel ? "pt-3" : "pt-4"),
        props.class,
      )}
    >
      {props.children}
    </View>
  );
}

export function DialogTitle(props: BoxProps) {
  return (
    <Text class={cn("text-xl font-bold leading-none text-popover-foreground", props.class)}>
      {typeof props.children === "string" || typeof props.children === "number" ? String(props.children) : props.children}
    </Text>
  );
}

export function DialogDescription(props: BoxProps) {
  return (
    <Text class={cn("text-sm text-muted-foreground", props.class)}>
      {typeof props.children === "string" || typeof props.children === "number" ? String(props.children) : props.children}
    </Text>
  );
}

export function DialogPanel(props: BoxProps) {
  const ctx = DialogCtx();
  effect(() => {
    ctx.mark("panel");
  });
  return (
    <Scroll class="min-h-0 flex-1">
      <View
        class={cn(
          "px-6",
          ctx.parts().header ? "pt-1" : "pt-6",
          ctx.parts().footerPlain ? "pb-1" : "pb-6",
          props.class,
        )}
      >
        {props.children}
      </View>
    </Scroll>
  );
}

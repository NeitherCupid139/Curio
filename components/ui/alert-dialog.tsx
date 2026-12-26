// [INPUT]: 依赖 nsgo/base 的 Dialog，依赖 nsgo 的 View/Text 与 context/signal，依赖 ./button、./utils 与 ./entrance
// [OUTPUT]: 导出 AlertDialog/AlertDialogTrigger/AlertDialogClose/AlertDialogPopup/AlertDialogHeader/AlertDialogFooter/AlertDialogTitle/AlertDialogDescription
// [POS]: components/ui 的确认框。与 Dialog 同门面（lg/5 投影）但无右上关闭钮，页脚带圆角底条，取消钮关窗、确认钮由调用方接管；平台淡入淡出进出场（200ms），弹窗体 0.96→1 缩放入场（250ms smoothOut，关闭 150ms 回落），居中弹出，遮罩同步淡化。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { context, effect, signal, Text, View, type JSX } from "nsh";
import { Dialog as BaseDialog } from "nsh/base";
import { Button, type ButtonProps } from "./button";
import { cn } from "./utils";

interface AlertDialogState {
  openOf: () => boolean;
  close: () => void;
  toggle: () => void;
}

const AlertDialogCtx = context<AlertDialogState>({ openOf: () => false, close: () => {}, toggle: () => {} });

export function AlertDialog(props: {
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  children?: JSX.Element;
}) {
  const internal = signal(props.defaultOpen ?? false);
  const openOf = () => props.open ?? internal();
  const setOpen = (v: boolean) => {
    internal.set(v);
    props.onOpenChange?.(v);
  };
  return (
    <AlertDialogCtx.Provider value={{ openOf, close: () => setOpen(false), toggle: () => setOpen(!openOf()) }}>
      <View>{props.children}</View>
    </AlertDialogCtx.Provider>
  );
}

export function AlertDialogTrigger(props: ButtonProps) {
  const ctx = AlertDialogCtx();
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

export function AlertDialogClose(props: ButtonProps) {
  const ctx = AlertDialogCtx();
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

export function AlertDialogPopup(props: { class?: string; testID?: string; children?: JSX.Element }) {
  const ctx = AlertDialogCtx();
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
      accessibilityLabel="确认对话框"
    >
      {mounted() ? props.children : null}
    </BaseDialog>
  );
}

interface BoxProps {
  class?: string;
  children?: JSX.Element;
}

export function AlertDialogHeader(props: BoxProps) {
  return <View class={cn("flex flex-col gap-2 p-6 text-left", props.class)}>{props.children}</View>;
}

export function AlertDialogFooter(props: BoxProps & { variant?: "default" | "bare" }) {
  const variant = props.variant ?? "default";
  return (
    <View
      class={cn(
        "flex flex-row items-center justify-end gap-2 px-6",
        variant === "default" ? "rounded-b-[15px] border-t border-border bg-muted/72 py-4" : "pb-6",
        props.class,
      )}
    >
      {props.children}
    </View>
  );
}

export function AlertDialogTitle(props: BoxProps) {
  return (
    <Text class={cn("text-xl font-bold leading-none text-popover-foreground", props.class)}>
      {typeof props.children === "string" || typeof props.children === "number" ? String(props.children) : props.children}
    </Text>
  );
}

export function AlertDialogDescription(props: BoxProps) {
  return (
    <Text class={cn("text-sm text-muted-foreground", props.class)}>
      {typeof props.children === "string" || typeof props.children === "number" ? String(props.children) : props.children}
    </Text>
  );
}

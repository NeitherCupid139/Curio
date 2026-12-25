// [INPUT]: 依赖 nsgo 的 View/createAnimatedValue/effect/reduceMotion/signal，依赖 nsgo/base 的 OtpInput，依赖 ./motion 与 ./utils
// [OUTPUT]: 导出 OTPField 与 OTPFieldSeparator 组件
// [POS]: components/ui 的验证码输入。单格桌面 32px（lg 36px）圆角方框，聚焦环 3px ring/24，整组横排；填数时单格 200ms 弹入高亮、整组轻微回弹，无效时整组抖动。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { createAnimatedValue, effect, reduceMotion, signal, View } from "nsh";
import { OtpInput } from "nsh/base";
import { cn } from "./utils";
import { EASE_NAMED, MOTION } from "./motion";

export interface OTPFieldProps {
  length?: number;
  value?: string;
  defaultValue?: string;
  masked?: boolean;
  disabled?: boolean;
  invalid?: boolean;
  size?: "default" | "lg";
  groups?: number;
  class?: string;
  testID?: string;
  accessibilityLabel?: string;
  onChange?: (value: string) => void;
  onComplete?: (value: string) => void;
}

export function OTPField(props: OTPFieldProps) {
  const size = props.size ?? "default";
  const typed = signal(props.defaultValue ?? "");
  const lengthOf = () => (props.value ?? typed()).length;
  const pulse = createAnimatedValue(1);
  const shake = createAnimatedValue(0);
  const animated = !reduceMotion();
  let lastLength = lengthOf();
  let wasInvalid = Boolean(props.invalid);
  effect(() => {
    const length = lengthOf();
    const invalid = Boolean(props.invalid);
    if (animated && length > lastLength) {
      pulse.keyframes(
        [{ offset: 0, value: 1 }, { offset: 0.35, value: 1.02 }, { offset: 1, value: 1 }],
        { duration: MOTION.quick.value, easing: EASE_NAMED.easeOut },
      );
    }
    if (animated && invalid && !wasInvalid) {
      shake.keyframes(
        [
          { offset: 0, value: 0 },
          { offset: 0.2, value: -4 },
          { offset: 0.4, value: 4 },
          { offset: 0.6, value: -3 },
          { offset: 0.8, value: 2 },
          { offset: 1, value: 0 },
        ],
        { duration: MOTION.shake.value, easing: EASE_NAMED.easeOut },
      );
    }
    lastLength = length;
    wasInvalid = invalid;
  });
  return (
    <OtpInput
      length={props.length ?? 6}
      value={props.value}
      defaultValue={props.defaultValue}
      masked={props.masked}
      disabled={props.disabled}
      groups={props.groups}
      accessibilityLabel={props.accessibilityLabel}
      testID={props.testID}
      onChange={(e) => {
        if (props.value === undefined) typed.set(e.value);
        props.onChange?.(e.value);
      }}
      onComplete={(e) => props.onComplete?.(e.value)}
      style={{ transform: [{ translateX: shake }, { scale: pulse }] }}
      class={cn("flex flex-row items-center gap-2", props.disabled && "opacity-64", props.class)}
      groupClass="flex flex-row items-center gap-2"
      cellClass={cn(
        "rounded-lg border border-input bg-background text-center text-foreground shadow-xs outline-none data-filled:border-ring/48 data-filled:bg-accent focus:border-ring focus:ring-[3px] focus:ring-ring/24 dark:bg-input/32",
        animated && `transition ${MOTION.panel.className} ease-out data-filled:scale-105`,
        size === "lg" ? "size-9 text-base leading-9" : "size-8 text-sm leading-8",
        props.invalid && "border-destructive/36 focus:border-destructive/64 focus:ring-destructive/16",
      )}
    />
  );
}

export function OTPFieldSeparator(props: { class?: string }) {
  return <View class={cn("h-[2px] w-3 rounded-full bg-input", props.class)} />;
}

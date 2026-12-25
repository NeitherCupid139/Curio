// [INPUT]: 依赖 nsgo 的 createAnimatedValue/effect/reduceMotion，依赖 ./motion 的 EASE_BEZIER/MOTION_DISTANCE/MOTION_SCALE/MOTION
// [OUTPUT]: 导出 enterValues/enterStyle（入场淡入上移缩放）、popupScale（模态缩放入场）、shakeOn（错误抖动）、numberChange（数值微动）四个动效编排
// [POS]: components/ui 的过渡编排辅助层，把 transitions.dev 的文本入场、模态缩放、错误抖动、数值微动配方落到 NSGo AnimatedValue；全部遵循 reduceMotion 直接落位，不依赖 CSS 关键帧。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { createAnimatedValue, effect, reduceMotion } from "nsh";
import { EASE_BEZIER, MOTION, MOTION_DISTANCE, MOTION_SCALE, type BezierEasing } from "./motion";

export interface EnterOptions {
  distance?: number;
  scaleFrom?: number;
  duration?: number;
  delay?: number;
  easing?: BezierEasing;
}

/** 入场值：opacity 0→1、translateY distance→0、scale scaleFrom→1，默认 250ms smoothOut。 */
export function enterValues(options: EnterOptions = {}) {
  const reduce = reduceMotion();
  const distance = options.distance ?? MOTION_DISTANCE.base;
  const scaleFrom = options.scaleFrom ?? 1;
  const duration = options.duration ?? MOTION.fast.value;
  const delay = options.delay ?? 0;
  const easing = options.easing ?? EASE_BEZIER.smoothOut;
  const opacity = createAnimatedValue(reduce ? 1 : 0);
  const translateY = createAnimatedValue(reduce ? 0 : distance);
  const scale = createAnimatedValue(reduce ? 1 : scaleFrom);
  if (!reduce) {
    effect(() => {
      opacity.timing(1, { duration, delay, easing });
      translateY.timing(0, { duration, delay, easing });
      scale.timing(1, { duration, delay, easing });
    });
  }
  return { opacity, translateY, scale };
}

/** 直接可绑到 style 的入场样式。 */
export function enterStyle(options: EnterOptions = {}) {
  const v = enterValues(options);
  return {
    opacity: v.opacity,
    transform: [{ translateY: v.translateY }, { scale: v.scale }],
  };
}

/** 模态/弹窗缩放入场：打开时 0.96→1（250ms smoothOut），关闭时回落 0.96（150ms）。 */
export function popupScale(openOf: () => boolean) {
  const reduce = reduceMotion();
  const scale = createAnimatedValue(reduce ? 1 : MOTION_SCALE.modal);
  let wasOpen = false;
  effect(() => {
    const open = openOf();
    if (reduce) {
      scale.set(1);
      return;
    }
    if (open) {
      wasOpen = true;
      scale.keyframes(
        [
          { offset: 0, value: MOTION_SCALE.modal },
          { offset: 1, value: 1 },
        ],
        { duration: MOTION.fast.value, easing: EASE_BEZIER.smoothOut },
      );
    } else if (wasOpen) {
      wasOpen = false;
      scale.timing(MOTION_SCALE.modal, { duration: MOTION.quick.value, easing: EASE_BEZIER.smoothOut });
    }
  });
  return { transform: [{ scale }] };
}

/** 错误抖动：active 由 false 变 true 时水平 ±6px 衰减抖动（280ms smoothOut）；immediate 时挂载即抖。 */
export function shakeOn(active: () => boolean, options: { immediate?: boolean } = {}) {
  const reduce = reduceMotion();
  const x = createAnimatedValue(0);
  let was = options.immediate ? false : active();
  effect(() => {
    const on = active();
    if (!reduce && on && !was) {
      x.keyframes(
        [
          { offset: 0, value: 0 },
          { offset: 0.2857, value: 6 },
          { offset: 0.5714, value: -6 },
          { offset: 0.7857, value: 4 },
          { offset: 1, value: 0 },
        ],
        { duration: MOTION.shake.value, easing: EASE_BEZIER.smoothOut },
      );
    }
    was = on;
  });
  return x;
}

/** 数值变化微动：值变大时新内容自下方 6px 升入，变小时自上方落入（350ms smoothOut）。 */
export function numberChange(value: () => number, distance = MOTION_DISTANCE.micro + 2) {
  const reduce = reduceMotion();
  const opacity = createAnimatedValue(1);
  const translateY = createAnimatedValue(0);
  let prev = value();
  effect(() => {
    const next = value();
    if (reduce || next === prev) {
      prev = next;
      return;
    }
    const from = next > prev ? distance : -distance;
    prev = next;
    opacity.set(0);
    translateY.set(from);
    opacity.timing(1, { duration: MOTION.numberChange.value, easing: EASE_BEZIER.smoothOut });
    translateY.timing(0, { duration: MOTION.numberChange.value, easing: EASE_BEZIER.smoothOut });
  });
  return {
    opacity,
    translateY,
    style: { opacity, transform: [{ translateY }] },
  };
}

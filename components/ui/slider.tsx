// [INPUT]: 依赖 nsh 的 Text/View/token 与 nsh/base 的 Slider，依赖 ./utils 与 ./motion
// [OUTPUT]: 导出 Slider 与 SliderValue 组件
// [POS]: components/ui 的滑杆。外层绘制全宽底轨，BaseSlider 的 track 以左右各半拇指宽 padding 约束 indicator 值域，确保 0% 与 100% 时拇指严格齐平容器左右边界不溢出碰撞相邻控件。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { Text, token, View } from "nsh";
import { Slider as BaseSlider } from "nsh/base";
import { MOTION } from "./motion";
import { cn } from "./utils";

export interface SliderProps {
  value?: number | [number, number];
  defaultValue?: number | [number, number];
  min?: number;
  max?: number;
  step?: number;
  disabled?: boolean;
  invalid?: boolean;
  class?: string;
  testID?: string;
  accessibilityLabel?: string;
  onChange?: (value: number | [number, number]) => void;
  onChangeEnd?: (value: number | [number, number]) => void;
}

const SLIDER_HIT_H = 24;
const SLIDER_TRACK_H = 8;
const SLIDER_THUMB_W = 26;
const SLIDER_THUMB_H = 18;

export function Slider(props: SliderProps) {
  const isRange = Array.isArray(props.value) || Array.isArray(props.defaultValue);
  return (
    <View
      style={{ position: "relative", width: "100%" }}
      class={cn("w-full", props.disabled && "opacity-64", props.class)}
    >
      <View
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          top: (SLIDER_HIT_H - SLIDER_TRACK_H) / 2,
          height: SLIDER_TRACK_H,
          borderRadius: 999,
          backgroundColor: token("input"),
        }}
      />
      <BaseSlider
        value={props.value}
        defaultValue={props.defaultValue}
        min={props.min ?? 0}
        max={props.max ?? 100}
        step={props.step ?? 1}
        disabled={props.disabled}
        accessibilityLabel={props.accessibilityLabel}
        testID={props.testID}
        onChange={(e) => props.onChange?.(e.value)}
        onChangeEnd={(e) => props.onChangeEnd?.(e.value)}
        class="h-6 w-full"
        trackClass="h-full w-full cursor-pointer justify-center"
        trackStyle={{
          paddingLeft: SLIDER_THUMB_W / 2,
          paddingRight: SLIDER_THUMB_W / 2,
        }}
        indicatorClass="w-full"
        indicatorStyle={{
          height: SLIDER_TRACK_H,
        }}
        rangeClass="rounded-full bg-info"
        rangeStyle={isRange ? undefined : { marginLeft: -SLIDER_THUMB_W / 2 }}
        thumbClass="cursor-grab rounded-full shadow-sm outline-none hover:scale-105 hover:shadow-md group-hover/slider-track:scale-105 group-hover/slider-track:shadow-md active:cursor-grabbing active:scale-110 active:shadow-md group-active/slider-track:scale-110 group-active/slider-track:shadow-md"
        thumbStyle={{
          width: SLIDER_THUMB_W,
          height: SLIDER_THUMB_H,
          backgroundColor: "#ffffff",
          transitionProperty: "transform, box-shadow",
          transitionDuration: MOTION.quick.ms,
          transitionTimingFunction: MOTION.smoothOut,
        }}
      />
    </View>
  );
}

export function SliderValue(props: { value: number | [number, number]; format?: (v: number) => string; class?: string }) {
  const textOf = () =>
    Array.isArray(props.value)
      ? props.value.map((v) => (props.format ? props.format(v) : String(v))).join(" – ")
      : props.format
        ? props.format(props.value)
        : String(props.value);
  return (
    <View class={cn("flex flex-row justify-end", props.class)}>
      <Text class="text-sm text-foreground">{textOf()}</Text>
    </View>
  );
}

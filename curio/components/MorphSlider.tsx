// [INPUT]: 依赖 nsgo 的 Animated/cleanup/computed/createAnimatedValue/effect/Image/reduceMotion/ShaderTransition/shadersAvailable/signal/Text/token/View、components/ui/icon 与 ../theme
// [OUTPUT]: 导出 MorphSlider、MorphSliderItem、MorphTransition 与 MorphSliderAPI（使用 NSGo 原生 WGSL ShaderTransition 驱动全屏无黑边融化 melt GPU 位移转场与 RGB 色差）
// [POS]: curio/components 的全区域 GPU 融化轮播图组件，由 ReviewDeck 挂载占据整个审核舞台区域。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import {
  Animated,
  cleanup,
  computed,
  createAnimatedValue,
  effect,
  Image,
  reduceMotion,
  ShaderTransition,
  shadersAvailable,
  signal,
  Text,
  token,
  View,
} from "nsh";
import { Icon } from "../../components/ui/icon";
import { t } from "../i18n";
import { C, FONT } from "../theme";

export type MorphTransition = "melt";

export interface MorphSliderItem {
  id: string;
  image: string;
  caption?: string;
  width?: number;
  height?: number;
  fallbackKind?: "image" | "video" | "figma" | "document" | "model" | "link";
  format?: string;
  pendingCount?: number;
}

export interface MorphSliderAPI {
  next: () => void;
  prev: () => void;
  goTo: (index: number) => void;
}

export interface MorphSliderProps {
  items: MorphSliderItem[];
  startIndex?: number;
  transition?: MorphTransition;
  duration?: number;
  intensity?: number;
  scale?: number;
  aberration?: number;
  drift?: number;
  autoplay?: boolean;
  autoplayDelay?: number;
  loop?: boolean;
  radius?: number;
  showCaptions?: boolean;
  showControls?: boolean;
  showIndicators?: boolean;
  indicatorsBottom?: number;
  onIndexChange?: (index: number, item: MorphSliderItem) => void;
  onPressImage?: (item: MorphSliderItem) => void;
  onReady?: (api: MorphSliderAPI) => void;
}

// 专用 Melt 融化 WGSL 片段着色器（严格遵循 NSGo WGSL 编译器规范：全显式双分量 vec2f，零边缘黑晕）
const MORPH_SLIDER_WGSL = `
struct Uniforms {
  uIntensity: f32,
  uScale: f32,
  uAberration: f32,
  uReduce: f32,
};

fn hash21(p: vec2f) -> f32 {
  let p3 = fract(vec3f(p.x, p.y, p.x) * 0.1031);
  let d = dot(p3, vec3f(p3.y + 33.33, p3.z + 33.33, p3.x + 33.33));
  let q = p3 + vec3f(d, d, d);
  return fract((q.x + q.y) * q.z);
}

fn noise(p: vec2f) -> f32 {
  let i = floor(p);
  let f = fract(p);
  let u = f * f * (vec2f(3.0, 3.0) - f * 2.0);
  let a = hash21(i);
  let b = hash21(i + vec2f(1.0, 0.0));
  let c = hash21(i + vec2f(0.0, 1.0));
  let d = hash21(i + vec2f(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

fn fbm(p: vec2f) -> f32 {
  var v: f32 = 0.0;
  v = v + 0.5000 * noise(p);
  v = v + 0.2500 * noise(p * 2.0);
  v = v + 0.1250 * noise(p * 4.0);
  v = v + 0.0625 * noise(p * 8.0);
  return v;
}

fn shade(uv: vec2f) -> vec4f {
  let rawP = clamp(nsh.progress, 0.0, 1.0);
  var p = rawP * rawP * 2.0;
  if (rawP >= 0.5) {
    let q = -2.0 * rawP + 2.0;
    p = 1.0 - (q * q) * 0.5;
  }
  let env = sin(p * 3.14159265);

  var uvC = uv;
  var uvN = uv;
  var m = smoothstep(0.0, 1.0, p);

  if (uniforms.uReduce < 0.5) {
    let nn = fbm(uv * uniforms.uScale + vec2f(nsh.time * 0.03, nsh.time * 0.02));
    let warp = fbm(uv * uniforms.uScale * 1.7 - vec2f(nsh.time * 0.02, nsh.time * 0.03));
    let g = vec2f(nn - 0.5, warp - 0.5);
    uvC = uv + g * (uniforms.uIntensity * 0.5 * p);
    uvN = uv - g * (uniforms.uIntensity * 0.5 * (1.0 - p));
    m = smoothstep(nn - 0.16, nn + 0.16, p);
  }

  let lo = vec2f(0.001, 0.001);
  let hi = vec2f(0.999, 0.999);
  let sC = clamp(uvC, lo, hi);
  let sN = clamp(uvN, lo, hi);

  var ca: f32 = 0.0;
  if (uniforms.uReduce < 0.5) {
    ca = uniforms.uAberration * env * 0.028;
  }
  let shift = vec2f(ca, 0.0);

  let cR = sample_from(clamp(sC + shift, lo, hi)).r;
  let cG = sample_from(sC).g;
  let cB = sample_from(clamp(sC - shift, lo, hi)).b;
  let cA = sample_from(sC).a;

  let nR = sample_to(clamp(sN + shift, lo, hi)).r;
  let nG = sample_to(sN).g;
  let nB = sample_to(clamp(sN - shift, lo, hi)).b;
  let nA = sample_to(sN).a;

  return mix(vec4f(cR, cG, cB, cA), vec4f(nR, nG, nB, nA), m);
}
`;

function wrapIdx(i: number, n: number): number {
  if (n <= 0) return 0;
  return ((i % n) + n) % n;
}

export function MorphSlider(props: MorphSliderProps) {
  const index = signal(props.startIndex ?? 0);
  const dir = signal(1);
  const pointer = signal<[number, number]>([0.5, 0.5]);
  const hovering = signal(false);
  const dragging = signal(false);
  const stageW = signal(800);
  const stageH = signal(540);

  // 默认关闭呼吸缩放（仅当调用方显式传入 drift > 0 时启用）
  const breatheScale = createAnimatedValue(1);
  effect(() => {
    const d = props.drift ?? 0;
    if (reduceMotion() || d <= 0) {
      breatheScale.set(1);
      return;
    }
    const peak = 1 + Math.min(0.035, d * 0.025);
    const anim = Animated.keyframes(breatheScale, {
      keyframes: [1, peak],
      duration: 5200,
      easing: "easeInOut",
      iterations: "infinite",
      direction: "alternate",
    });
    anim.start();
    return () => anim.stop();
  });

  // 当素材列表长度变化时保持索引合法
  effect(() => {
    const n = props.items.length;
    if (n === 0) return;
    const cur = index();
    if (cur < 0 || cur >= n) {
      index.set(wrapIdx(cur, n));
    }
  });

  const activeItem = computed((): MorphSliderItem | null => {
    const list = props.items;
    if (list.length === 0) return null;
    return list[wrapIdx(index(), list.length)] ?? list[0] ?? null;
  });

  let lastNotifiedId = "";
  effect(() => {
    const list = props.items;
    const item = activeItem();
    if (!item || list.length === 0) {
      lastNotifiedId = "";
      return;
    }
    if (item.id !== lastNotifiedId) {
      lastNotifiedId = item.id;
      props.onIndexChange?.(wrapIdx(index(), list.length), item);
    }
  });

  const step = (delta: number) => {
    const n = props.items.length;
    if (n < 2) return;
    const loop = props.loop ?? true;
    const cur = wrapIdx(index(), n);
    const raw = cur + delta;
    if (!loop && (raw < 0 || raw >= n)) return;
    dir.set(delta >= 0 ? 1 : -1);
    index.set(wrapIdx(raw, n));
  };

  const goTo = (targetIdx: number) => {
    const n = props.items.length;
    if (n === 0) return;
    const cur = wrapIdx(index(), n);
    const next = wrapIdx(targetIdx, n);
    if (next === cur) return;
    dir.set(next > cur ? 1 : -1);
    index.set(next);
  };

  if (props.onReady) {
    props.onReady({
      next: () => step(1),
      prev: () => step(-1),
      goTo,
    });
  }

  // 自动轮播（悬停时自动暂停）
  let autoTimer: ReturnType<typeof setTimeout> | null = null;
  const clearAuto = () => {
    if (autoTimer) {
      clearTimeout(autoTimer);
      autoTimer = null;
    }
  };
  cleanup(clearAuto);

  effect(() => {
    clearAuto();
    if (!props.autoplay || hovering() || props.items.length < 2) return;
    // 依赖 index() 以在每次切换后重新计时
    void index();
    const delayMs = Math.max(1000, Math.round((props.autoplayDelay ?? 4) * 1000));
    autoTimer = setTimeout(() => {
      step(1);
    }, delayMs);
  });

  // 水平拖拽切卡 + 记录点击坐标供 ripple 波纹起点使用
  let pointerDown = false;
  let moved = false;
  let startX = 0;

  const handlePressDown = (lx: number, ly: number, px: number) => {
    const w = Math.max(stageW(), 1);
    const h = Math.max(stageH(), 1);
    pointer.set([Math.max(0.05, Math.min(0.95, lx / w)), Math.max(0.05, Math.min(0.95, ly / h))]);
    pointerDown = true;
    moved = false;
    startX = px;
  };

  const handleMouseMove = (px: number) => {
    if (!pointerDown) return;
    const dx = px - startX;
    if (!moved && Math.abs(dx) > 10) {
      moved = true;
      dragging.set(true);
    }
  };

  const handlePressUp = (px: number) => {
    if (!pointerDown) return;
    pointerDown = false;
    const dx = px - startX;
    if (moved && Math.abs(dx) >= 48) {
      step(dx < 0 ? 1 : -1);
    }
    if (moved) {
      setTimeout(() => dragging.set(false), 40);
    } else {
      dragging.set(false);
    }
    moved = false;
  };

  const transitionKey = () => {
    const cur = activeItem();
    return cur ? `${cur.id}:${wrapIdx(index(), props.items.length)}` : "empty";
  };

  const shaderUniforms = () => ({
    uIntensity: props.intensity ?? 0.55,
    uScale: props.scale ?? 2.4,
    uAberration: props.aberration ?? 0.35,
    uReduce: reduceMotion() ? 1 : 0,
  });

  const durationMs = () => {
    const d = Math.round((props.duration ?? 0.95) * 1000);
    return reduceMotion() ? Math.min(d, 320) : Math.max(240, d);
  };

  const radius = () => props.radius ?? 0;
  const showControls = () => (props.showControls ?? true) && props.items.length > 1;
  const showIndicators = () => (props.showIndicators ?? true) && props.items.length > 1;
  const indicatorList = computed(() => props.items.slice(0, 14));

  return (
    <View
      onLayout={(e) => {
        const w = Math.round(e.bounds.size.width);
        const h = Math.round(e.bounds.size.height);
        if (w > 0 && Math.abs(w - stageW()) >= 2) stageW.set(w);
        if (h > 0 && Math.abs(h - stageH()) >= 2) stageH.set(h);
      }}
      onMouseEnter={() => hovering.set(true)}
      onMouseLeave={() => {
        hovering.set(false);
        pointerDown = false;
        dragging.set(false);
      }}
      style={{
        flex: 1,
        width: "100%",
        height: "100%",
        position: "relative",
        overflow: "hidden",
        borderRadius: radius(),
        backgroundColor: C.bg,
      }}
    >
      {/* 主舞台：全屏无黑边 GPU Melt ShaderTransition，支持拖拽切换 */}
      <View
        onPressDown={(e) => handlePressDown(e.position.x, e.position.y, e.pagePosition.x)}
        onMouseMove={(e) => handleMouseMove(e.pagePosition.x)}
        onPressUp={(e) => handlePressUp(e.pagePosition.x)}
        onPress={() => {
          if (dragging() || !props.onPressImage) return;
          const item = activeItem();
          if (item) props.onPressImage(item);
        }}
        style={{
          position: "absolute",
          top: 0,
          right: 0,
          bottom: 0,
          left: 0,
          cursor: dragging() ? "grabbing" : props.items.length > 1 ? "grab" : props.onPressImage ? "pointer" : "default",
        }}
      >
        <ShaderTransition
          value={transitionKey()}
          duration={durationMs()}
          source={shadersAvailable() ? MORPH_SLIDER_WGSL : undefined}
          uniforms={shaderUniforms()}
          fallback="fade"
          style={{
            width: "100%",
            height: "100%",
            backgroundColor: "transparent",
          }}
        >
          {activeItem() ? (
            <View
              style={{
                width: "100%",
                height: "100%",
                alignItems: "center",
                justifyContent: "center",
                backgroundColor: "transparent",
                paddingHorizontal: 24,
                paddingTop: 16,
                paddingBottom: 78,
                transform: (props.drift ?? 0) > 0 ? [{ scale: breatheScale }] : undefined,
              }}
            >
              {activeItem()!.image ? (
                <Image
                  src={activeItem()!.image}
                  accessibilityLabel={activeItem()!.caption ?? ""}
                  style={{
                    width: "100%",
                    height: "100%",
                    objectFit: "contain",
                  }}
                />
              ) : (
                <View style={{ alignItems: "center", justifyContent: "center", gap: 10 }}>
                  <Icon
                    name={
                      activeItem()!.fallbackKind === "video"
                        ? "film"
                        : activeItem()!.fallbackKind === "figma"
                          ? "pen-tool"
                          : "file"
                    }
                    size={46}
                    color={token("muted-foreground")}
                  />
                  <Text style={{ fontFamily: FONT, fontSize: 13, color: C.text2 }}>
                    {activeItem()!.caption ?? t("morph.unnamed")}
                  </Text>
                </View>
              )}
            </View>
          ) : null}
        </ShaderTransition>
      </View>

      {/* 可选左下角毛玻璃标题浮标 */}
      {(props.showCaptions ?? false) && activeItem()?.caption ? (
        <View
          style={{
            position: "absolute",
            left: 20,
            bottom: (props.indicatorsBottom ?? 18) + 2,
            maxWidth: "60%",
            paddingHorizontal: 13,
            paddingVertical: 7,
            borderRadius: 10,
            backgroundColor: "rgba(10, 10, 12, 0.56)",
            borderWidth: 1,
            borderColor: "rgba(255, 255, 255, 0.14)",
            pointerEvents: "none",
          }}
        >
          <Text
            style={{
              fontFamily: FONT,
              fontSize: 13.5,
              fontWeight: "600",
              color: "#ffffff",
              numberOfLines: 1,
            }}
          >
            {activeItem()!.caption}
          </Text>
        </View>
      ) : null}

      {/* 左右切卡毛玻璃圆形按钮 */}
      {showControls() ? (
        <View
          style={{
            position: "absolute",
            top: 0,
            bottom: 48,
            left: 16,
            justifyContent: "center",
            pointerEvents: "box-none",
          }}
        >
          <View
            role="button"
            accessibilityLabel={t("morph.prev")}
            onPress={() => step(-1)}
            class="cursor-pointer transition hover:opacity-100 active:scale-95"
            style={{
              width: 40,
              height: 40,
              borderRadius: 20,
              borderWidth: 1,
              borderColor: "rgba(255, 255, 255, 0.22)",
              backgroundColor: "rgba(12, 12, 14, 0.48)",
              alignItems: "center",
              justifyContent: "center",
              opacity: 0.88,
            }}
          >
            <Icon name="chevron-left" size={19} color="#ffffff" />
          </View>
        </View>
      ) : null}

      {showControls() ? (
        <View
          style={{
            position: "absolute",
            top: 0,
            bottom: 48,
            right: 16,
            justifyContent: "center",
            pointerEvents: "box-none",
          }}
        >
          <View
            role="button"
            accessibilityLabel={t("morph.next")}
            onPress={() => step(1)}
            class="cursor-pointer transition hover:opacity-100 active:scale-95"
            style={{
              width: 40,
              height: 40,
              borderRadius: 20,
              borderWidth: 1,
              borderColor: "rgba(255, 255, 255, 0.22)",
              backgroundColor: "rgba(12, 12, 14, 0.48)",
              alignItems: "center",
              justifyContent: "center",
              opacity: 0.88,
            }}
          >
            <Icon name="chevron-right" size={19} color="#ffffff" />
          </View>
        </View>
      ) : null}

      {/* 底部指示点（居中悬浮于底部操作坞上方） */}
      {showIndicators() ? (
        <View
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            bottom: props.indicatorsBottom ?? 18,
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "center",
            gap: 7,
            pointerEvents: "box-none",
          }}
        >
          <Each of={indicatorList()} key={(it) => it.id}>
            {(item, i) => {
              const active = () => wrapIdx(index(), props.items.length) === i();
              return (
                <View
                  role="button"
                  accessibilityLabel={t("morph.switchTo", { n: i() + 1 })}
                  onPress={() => goTo(i())}
                  class="cursor-pointer transition"
                  style={{
                    width: active() ? 22 : 7,
                    height: 7,
                    borderRadius: 999,
                    backgroundColor: active() ? "rgba(255,255,255,0.92)" : "rgba(255,255,255,0.34)",
                  }}
                />
              );
            }}
          </Each>
          {props.items.length > 14 ? (
            <Text style={{ fontFamily: "ui-monospace, Menlo, monospace", fontSize: 10.5, color: "rgba(255,255,255,0.68)", marginLeft: 4 }}>
              {`${wrapIdx(index(), props.items.length) + 1}/${props.items.length}`}
            </Text>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

// [INPUT]: 依赖 nsgo 的 Animated/cleanup/colorScheme/computed/createAnimatedValue/effect/Image/reduceMotion/signal/Text/token/View、components/ui/icon 与 ../theme（C/FONT/MONO）
// [OUTPUT]: 导出 Carousel、CarouselShot 与 CarouselAPI（移植自 MIT 许可的 Bencho Carousel 转盘组件，完整保留原物理调优注释，映射至 Curio 主题令牌）
// [POS]: curio/components 的通用 3D 环形转盘组件，由 ReviewDeck 挂载用于待审核素材的无尽环形浏览与选中聚焦。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
//
// MIT License — adapted from Bencho Carousel (https://bencho.dev/licence)
// Token mapping to Curio (no leaking globals):
//   --bg       -> C.bg (curio/theme.ts)
//   --font-ui  -> FONT (curio/theme.ts)
//   --ink-rgb  -> local inkRgb() derived from colorScheme() matching C.text
//   --lift     -> local floatLift(floatAmp) in px driving the floater layer
//   --sway     -> local floatSway(floatAmp) in deg driving the floater layer
import {
  Animated,
  cleanup,
  colorScheme,
  computed,
  createAnimatedValue,
  effect,
  Image,
  reduceMotion,
  signal,
  Text,
  token,
  View,
} from "nsh";
type TweenRun = { stop: () => void };
import { Icon } from "../../components/ui/icon";
import { t } from "../i18n";
import { C, FONT, MONO } from "../theme";

/* ── inlined from lab/spring ──────────────────────── */
/* ── one spring, for everything that settles ───────────────
   The maths was already on this bench twice, copied by hand:
   Humidity's wheel and Brightness's column both accumulate
   velocity toward a target, damp it, and snap when both the
   delta and the velocity fall under 0.02. Two copies is a
   coincidence; five would be a policy, so it comes out here
   before the elastic blocks are written against it.

   The two shipped copies are deliberately NOT refactored onto
   this. They work, they are tuned, and rewriting the innards
   of two live components to prove a point about duplication
   is how a good afternoon becomes a bad one. This is the one
   new code uses.

   Frames, not milliseconds. `dt` is expressed in sixtieths of
   a second and the damping is RAISED to it rather than
   multiplied by it, so a dropped frame decays the same amount
   of energy as the two frames it replaced. Multiplying is the
   version that makes a spring behave differently on a busy
   page, which is the hardest kind of bug to see.

   The loop parks itself the moment the value has settled.
   CLAUDE.md is not complimentary about the one permanent
   requestAnimationFrame already on this bench and there is no
   case for five more. */

/* 0..100 into the two numbers a spring actually has.

   50 is what Humidity and Brightness were tuned at, which is
   the rule every elastic knob on this bench follows — see
   lab/motion. Turn the panel to the middle and nothing has
   changed.

   Both ends have to be usable, which is what fixes the range:
   at 0 it is slow and heavy and still arrives, at 100 it is
   quick with a visible overshoot, and nowhere in between does
   it ring for longer than it takes to read. */
/* The pair is chosen by DAMPING RATIO and then written back
   as stiffness and decay, because the ratio is the thing a
   person is actually setting and the two numbers on their own
   do not say what they add up to.

     zeta = -ln(d) / (2 * sqrt(k))

   The first version of this ran 0.06..0.26 stiffness against
   0.93..0.74 decay, which reads as a sensible spread and is
   not one: it puts zeta between 0.15 and 0.16 across the
   WHOLE range, so every setting overshot by about sixty per
   cent and the knob only changed how fast it did it. Pull's
   return went 130px past its own resting position and lifted
   the content off the top of the card.

     0   → zeta ~0.85, heavy, arrives without a ring
     50  → zeta ~0.41, near where Humidity and Brightness sit
     100 → zeta ~0.20, lively, two visible rebounds

   Both ends shippable, which is the constraint that fixed the
   numbers rather than taste. */
const springOf = (tune: number) => ({
  /* stiffness: how hard it is pulled toward the target */
  k: 0.08 + (tune / 100) * 0.16,
  /* decay, per frame: how much of the velocity survives */
  d: 0.62 + (tune / 100) * 0.2,
});

/* Map Bencho's 60fps discrete (k, d) pair into NSGo's native
   continuous spring parameters (mass = 1) preserving the exact
   natural frequency and damping ratio zeta = -ln(d) / (2 * sqrt(k)). */
const nativeSpringOf = (tune: number) => {
  const { k, d } = springOf(tune);
  const stiffness = k * 3600;
  const zeta = -Math.log(d) / (2 * Math.sqrt(k));
  const damping = 2 * zeta * Math.sqrt(stiffness);
  return { stiffness, damping, mass: 1 };
};

/* ── inlined from lab/motion ──────────────────────── */
/* ── elastic, as numbers a person can hold ─────────────────
   Several blocks here are the same idea in different clothes:
   something travels, stretches on the way, and overshoots
   when it lands. Their character lives in a duration and in
   one control point of a bezier — which is exactly the kind
   of thing nobody should have to name in order to tune.

   So the outside of every elastic knob is 0..100 and the
   inside is real units, and **50 is always what the component
   was already tuned to**. Turn every knob on the bench to the
   middle and nothing has changed. That is what makes these
   safe to expose: the default is not a number somebody has to
   remember, it is the middle of the slider.

   Both ends have to be shippable, which is the constraint
   that actually shapes these curves. The ranges below stop
   where the effect stops being the thing it is — a bar that
   moves in 40ms still reads as a bar snapping to a slot; one
   that moves in 20ms reads as broken. */

/* How long it takes, slower to faster, as a multiplier on
   whatever the component's own tuned duration is. 0 is a
   little over half again as slow, 100 is two and a half times
   as fast, 50 is exactly 1. */
const rate = (speed: number) => 1.6 - (speed / 100) * 1.2;

/* ══ Carousel ═════════════════════════════════════════════
   Cards on a turntable that drift at rest, give under the
   pointer, and can be swiped round.

   NOTHING EVER LEAVES THE FRAME, and that is the whole
   arrangement. This was a row twice — cards in a line, with
   the ones at the ends either dissolving into a mask or being
   cut by the edge of a box — and both are answers to the same
   question: what happens to a card when it runs out of block?
   A ring does not ask it. The cards go ROUND: out to one
   side, back and small, round to the other side, forward
   again. The furthest a card ever gets is the radius, which
   is a number this component chose, so there is no edge to
   treat and no box to put it in.

   IT IS THEREFORE ENDLESS. A row has a first card and a last
   one and has to decide what to do at each; a ring has
   neither, so the swipe never runs out and never rubber-bands.
   Swipe once and the front card shrinks and goes to the back
   while the next one comes forward — which is the motion he
   described, and it falls out of the geometry rather than
   being animated on top of it.

   THE ANGLE IS NOT TAKEN MODULO ANYTHING. `turn` counts up
   and down without limit and the angle is `(i - turn) * step`.
   Wrapping it to 0..360 would send a card the long way round
   the moment it crossed the seam, which is the one visible bug
   this arrangement can have — the same note the Pro sheet's
   reel carries, for the same reason.

   THREE MOTIONS, THREE ELEMENTS, ONE TRANSFORM EACH. The slot
   carries where the card is on the ring, the floater carries
   the drift, the card carries the tilt. They are nested rather
   than composed into one string because they are owned by
   three different things — the drag, a CSS animation and a
   pair of springs — and a single element cannot be written by
   three authors without one of them losing. */

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/* the card is the PICTURES' own ratio, near enough — 160x226
   is 0.708 against their 2:3, so `cover` trims about six per
   cent off the height. These are photographs with nothing at
   their top or bottom edge, and the card reading as a card
   rather than as a slat is worth the last few rows. */
const CARD_W = 206;
const CARD_H = 292;

/* ── the frame & ring geometry ─────────────────────────── */
const STAGE_W = 540;
const STAGE_H = 348;

const ORBIT = 152;
const DEPTH = 100;
const DEPTH_MAX = 150;
const CORNER = 20;
const FLOAT = 15;
const SINK = 50;
const SETTLE = 50;

/* How far back-of-ring cards rise toward the horizon, so the
   turntable reads with a gentle perspective arc rather than
   as a flat line of overlapping rectangles. */
const LEAN = 34;

/* Drag & flick tuning: PULL pixels move the turntable by one
   slot; TOSS velocity adds up to MOST extra slots on release;
   BASE is the tuned settle duration (ms) at speed = 50. */
const PULL = 140;
const TOSS = 150;
const MOST = 2;
const BASE = 620;

/* Each card carries its own slight resting angle and drift
   period so the turntable never breathes in lockstep. */
const ANGLE = [-4.2, 2.6, -1.4, 3.8, 1.7, -2.9, 2.1];
const PERIOD = [4.7, 5.9, 6.7, 5.3, 7.1, 6.1, 5.5];

/* Cap visible cards on the turntable ring so large queues
   stay legible while still spinning endlessly across every item. */
const MAX_RING_SLOTS = 7;

/* Quart-out curve for the turntable settle glide. */
const out = (t: number) => 1 - (1 - t) ** 4;

/* Where slot `slotIdx` sits on the ring for continuous `turn`. */
function spotOf(slotIdx: number, turn: number, orbit: number, depth: number, ringCount: number) {
  const count = Math.max(1, ringCount);
  const step = (Math.PI * 2) / count;
  const th = (slotIdx - turn) * step;
  const f = (Math.cos(th) + 1) / 2;
  const x = count === 1 ? 0 : Math.sin(th) * orbit;
  const y = count === 1 ? 0 : -(1 - f) * LEAN;
  const minScale = 1 - clamp(depth, 0, DEPTH_MAX) / 200;
  const s = mix(minScale, 1, f);
  const z = Math.round(f * 100);
  return { f, x, y, s, z };
}

function wrapIndex(i: number, n: number): number {
  if (n <= 0) return 0;
  return ((i % n) + n) % n;
}

export interface CarouselShot {
  id: string;
  name: string;
  src: string;
  width?: number;
  height?: number;
  fallbackKind?: "image" | "video" | "figma" | "document";
  format?: string;
  pendingCount?: number;
}

/* Fit each card to its real image aspect ratio inside a balanced stage box
   so wide screenshots, square graphics, and tall posters keep their true proportions. */
function cardDimensions(shot: CarouselShot): { w: number; h: number } {
  if (!shot.width || !shot.height || shot.width <= 0 || shot.height <= 0) {
    return { w: CARD_W, h: CARD_H };
  }
  const ratio = clamp(shot.width / shot.height, 0.48, 2.1);
  const maxW = 304;
  const maxH = 286;
  let w = maxW;
  let h = w / ratio;
  if (h > maxH) {
    h = maxH;
    w = h * ratio;
  }
  return { w: Math.round(w), h: Math.round(h) };
}

export interface CarouselAPI {
  step: (delta: number) => void;
  goTo: (index: number) => void;
}

export interface CarouselProps {
  items: CarouselShot[];
  orbit?: number;
  depth?: number;
  corner?: number;
  floatAmp?: number;
  sink?: number;
  settle?: number;
  stageWidth?: number;
  stageHeight?: number;
  onActiveChange?: (index: number, item: CarouselShot) => void;
  onPressFront?: (item: CarouselShot) => void;
  onReady?: (api: CarouselAPI) => void;
}

/* ── single card on the ring ──────────────────────────────
   THREE MOTIONS, THREE ELEMENTS, ONE TRANSFORM EACH:
     1. Slot    — ring position (translateX, translateY, scale, zIndex)
     2. Floater — ambient organic drift (--lift / --sway)
     3. Card    — pointer-press 3D tilt & sink (perspective, rotateX/Y, scale) */
function CarouselCard(props: {
  slotIdx: number;
  item: CarouselShot;
  turn: () => number;
  ringCount: () => number;
  centerX: () => number;
  centerY: () => number;
  orbit: number;
  depth: number;
  corner: number;
  floatAmp: number;
  sink: number;
  isDragging: () => boolean;
  onBringToFront: (slotIdx: number) => void;
  onPressFront: (item: CarouselShot) => void;
}) {
  const isDark = () => colorScheme() === "dark";
  // Local --ink-rgb mapped to Curio's foreground ink (light/dark)
  const inkRgb = () => (isDark() ? "250, 250, 250" : "24, 24, 27");

  // Element 2 (Floater): native keyframe drift driven by local --lift and --sway
  const driftY = createAnimatedValue(0);
  const driftRot = createAnimatedValue(0);
  const baseAngle = ANGLE[wrapIndex(props.slotIdx, ANGLE.length)];
  const periodMs = Math.round(PERIOD[wrapIndex(props.slotIdx, PERIOD.length)] * 1000);

  effect(() => {
    const liftPx = (props.floatAmp / 15) * 6; // local --lift
    const swayDeg = (props.floatAmp / 15) * 1.6; // local --sway
    if (reduceMotion() || props.floatAmp <= 0) {
      driftY.set(0);
      driftRot.set(baseAngle * 0.45);
      return;
    }
    const yAnim = Animated.keyframes(driftY, {
      keyframes: [-liftPx, liftPx],
      duration: Math.round(periodMs / 2),
      easing: "easeInOut",
      iterations: "infinite",
      direction: "alternate",
    });
    const rAnim = Animated.keyframes(driftRot, {
      keyframes: [baseAngle - swayDeg, baseAngle + swayDeg],
      duration: Math.round(periodMs / 2),
      easing: "easeInOut",
      iterations: "infinite",
      direction: "alternate",
    });
    yAnim.start();
    rAnim.start();
    return () => {
      yAnim.stop();
      rAnim.stop();
    };
  });

  // Element 3 (Card): pointer-press sink & 3D tilt driven by Bencho's springOf(sink)
  const tiltX = createAnimatedValue(0);
  const tiltY = createAnimatedValue(0);
  const pressScale = createAnimatedValue(1);
  const hovered = signal(false);

  const springTo = (rx: number, ry: number, sc: number) => {
    if (reduceMotion()) {
      tiltX.set(rx);
      tiltY.set(ry);
      pressScale.set(sc);
      return;
    }
    const cfg = nativeSpringOf(props.sink);
    void tiltX.spring(rx, cfg);
    void tiltY.spring(ry, cfg);
    void pressScale.spring(sc, cfg);
  };

  const dims = computed(() => cardDimensions(props.item));
  const spot = computed(() => spotOf(props.slotIdx, props.turn(), props.orbit, props.depth, props.ringCount()));
  const isFront = () => spot().f > 0.92;

  const handleCardPressDown = (lx: number, ly: number) => {
    const { w, h } = dims();
    const nx = clamp((lx / w) * 2 - 1, -1, 1);
    const ny = clamp((ly / h) * 2 - 1, -1, 1);
    // Give under the pointer: gentle tilt away from press point + subtle sink
    springTo(-ny * 9, nx * 11, 0.965);
  };

  const handleCardRelease = () => {
    springTo(0, 0, 1);
  };

  const shadowAlphaFront = () => (isDark() ? 0.56 : 0.22);
  const shadowAlphaBack = () => (isDark() ? 0.34 : 0.1);

  return (
    /* 1. Slot — ring position */
    <View
      style={{
        position: "absolute",
        left: Math.round(props.centerX() - dims().w / 2),
        top: Math.round(props.centerY() - dims().h / 2),
        width: dims().w,
        height: dims().h,
        zIndex: spot().z,
        opacity: mix(0.55, 1, spot().f),
        transform: [
          { translateX: spot().x },
          { translateY: spot().y },
          { scale: spot().s },
        ],
      }}
    >
      {/* 2. Floater — ambient drift */}
      <View
        style={{
          width: dims().w,
          height: dims().h,
          transform: [
            { translateY: driftY },
            { rotate: driftRot },
          ],
        }}
      >
        {/* 3. Card — tilt & sink under pointer */}
        <View
          role="button"
          accessibilityLabel={props.item.name}
          onMouseEnter={() => hovered.set(true)}
          onMouseLeave={() => {
            hovered.set(false);
            handleCardRelease();
          }}
          onPressDown={(e) => handleCardPressDown(e.position.x, e.position.y)}
          onPressUp={handleCardRelease}
          onPress={() => {
            if (props.isDragging()) return;
            if (isFront()) {
              props.onPressFront(props.item);
            } else {
              props.onBringToFront(props.slotIdx);
            }
          }}
          style={{
            width: dims().w,
            height: dims().h,
            borderRadius: props.corner,
            overflow: "hidden",
            backgroundColor: C.bg,
            borderWidth: 1,
            borderColor: isFront()
              ? hovered()
                ? `rgba(${inkRgb()}, 0.34)`
                : `rgba(${inkRgb()}, 0.2)`
              : `rgba(${inkRgb()}, 0.1)`,
            cursor: isFront() ? "pointer" : "grab",
            boxShadow: isFront()
              ? `0 22px 48px rgba(0, 0, 0, ${shadowAlphaFront()})`
              : `0 12px 26px rgba(0, 0, 0, ${shadowAlphaBack()})`,
            transform: [
              { perspective: 900 },
              { rotateX: tiltX },
              { rotateY: tiltY },
              { scale: pressScale },
            ],
          }}
        >
          {props.item.src ? (
            <Image
              src={props.item.src}
              accessibilityLabel={props.item.name}
              style={{ width: "100%", height: "100%", objectFit: "cover" }}
            />
          ) : (
            <View
              style={{
                width: "100%",
                height: "100%",
                alignItems: "center",
                justifyContent: "center",
                backgroundColor: C.muted,
                gap: 8,
              }}
            >
              <Icon
                name={
                  props.item.fallbackKind === "video"
                    ? "film"
                    : props.item.fallbackKind === "figma"
                      ? "pen-tool"
                      : "file"
                }
                size={36}
                color={token("muted-foreground")}
              />
              <Text style={{ fontFamily: FONT, fontSize: 12, color: C.text2, paddingHorizontal: 14, numberOfLines: 1 }}>
                {props.item.name}
              </Text>
            </View>
          )}

          {/* Subtle format & pending badge on card bottom */}
          {props.item.format || (props.item.pendingCount ?? 0) > 0 ? (
            <View
              style={{
                position: "absolute",
                left: 10,
                right: 10,
                bottom: 10,
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 6,
              }}
            >
              {props.item.format ? (
                <View
                  style={{
                    paddingHorizontal: 7,
                    paddingVertical: 3,
                    borderRadius: 7,
                    backgroundColor: "rgba(12, 12, 14, 0.72)",
                  }}
                >
                  <Text style={{ fontFamily: MONO, fontSize: 10, fontWeight: "600", color: "#fafafa" }}>
                    {props.item.format}
                  </Text>
                </View>
              ) : (
                <View />
              )}

              {(props.item.pendingCount ?? 0) > 0 ? (
                <View
                  style={{
                    paddingHorizontal: 8,
                    paddingVertical: 3,
                    borderRadius: 999,
                    backgroundColor: "rgba(15, 23, 42, 0.78)",
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 4,
                  }}
                >
                  <Icon name="sparkles" size={10} color="#fbbf24" />
                  <Text style={{ fontFamily: FONT, fontSize: 10, fontWeight: "600", color: "#fafafa" }}>
                    {t("carousel.pendingCount", { count: props.item.pendingCount ?? 0 })}
                  </Text>
                </View>
              ) : null}
            </View>
          ) : null}
        </View>
      </View>
    </View>
  );
}

export function Carousel(props: CarouselProps) {
  const orbit = props.orbit ?? ORBIT;
  const depth = props.depth ?? DEPTH;
  const corner = props.corner ?? CORNER;
  const floatAmp = props.floatAmp ?? FLOAT;
  const sink = props.sink ?? SINK;
  const settle = props.settle ?? SETTLE;
  const stageW = props.stageWidth ?? STAGE_W;
  const stageH = props.stageHeight ?? STAGE_H;

  /* `turn` counts up and down without limit — NEVER modulo anything. */
  const turn = signal(0);
  const dragging = signal(false);

  let pointerDown = false;
  let movedEnough = false;
  let startX = 0;
  let startTurn = 0;
  let lastX = 0;
  let lastT = 0;
  let velocityPxPerSec = 0;
  let activeGlide: TweenRun | null = null;
  let lastNotifiedId = "";

  const stopGlide = () => {
    if (activeGlide) {
      activeGlide.stop();
      activeGlide = null;
    }
  };

  cleanup(() => stopGlide());

  /* Quart-out glide to a target turn; parks itself the moment it lands. */
  const glideTo = (targetTurn: number) => {
    stopGlide();
    const from = turn();
    if (Math.abs(targetTurn - from) < 0.001 || reduceMotion()) {
      turn.set(targetTurn);
      return;
    }
    const distance = Math.max(1, Math.abs(targetTurn - from));
    const dur = Math.max(140, Math.round(BASE * rate(settle) * Math.min(1.35, 0.8 + distance * 0.2)));
    const started = Date.now();
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const tick = () => {
      if (cancelled) return;
      const p = Math.min(1, (Date.now() - started) / Math.max(1, dur));
      turn.set(mix(from, targetTurn, out(p)));
      if (p < 1) {
        timer = setTimeout(tick, 16);
      }
    };
    tick();
    activeGlide = {
      stop: () => {
        cancelled = true;
        if (timer) clearTimeout(timer);
      },
    };
  };

  const stepBy = (delta: number) => {
    const n = props.items.length;
    if (n <= 1) return;
    glideTo(Math.round(turn()) + delta);
  };

  const goToIndex = (targetIdx: number) => {
    const n = props.items.length;
    if (n <= 1) return;
    const curSlot = Math.round(turn());
    const curIdx = wrapIndex(curSlot, n);
    let diff = wrapIndex(targetIdx, n) - curIdx;
    if (diff > n / 2) diff -= n;
    if (diff < -n / 2) diff += n;
    glideTo(curSlot + diff);
  };

  if (props.onReady) {
    props.onReady({ step: stepBy, goTo: goToIndex });
  }

  // Notify parent whenever the front card changes
  effect(() => {
    const list = props.items;
    if (list.length === 0) {
      lastNotifiedId = "";
      return;
    }
    const idx = wrapIndex(Math.round(turn()), list.length);
    const active = list[idx];
    if (active && active.id !== lastNotifiedId) {
      lastNotifiedId = active.id;
      props.onActiveChange?.(idx, active);
    }
  });

  // Visible ring slots: all items when N <= MAX_RING_SLOTS, otherwise a continuous
  // 7-slot turntable window centered on Math.round(turn()) with zero wrap-around seam.
  const visibleSlots = computed(() => {
    const list = props.items;
    const n = list.length;
    if (n === 0) return { ringCount: 1, slots: [] as { slotIdx: number; item: CarouselShot }[] };

    if (n <= MAX_RING_SLOTS) {
      return {
        ringCount: n,
        slots: list.map((item, idx) => ({ slotIdx: idx, item })),
      };
    }

    const center = Math.round(turn());
    const half = Math.floor(MAX_RING_SLOTS / 2);
    const slots: { slotIdx: number; item: CarouselShot }[] = [];
    for (let offset = -half; offset <= half; offset++) {
      const slotIdx = center + offset;
      slots.push({
        slotIdx,
        item: list[wrapIndex(slotIdx, n)],
      });
    }
    return { ringCount: MAX_RING_SLOTS, slots };
  });

  const handlePointerDown = (px: number) => {
    if (props.items.length <= 1) return;
    stopGlide();
    pointerDown = true;
    movedEnough = false;
    startX = px;
    startTurn = turn();
    lastX = px;
    lastT = Date.now();
    velocityPxPerSec = 0;
  };

  const handlePointerMove = (px: number) => {
    if (!pointerDown) return;
    const dx = px - startX;
    if (!movedEnough && Math.abs(dx) > 6) {
      movedEnough = true;
      dragging.set(true);
    }
    if (!movedEnough) return;

    const now = Date.now();
    const dt = Math.max(1, now - lastT);
    const instV = ((px - lastX) / dt) * 1000;
    velocityPxPerSec = velocityPxPerSec * 0.55 + instV * 0.45;
    lastX = px;
    lastT = now;

    // Dragging left advances forward (+turn); dragging right spins backward (-turn)
    turn.set(startTurn - dx / PULL);
  };

  const handlePointerUp = () => {
    if (!pointerDown) return;
    pointerDown = false;
    const wasDragging = movedEnough;
    if (wasDragging) {
      // Throw momentum: flicking adds up to MOST extra slots on release
      const throwSlots = clamp(Math.round(-velocityPxPerSec / (TOSS * 5)), -MOST, MOST);
      glideTo(Math.round(turn()) + throwSlots);
      // Defer clearing dragging slightly so the card's own onPress ignores drag-end clicks
      setTimeout(() => dragging.set(false), 40);
    } else {
      dragging.set(false);
    }
    movedEnough = false;
  };

  const handleBringToFront = (slotIdx: number) => {
    const n = props.items.length;
    if (n <= 1) return;
    if (n <= MAX_RING_SLOTS) {
      const curSlot = Math.round(turn());
      const curMod = wrapIndex(curSlot, n);
      let diff = slotIdx - curMod;
      if (diff > n / 2) diff -= n;
      if (diff < -n / 2) diff += n;
      glideTo(curSlot + diff);
    } else {
      glideTo(slotIdx);
    }
  };

  const actualW = signal(stageW);
  const actualH = signal(stageH);

  return (
    <View
      onLayout={(e) => {
        const w = Math.round(e.bounds.size.width);
        const h = Math.round(e.bounds.size.height);
        if (w > 0 && Math.abs(w - actualW()) >= 2) actualW.set(w);
        if (h > 0 && Math.abs(h - actualH()) >= 2) actualH.set(h);
      }}
      onPressDown={(e) => handlePointerDown(e.pagePosition.x)}
      onMouseMove={(e) => handlePointerMove(e.pagePosition.x)}
      onPressUp={handlePointerUp}
      onMouseLeave={handlePointerUp}
      style={{
        width: "100%",
        maxWidth: stageW,
        height: stageH,
        position: "relative",
        overflow: "visible",
        cursor: dragging() ? "grabbing" : props.items.length > 1 ? "grab" : "default",
      }}
    >
      <Each of={visibleSlots().slots} key={(entry) => `${entry.slotIdx}:${entry.item.id}`}>
        {(entry) => (
          <CarouselCard
            slotIdx={entry().slotIdx}
            item={entry().item}
            turn={turn}
            ringCount={() => visibleSlots().ringCount}
            centerX={() => actualW() / 2}
            centerY={() => actualH() / 2}
            orbit={orbit}
            depth={depth}
            corner={corner}
            floatAmp={floatAmp}
            sink={sink}
            isDragging={dragging}
            onBringToFront={handleBringToFront}
            onPressFront={(shot) => props.onPressFront?.(shot)}
          />
        )}
      </Each>
    </View>
  );
}

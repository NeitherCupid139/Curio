// [INPUT]: 无运行时依赖（纯常量表）
// [OUTPUT]: 导出 MOTION 动效令牌（value 数值 / ms 字符串 / className 类名）、MOTION_LOOP 循环动效时长、三条缓动曲线、贝塞尔数组、AnimatedValue 命名缓动与距离/缩放标尺
// [POS]: components/ui 的动效令牌源，按 transitions.dev 尺度分档：micro 80ms（微反馈）、quick 150ms（弹层/模态关闭、提示出现、点按回弹、勾选点、文本换色）、panel 200ms（侧栏宽度等面板尺寸变化）、fast 250ms（下拉/模态打开、手风琴对称、悬停浮起、开关位移）、shake 280ms（错误抖动）、avatar 320ms（头像组悬停，transitions.dev avatar 配方）、panelClose 350ms（侧滑/抽屉出场）、numberChange 350ms（数值变化微动）、panelOpen 400ms（侧滑/抽屉进场、文本错峰）、fill 500ms（计量/进度填充宽、角标弹出）；staggerMs 40ms 为文本/列表错峰间隔。indicatorMs 280ms 为基座 Tabs 指示层原生 spring 锚点（不由本库设置）。MOTION_LOOP 收纳循环动效时长（状态点呼吸/文字呼吸/进度不定态/骨架呼吸/旋转）。缓动：smoothOut 为表面运动默认，bounce 仅入场弹出，bounceStrong 仅角标/勾选弹出，easeOut 仅提示。各组件时长与缓动一律引此表，禁散落魔法数字。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md

export type BezierEasing = [number, number, number, number];

export interface MotionToken {
  readonly value: number;
  readonly ms: `${number}ms`;
  readonly className: string;
}

function token(value: number, className: string): MotionToken {
  return { value, ms: `${value}ms` as `${number}ms`, className };
}

export const MOTION = {
  /** 微反馈：80ms。 */
  micro: token(80, "duration-80"),
  /** 关闭与微反馈：弹层/模态关闭、提示出现、点按回弹、勾选/单选点弹出、文本换色，150ms。 */
  quick: token(150, "duration-150"),
  /** 面板尺寸变化：侧栏宽度/边距，200ms。 */
  panel: token(200, "duration-200"),
  /** 打开与对称运动：下拉/模态打开、手风琴折叠（双向同值）、开关位移、悬停浮起，250ms。 */
  fast: token(250, "duration-250"),
  /** 错误抖动：表单/输入校验失败的水平抖动，280ms。 */
  shake: token(280, "duration-280"),
  /** 头像组悬停：transitions.dev avatar 配方的按距离衰减上浮，320ms。 */
  avatar: token(320, "duration-320"),
  /** 面板关闭：侧滑/抽屉出场，350ms。 */
  panelClose: token(350, "duration-350"),
  /** 数值变化微动：数值升降的淡入位移，350ms。 */
  numberChange: token(350, "duration-350"),
  /** 面板打开：侧滑/抽屉进场、文本入场，400ms。 */
  panelOpen: token(400, "duration-400"),
  /** 填充宽过渡：计量条/进度条、角标弹出，500ms。 */
  fill: token(500, "duration-500"),
  /** 文本/列表错峰间隔：40ms。 */
  staggerMs: 40,
  /** 基座 Tabs 指示层原生 spring 响应值（280ms，DampingRatio 0.85），仅作对齐锚点。 */
  indicatorMs: "280ms",
  /** 表面运动默认缓动：开闭、滑动、尺寸/位置变化。 */
  smoothOut: "cubic-bezier(0.22, 1, 0.36, 1)",
  /** 入场弹出缓动：勾选/单选点、角标弹出，仅进场用，关闭禁用回弹。 */
  bounce: "cubic-bezier(0.34, 1.36, 0.64, 1)",
  /** 强回弹缓动：徽标/勾选数字的过冲弹出，仅进场用。 */
  bounceStrong: "cubic-bezier(0.34, 3.85, 0.64, 1)",
  /** 提示浮层缓动：tooltip 开闭。 */
  easeOut: "ease-out",
} as const;

/** 循环动效时长（ms）：状态点呼吸、思考文字呼吸、进度不定态、骨架呼吸、旋转。 */
export const MOTION_LOOP = {
  dotPulse: 1200,
  textPulse: 1800,
  indeterminate: 1500,
  skeleton: 2000,
  spin: 1000,
} as const;

/** AnimatedValue.timing/keyframes 的命名字符串缓动（camelCase，与 CSS 的 ease-out 区分）。 */
export const EASE_NAMED = { easeOut: "easeOut" } as const;

/** 缓动曲线数组，供 AnimatedValue.timing/keyframes 使用（与 MOTION 字符串同源）。 */
export const EASE_BEZIER: Record<"smoothOut" | "bounce" | "bounceStrong", BezierEasing> = {
  smoothOut: [0.22, 1, 0.36, 1],
  bounce: [0.34, 1.36, 0.64, 1],
  bounceStrong: [0.34, 3.85, 0.64, 1],
};

/** transitions.dev 位移标尺（px）：微 4、基础 8、文本 12、大幅 30。 */
export const MOTION_DISTANCE = { micro: 4, base: 8, medium: 12, large: 30 } as const;

/** transitions.dev 缩放入场标尺：模态 0.96、下拉 0.97、提示 0.98、关闭 0.99、角标 0.6。 */
export const MOTION_SCALE = { modal: 0.96, dropdown: 0.97, tooltip: 0.98, badge: 0.6 } as const;

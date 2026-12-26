// [INPUT]: 依赖 nsgo 的 Image/View/token 与 Go 注册模块 "kubai"（kubai_bridge.go），依赖 ./icons-data 的 KUBAI_NAMES
// [OUTPUT]: 导出 Icon 组件、iconUri 与图标名表
// [POS]: components/ui 的图标层。主体经 nsgo-icons-kubai Go 包原生渲染（分层上色、阴影高光与 hover 动效由包承载；accent 入参优先，语义色入参作 accent，中性色按 kubai 名哈希轮换官方六色 ICON_ACCENTS）；23 枚功能件（勾/叉/步进/加载/环形进度等，ring-spinner 取自 MIT 开源 n3r4zzurr0/svg-spinners 的 90-ring-with-bg）保留 currentColor 单色 Image 路径；旧 lucide 名经 ALIASES 映射至 kubai 名，外壳盒放宽至整画布居中。所有 ui 组件取图标经此文件，不直接写 SVG。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { cleanup, effect, Image, reduceMotion, signal, token, View } from "nsh";
import { KubaiIcon } from "curio-native";
import { KUBAI_NAMES } from "./icons-data";
import { cn } from "./utils";

/** 1:1 复刻 nsgo-icons-kubai 的 460ms cubic-bezier(.22, 1, .36, 1) 缓动曲线。 */
const KUBAI_DURATION_MS = 460;
function easeKubai(x: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const x1 = 0.22, y1 = 1, x2 = 0.36, y2 = 1;
  const cx = 3 * x1;
  const bx = 3 * (x2 - x1) - cx;
  const ax = 1 - cx - bx;
  const cy = 3 * y1;
  const by = 3 * (y2 - y1) - cy;
  const ay = 1 - cy - by;
  let t = x;
  for (let i = 0; i < 8; i++) {
    const e = ((ax * t + bx) * t + cx) * t - x;
    if (Math.abs(e) < 1e-5) break;
    const d = (3 * ax * t + 2 * bx) * t + cx;
    if (Math.abs(d) < 1e-6) break;
    t -= e / d;
  }
  return ((ay * t + by) * t + cy) * t;
}

/** 功能描边件：须随主题与前景色变化（开关勾、加载弧、步进符等），保留单色描边原文。 */
const EXTRA_PATHS: Record<string, string> = {
  "check": `<svg
  xmlns="http://www.w3.org/2000/svg"
  width="24"
  height="24"
  viewBox="0 0 24 24"
  fill="none"
  stroke="currentColor"
  stroke-width="2"
  stroke-linecap="round"
  stroke-linejoin="round"
>
  <path d="M20 6 9 17l-5-5" />
</svg>
`,
  "box": `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z" /><path d="m3.3 7 8.7 5 8.7-5" /><path d="M12 22V12" /></svg>`,
  "check-bold": `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M5.252 12.7 10.2 18.63 18.748 5.37" /></svg>`,
  "check-check": `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6 7 17l-5-5" /><path d="m22 10-7.5 7.5L13 16" /></svg>`,
  "minus": `<svg
  xmlns="http://www.w3.org/2000/svg"
  width="24"
  height="24"
  viewBox="0 0 24 24"
  fill="none"
  stroke="currentColor"
  stroke-width="2"
  stroke-linecap="round"
  stroke-linejoin="round"
>
  <path d="M5 12h14" />
</svg>
`,
  "minus-bold": `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M5.252 12h13.496" /></svg>`,
  "plus": `<svg
  xmlns="http://www.w3.org/2000/svg"
  width="24"
  height="24"
  viewBox="0 0 24 24"
  fill="none"
  stroke="currentColor"
  stroke-width="2"
  stroke-linecap="round"
  stroke-linejoin="round"
>
  <path d="M5 12h14" />
  <path d="M12 5v14" />
</svg>
`,
  "arrow-up-line": `<svg
  xmlns="http://www.w3.org/2000/svg"
  width="24"
  height="24"
  viewBox="0 0 24 24"
  fill="none"
  stroke="currentColor"
  stroke-width="2.2"
  stroke-linecap="round"
  stroke-linejoin="round"
>
  <path d="m5 12 7-7 7 7" />
  <path d="M12 19V5" />
</svg>
`,
  "x": `<svg
  xmlns="http://www.w3.org/2000/svg"
  width="24"
  height="24"
  viewBox="0 0 24 24"
  fill="none"
  stroke="currentColor"
  stroke-width="2"
  stroke-linecap="round"
  stroke-linejoin="round"
>
  <path d="M18 6 6 18" />
  <path d="m6 6 12 12" />
</svg>
`,
  "chevrons-up-down": `<svg
  xmlns="http://www.w3.org/2000/svg"
  width="24"
  height="24"
  viewBox="0 0 24 24"
  fill="none"
  stroke="currentColor"
  stroke-width="2"
  stroke-linecap="round"
  stroke-linejoin="round"
>
  <path d="m7 15 5 5 5-5" />
  <path d="m7 9 5-5 5 5" />
</svg>
`,
  "loader-circle": `<svg
  xmlns="http://www.w3.org/2000/svg"
  width="24"
  height="24"
  viewBox="0 0 24 24"
  fill="none"
  stroke="currentColor"
  stroke-width="2"
  stroke-linecap="round"
  stroke-linejoin="round"
>
  <path d="M21 12a9 9 0 1 1-6.219-8.56" />
</svg>
`,
  // Adapted from n3r4zzurr0/svg-spinners (MIT): svg-css/90-ring-with-bg.svg (rotation driven by NSGo KeyframesSpin)
  "ring-spinner": `<svg width="24" height="24" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg"><path fill="currentColor" opacity=".25" d="M12,1A11,11,0,1,0,23,12,11,11,0,0,0,12,1Zm0,19a8,8,0,1,1,8-8A8,8,0,0,1,12,20Z"/><path fill="currentColor" d="M10.14,1.16a11,11,0,0,0-9,8.92A1.59,1.59,0,0,0,2.46,12,1.52,1.52,0,0,0,4.11,10.7a8,8,0,0,1,6.66-6.61A1.42,1.42,0,0,0,12,2.69h0A1.57,1.57,0,0,0,10.14,1.16Z"/></svg>`,
  "octagon-alert": `<svg
  xmlns="http://www.w3.org/2000/svg"
  width="24"
  height="24"
  viewBox="0 0 24 24"
  fill="none"
  stroke="currentColor"
  stroke-width="2"
  stroke-linecap="round"
  stroke-linejoin="round"
>
  <path d="M12 16h.01" />
  <path d="M12 8v4" />
  <path d="M15.312 2a2 2 0 0 1 1.414.586l4.688 4.688A2 2 0 0 1 22 8.688v6.624a2 2 0 0 1-.586 1.414l-4.688 4.688a2 2 0 0 1-1.414.586H8.688a2 2 0 0 1-1.414-.586l-4.688-4.688A2 2 0 0 1 2 15.312V8.688a2 2 0 0 1 .586-1.414l4.688-4.688A2 2 0 0 1 8.688 2z" />
</svg>
`,
  "octagon-x": `<svg
  xmlns="http://www.w3.org/2000/svg"
  width="24"
  height="24"
  viewBox="0 0 24 24"
  fill="none"
  stroke="currentColor"
  stroke-width="2"
  stroke-linecap="round"
  stroke-linejoin="round"
>
  <path d="m15 9-6 6" />
  <path d="M2.586 16.726A2 2 0 0 1 2 15.312V8.688a2 2 0 0 1 .586-1.414l4.688-4.688A2 2 0 0 1 8.688 2h6.624a2 2 0 0 1 1.414.586l4.688 4.688A2 2 0 0 1 22 8.688v6.624a2 2 0 0 1-.586 1.414l-4.688 4.688a2 2 0 0 1-1.414.586H8.688a2 2 0 0 1-1.414-.586z" />
  <path d="m9 9 6 6" />
</svg>
`,
  "corner-down-left": `<svg
  xmlns="http://www.w3.org/2000/svg"
  width="24"
  height="24"
  viewBox="0 0 24 24"
  fill="none"
  stroke="currentColor"
  stroke-width="2"
  stroke-linecap="round"
  stroke-linejoin="round"
>
  <path d="M20 4v7a4 4 0 0 1-4 4H4" />
  <path d="m9 10-5 5 5 5" />
</svg>
`,
  "corner-down-right": `<svg
  xmlns="http://www.w3.org/2000/svg"
  width="24"
  height="24"
  viewBox="0 0 24 24"
  fill="none"
  stroke="currentColor"
  stroke-width="2"
  stroke-linecap="round"
  stroke-linejoin="round"
>
  <path d="m15 10 5 5-5 5" />
  <path d="M4 4v7a4 4 0 0 0 4 4h12" />
</svg>
`,
  "separator-horizontal": `<svg
  xmlns="http://www.w3.org/2000/svg"
  width="24"
  height="24"
  viewBox="0 0 24 24"
  fill="none"
  stroke="currentColor"
  stroke-width="2"
  stroke-linecap="round"
  stroke-linejoin="round"
>
  <path d="m16 16-4 4-4-4" />
  <path d="M3 12h18" />
  <path d="m8 8 4-4 4 4" />
</svg>
`,
  "whole-word": `<svg
  xmlns="http://www.w3.org/2000/svg"
  width="24"
  height="24"
  viewBox="0 0 24 24"
  fill="none"
  stroke="currentColor"
  stroke-width="2"
  stroke-linecap="round"
  stroke-linejoin="round"
>
  <circle cx="7" cy="12" r="3" />
  <path d="M10 9v6" />
  <circle cx="17" cy="12" r="3" />
  <path d="M14 7v8" />
  <path d="M22 17v1c0 .5-.5 1-1 1H3c-.5 0-1-.5-1-1v-1" />
</svg>
`,
  "case-sensitive": `<svg
  xmlns="http://www.w3.org/2000/svg"
  width="24"
  height="24"
  viewBox="0 0 24 24"
  fill="none"
  stroke="currentColor"
  stroke-width="2"
  stroke-linecap="round"
  stroke-linejoin="round"
>
  <path d="m2 16 4.039-9.69a.5.5 0 0 1 .923 0L11 16" />
  <path d="M22 9v7" />
  <path d="M3.304 13h6.392" />
  <circle cx="18.5" cy="12.5" r="3.5" />
</svg>
`,
  "upload": `<svg
  xmlns="http://www.w3.org/2000/svg"
  width="24"
  height="24"
  viewBox="0 0 24 24"
  fill="none"
  stroke="currentColor"
  stroke-width="2"
  stroke-linecap="round"
  stroke-linejoin="round"
>
  <path d="M12 3v12" />
  <path d="m17 8-5-5-5 5" />
  <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
</svg>
`,
  "dot": `<svg
  xmlns="http://www.w3.org/2000/svg"
  width="24"
  height="24"
  viewBox="0 0 24 24"
  fill="none"
  stroke="currentColor"
  stroke-width="2"
  stroke-linecap="round"
  stroke-linejoin="round"
>
  <circle cx="12" cy="12" r="1" />
</svg>
`,
  "contrast": `<svg
  xmlns="http://www.w3.org/2000/svg"
  width="24"
  height="24"
  viewBox="0 0 24 24"
  fill="none"
  stroke="currentColor"
  stroke-width="2"
  stroke-linecap="round"
  stroke-linejoin="round"
>
  <circle cx="12" cy="12" r="10" />
  <path d="M12 18a6 6 0 0 0 0-12v12z" />
</svg>
`,

  "panel-top": `<svg
  xmlns="http://www.w3.org/2000/svg"
  width="24"
  height="24"
  viewBox="0 0 24 24"
  fill="none"
  stroke="currentColor"
  stroke-width="2"
  stroke-linecap="round"
  stroke-linejoin="round"
>
  <rect width="18" height="18" x="3" y="3" rx="2" />
  <path d="M3 9h18" />
</svg>
`,
};

/** 旧 lucide 名 → kubai 分层名（调用方名称不变）。 */
const ALIASES: Record<string, string> = {
  "house": "home",
  "ellipsis": "more-horizontal",
  "ellipsis-vertical": "more-vertical",
  "trash-2": "trash",
  "settings-2": "settings",
  "refresh-cw": "rotate-cw",
  "sliders-horizontal": "sliders",
  "smile-plus": "smile",
  "gavel": "hammer",
  "funnel": "filter",
  "grip-horizontal": "grip",
  "grip-vertical": "grip",
  "layout-grid": "grid",
  "maximize-2": "maximize",
  "minimize-2": "minimize",
  "chart-column": "chart-bar",
  "badge-check": "badge-verified",
  "badge-info": "id-badge",
  "panel-left": "sidebar",
  "panel-right": "sidebar",
  "arrow-down-up": "arrow-up-down",
  "send-horizontal": "send",
  "share-2": "share",
  "volume-2": "volume",
  "redo-2": "redo",
  "undo-2": "undo",
  "forward": "redo",
  "corner-up-right": "arrow-up-right",
  "eye-closed": "eye-off",
  "search-check": "search",
};

const KUBAI_SET = new Set(KUBAI_NAMES);

function kubaiNameOf(name: string): string | undefined {
  if (KUBAI_SET.has(name)) return name;
  const target = ALIASES[name];
  return target && KUBAI_SET.has(target) ? target : undefined;
}

/** 官方六色强调色板：上游画廊同款蓝/靛/粉/绿/琥珀 + 红，图标按名哈希轮换取色。 */
export const ICON_ACCENTS: { label: string; hex: string }[] = [
  { label: "蓝", hex: "#5393FF" },
  { label: "靛", hex: "#6366F1" },
  { label: "粉", hex: "#EC4899" },
  { label: "绿", hex: "#10B981" },
  { label: "琥珀", hex: "#F59E0B" },
  { label: "红", hex: "#EF4444" },
];

/** 按 kubai 名确定性取色：同一图标在任何位置同色。 */
function nameAccent(kn: string): string {
  let h = 5381;
  for (let i = 0; i < kn.length; i++) h = ((h * 33) ^ kn.charCodeAt(i)) >>> 0;
  return ICON_ACCENTS[h % ICON_ACCENTS.length].hex;
}

/** 中性前景色令牌：命中者不作 accent，改按名轮换六色（语义色/白字令牌不在此列）。 */
function isNeutralColor(color: string): boolean {
  const c = color.toLowerCase();
  return (
    c === token("foreground").toLowerCase() ||
    c === token("muted-foreground").toLowerCase() ||
    c === token("secondary-foreground").toLowerCase() ||
    c === token("accent-foreground").toLowerCase() ||
    c === token("sidebar-foreground").toLowerCase() ||
    c === token("sidebar-accent-foreground").toLowerCase() ||
    c === token("popover-foreground").toLowerCase() ||
    c === token("card-foreground").toLowerCase()
  );
}

export type IconName = string;

/** 功能描边件在指定颜色下的 data URI（kubai 图标走 Go 原生渲染，不在此列）。 */
export function iconUri(name: string, color: string): string {
  const svg = EXTRA_PATHS[name];
  if (!svg) return "";
  const hex = color.startsWith("#") ? color.slice(0, 7) : color;
  const colored = svg.replaceAll("currentColor", hex);
  return "data:image/svg+xml;utf8," + encodeURIComponent(colored);
}

export function Icon(props: {
  name: string;
  size?: number;
  color?: string;
  class?: string;
  style?: Record<string, unknown>;
  accent?: string;
  hovered?: boolean;
}) {
  const sizeOf = () => props.size ?? 16;
  const knOf = () => kubaiNameOf(props.name);
  const boxOf = () => (sizeOf() * 36) / 31;
  const accentHexOf = () => {
    const kn = knOf();
    if (props.accent) return props.accent;
    if (props.color && !isNeutralColor(props.color)) return props.color;
    return kn ? nameAccent(kn) : token("foreground");
  };
  const selfHovered = signal(false);
  const progress = signal(0);
  let animTimer: ReturnType<typeof setTimeout> | null = null;
  let lastTarget = 0;

  const stopAnim = () => {
    if (animTimer) {
      clearTimeout(animTimer);
      animTimer = null;
    }
  };
  cleanup(stopAnim);

  const animateTo = (on: boolean) => {
    const target = on ? 1 : 2;
    if (target === lastTarget) return;
    if (!on && progress() === 0 && lastTarget === 0) return;
    let cur = progress();
    if (on && cur >= 2) cur = 0;
    else if ((on && cur > 1) || (!on && cur < 1)) cur = 2 - cur;
    lastTarget = target;
    stopAnim();
    if (reduceMotion()) {
      progress.set(on ? 1 : 0);
      return;
    }
    const started = Date.now();
    const tick = () => {
      const k = Math.min(1, (Date.now() - started) / KUBAI_DURATION_MS);
      const val = cur + (target - cur) * easeKubai(k);
      progress.set(k >= 1 && !on ? 0 : val);
      if (k < 1) {
        animTimer = setTimeout(tick, 16);
      } else {
        animTimer = null;
      }
    };
    tick();
  };

  if ("hovered" in props) {
    effect(() => {
      const on = Boolean(props.hovered);
      queueMicrotask(() => animateTo(on));
    });
  }

  return (
    <>
      {EXTRA_PATHS[props.name] ? (
        <Image
          src={iconUri(props.name, props.color ?? token("foreground"))}
          accessibilityLabel=""
          class={props.class}
          style={{ width: sizeOf(), height: sizeOf(), ...(props.style ?? {}) }}
        />
      ) : !knOf() ? (
        <Image src="" accessibilityLabel="" class={props.class} style={{ width: sizeOf(), height: sizeOf(), ...(props.style ?? {}) }} />
      ) : (
        <View
          onMouseEnter={() => {
            if (!("hovered" in props)) {
              selfHovered.set(true);
              animateTo(true);
            }
          }}
          onMouseLeave={() => {
            if (!("hovered" in props)) {
              selfHovered.set(false);
              animateTo(false);
            }
          }}
          class={cn("items-center justify-center", props.class)}
          style={{
            width: sizeOf(),
            height: sizeOf(),
            overflow: "visible",
            ...(props.name === "panel-right" ? { transform: [{ scaleX: -1 }] } : {}),
            ...(props.style ?? {}),
          }}
        >
          <View
            style={{
              position: "absolute",
              left: -((boxOf() - sizeOf()) / 2),
              top: -((boxOf() - sizeOf()) / 2),
              width: boxOf(),
              height: boxOf(),
            }}
          >
            <KubaiIcon
              name={knOf()!}
              size={boxOf()}
              color={accentHexOf()}
              progress={progress()}
              hovered={Boolean(props.hovered || selfHovered())}
            />
          </View>
        </View>
      )}
    </>
  );
}

export function hasIcon(name: string): boolean {
  return Boolean(EXTRA_PATHS[name]) || kubaiNameOf(name) !== undefined;
}

/** 全部图标名（kubai 包全集 + 功能描边件），供图标画廊遍历。 */
export const ICON_NAMES: string[] = [
  ...KUBAI_NAMES,
  ...Object.keys(EXTRA_PATHS).filter((n) => !KUBAI_SET.has(n)),
];

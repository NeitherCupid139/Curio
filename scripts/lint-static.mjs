// 静态门禁（无依赖，node 直接跑）：空回调 + 弹层合规（无 backdrop-blur 遮罩、无布局过渡、进出场配平、overlay 令牌、Select cover=false）+ 动效令牌 + 启动入口 + GEB 地图同构。
// 规则：
//   1. empty-handler：onPress/onSelect/onChange/onSubmit/onQueryChange/onOpenChange 的空回调 `() => {}` 判失败。
//   2. popup-motion-pair：components/ui 内每文件的 StartingClass 出现次数须等于 EndingClass。
//   3. popup-transition-all：popupClass/backdropClass 行含 transition-all 判失败。
//   4. no-backdrop-blur：components/ui 内 backdropClass 禁含 backdrop-blur（避免 macOS AppKit 遮罩抹空主窗内容）。
//   5. partial-transition-style：popupStyle/style 只带 transitionTimingFunction 判失败。
//   6. overlay-token：components/ui 内锚定弹层的 offset/margin 禁数字字面量、placement/align 禁方向字面量，一律引 ./overlay 令牌组。
//   7. select-cover-false：components/ui/select.tsx 必须显式传 cover={false}，避免 macOS 浮层遮挡错位。
//   8. entry-points：App.tsx 挂载 CurioApp 与 DesktopShell，且 nsh.json entry 为 App.tsx。
//   9. dialog-root-class：Dialog 根 View 开放 class。
//  10. composer-unified：ui/Composer 保持换行自适应与聚焦无环。
//  11. claude-counts：根 CLAUDE.md 的目录计数与磁盘实况一致。
//  12. ui-l2-coverage：components/ui/CLAUDE.md 成员清单与目录内 ts/tsx 文件一一对称。
//  13. motion-token：components/ui 代码行禁硬编码时长，一律引 ./motion 令牌。
//  14. top-level-signal-return：组件禁直接 return signal() ? ( JSX )，须包在 <>...</> 内以保持响应式更新。
// 用法：node scripts/lint-static.mjs（仓库根执行；有违例退出码 1 并逐条打印 文件:行号）。
import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

function fromRoot(p) {
  return join(root, p);
}

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    const st = statSync(p);
    if (st.isDirectory()) walk(p, out);
    else if (/\.(tsx|ts)$/.test(name)) out.push(p);
  }
  return out;
}

const findings = [];
const EMPTY = /on(Press|Select|Change|Submit|QueryChange|OpenChange|ValueChange)=\{\(\) => \{\}\}/g;
const PARTIAL_TRANSITION = /(popupStyle|style)=\{\{ transitionTimingFunction:/;
const OVERLAY_NUM = /\b(offset|margin)=\{\d/;
const OVERLAY_DIR = /\b(placement|align)="/;
const TOP_LEVEL_SIGNAL_RETURN = /^\s*return\s+[A-Za-z0-9_.]+\(\)\s*\?\s*\(/;

for (const dir of ["components", "curio"]) {
  for (const file of walk(fromRoot(dir))) {
    const rel = relative(root, file);
    const text = readFileSync(file, "utf8");
    const lines = text.split("\n");

    lines.forEach((line, i) => {
      if (EMPTY.test(line)) {
        EMPTY.lastIndex = 0;
        if (!line.includes("loading")) {
          findings.push(`${rel}:${i + 1} empty-handler 空回调：${line.trim()}`);
        }
      }
      if ((line.includes("popupClass") || line.includes("backdropClass")) && line.includes("transition-all")) {
        findings.push(`${rel}:${i + 1} popup-transition-all 弹层禁布局过渡（改普通 transition + MOTION 档）：${line.trim()}`);
      }
      if (rel.startsWith("components/ui/") && line.includes("backdropClass") && line.includes("backdrop-blur")) {
        findings.push(`${rel}:${i + 1} no-backdrop-blur 遮罩禁使用 backdrop-blur（会抹空 macOS 主窗内容）：${line.trim()}`);
      }
      if (PARTIAL_TRANSITION.test(line)) {
        findings.push(`${rel}:${i + 1} partial-transition-style 半套过渡冲掉类过渡（删此行或三件套同给）：${line.trim()}`);
      }
      if (TOP_LEVEL_SIGNAL_RETURN.test(line)) {
        findings.push(`${rel}:${i + 1} top-level-signal-return 禁直接 return signal() ? (，须包在 <>...</> 内保证响应式重绘：${line.trim()}`);
      }
      if (rel.startsWith("components/ui/") && rel !== "components/ui/overlay.ts") {
        if (OVERLAY_NUM.test(line)) {
          findings.push(`${rel}:${i + 1} overlay-token 定位间距禁数字字面量（引 ./overlay 的 OVERLAY_GAP/OVERLAY_EDGE）：${line.trim()}`);
        }
        if (OVERLAY_DIR.test(line)) {
          findings.push(`${rel}:${i + 1} overlay-token 定位方向禁字面量（引 ./overlay 令牌组）：${line.trim()}`);
        }
      }
    });

    if (rel.startsWith("components/ui/")) {
      const starting = (text.match(/StartingClass/g) ?? []).length;
      const ending = (text.match(/EndingClass/g) ?? []).length;
      if (starting !== ending) {
        findings.push(`${rel} popup-motion-pair 进出场类不配平：StartingClass ×${starting} ≠ EndingClass ×${ending}`);
      }
    }
  }
}

// Select macOS 定位门禁：必须显式 cover={false}。
{
  const rel = "components/ui/select.tsx";
  const text = readFileSync(fromRoot(rel), "utf8");
  if (!text.includes("cover={false}")) {
    findings.push(`${rel} select-cover-false 必须显式传 cover={false}，避免 macOS 浮层覆盖错位`);
  }
}

// 启动入口门禁：App.tsx 挂载 CurioApp 与 DesktopShell，macOS 标题栏显式配置 controlsOffset，nsh.json 指向 App.tsx。
{
  const app = readFileSync(fromRoot("App.tsx"), "utf8");
  if (!app.includes("<CurioApp") || !app.includes("<DesktopShell") || !app.includes("mount(")) {
    findings.push("App.tsx entry-points 默认入口必须挂载 CurioApp 与 DesktopShell");
  }
  if (!app.includes("controlsOffset")) {
    findings.push("App.tsx titlebar-controls-offset macOS 隐藏标题栏须显式声明 controlsOffset 对齐红绿灯");
  }
  const nshCfg = JSON.parse(readFileSync(fromRoot("nsh.json"), "utf8"));
  if (nshCfg.entry !== "App.tsx") {
    findings.push(`nsh.json entry-points entry 应为 App.tsx，当前为 ${nshCfg.entry}`);
  }
  const nativeLib = readFileSync(fromRoot("ext/curio-native/src/lib.rs"), "utf8");
  if (!nativeLib.includes('gpu_renderer("curio/model-viewport"')) {
    findings.push('ext/curio-native/src/lib.rs gpu-3d-renderer 必须注册 nsh-gpu 渲染器 "curio/model-viewport"');
  }
  if (!nativeLib.includes("dismiss_orphan_host_windows")) {
    findings.push("ext/curio-native/src/lib.rs orphan-host-guard 必须保留 dismiss_orphan_host_windows 清理隐式宿主空窗");
  }
  if (!nativeLib.includes("set_dock_visible")) {
    findings.push("ext/curio-native/src/lib.rs dock-visibility 必须保留 set_dock_visible 控制关窗退 Dock");
  }
  const cmdUi = readFileSync(fromRoot("components/ui/command.tsx"), "utf8");
  if (/\.\.\.(commandProps|paletteProps)\s*\}\s*=\s*props/.test(cmdUi)) {
    findings.push("components/ui/command.tsx command-no-rest-destructure 禁解构 props（会冻结响应式 items 导致搜索永远空白）");
  }
  const curioApp = readFileSync(fromRoot("curio/CurioApp.tsx"), "utf8");
  if (/["'](?:shift\+)?cmd\+/.test(curioApp)) {
    findings.push("curio/CurioApp.tsx cross-platform-keymap 快捷键须使用 mod+ 而非 cmd+（保证 Windows Ctrl 生效）");
  }
}

// UI 响应式与图标完整性门禁：禁在 components/ui 顶层冻读 props.children，且所有硬编码 Icon name 必须已注册。
{
  const iconTsx = readFileSync(fromRoot("components/ui/icon.tsx"), "utf8");
  const kubaiRs = readFileSync(fromRoot("ext/curio-native/src/kubai_data.rs"), "utf8");
  const kubaiNames = new Set([...kubaiRs.matchAll(/^\s+"([a-z0-9-]+)"\s*=>\s*Some/gm)].map((m) => m[1]));
  const extraNames = new Set([...iconTsx.matchAll(/^\s+"([a-z0-9-]+)":\s*`<svg/gm)].map((m) => m[1]));
  const aliases = new Map([...iconTsx.matchAll(/^\s+"?([a-z0-9-]+)"?:\s*"([a-z0-9-]+)"/gm)].map((m) => [m[1], m[2]]));
  for (const file of walk(fromRoot("components/ui"))) {
    const rel = relative(root, file);
    const lines = readFileSync(file, "utf8").split("\n");
    lines.forEach((line, i) => {
      if (/^  const\s+child\s*=\s*props\.children\b/.test(line)) {
        findings.push(`${rel}:${i + 1} ui-no-frozen-children 禁在函数顶层冻读 props.children（会破坏 NSH 响应式文本更新）`);
      }
    });
  }
  for (const file of [fromRoot("App.tsx"), ...walk(fromRoot("curio"))]) {
    const rel = relative(root, file);
    const text = readFileSync(file, "utf8");
    for (const m of text.matchAll(/<Icon\s+[^>]*name="([a-z0-9-]+)"/g)) {
      const raw = m[1];
      const resolved = aliases.get(raw) || raw;
      if (!kubaiNames.has(resolved) && !extraNames.has(raw) && !extraNames.has(resolved)) {
        findings.push(`${rel} missing-icon 未知图标名 "${raw}"（未在 kubai_data.rs 或 EXTRA_PATHS/ALIASES 中注册）`);
      }
    }
  }
}

// Dialog 根高度与子槽门禁：Dialog 根 View 可接 class，且 BaseDialog 禁条件卸载 props.children（NSH 下会导致弹层打开空白）。
{
  const dialog = readFileSync(fromRoot("components/ui/dialog.tsx"), "utf8");
  if (!dialog.includes("class?: string") || !dialog.includes("class={props.class}")) {
    findings.push("components/ui/dialog.tsx dialog-root-class Dialog 根 View 未开放 class");
  }
  if (/\{mounted\(\)\s*\?/.test(dialog) || /onClose=\{\(\)\s*=>\s*\{[\s\S]*?mounted\.set\(false\)/.test(dialog)) {
    findings.push("components/ui/dialog.tsx dialog-direct-children 禁在 BaseDialog 内用 mounted 条件包裹 props.children（会导致弹层打开呈现空白）");
  }
}

// Composer 形态门禁：components/ui/composer 保持卡片形态与聚焦无环。
{
  const uiPath = "components/ui/composer.tsx";
  const ui = readFileSync(fromRoot(uiPath), "utf8");
  if (ui.includes("focus-within:ring")) {
    findings.push(`${uiPath} composer-unified 聚焦禁加环，只保留光标`);
  }
  for (const marker of ["rounded-[20px]", "multiline", "showScrollButton", 'role="button"']) {
    if (!ui.includes(marker)) {
      findings.push(`${uiPath} composer-unified 缺结构：${marker}`);
    }
  }
}

// 根地图计数门禁：CLAUDE.md 目录计数与磁盘实况一致。
{
  const rel = "CLAUDE.md";
  const text = readFileSync(fromRoot(rel), "utf8");
  const filesIn = (dir) => readdirSync(fromRoot(dir)).filter((n) => statSync(join(fromRoot(dir), n)).isFile());
  const checks = [
    {
      name: "curio 界面组件",
      re: /curio\/:[^\n]*components\/ (\d+) 个界面组件/,
      actual: () => filesIn("curio/components").filter((n) => n.endsWith(".tsx")).length,
    },
    {
      name: "components/ui tsx 组件",
      re: /components\/ui\/:[^\n]*（(\d+) 个 tsx 组件/,
      actual: () => filesIn("components/ui").filter((n) => n.endsWith(".tsx")).length,
    },
    {
      name: "components/ui 支撑 ts 文件",
      re: /components\/ui\/:[^\n]*\+ (\d+) 个支撑 ts 文件/,
      actual: () => filesIn("components/ui").filter((n) => n.endsWith(".ts")).length,
    },
  ];
  for (const check of checks) {
    const m = text.match(check.re);
    if (!m) {
      findings.push(`${rel} claude-counts 未找到「${check.name}」计数句，门禁失效`);
      continue;
    }
    const claimed = Number(m[1]);
    const actual = check.actual();
    if (claimed !== actual) {
      findings.push(`${rel} claude-counts ${check.name} 计数 ${claimed} ≠ 实况 ${actual}`);
    }
  }
}

// 组件库 L2 覆盖门禁：成员清单与目录内 ts/tsx 文件一一对称。
{
  const rel = "components/ui/CLAUDE.md";
  const text = readFileSync(fromRoot(rel), "utf8");
  const listed = new Set([...text.matchAll(/^  ([A-Za-z0-9._-]+\.(?:tsx|ts)):/gm)].map((m) => m[1]));
  const actual = new Set(readdirSync(fromRoot("components/ui")).filter((n) => /\.(tsx|ts)$/.test(n)));
  for (const n of actual) {
    if (!listed.has(n)) findings.push(`${rel} ui-l2-coverage 缺成员条目：${n}`);
  }
  for (const n of listed) {
    if (!actual.has(n)) findings.push(`${rel} ui-l2-coverage 死成员条目：${n}`);
  }
}

// 动效令牌门禁：components/ui 代码行禁硬编码时长，一律引 ./motion 的 MOTION / MOTION_LOOP。
{
  for (const file of walk(fromRoot("components/ui"))) {
    const rel = relative(root, file);
    if (rel === "components/ui/motion.ts") continue;
    const lines = readFileSync(file, "utf8").split("\n");
    lines.forEach((line, i) => {
      const code = line.trim();
      if (code.startsWith("//") || code.startsWith("*") || code.startsWith("/*")) return;
      if (/\bduration-\d+\b/.test(code)) {
        findings.push(`${rel}:${i + 1} motion-token 类名时长硬编码（引 MOTION.*.className）：${code}`);
      }
      if (/\b(transitionDuration|animationDuration):\s*["']?\d/.test(code)) {
        findings.push(`${rel}:${i + 1} motion-token 内联时长硬编码（引 MOTION.*.ms/value 或 MOTION_LOOP）：${code}`);
      }
      if (rel !== "components/ui/toast.tsx" && /\bduration:\s*\d+/.test(code)) {
        findings.push(`${rel}:${i + 1} motion-token AnimatedValue 时长硬编码（引 MOTION.*.value）：${code}`);
      }
    });
  }
}

if (findings.length > 0) {
  console.error(`静态门禁失败，共 ${findings.length} 条：`);
  for (const f of findings) console.error("  " + f);
  process.exit(1);
}
console.log("静态门禁通过：无空回调、无遮罩 blur、弹层配平与令牌合规、Select cover=false、启动入口与 GEB 地图同构、动效令牌统一。");

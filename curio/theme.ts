// [INPUT]: 依赖 nsgo 的 colorScheme/setColorScheme/signal/token 与 ./themes 的 CURIO_THEMES/getThemePreset/themeToJSON
// [OUTPUT]: 导出 C（响应式多主题双模式语义令牌）、FONT、MONO、colorSchemeMode、themeId、activeThemePreset、activeThemeJSON、applyColorSchemeMode 与 applyThemeId
// [POS]: curio/ 的主题令牌与运行时状态层。默认 neutral 主题与根 theme.yaml 完全一致，切换任意主题后 C getter 与 ThemeScope 同步响应。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { colorScheme, setColorScheme, setTheme, signal, token } from "nsh";
import { getThemePreset, themeToJSON, type ColorSchemeMode, type ThemeId, type ThemePalette, type ThemePreset } from "./themes";

export const colorSchemeMode = signal<ColorSchemeMode>("system");
export const themeId = signal<ThemeId>("neutral");

export function activeThemePreset(): ThemePreset {
  return getThemePreset(themeId());
}

export function activeThemeJSON(): string {
  return themeToJSON(activeThemePreset());
}

export function applyColorSchemeMode(mode: ColorSchemeMode) {
  colorSchemeMode.set(mode);
  setColorScheme(mode);
}

export function applyThemeId(id: string | undefined) {
  const preset = getThemePreset(id);
  themeId.set(preset.id);
  try {
    if (preset.id === "neutral") {
      setTheme(null);
    } else {
      const parsed = JSON.parse(themeToJSON(preset)) as {
        light: Record<string, string>;
        dark: Record<string, string>;
      };
      setTheme({
        cssVars: {
          theme: { radius: "10px" },
          light: parsed.light,
          dark: parsed.dark,
        },
      });
    }
  } catch {
    setTheme(null);
  }
}

function currentPalette(): ThemePalette {
  const preset = activeThemePreset();
  return colorScheme() === "dark" ? preset.dark : preset.light;
}

function role(name: keyof ThemePalette): string {
  if (themeId() === "neutral" && name !== "text3" && name !== "text4" && name !== "borderLight") {
    return token(name as never);
  }
  return currentPalette()[name];
}

export const C = {
  get bg() {
    return role("background");
  },
  get sidebar() {
    return role("sidebar");
  },
  get card() {
    return role("card");
  },
  get fill() {
    return role("accent");
  },
  get text() {
    return role("foreground");
  },
  get text2() {
    return role("muted-foreground");
  },
  get text3() {
    return role("text3");
  },
  get text4() {
    return role("text4");
  },
  get border() {
    return role("border");
  },
  get borderLight() {
    return role("borderLight");
  },
  get hover() {
    return role("accent");
  },
  get press() {
    return role("input");
  },
  get active() {
    return role("accent");
  },
  get accent() {
    return role("info");
  },
  get success() {
    return role("success");
  },
  get warning() {
    return role("warning");
  },
  get red() {
    return role("destructive");
  },
  get muted() {
    return role("muted");
  },
};

export const FONT = "PingFang SC";
export const MONO = 'ui-monospace, "SF Mono", Menlo, Consolas, monospace';

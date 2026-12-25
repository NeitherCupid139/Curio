// [INPUT]: 依赖 nsgo 的 signal、curio/native 的 loadLocaleDict 与 ./themes 的 ThemeId
// [OUTPUT]: 导出 Locale、I18nKey、LOCALE_OPTIONS、locale、normalizeLocale、applyLocale、t、themeDisplayName、providerPresetLabel；按当前语言单份按需加载词典
// [POS]: curio/ 的多语言国际化核心层，支持简中（zh-CN）、繁中（zh-TW）、英语（en）、日语（ja）与韩语（ko），仅在 JS 堆常驻当前语言 1 份字典以压缩待机内存。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { loadLocaleDict } from "./native";
import { signal } from "nsh";
import type { ThemeId } from "./themes";

export type Locale = "zh-CN" | "zh-TW" | "en" | "ja" | "ko";
export type I18nKey = string;

export const LOCALE_OPTIONS: { value: Locale; label: string }[] = [
  { value: "zh-CN", label: "简体中文" },
  { value: "zh-TW", label: "繁體中文" },
  { value: "en", label: "English" },
  { value: "ja", label: "日本語" },
  { value: "ko", label: "한국어" },
];

export const locale = signal<Locale>("zh-CN");

export function normalizeLocale(raw?: string): Locale {
  if (raw === "zh-TW" || raw === "en" || raw === "ja" || raw === "ko" || raw === "zh-CN") {
    return raw;
  }
  return "zh-CN";
}

type Dict = Record<string, string>;

let activeLocaleKey: Locale | null = null;
let activeDict: Dict = {};

function ensureDict(loc: Locale): Dict {
  if (activeLocaleKey === loc) {
    return activeDict;
  }
  try {
    const raw = loadLocaleDict(loc);
    activeDict = raw ? (JSON.parse(raw) as Dict) : {};
  } catch {
    activeDict = {};
  }
  activeLocaleKey = loc;
  return activeDict;
}

export function applyLocale(next: string | undefined) {
  const norm = normalizeLocale(next);
  ensureDict(norm);
  locale.set(norm);
}

export function t(key: I18nKey, vars?: Record<string, string | number>): string {
  const dict = ensureDict(locale());
  let msg = dict[key] ?? key;
  if (vars) {
    for (const [k, v] of Object.entries(vars)) {
      msg = msg.replaceAll(`{${k}}`, String(v));
    }
  }
  return msg;
}

export function themeDisplayName(id: ThemeId, fallback: string): string {
  const dict = ensureDict(locale());
  return dict[`theme.${id}`] ?? fallback;
}

export function providerPresetLabel(id: string, fallback: string): string {
  const dict = ensureDict(locale());
  return dict[`provider.${id}`] ?? fallback;
}

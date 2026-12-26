// [INPUT]: 依赖 ../../assets/locales/*.json（打包进 QuickJS bundle）
// [OUTPUT]: 导出 loadLocaleDict、providerIconUri（纯 NSH/TS 静态资源访问，零 Go/Rust embed）
// [POS]: curio/native 的五语词典与 AI 服务商图标读取层。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import en from "../../assets/locales/en.json";
import ja from "../../assets/locales/ja.json";
import ko from "../../assets/locales/ko.json";
import zhCN from "../../assets/locales/zh-CN.json";
import zhTW from "../../assets/locales/zh-TW.json";
import providerIcons from "../../assets/locales/provider_icons.json";

const DICTS: Record<string, Record<string, string>> = {
  en: en as Record<string, string>,
  ja: ja as Record<string, string>,
  ko: ko as Record<string, string>,
  "zh-CN": zhCN as Record<string, string>,
  "zh-TW": zhTW as Record<string, string>,
};

type IconEntry = string | { light?: string; dark?: string };
const ICON_MAP = providerIcons as Record<string, IconEntry>;

export function loadLocaleDictObj(loc: string): Record<string, string> {
  return DICTS[loc] ?? DICTS["zh-CN"] ?? {};
}

export function loadLocaleDict(loc: string): string {
  return JSON.stringify(loadLocaleDictObj(loc));
}

export function providerIconUri(providerId: string, dark: boolean): string {
  const entry = ICON_MAP[providerId];
  if (!entry) return "";
  if (typeof entry === "string") return entry;
  return (dark ? entry.dark : entry.light) ?? entry.light ?? entry.dark ?? "";
}

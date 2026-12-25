// [INPUT]: 无依赖，纯字符串工具
// [OUTPUT]: 导出 cn 类名拼接函数
// [POS]: components/ui 的基础层。所有组件文件以此拼接变体类名。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md

type ClassPart = string | false | null | undefined;

/** 拼接类名，跳过 falsy 部分。 */
export function cn(...parts: ClassPart[]): string {
  return parts.filter(Boolean).join(" ");
}

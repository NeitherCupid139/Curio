// [INPUT]: 依赖 curio/native 的 providerIconUri（图标资源位于 Go 端只读 embed，仅设置页按需读取，后台待机可释放）
// [OUTPUT]: 导出 providerIconUri（按服务商 ID 与明暗主题返回对应品牌图标 data URI）
// [POS]: curio/ 的 AI 服务商图标资源桥接层，供 AISettingsPanel 与 OnboardingOverlay 懒加载渲染品牌图标，零 JS 堆静态常驻。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { providerIconUri as providerIconUriNative } from "./native";

export function providerIconUri(providerId: string, dark: boolean): string {
  if (!providerId) return "";
  try {
    return providerIconUriNative(providerId, dark) || "";
  } catch {
    return "";
  }
}

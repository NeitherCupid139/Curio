// [INPUT]: 依赖 nsh 的 View 与 JSX 类型
// [OUTPUT]: 导出 ThemeScope（纯 TSX 包装器，取代原 Go curio/theme 桥接组件）
// [POS]: curio/native 的主题作用域薄壳；主题配色由 curio/theme.ts 响应式 C 代理与 nsh.json theme 令牌共同驱动。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { View, type JSX } from "nsh";

export function ThemeScope(props: {
  themeJson?: string;
  themeJSON?: string;
  class?: string;
  style?: Record<string, unknown>;
  children?: JSX.Element;
}) {
  return (
    <View class={props.class ?? "flex-1"} style={props.style}>
      {props.children}
    </View>
  );
}

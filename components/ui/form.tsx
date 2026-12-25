// [INPUT]: 依赖 nsgo 的 View，依赖 ./utils
// [OUTPUT]: 导出 Form 组件
// [POS]: components/ui 的表单容器。承载一组 Field，提交动作由调用方接管。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { View, type JSX } from "nsh";
import { cn } from "./utils";

export function Form(props: { class?: string; children?: JSX.Element; onSubmit?: () => void }) {
  return <View class={cn(props.class)}>{props.children}</View>;
}

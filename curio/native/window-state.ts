// [INPUT]: 依赖 nsh 的 signal 与 nsh/desktop 的 Window
// [OUTPUT]: 导出 mainWindowHidden、hideMainWindow、focusMainWindow 与 isMainWindowInBackground（主窗口关闭隐藏或处于后台/最小化时返回 true）
// [POS]: curio/native 的主窗口显示/隐藏与前后台状态控制器，供 App.tsx 与 desktop-shell.tsx 共享。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { signal } from "nsh";
import { Window } from "nsh/desktop";

export const mainWindowHidden = signal(false);

export function hideMainWindow(): void {
  mainWindowHidden.set(true);
  Window.get("main")?.hide();
}

export function focusMainWindow(): void {
  mainWindowHidden.set(false);
  const win = Window.get("main");
  if (win) {
    win.show();
    win.focus();
  }
}

export function isMainWindowInBackground(): boolean {
  if (mainWindowHidden()) return true;
  const main = Window.get("main");
  if (!main) return true;
  const st = main.state();
  if (!st) return false;
  return !st.visible || st.minimized || !st.focused;
}

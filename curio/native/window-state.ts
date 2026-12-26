// [INPUT]: 依赖 nsh 的 signal、nsh/desktop 的 Window 与 curio-native 的 CurioNative（dismissOrphanHostWindows / setDockVisible / trimMemory）
// [OUTPUT]: 导出 DroppedPayload、mainWindowHidden、dismissOrphanHostWindows、hideMainWindow、focusMainWindow、isMainWindowInBackground 与桌面壳层动作桥接
// [POS]: curio/native 的主窗口显示/隐藏、Dock 显隐切换、后台内存回收、隐式宿主空窗清理与拖拽入库动作控制器，供 App.tsx 与 desktop-shell.tsx 共享。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { signal } from "nsh";
import { Window } from "nsh/desktop";
import { CurioNative } from "curio-native";

export interface DroppedFileEntry {
  file: File | null;
  name: string;
  type: string;
  size: number;
  status: "read" | "tooLarge";
}

export interface DroppedPayload {
  uris?: string[];
  links?: string[];
  files?: DroppedFileEntry[];
}

export const mainWindowHidden = signal(false);

export function dismissOrphanHostWindows(): void {
  CurioNative.dismissOrphanHostWindows();
}

function scheduleOrphanSweep(): void {
  dismissOrphanHostWindows();
  queueMicrotask(dismissOrphanHostWindows);
  setTimeout(dismissOrphanHostWindows, 16);
}

// Neutralize NSH 0.11's implicit borderless 1200x800 host window on startup so
// macOS reopen never flashes or leaves a blank white rectangle behind.
scheduleOrphanSweep();

export function hideMainWindow(): void {
  mainWindowHidden.set(true);
  Window.get("main")?.hide();
  scheduleOrphanSweep();
  // Wait one beat for AppKit orderOut to settle, then switch to Accessory and trim caches
  // so Curio stays ultra-lightweight in the menu bar & drag drop capsule mode.
  setTimeout(() => {
    if (mainWindowHidden()) {
      CurioNative.setDockVisible(false);
      CurioNative.trimMemory();
    }
  }, 60);
}

export function focusMainWindow(): void {
  mainWindowHidden.set(false);
  CurioNative.setDockVisible(true);
  dismissOrphanHostWindows();
  const win = Window.get("main");
  if (win) {
    win.show();
    win.focus();
    setTimeout(() => {
      if (!mainWindowHidden()) {
        Window.get("main")?.focus();
      }
    }, 40);
  }
  scheduleOrphanSweep();
}

export function isMainWindowInBackground(): boolean {
  if (mainWindowHidden()) return true;
  const main = Window.get("main");
  if (!main) return true;
  const st = main.state();
  if (!st) return false;
  return !st.visible || st.minimized || !st.focused;
}

export interface AppMenuActions {
  openSettings: (tab?: "vlm" | "library") => void;
  openImport: () => void;
  openQuickJump: () => void;
  toggleSidebar: () => void;
  importDroppedUris: (uris: string[]) => Promise<number>;
  importDroppedPayload: (payload: DroppedPayload) => Promise<number>;
  importFromClipboard: () => Promise<number>;
  captureScreenRegion: () => Promise<number>;
  importLocalFiles: () => Promise<number>;
}

let appMenuActions: AppMenuActions | null = null;
export const pendingUpdateCheck = signal(0);

export function registerAppMenuActions(actions: AppMenuActions): void {
  appMenuActions = actions;
}

export async function runStoreDropImport(uris: string[]): Promise<number> {
  return (await appMenuActions?.importDroppedUris(uris)) ?? 0;
}

export async function runStoreDropPayload(payload: DroppedPayload): Promise<number> {
  return (await appMenuActions?.importDroppedPayload(payload)) ?? 0;
}

export async function runStoreClipboardImport(): Promise<number> {
  return (await appMenuActions?.importFromClipboard()) ?? 0;
}

export async function runStoreCaptureRegion(): Promise<number> {
  return (await appMenuActions?.captureScreenRegion()) ?? 0;
}

export async function runStorePickFiles(): Promise<number> {
  return (await appMenuActions?.importLocalFiles()) ?? 0;
}

export function requestOpenSettings(tab: "vlm" | "library" = "library"): void {
  focusMainWindow();
  appMenuActions?.openSettings(tab);
}

export function requestCheckUpdates(): void {
  focusMainWindow();
  appMenuActions?.openSettings("library");
  pendingUpdateCheck.update((n) => n + 1);
}

export function requestOpenImport(): void {
  focusMainWindow();
  appMenuActions?.openImport();
}

export function requestQuickJump(): void {
  focusMainWindow();
  appMenuActions?.openQuickJump();
}

export function requestToggleSidebar(): void {
  focusMainWindow();
  appMenuActions?.toggleSidebar();
}

// [INPUT]: 依赖 nsh 的 signal/Text/View/token
// [OUTPUT]: 导出 ToastProvider 与 toastManager 单例（纯 NSH TSX 实现，无 nsh/ui 依赖）
// [POS]: components/ui 的通知门面。Provider 挂载全局浮层栈；相同内容复用同一 ID 并自动定时收起。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { signal, Text, token, View, type JSX } from "nsh";

export type ToastType = "plain" | "info" | "success" | "warning" | "error" | "loading";

export interface ToastOptions {
  id?: string;
  title: string;
  description?: string;
  type?: ToastType;
  actionLabel?: string;
  duration?: number;
}

export type ToastPosition = "bottom-right" | "bottom-left" | "top-right" | "top-left" | "bottom-center" | "top-center";

interface ToastEntry extends ToastOptions {
  id: string;
}

const entries = signal<ToastEntry[]>([]);
const timers = new Map<string, ReturnType<typeof setTimeout>>();
let counter = 0;

function keyOf(options: ToastOptions): string {
  return options.id ?? [options.type ?? "plain", options.title, options.description ?? ""].join("\u0000");
}

class ToastManager {
  async add(options: ToastOptions): Promise<string> {
    const existing = entries().find((e) => keyOf(e) === keyOf(options));
    const id = existing?.id ?? options.id ?? `curio-toast-${++counter}`;
    const entry: ToastEntry = { ...options, id };
    entries.update((list) => {
      const idx = list.findIndex((e) => e.id === id);
      if (idx >= 0) {
        const next = list.slice();
        next[idx] = entry;
        return next;
      }
      return [...list.slice(-3), entry];
    });
    const prev = timers.get(id);
    if (prev) clearTimeout(prev);
    const ms = options.duration ?? 4000;
    if (ms > 0) {
      timers.set(
        id,
        setTimeout(() => this.close(id), ms),
      );
    }
    return id;
  }
  close(id: string) {
    const prev = timers.get(id);
    if (prev) {
      clearTimeout(prev);
      timers.delete(id);
    }
    entries.update((list) => list.filter((e) => e.id !== id));
  }
  closeAll() {
    for (const t of timers.values()) clearTimeout(t);
    timers.clear();
    entries.set([]);
  }
  success(title: string, description?: string) {
    return this.add({ title, description, type: "success" });
  }
  error(title: string, description?: string) {
    return this.add({ title, description, type: "error" });
  }
  info(title: string, description?: string) {
    return this.add({ title, description, type: "info" });
  }
  warning(title: string, description?: string) {
    return this.add({ title, description, type: "warning" });
  }
  loading(title: string, description?: string) {
    return this.add({ title, description, type: "loading", duration: 0 });
  }
}

export const toastManager = new ToastManager();

function accentFor(type?: ToastType): string {
  switch (type) {
    case "success":
      return token("success");
    case "error":
      return token("destructive");
    case "warning":
      return token("warning");
    case "info":
      return token("info");
    default:
      return token("foreground");
  }
}

export function ToastProvider(props: { position?: ToastPosition; children?: JSX.Element }) {
  const pos = props.position ?? "bottom-right";
  const top = pos.startsWith("top");
  const right = pos.endsWith("right");
  const center = pos.endsWith("center");

  return (
    <View class="flex-1">
      {props.children}
      <View
        style={{
          position: "absolute",
          top: top ? 18 : undefined,
          bottom: top ? undefined : 18,
          right: right ? 18 : undefined,
          left: !right && !center ? 18 : center ? 0 : undefined,
          alignItems: center ? "center" : right ? "flex-end" : "flex-start",
          gap: 8,
        }}
      >
        {entries().map((item) => (
          <View
            onPress={() => toastManager.close(item.id)}
            style={{
              minWidth: 220,
              maxWidth: 360,
              paddingHorizontal: 14,
              paddingVertical: 10,
              borderRadius: 12,
              backgroundColor: token("popover"),
              borderWidth: 1,
              borderColor: token("border"),
              gap: 2,
            }}
          >
            <Text style={{ fontSize: 13, fontWeight: "600", color: accentFor(item.type) }}>
              {item.title}
            </Text>
            {item.description ? (
              <Text style={{ fontSize: 12, color: token("muted-foreground") }}>
                {item.description}
              </Text>
            ) : null}
          </View>
        ))}
      </View>
    </View>
  );
}

// [INPUT]: 依赖 nsgo 的 View/Text 与 context，依赖 ./utils
// [OUTPUT]: 导出 Tabs/TabsList/TabsTab(TabsTrigger)/TabsPanel(TabsContent) 与 TabsSize/TabsVariant 类型
// [POS]: components/ui 的标签页。default 用胶囊轨道与胶囊指示层（280ms 弹性滑移、sm/5 投影），text 为纯文字切换（无指示层、无悬停）；文字色 200ms 过渡，选中态由组值驱动。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { context, signal, Text, View, type JSX } from "nsh";
import { Tab as BaseTab, Tabs as BaseTabs } from "nsh/base";
import { cn } from "./utils";
import { MOTION } from "./motion";

export type TabsVariant = "default" | "text";
export type TabsSize = "sm" | "default" | "lg";

interface TabsState {
  valueOf: () => string | undefined;
  onChange?: (value: string) => void;
  variantOf: () => TabsVariant;
  sizeOf: () => TabsSize;
}

const TabsCtx = context<TabsState>({ valueOf: () => undefined, variantOf: () => "default", sizeOf: () => "default" });

const ITEM_SIZE: Record<TabsSize, string> = {
  default: "h-[30px] px-[9px] text-sm",
  lg: "h-[34px] px-[11px] text-sm",
  sm: "h-[26px] px-[7px] text-sm",
};

const INDICATOR_CLASS: Record<TabsVariant, string> = {
  default: "inset-y-0.5 rounded-full bg-background shadow-[0_1px_3px_0_rgba(0,0,0,0.05),0_1px_2px_-1px_rgba(0,0,0,0.05)] dark:bg-input",
  text: "hidden",
};

export function Tabs(props: {
  value?: string;
  defaultValue?: string;
  onChange?: (value: string) => void;
  class?: string;
  children?: JSX.Element;
}) {
  const internal = signal(props.defaultValue);
  const change = (v: string) => {
    internal.set(v);
    props.onChange?.(v);
  };
  return (
    <TabsCtx.Provider value={{ valueOf: () => props.value ?? internal(), onChange: change, variantOf: () => "default", sizeOf: () => "default" }}>
      <View class={cn("flex flex-col gap-2", props.class)}>{props.children}</View>
    </TabsCtx.Provider>
  );
}

export function TabsList(props: {
  variant?: TabsVariant;
  size?: TabsSize;
  class?: string;
  children?: JSX.Element;
}) {
  const outer = TabsCtx();
  const variant = () => props.variant ?? "default";
  const listState: TabsState = {
    valueOf: outer.valueOf,
    onChange: outer.onChange,
    variantOf: () => props.variant ?? "default",
    sizeOf: () => props.size ?? "default",
  };
  return (
    <TabsCtx.Provider value={listState}>
      <BaseTabs
        class={cn(
          "relative z-0 flex w-auto items-center justify-center gap-x-0.5",
          props.class,
        )}
        classList={{ "rounded-full bg-muted p-0.5": variant() === "default" }}
        indicatorClass={INDICATOR_CLASS[variant()]}
      >
        {props.children}
      </BaseTabs>
    </TabsCtx.Provider>
  );
}

export interface TabsTabProps {
  value: string;
  disabled?: boolean;
  size?: TabsSize;
  class?: string;
  testID?: string;
  children?: JSX.Element;
}

export function TabsTab(props: TabsTabProps) {
  const ctx = TabsCtx();
  const isSelected = () => ctx.valueOf() === props.value;
  const variantOf = () => ctx.variantOf();
  const sizeOf = () => props.size ?? ctx.sizeOf();
  const renderChild = () => {
    const child = props.children;
    if (typeof child === "string" || typeof child === "number") {
      return (
        <Text
          class="font-medium text-sm transition-colors"
          classList={{
            "text-foreground": isSelected(),
            "text-muted-foreground/72 hover:text-muted-foreground": !isSelected() && variantOf() !== "text",
            "text-muted-foreground": !isSelected() && variantOf() === "text",
          }}
        >
          {String(child)}
        </Text>
      );
    }
    return child;
  };
  return (
    <BaseTab
      selected={isSelected()}
      disabled={props.disabled}
      testID={props.testID}
      onPress={() => {
        if (!props.disabled) ctx.onChange?.(props.value);
      }}
      class={cn(
        "relative z-10 flex shrink-0 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-full border border-transparent font-medium outline-none transition-colors selected:text-foreground",
        variantOf() === "text"
          ? "text-muted-foreground"
          : "text-muted-foreground/72 hover:text-muted-foreground",
        props.disabled && "pointer-events-none opacity-64",
        props.class,
      )}
      classList={{
        [ITEM_SIZE[sizeOf()]]: true,
      }}
      style={{
        transitionProperty: "color",
        transitionDuration: MOTION.quick.ms,
        transitionTimingFunction: "ease-in-out",
      }}
    >
      {renderChild()}
    </BaseTab>
  );
}

export const TabsTrigger = TabsTab;

export function TabsPanel(props: { value: string; class?: string; children?: JSX.Element }) {
  const ctx = TabsCtx();
  const isActive = () => ctx.valueOf() === props.value;
  return (
    <View class={cn("flex-1", props.class)} classList={{ hidden: !isActive() }}>
      {props.children}
    </View>
  );
}

export const TabsContent = TabsPanel;

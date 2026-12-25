// [INPUT]: 依赖 nsgo/base 的 Accordion/AccordionItem/AccordionTrigger/AccordionPanel，依赖 nsgo 的 View/Text/signal/context/token 与 ./icon、./utils
// [OUTPUT]: 导出 Accordion/AccordionItem/AccordionTrigger/AccordionPanel(AccordionContent)
// [POS]: components/ui 的折叠组。每项底边线，触发行 16px 纵距；面板走原生 Reveal 布局弹簧展开/收起，触发行按下缩至 99%（150ms），展开箭头 250ms smoothOut 旋转 180°。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { context, signal, Text, token, View, type JSX } from "nsh";
import {
  Accordion as BaseAccordion,
  AccordionItem as BaseAccordionItem,
  AccordionPanel as BaseAccordionPanel,
  AccordionTrigger as BaseAccordionTrigger,
} from "nsh/base";
import { Icon } from "./icon";
import { cn } from "./utils";
import { MOTION } from "./motion";

interface AccordionState {
  isOpen: (v: string) => boolean;
}

const AccordionCtx = context<AccordionState>({ isOpen: () => false });
const ItemCtx = context<string>("");

export function Accordion(props: {
  value?: string[];
  defaultValue?: string[];
  multiple?: boolean;
  disabled?: boolean;
  class?: string;
  testID?: string;
  onChange?: (value: string[]) => void;
  children?: JSX.Element;
}) {
  const internal = signal<string[]>(props.defaultValue ?? []);
  const valueOf = () => props.value ?? internal();
  return (
    <AccordionCtx.Provider value={{ isOpen: (v) => valueOf().includes(v) }}>
      <BaseAccordion
        class={cn(props.class)}
        testID={props.testID}
        value={valueOf()}
        multiple={props.multiple}
        disabled={props.disabled}
        onChange={(e) => {
          internal.set(e.value);
          props.onChange?.(e.value);
        }}
      >
        {props.children}
      </BaseAccordion>
    </AccordionCtx.Provider>
  );
}

export function AccordionItem(props: { value: string; disabled?: boolean; class?: string; children?: JSX.Element }) {
  return (
    <ItemCtx.Provider value={props.value}>
      <BaseAccordionItem
        value={props.value}
        disabled={props.disabled}
        class={cn("border-b border-border last:border-b-0", props.class)}
      >
        {props.children}
      </BaseAccordionItem>
    </ItemCtx.Provider>
  );
}

export function AccordionTrigger(props: { class?: string; children?: JSX.Element }) {
  const isOpen = () => AccordionCtx().isOpen(ItemCtx());
  return (
    <BaseAccordionTrigger
      class={cn(
        "flex flex-1 cursor-pointer flex-row items-start justify-between gap-4 rounded-md py-4 text-left font-medium text-sm outline-none transition-all focus-visible:ring-[3px] focus-visible:ring-ring active:scale-[0.99] disabled:pointer-events-none disabled:opacity-64",
        MOTION.quick.className,
        props.class,
      )}
    >
      {typeof props.children === "string" || typeof props.children === "number" ? (
        <Text class="font-medium text-foreground text-sm">{String(props.children)}</Text>
      ) : (
        props.children
      )}
      <View
        style={{
          transform: [{ translateY: 2 }, { rotate: isOpen() ? "180deg" : "0deg" }],
          opacity: 0.8,
          transitionProperty: "transform",
          transitionDuration: MOTION.fast.ms,
          transitionTimingFunction: MOTION.smoothOut,
        }}
      >
        <Icon name="chevron-down" size={16} color={token("foreground")} />
      </View>
    </BaseAccordionTrigger>
  );
}

export function AccordionPanel(props: { class?: string; children?: JSX.Element }) {
  return (
    <BaseAccordionPanel reveal class="text-sm text-muted-foreground">
      <View class={cn("pt-0 pb-4", props.class)}>{props.children}</View>
    </BaseAccordionPanel>
  );
}

export const AccordionContent = AccordionPanel;

// [INPUT]: 依赖 nsgo/base 的 Accordion/AccordionItem/AccordionTrigger/AccordionPanel，依赖 nsgo 的 View 与 signal，依赖 ./utils
// [OUTPUT]: 导出 Collapsible/CollapsibleTrigger/CollapsiblePanel(CollapsibleContent)
// [POS]: components/ui 的折叠容器。受控优先，未控内建信号；单项 Accordion 引擎驱动，面板走原生 Reveal 布局弹簧展开/收起，禁用时触发钮不可按。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { signal, View, type JSX } from "nsh";
import {
  Accordion as BaseAccordion,
  AccordionItem as BaseAccordionItem,
  AccordionPanel as BaseAccordionPanel,
  AccordionTrigger as BaseAccordionTrigger,
} from "nsh/base";
import { cn } from "./utils";

const ITEM_VALUE = "collapsible";

export function Collapsible(props: {
  open?: boolean;
  defaultOpen?: boolean;
  disabled?: boolean;
  class?: string;
  testID?: string;
  onOpenChange?: (open: boolean) => void;
  children?: JSX.Element;
}) {
  const internal = signal(props.defaultOpen ?? false);
  const openOf = () => props.open ?? internal();
  const setOpen = (v: boolean) => {
    internal.set(v);
    props.onOpenChange?.(v);
  };
  return (
    <BaseAccordion
      class={cn(props.class)}
      testID={props.testID}
      value={openOf() ? [ITEM_VALUE] : []}
      disabled={props.disabled}
      onChange={(e) => setOpen(e.value.includes(ITEM_VALUE))}
    >
      <BaseAccordionItem value={ITEM_VALUE}>{props.children}</BaseAccordionItem>
    </BaseAccordion>
  );
}

export function CollapsibleTrigger(props: { class?: string; children?: JSX.Element }) {
  return (
    <BaseAccordionTrigger class={cn("cursor-pointer", props.class)}>
      {props.children}
    </BaseAccordionTrigger>
  );
}

export function CollapsiblePanel(props: { class?: string; children?: JSX.Element }) {
  return (
    <BaseAccordionPanel reveal class={cn(props.class)}>
      <View>{props.children}</View>
    </BaseAccordionPanel>
  );
}

export const CollapsibleContent = CollapsiblePanel;

// [INPUT]: 依赖 nsgo 的 View/Text 与 token，依赖 ./icon、./utils 与 ./motion
// [OUTPUT]: 导出 Pagination 与 PaginationContent/PaginationItem/PaginationLink/PaginationPrevious/PaginationNext/PaginationEllipsis
// [POS]: components/ui 的页码导航。页码钮走 Button 形态（当前页 outline、其余 ghost，32px 方钮），上一页/下一页为 default 尺寸钮（图标内收 4px），含省略号收拢；统一 MOTION.quick 过渡与按压缩放 95%。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { Text, token, View, type JSX } from "nsh";
import { Icon } from "./icon";
import { cn } from "./utils";
import { MOTION } from "./motion";

interface BoxProps {
  class?: string;
  children?: JSX.Element;
}

export function Pagination(props: BoxProps) {
  return (
    <View accessibilityLabel="pagination" class={cn("mx-auto flex w-full flex-row justify-center", props.class)}>
      {props.children}
    </View>
  );
}

export function PaginationContent(props: BoxProps) {
  return <View class={cn("flex flex-row items-center gap-1", props.class)}>{props.children}</View>;
}

export function PaginationItem(props: BoxProps) {
  return <View class={cn(props.class)}>{props.children}</View>;
}

export interface PaginationLinkProps {
  isActive?: boolean;
  size?: "icon" | "default";
  disabled?: boolean;
  class?: string;
  testID?: string;
  accessibilityLabel?: string;
  onPress?: () => void;
  children?: JSX.Element;
}

export function PaginationLink(props: PaginationLinkProps) {
  return (
    <View
      role="button"
      disabled={props.disabled}
      accessibilityState={{ selected: props.isActive, disabled: props.disabled }}
      accessibilityLabel={props.accessibilityLabel}
      testID={props.testID}
      onPress={() => {
        if (!props.disabled) props.onPress?.();
      }}
      class={cn(
        "relative inline-flex shrink-0 cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-lg border font-medium outline-none transition focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-64",
        MOTION.quick.className,
        !props.disabled && "active:scale-95",
        (props.size ?? "icon") === "icon" ? "size-8" : "h-8 px-[11px]",
        props.isActive
          ? "border-input bg-popover text-foreground shadow-xs dark:bg-input/32"
          : "border-transparent text-foreground hover:bg-accent active:bg-accent",
        props.class,
      )}
    >
      {typeof props.children === "string" || typeof props.children === "number" ? (
        <Text class="text-sm font-medium text-foreground">{String(props.children)}</Text>
      ) : (
        props.children
      )}
    </View>
  );
}

export function PaginationPrevious(props: Omit<PaginationLinkProps, "isActive" | "size"> & { label?: string }) {
  return (
    <PaginationLink
      size="default"
      accessibilityLabel={props.accessibilityLabel ?? "上一页"}
      onPress={props.onPress}
      disabled={props.disabled}
      class={props.class}
      testID={props.testID}
    >
      <View class="flex-row items-center gap-2">
        <Icon name="chevron-left" size={16} color={token("foreground")} style={{ opacity: 0.8, marginLeft: -4 }} />
        <Text class="text-sm font-medium text-foreground">{props.label ?? "上一页"}</Text>
      </View>
    </PaginationLink>
  );
}

export function PaginationNext(props: Omit<PaginationLinkProps, "isActive" | "size"> & { label?: string }) {
  return (
    <PaginationLink
      size="default"
      accessibilityLabel={props.accessibilityLabel ?? "下一页"}
      onPress={props.onPress}
      disabled={props.disabled}
      class={props.class}
      testID={props.testID}
    >
      <View class="flex-row items-center gap-2">
        <Text class="text-sm font-medium text-foreground">{props.label ?? "下一页"}</Text>
        <Icon name="chevron-right" size={16} color={token("foreground")} style={{ opacity: 0.8, marginRight: -4 }} />
      </View>
    </PaginationLink>
  );
}

export function PaginationEllipsis(props: { class?: string }) {
  return (
    <View class={cn("flex min-w-7 items-center justify-center", props.class)} accessibilityLabel="更多页码">
      <Icon name="ellipsis" size={16} color={token("muted-foreground")} />
    </View>
  );
}

type PageSlot = number | "ellipsis-start" | "ellipsis-end";

/** 便捷分页：给定当前页与总页数自动生成页码序列，省略区间折叠为 …。 */
export function PaginationNav(props: {
  page: number;
  totalPages: number;
  onChange?: (page: number) => void;
  class?: string;
}) {
  const pageOf = () => Math.min(Math.max(1, props.page), Math.max(1, props.totalPages));
  const pagesOf = (): PageSlot[] => {
    const total = props.totalPages;
    const page = pageOf();
    const pages: PageSlot[] = [];
    if (total <= 7) {
      for (let i = 1; i <= total; i++) pages.push(i);
    } else {
      pages.push(1);
      if (page > 3) pages.push("ellipsis-start");
      for (let i = Math.max(2, page - 1); i <= Math.min(total - 1, page + 1); i++) pages.push(i);
      if (page < total - 2) pages.push("ellipsis-end");
      pages.push(total);
    }
    return pages;
  };
  return (
    <Pagination class={props.class}>
      <PaginationContent>
        <PaginationItem>
          <PaginationPrevious disabled={pageOf() <= 1} onPress={() => props.onChange?.(pageOf() - 1)} />
        </PaginationItem>
        <Each of={pagesOf()} key={(p) => String(p)}>
          {(slot) =>
            typeof slot() === "number" ? (
              <PaginationItem>
                <PaginationLink
                  isActive={slot() === pageOf()}
                  onPress={() => props.onChange?.(slot() as number)}
                  testID={`page-${slot()}`}
                >
                  {String(slot())}
                </PaginationLink>
              </PaginationItem>
            ) : (
              <PaginationItem>
                <PaginationEllipsis />
              </PaginationItem>
            )
          }
        </Each>
        <PaginationItem>
          <PaginationNext disabled={pageOf() >= props.totalPages} onPress={() => props.onChange?.(pageOf() + 1)} />
        </PaginationItem>
      </PaginationContent>
    </Pagination>
  );
}

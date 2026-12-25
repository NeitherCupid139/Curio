// [INPUT]: 依赖 nsgo/base 的 Input，依赖 nsgo 的 colorScheme/signal/Text/token/View，依赖 ./icon、./menu、./utils、./motion 与 ./entrance
// [OUTPUT]: 导出 Composer 与类型 ComposerProps、ComposerModeOption、ComposerModelOption
// [POS]: components/ui 的对话输入框。唯一真相源：20px 圆角阴影卡片、无聚焦环多行输入、左侧附件圆钮与模式下拉、右侧模型下拉与圆形发送钮，支持顶部悬浮跳转圆钮与底部提示；按钮与触发器统一 MOTION.quick 过渡与按压缩放反馈，悬浮跳转钮淡入上移入场。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { colorScheme, signal, Text, token, View } from "nsh";
import { Input as BaseInput } from "nsh/base";
import { Icon } from "./icon";
import { Menu, MenuRadioGroup, MenuRadioItem } from "./menu";
import { cn } from "./utils";
import { MOTION, MOTION_DISTANCE, MOTION_SCALE } from "./motion";
import { enterStyle } from "./entrance";

export interface ComposerModeOption {
  value: string;
  label: string;
  icon?: string;
}

export interface ComposerModelOption {
  value: string;
  label: string;
  tier?: string;
}

const DEFAULT_MODES: ComposerModeOption[] = [
  { value: "auto", label: "自动", icon: "sparkles" },
  { value: "manual", label: "手动", icon: "hand" },
  { value: "full", label: "全部权限", icon: "shield-alert" },
];

const DEFAULT_MODELS: ComposerModelOption[] = [
  { value: "M3.1-Flash", label: "M3.1-Flash", tier: "default" },
  { value: "M3.1-Pro", label: "M3.1-Pro", tier: "reasoning" },
  { value: "M3.1-Coder", label: "M3.1-Coder", tier: "code" },
];

export interface ComposerProps {
  value: string;
  onChange: (value: string) => void;
  onSend: () => void;
  placeholder?: string;
  mode?: string;
  modes?: ComposerModeOption[];
  onModeChange?: (mode: string) => void;
  model?: string;
  models?: ComposerModelOption[];
  modelTier?: string;
  onModelChange?: (model: string) => void;
  onAttach?: () => void;
  onModelPress?: () => void;
  showScrollButton?: boolean;
  onScrollButton?: () => void;
  hint?: string;
  class?: string;
  accessibilityLabel?: string;
}

export function Composer(props: ComposerProps) {
  const canSend = () => props.value.trim().length > 0;
  const scrollHovered = signal(false);
  const modeHovered = signal(false);
  const modes = () => props.modes ?? DEFAULT_MODES;
  const innerMode = signal(props.mode ?? DEFAULT_MODES[0].value);
  const activeModeValue = () => props.mode ?? innerMode();
  const currentMode = () => modes().find((m) => m.value === activeModeValue()) ?? modes()[0];
  const selectMode = (next: string) => {
    innerMode.set(next);
    props.onModeChange?.(next);
  };
  const models = () => props.models ?? DEFAULT_MODELS;
  const innerModel = signal(props.model ?? DEFAULT_MODELS[0].value);
  const activeModelValue = () => props.model ?? innerModel();
  const currentModel = () => models().find((m) => m.value === activeModelValue()) ?? models()[0];
  const activeModelTier = () => props.modelTier ?? currentModel()?.tier;
  const selectModel = (next: string) => {
    innerModel.set(next);
    props.onModelChange?.(next);
    props.onModelPress?.();
  };
  const dark = () => colorScheme() === "dark";
  const scrollBtnEnter = enterStyle({ distance: MOTION_DISTANCE.base, scaleFrom: MOTION_SCALE.dropdown, duration: MOTION.fast.value });

  return (
    <View class={cn("relative flex w-full flex-col", props.class)}>
      {props.showScrollButton ? (
        <View
          style={{
            position: "absolute",
            top: -64,
            left: 0,
            right: 0,
            alignItems: "center",
            zIndex: 5,
            ...scrollBtnEnter,
          }}
        >
          <View
            role="button"
            accessibilityLabel="单击跳转回答起点，双击跳转顶部"
            onPress={props.onScrollButton}
            onMouseEnter={() => scrollHovered.set(true)}
            onMouseLeave={() => scrollHovered.set(false)}
            class={cn(
              "flex size-8 cursor-pointer items-center justify-center rounded-full border border-border bg-background transition hover:bg-accent active:scale-95",
              MOTION.quick.className,
            )}
            style={{ boxShadow: "0 1px 2px rgba(0,0,0,0.05)" }}
          >
            <Icon name="arrow-up" size={18} color={token("foreground")} hovered={scrollHovered()} />
          </View>
        </View>
      ) : null}

      <View
        class="flex w-full flex-col rounded-[20px] border border-border bg-background p-2"
        style={{
          boxShadow: dark() ? "0 0 20px rgba(0,0,0,0.32)" : "0 0 20px rgba(10,10,10,0.08)",
        }}
      >
        <View class="px-1">
          <BaseInput
            multiline
            value={props.value}
            onChange={(e) => props.onChange(e.value)}
            onSubmit={() => {
              if (canSend()) props.onSend();
            }}
            placeholder={props.placeholder ?? "试试按 ↑ 调出历史记录"}
            accessibilityLabel={props.accessibilityLabel ?? "输入消息"}
            class="w-full min-w-0 bg-transparent text-base text-foreground outline-none placeholder:text-muted-foreground/72"
            style={{
              minHeight: 38,
              maxHeight: 240,
              paddingLeft: 0,
              paddingRight: 0,
              paddingTop: 0,
              paddingBottom: 0,
              borderWidth: 0,
              lineHeight: 26,
              caretColor: token("info"),
            }}
          />
        </View>

        <View class="mt-1 flex flex-row items-center justify-between gap-1">
          <View class="flex flex-row items-center gap-1">
            <View
              role="button"
              accessibilityLabel="添加附件或技能"
              onPress={props.onAttach}
              class={cn(
                "flex h-[30px] w-[30px] cursor-pointer items-center justify-center rounded-full transition hover:bg-accent active:scale-95",
                MOTION.quick.className,
              )}
            >
              <Icon name="plus" size={18} color={token("foreground")} />
            </View>
            {modes().length > 0 ? (
              <Menu
                accessibilityLabel={`选择模式 · ${currentMode()?.label ?? ""}`}
                trigger={
                  <View
                    onMouseEnter={() => modeHovered.set(true)}
                    onMouseLeave={() => modeHovered.set(false)}
                    class={cn(
                      "flex h-[30px] cursor-pointer flex-row items-center gap-1 rounded-[10px] px-2 transition hover:bg-accent",
                      MOTION.quick.className,
                    )}
                  >
                    {currentMode()?.icon ? (
                      <Icon
                        name={currentMode()?.icon ?? ""}
                        size={14}
                        color={token("muted-foreground")}
                        hovered={modeHovered()}
                      />
                    ) : null}
                    <Text class="text-sm text-foreground">{currentMode()?.label ?? ""}</Text>
                  </View>
                }
              >
                <MenuRadioGroup value={activeModeValue()} onChange={selectMode}>
                  <Each of={modes()} key={(m) => m.value}>
                    {(m) => (
                      <MenuRadioItem value={m().value}>
                        <View class="flex flex-1 flex-row items-center gap-2">
                          {m().icon ? <Icon name={m().icon ?? ""} size={14} color={token("muted-foreground")} /> : null}
                          <Text class="text-sm text-foreground">{m().label}</Text>
                        </View>
                      </MenuRadioItem>
                    )}
                  </Each>
                </MenuRadioGroup>
              </Menu>
            ) : null}
          </View>

          <View class="flex flex-row items-center gap-1">
            {models().length > 0 ? (
              <Menu
                accessibilityLabel={`选择模型 · ${currentModel()?.label ?? ""}${activeModelTier() ? ` · ${activeModelTier()}` : ""}`}
                trigger={
                  <View
                    class={cn(
                      "flex h-[30px] cursor-pointer flex-row items-center gap-1 rounded-[10px] px-2 transition hover:bg-accent",
                      MOTION.quick.className,
                    )}
                  >
                    <Text class="text-sm text-foreground">{currentModel()?.label ?? ""}</Text>
                    {activeModelTier() ? <Text class="text-sm text-muted-foreground">{activeModelTier()}</Text> : null}
                  </View>
                }
              >
                <MenuRadioGroup value={activeModelValue()} onChange={selectModel}>
                  <Each of={models()} key={(m) => m.value}>
                    {(m) => (
                      <MenuRadioItem value={m().value}>
                        <View class="flex flex-1 flex-row items-center justify-between gap-3">
                          <Text class="text-sm text-foreground">{m().label}</Text>
                          {m().tier ? <Text class="text-xs text-muted-foreground">{m().tier}</Text> : null}
                        </View>
                      </MenuRadioItem>
                    )}
                  </Each>
                </MenuRadioGroup>
              </Menu>
            ) : null}
            <View
              role="button"
              accessibilityLabel="发送消息"
              onPress={() => {
                if (canSend()) props.onSend();
              }}
              class={cn(
                "flex h-[30px] w-[30px] cursor-pointer items-center justify-center rounded-full transition",
                MOTION.quick.className,
                canSend() ? "bg-info active:scale-95" : "bg-foreground/25",
              )}
            >
              <Icon name="arrow-up-line" size={16} color="#ffffff" />
            </View>
          </View>
        </View>
      </View>

      {props.hint ? (
        <Text class="mt-1 text-center text-[10px] leading-[14px] text-muted-foreground">
          {props.hint}
        </Text>
      ) : null}
    </View>
  );
}

// [INPUT]: 依赖 nsgo 的 colorScheme/Scroll/signal/Text/View、components/ui 的 Badge/Button/Icon/Input/Select/Tabs/TabsList/TabsTab/toastManager、../i18n、../providerIcons、../settingsData、../store、../theme 与 ../themes
// [OUTPUT]: 导出 OnboardingOverlay（Curio 左右分栏三步引导页：左侧极简引导、语言下拉切换与交互配置，右侧实时同步的 Curio 界面预览画布）
// [POS]: curio/components 的全屏引导页面，由 CurioApp 挂载；首次空库自动弹出，并可在设置页通用栏重新查看。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { colorScheme, Scroll, signal, Text, View } from "nsh";
import { Badge } from "../../components/ui/badge";
import { Button } from "../../components/ui/button";
import { Icon } from "../../components/ui/icon";
import { Input } from "../../components/ui/input";
import { Select, type SelectOption } from "../../components/ui/select";
import { Tabs, TabsList, TabsTab } from "../../components/ui/tabs";
import { toastManager } from "../../components/ui/toast";
import { locale, LOCALE_OPTIONS, providerPresetLabel, t, themeDisplayName, type Locale } from "../i18n";
import { providerIconUri } from "../providerIcons";
import { findVLMPresetByBaseUrl, THEME_OPTIONS, VLM_PRESETS } from "../settingsData";
import { isVLMReady, type CurioStore } from "../store";
import { C, colorSchemeMode, FONT, MONO, themeId } from "../theme";
import { CURIO_THEMES, type ColorSchemeMode } from "../themes";

const STEPS = [0, 1, 2] as const;

interface InterestTopic {
  id: string;
  labelKey: string;
  titleKey: string;
  colors: string[];
  format: string;
  ratio: number;
}

const INTEREST_TOPICS: InterestTopic[] = [
  { id: "ui", labelKey: "onboarding.topic.ui", titleKey: "onboarding.topic.uiTitle", colors: ["#18181b", "#3b82f6", "#e4e4e7"], format: "PNG", ratio: 0.72 },
  { id: "motion", labelKey: "onboarding.topic.motion", titleKey: "onboarding.topic.motionTitle", colors: ["#0f172a", "#8b5cf6", "#38bdf8"], format: "MP4", ratio: 0.92 },
  { id: "color", labelKey: "onboarding.topic.color", titleKey: "onboarding.topic.colorTitle", colors: ["#1e293b", "#64748b", "#f1f5f9"], format: "PNG", ratio: 0.68 },
  { id: "type", labelKey: "onboarding.topic.type", titleKey: "onboarding.topic.typeTitle", colors: ["#171717", "#dc2626", "#fafaf9"], format: "WEBP", ratio: 0.95 },
  { id: "icon", labelKey: "onboarding.topic.icon", titleKey: "onboarding.topic.iconTitle", colors: ["#f59e0b", "#10b981", "#1e1b4b"], format: "FIG", ratio: 0.76 },
  { id: "brand", labelKey: "onboarding.topic.brand", titleKey: "onboarding.topic.brandTitle", colors: ["#09090b", "#d4d4d8", "#f43f5e"], format: "PNG", ratio: 0.84 },
  { id: "web", labelKey: "onboarding.topic.web", titleKey: "onboarding.topic.webTitle", colors: ["#020617", "#6366f1", "#f8fafc"], format: "PNG", ratio: 0.7 },
  { id: "3d", labelKey: "onboarding.topic.3d", titleKey: "onboarding.topic.3dTitle", colors: ["#312e81", "#a855f7", "#e0e7ff"], format: "MP4", ratio: 0.88 },
  { id: "comp", labelKey: "onboarding.topic.comp", titleKey: "onboarding.topic.compTitle", colors: ["#27272a", "#71717a", "#fafafa"], format: "FIG", ratio: 0.74 },
];

type CaptureFocus = "notch" | "paste" | "import";

const CAPTURE_CARDS: {
  id: CaptureFocus;
  icon: string;
  titleKey: string;
  descKey: string;
  tagKey?: string;
  tag?: string;
  accent: string;
}[] = [
  { id: "notch", icon: "sparkles", titleKey: "onboarding.capture.notch.title", descKey: "onboarding.capture.notch.desc", tagKey: "onboarding.capture.notch.tag", accent: "#10b981" },
  { id: "paste", icon: "clipboard", titleKey: "onboarding.capture.paste.title", descKey: "onboarding.capture.paste.desc", tag: "⌘V", accent: "#3b82f6" },
  { id: "import", icon: "folder-plus", titleKey: "onboarding.capture.import.title", descKey: "onboarding.capture.import.desc", tag: "⌘O", accent: "#8b5cf6" },
];

const AI_PREVIEW_CARDS: {
  id: string;
  titleKey: string;
  folderKey: string;
  tagsKey: string;
  colors: string[];
  format: string;
}[] = [
  { id: "c1", titleKey: "onboarding.demo.card1Title", folderKey: "onboarding.topic.ui", tagsKey: "onboarding.demo.card1Tags", colors: ["#18181b", "#6366f1", "#e4e4e7"], format: "PNG" },
  { id: "c2", titleKey: "onboarding.demo.card2Title", folderKey: "onboarding.topic.motion", tagsKey: "onboarding.demo.card2Tags", colors: ["#0f172a", "#38bdf8", "#f8fafc"], format: "MP4" },
  { id: "c3", titleKey: "onboarding.demo.card3Title", folderKey: "onboarding.topic.type", tagsKey: "onboarding.demo.card3Tags", colors: ["#1c1917", "#ef4444", "#fafaf9"], format: "FIG" },
];

export function OnboardingOverlay(props: { store: CurioStore }) {
  const { store } = props;
  const step = signal<number>(0);
  const selectedTopics = signal<string[]>(["ui", "motion", "color"]);
  const captureFocus = signal<CaptureFocus>("notch");
  const testing = signal(false);
  const testMsg = signal("");
  const testOk = signal<boolean | null>(null);

  const isDark = () => colorScheme() === "dark";
  const cfg = () => store.vlmConfig();
  const activeProviderId = () => cfg().providerId || findVLMPresetByBaseUrl(cfg().baseUrl)?.id || "custom";
  const localeSelectItems: SelectOption[] = LOCALE_OPTIONS.map((opt) => ({
    value: opt.value,
    title: opt.label,
    iconName: "globe",
  }));

  const toggleTopic = (id: string) => {
    const cur = selectedTopics();
    if (cur.includes(id)) {
      if (cur.length > 1) {
        selectedTopics.set(cur.filter((x) => x !== id));
      }
      return;
    }
    selectedTopics.set([...cur, id]);
  };

  const activeTopics = (): InterestTopic[] => {
    const set = new Set(selectedTopics());
    const matched = INTEREST_TOPICS.filter((topic) => set.has(topic.id));
    return matched.length > 0 ? matched : INTEREST_TOPICS.slice(0, 3);
  };

  const previewCards = (): InterestTopic[] => {
    const chosen = activeTopics();
    const rest = INTEREST_TOPICS.filter((topic) => !selectedTopics().includes(topic.id));
    return [...chosen, ...rest].slice(0, 4);
  };

  const finish = (openImport = false) => {
    step.set(0);
    testMsg.set("");
    testOk.set(null);
    store.completeOnboarding();
    if (openImport) {
      store.importDialogOpen.set(true);
    }
  };

  const handleTest = async () => {
    if (!isVLMReady(cfg())) {
      testOk.set(false);
      testMsg.set(cfg().baseUrl.trim() ? t("onboarding.needKeyModel") : t("onboarding.needUrlModel"));
      return;
    }
    testing.set(true);
    testMsg.set("");
    testOk.set(null);
    try {
      const res = await store.testVLM();
      testOk.set(true);
      testMsg.set(res || t("onboarding.testSuccess"));
      toastManager.add({ title: t("onboarding.testSuccessToast"), type: "success" });
    } catch (err) {
      const msg = String(err instanceof Error ? err.message : err);
      testOk.set(false);
      testMsg.set(msg);
    } finally {
      testing.set(false);
    }
  };

  const next = () => {
    if (step() < STEPS.length - 1) {
      step.set(step() + 1);
      return;
    }
    finish(false);
  };

  const back = () => {
    if (step() > 0) step.set(step() - 1);
  };

  return (
    <>
      {store.onboardingOpen() ? (
        <View
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: C.bg,
            flexDirection: "row",
            overflow: "hidden",
          }}
        >
          {/* 顶部透明拖动条，确保引导页也能自由拖动主窗口 */}
          <View
            desktop={{ windowDrag: true }}
            style={{
              position: "absolute",
              top: 0,
              left: 0,
              right: 0,
              height: 44,
            }}
          />

          {/* 左侧：引导文案 + 交互操作列（固定 ~452px，呼吸感留白） */}
          <View
            style={{
              width: 452,
              flexShrink: 0,
              height: "100%",
              backgroundColor: C.bg,
              borderRightWidth: 1,
              borderRightColor: C.border,
              flexDirection: "column",
              justifyContent: "space-between",
              paddingTop: 54,
              paddingBottom: 32,
              paddingHorizontal: 44,
            }}
          >
            {/* 顶部品牌标识 + 语言下拉切换 + 步骤进度 */}
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <View
                  style={{
                    width: 26,
                    height: 26,
                    borderRadius: 7,
                    backgroundColor: isDark() ? "#27272a" : "#18181b",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <Icon name="images" size={14} color="#fafafa" />
                </View>
                <Text style={{ fontFamily: FONT, fontSize: 14, fontWeight: "600", color: C.text }}>
                  Curio
                </Text>
              </View>

              <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                <View style={{ width: 124 }}>
                  <Select
                    size="sm"
                    items={localeSelectItems}
                    value={locale()}
                    onChange={(v) => {
                      if (v) store.setLocale(v as Locale);
                    }}
                    accessibilityLabel={t("settings.general.languageSelectAria")}
                  />
                </View>

                <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                  <Each of={STEPS} key={(n) => String(n)}>
                    {(idx) => (
                      <View
                        role="button"
                        accessibilityLabel={t("onboarding.stepAria", { n: idx() + 1 })}
                        onPress={() => step.set(idx())}
                        style={{
                          width: step() === idx() ? 20 : 6,
                          height: 6,
                          borderRadius: 3,
                          backgroundColor: step() === idx() ? C.text : C.border,
                        }}
                      />
                    )}
                  </Each>
                </View>
              </View>
            </View>

            {/* 中段：每步核心引导与交互 */}
            <View style={{ flex: 1, minHeight: 0, justifyContent: "center" }}>
              {step() === 0 ? (
                <View style={{ gap: 22 }}>
                  <View style={{ gap: 8 }}>
                    <Text style={{ fontFamily: FONT, fontSize: 26, fontWeight: "700", color: C.text }}>
                      {t("onboarding.step1Title")}
                    </Text>
                    <Text style={{ fontFamily: FONT, fontSize: 13.5, color: C.text2, lineHeight: 20 }}>
                      {t("onboarding.step1Desc")}
                    </Text>
                  </View>

                  <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                    <Each of={INTEREST_TOPICS} key={(topic) => topic.id}>
                      {(topic) => {
                        const active = () => selectedTopics().includes(topic().id);
                        return (
                          <View
                            role="button"
                            accessibilityLabel={t(topic().labelKey)}
                            accessibilityState={{ selected: active() }}
                            onPress={() => toggleTopic(topic().id)}
                            style={{
                              paddingHorizontal: 14,
                              paddingVertical: 7,
                              borderRadius: 999,
                              borderWidth: 1.5,
                              borderColor: active() ? C.text : "transparent",
                              backgroundColor: active()
                                ? C.bg
                                : isDark()
                                  ? "#27272a"
                                  : "#f4f4f5",
                            }}
                          >
                            <Text
                              style={{
                                fontFamily: FONT,
                                fontSize: 13,
                                fontWeight: active() ? "600" : "500",
                                color: active() ? C.text : C.text2,
                              }}
                            >
                              {t(topic().labelKey)}
                            </Text>
                          </View>
                        );
                      }}
                    </Each>
                  </View>

                  <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingTop: 10 }}>
                    <Button variant="ghost" size="sm" onPress={() => finish(false)}>
                      {t("onboarding.skip")}
                    </Button>
                    <Button size="sm" onPress={next}>
                      {t("common.continue")}
                    </Button>
                  </View>
                </View>
              ) : step() === 1 ? (
                <View style={{ gap: 20 }}>
                  <View style={{ gap: 8 }}>
                    <Text style={{ fontFamily: FONT, fontSize: 26, fontWeight: "700", color: C.text }}>
                      {t("onboarding.step2Title")}
                    </Text>
                    <Text style={{ fontFamily: FONT, fontSize: 13.5, color: C.text2, lineHeight: 20 }}>
                      {t("onboarding.step2Desc")}
                    </Text>
                  </View>

                  <View style={{ gap: 10 }}>
                    <Each of={CAPTURE_CARDS} key={(c) => c.id}>
                      {(card) => {
                        const focused = () => captureFocus() === card().id;
                        return (
                          <View
                            role="button"
                            accessibilityLabel={t(card().titleKey)}
                            onPress={() => captureFocus.set(card().id)}
                            style={{
                              flexDirection: "row",
                              alignItems: "center",
                              gap: 12,
                              paddingHorizontal: 14,
                              paddingVertical: 13,
                              borderRadius: 14,
                              borderWidth: 1.5,
                              borderColor: focused() ? C.text : C.border,
                              backgroundColor: focused()
                                ? C.bg
                                : isDark()
                                  ? "#18181b"
                                  : "#fafafa",
                            }}
                          >
                            <View
                              style={{
                                width: 34,
                                height: 34,
                                borderRadius: 9,
                                backgroundColor: isDark() ? "#27272a" : "#f4f4f5",
                                alignItems: "center",
                                justifyContent: "center",
                                flexShrink: 0,
                              }}
                            >
                              <Icon name={card().icon} size={17} accent={card().accent} />
                            </View>
                            <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                              <Text style={{ fontFamily: FONT, fontSize: 13.5, fontWeight: "600", color: C.text }}>
                                {t(card().titleKey)}
                              </Text>
                              <Text style={{ fontFamily: FONT, fontSize: 11.5, color: C.text2 }}>
                                {t(card().descKey)}
                              </Text>
                            </View>
                            {card().id === "import" ? (
                              <Button size="xs" variant="outline" onPress={() => finish(true)}>
                                {t("onboarding.importNow")}
                              </Button>
                            ) : (
                              <Badge variant="outline" size="sm" class="px-2">
                                {card().tagKey ? t(card().tagKey!) : card().tag}
                              </Badge>
                            )}
                          </View>
                        );
                      }}
                    </Each>
                  </View>

                  <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingTop: 8 }}>
                    <Button variant="secondary" size="sm" onPress={back}>
                      {t("common.prevStep")}
                    </Button>
                    <Button size="sm" onPress={next}>
                      {t("common.continue")}
                    </Button>
                  </View>
                </View>
              ) : (
                <Scroll style={{ flex: 1, minHeight: 0 }}>
                  <View style={{ gap: 18, paddingVertical: 8 }}>
                    <View style={{ gap: 6 }}>
                      <Text style={{ fontFamily: FONT, fontSize: 24, fontWeight: "700", color: C.text }}>
                        {t("onboarding.step3Title")}
                      </Text>
                      <Text style={{ fontFamily: FONT, fontSize: 13, color: C.text2, lineHeight: 19 }}>
                        {t("onboarding.step3Desc")}
                      </Text>
                    </View>

                    {/* 外观明暗 + 主题色点 */}
                    <View style={{ gap: 10 }}>
                      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                        <Text style={{ fontFamily: FONT, fontSize: 12, fontWeight: "600", color: C.text2 }}>
                          {t("settings.appearance.group")}
                        </Text>
                        <Tabs
                          value={colorSchemeMode()}
                          onChange={(v) => {
                            const mode = (v === "light" || v === "dark" ? v : "system") as ColorSchemeMode;
                            store.setAppearanceMode(mode);
                          }}
                        >
                          <TabsList size="sm">
                            <Each of={THEME_OPTIONS} key={(o) => o.value}>
                              {(opt) => <TabsTab value={opt().value}>{t(`settings.appearance.${opt().value}`)}</TabsTab>}
                            </Each>
                          </TabsList>
                        </Tabs>
                      </View>

                      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                        <Each of={CURIO_THEMES} key={(item) => item.id}>
                          {(preset) => {
                            const selected = () => themeId() === preset().id;
                            const swatch = () => (isDark() ? preset().dark.accent : preset().light.accent);
                            const name = () => themeDisplayName(preset().id, preset().name);
                            return (
                              <View
                                role="button"
                                accessibilityLabel={name()}
                                accessibilityState={{ selected: selected() }}
                                onPress={() => store.setThemePreset(preset().id)}
                                style={{
                                  flexDirection: "row",
                                  alignItems: "center",
                                  gap: 6,
                                  paddingHorizontal: 10,
                                  paddingVertical: 6,
                                  borderRadius: 999,
                                  borderWidth: 1.5,
                                  borderColor: selected() ? C.text : C.border,
                                  backgroundColor: selected() ? C.bg : C.sidebar,
                                }}
                              >
                                <View
                                  style={{
                                    width: 11,
                                    height: 11,
                                    borderRadius: 6,
                                    backgroundColor: swatch(),
                                  }}
                                />
                                <Text style={{ fontFamily: FONT, fontSize: 12, fontWeight: selected() ? "600" : "500", color: C.text }}>
                                  {name()}
                                </Text>
                              </View>
                            );
                          }}
                        </Each>
                      </View>
                    </View>

                    {/* AI 接口可选配置 */}
                    <View
                      style={{
                        borderRadius: 14,
                        borderWidth: 1,
                        borderColor: C.border,
                        backgroundColor: isDark() ? "#18181b" : "#fafafa",
                        padding: 14,
                        gap: 10,
                      }}
                    >
                      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                        <Text style={{ fontFamily: FONT, fontSize: 12.5, fontWeight: "600", color: C.text }}>
                          {t("onboarding.vlmOptional")}
                        </Text>
                        <View style={{ width: 176 }}>
                          <Select
                            searchable
                            searchPlaceholder={t("ai.providerSearch")}
                            items={VLM_PRESETS.map((p): SelectOption => {
                              const uri = providerIconUri(p.id, isDark());
                              return {
                                value: p.id,
                                title: providerPresetLabel(p.id, p.label),
                                iconUri: uri || undefined,
                                iconName: uri ? undefined : "sliders-horizontal",
                              };
                            })}
                            value={activeProviderId()}
                            onChange={(v) => {
                              if (v) store.selectVLMProvider(v);
                            }}
                            accessibilityLabel={t("ai.providerAria")}
                          />
                        </View>
                      </View>

                      <Input
                        size="sm"
                        placeholder="Base URL"
                        value={cfg().baseUrl}
                        onChange={(v) => store.updateVLMConfig({ baseUrl: v })}
                      />

                      <View style={{ flexDirection: "row", gap: 8 }}>
                        <View style={{ flex: 1, minWidth: 0 }}>
                          <Input
                            size="sm"
                            placeholder="Model"
                            value={cfg().model}
                            onChange={(v) => store.updateVLMConfig({ model: v })}
                          />
                        </View>
                        <Button size="sm" variant="outline" disabled={testing()} onPress={() => void handleTest()}>
                          {testing() ? t("onboarding.testing") : t("onboarding.test")}
                        </Button>
                      </View>

                      <Input
                        size="sm"
                        masked
                        placeholder={t("onboarding.apiKeyPlaceholder")}
                        value={cfg().apiKey}
                        onChange={(v) => store.updateVLMConfig({ apiKey: v })}
                      />

                      {testMsg() ? (
                        <Text
                          style={{
                            fontFamily: FONT,
                            fontSize: 11.5,
                            color: testOk() ? "#10b981" : "#ef4444",
                          }}
                        >
                          {testMsg()}
                        </Text>
                      ) : null}
                    </View>

                    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingTop: 4 }}>
                      <Button variant="secondary" size="sm" onPress={back}>
                        {t("common.prevStep")}
                      </Button>
                      <Button size="sm" onPress={() => finish(false)}>
                        {t("onboarding.enterCurio")}
                      </Button>
                    </View>
                  </View>
                </Scroll>
              )}
            </View>

            {/* 底部极简提示 */}
            <Text style={{ fontFamily: FONT, fontSize: 11.5, color: C.text3 }}>
              {t("onboarding.footerHint")}
            </Text>
          </View>

          {/* 右侧：与左侧步骤实时联动的 Curio 真实界面预览画布 */}
          <View
            style={{
              flex: 1,
              minWidth: 0,
              height: "100%",
              backgroundColor: C.sidebar,
              overflow: "hidden",
              position: "relative",
              paddingTop: 56,
              paddingLeft: 48,
            }}
          >
            {step() === 0 ? (
              /* Step 1 右侧：向右下自然延展的 Curio 应用窗口实时预览 */
              <View
                style={{
                  flex: 1,
                  width: "100%",
                  borderTopLeftRadius: 16,
                  borderTopWidth: 1,
                  borderLeftWidth: 1,
                  borderColor: C.border,
                  backgroundColor: C.bg,
                  overflow: "hidden",
                  boxShadow: "0 12px 36px rgba(0,0,0,0.08)",
                  flexDirection: "column",
                }}
              >
                {/* 模拟 macOS 窗口顶栏 */}
                <View
                  style={{
                    height: 40,
                    flexShrink: 0,
                    flexDirection: "row",
                    alignItems: "center",
                    justifyContent: "space-between",
                    paddingHorizontal: 16,
                    borderBottomWidth: 1,
                    borderBottomColor: C.border,
                    backgroundColor: C.sidebar,
                  }}
                >
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                    <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: "#ef4444" }} />
                    <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: "#f59e0b" }} />
                    <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: "#10b981" }} />
                  </View>
                  <View
                    style={{
                      paddingHorizontal: 28,
                      paddingVertical: 4,
                      borderRadius: 6,
                      backgroundColor: isDark() ? "#27272a" : "#ececef",
                    }}
                  >
                    <Text style={{ fontFamily: MONO, fontSize: 10.5, color: C.text3 }}>
                      {t("onboarding.previewTitle")}
                    </Text>
                  </View>
                  <View style={{ width: 42 }} />
                </View>

                {/* 模拟主工作台（左小栏 + 右瀑布流预览） */}
                <View style={{ flex: 1, flexDirection: "row", minHeight: 0 }}>
                  {/* 迷你侧边栏 */}
                  <View
                    style={{
                      width: 152,
                      flexShrink: 0,
                      borderRightWidth: 1,
                      borderRightColor: C.border,
                      backgroundColor: C.sidebar,
                      padding: 12,
                      gap: 10,
                    }}
                  >
                    <Text style={{ fontFamily: FONT, fontSize: 11, fontWeight: "600", color: C.text3 }}>
                      {t("nav.library")}
                    </Text>
                    <View
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 7,
                        paddingHorizontal: 8,
                        paddingVertical: 6,
                        borderRadius: 7,
                        backgroundColor: isDark() ? "#27272a" : "#ececef",
                      }}
                    >
                      <Icon name="layout-grid" size={13} color={C.text} />
                      <Text style={{ fontFamily: FONT, fontSize: 12, fontWeight: "600", color: C.text }}>
                        {t("nav.all")}
                      </Text>
                    </View>
                    <Text style={{ fontFamily: FONT, fontSize: 11, fontWeight: "600", color: C.text3, marginTop: 4 }}>
                      {t("nav.folders")}
                    </Text>
                    <Each of={activeTopics().slice(0, 5)} key={(topic) => topic.id}>
                      {(topic) => (
                        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 8, paddingVertical: 4 }}>
                          <View style={{ flexDirection: "row", alignItems: "center", gap: 6, minWidth: 0, flex: 1 }}>
                            <Icon name="folder" size={13} accent={topic().colors[1]} />
                            <Text style={{ fontFamily: FONT, fontSize: 11.5, color: C.text2, numberOfLines: 1 }}>
                              {t(topic().labelKey)}
                            </Text>
                          </View>
                          <Badge variant="outline" size="sm" class="px-1">
                            AI
                          </Badge>
                        </View>
                      )}
                    </Each>
                  </View>

                  {/* 迷你画布区 */}
                  <View style={{ flex: 1, minWidth: 0, padding: 18, gap: 14 }}>
                    {/* 顶部已选标签药丸 */}
                    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                      <Each of={activeTopics()} key={(topic) => topic.id}>
                        {(topic) => (
                          <View
                            style={{
                              paddingHorizontal: 10,
                              paddingVertical: 4,
                              borderRadius: 999,
                              backgroundColor: isDark() ? "#27272a" : "#f4f4f5",
                            }}
                          >
                            <Text style={{ fontFamily: FONT, fontSize: 11.5, fontWeight: "500", color: C.text }}>
                              {t(topic().labelKey)}
                            </Text>
                          </View>
                        )}
                      </Each>
                    </View>

                    {/* 2 列视觉参考卡片网格 */}
                    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 14 }}>
                      <Each of={previewCards()} key={(c) => c.id}>
                        {(card) => (
                          <View
                            style={{
                              width: "47%",
                              borderRadius: 12,
                              borderWidth: 1,
                              borderColor: C.border,
                              backgroundColor: C.card,
                              overflow: "hidden",
                            }}
                          >
                            {/* 视觉色块与结构线稿预览 */}
                            <View
                              style={{
                                height: Math.round(142 * card().ratio),
                                backgroundColor: card().colors[0],
                                padding: 12,
                                justifyContent: "space-between",
                              }}
                            >
                              <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                                <View style={{ width: 36, height: 6, borderRadius: 3, backgroundColor: "rgba(255,255,255,0.28)" }} />
                                <View
                                  style={{
                                    paddingHorizontal: 6,
                                    paddingVertical: 2,
                                    borderRadius: 5,
                                    backgroundColor: "rgba(255,255,255,0.16)",
                                  }}
                                >
                                  <Text style={{ fontFamily: MONO, fontSize: 9, color: "#fafafa" }}>
                                    {card().format}
                                  </Text>
                                </View>
                              </View>
                              <View style={{ gap: 6 }}>
                                <View style={{ width: "78%", height: 10, borderRadius: 5, backgroundColor: card().colors[1] }} />
                                <View style={{ width: "52%", height: 7, borderRadius: 4, backgroundColor: "rgba(255,255,255,0.22)" }} />
                              </View>
                            </View>

                            <View style={{ padding: 10, gap: 6 }}>
                              <Text style={{ fontFamily: FONT, fontSize: 12, fontWeight: "600", color: C.text, numberOfLines: 1 }}>
                                {t(card().titleKey)}
                              </Text>
                              <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                                <View style={{ flexDirection: "row", gap: 4 }}>
                                  <Each of={card().colors} key={(hex) => hex}>
                                    {(hex) => (
                                      <View
                                        style={{
                                          width: 9,
                                          height: 9,
                                          borderRadius: 5,
                                          backgroundColor: hex(),
                                          borderWidth: 1,
                                          borderColor: C.border,
                                        }}
                                      />
                                    )}
                                  </Each>
                                </View>
                                <Text style={{ fontFamily: FONT, fontSize: 10.5, color: C.text3 }}>
                                  {t(card().labelKey)}
                                </Text>
                              </View>
                            </View>
                          </View>
                        )}
                      </Each>
                    </View>
                  </View>
                </View>
              </View>
            ) : step() === 1 ? (
              /* Step 2 右侧：桌面刘海灵动岛 + 快捷采集实时演示 */
              <View style={{ flex: 1, paddingRight: 48, paddingBottom: 48, alignItems: "center", justifyContent: "center" }}>
                <View
                  style={{
                    width: "100%",
                    maxWidth: 640,
                    height: 460,
                    borderRadius: 18,
                    borderWidth: 1,
                    borderColor: C.border,
                    backgroundColor: C.bg,
                    overflow: "hidden",
                    boxShadow: "0 14px 40px rgba(0,0,0,0.08)",
                    flexDirection: "column",
                  }}
                >
                  {/* 模拟 macOS 屏幕顶部菜单栏 + 展开的黑色灵动岛 */}
                  <View
                    style={{
                      backgroundColor: isDark() ? "#111113" : "#f4f4f6",
                      paddingBottom: 22,
                      alignItems: "center",
                      borderBottomWidth: 1,
                      borderBottomColor: C.border,
                    }}
                  >
                    <View
                      style={{
                        width: "84%",
                        maxWidth: 440,
                        borderBottomLeftRadius: 22,
                        borderBottomRightRadius: 22,
                        backgroundColor: "#0a0a0c",
                        borderLeftWidth: 1,
                        borderRightWidth: 1,
                        borderBottomWidth: 1,
                        borderColor: captureFocus() === "notch" ? "#3b82f6" : "rgba(255,255,255,0.14)",
                        paddingTop: 14,
                        paddingHorizontal: 16,
                        paddingBottom: 14,
                        gap: 10,
                      }}
                    >
                      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                        <View style={{ flexDirection: "row", alignItems: "center", gap: 7 }}>
                          <View
                            style={{
                              width: 7,
                              height: 7,
                              borderRadius: 4,
                              backgroundColor: captureFocus() === "notch" ? "#10b981" : "#3b82f6",
                            }}
                          />
                          <Text style={{ fontFamily: FONT, fontSize: 12, fontWeight: "600", color: "#fafafa" }}>
                            {t("onboarding.islandTitle")}
                          </Text>
                        </View>
                        <View style={{ flexDirection: "row", gap: 6 }}>
                          <View style={{ paddingHorizontal: 9, paddingVertical: 3, borderRadius: 999, backgroundColor: "rgba(255,255,255,0.14)" }}>
                            <Text style={{ fontFamily: FONT, fontSize: 10.5, color: "#fafafa" }}>{t("common.paste")}</Text>
                          </View>
                          <View style={{ paddingHorizontal: 9, paddingVertical: 3, borderRadius: 999, backgroundColor: "rgba(255,255,255,0.2)" }}>
                            <Text style={{ fontFamily: FONT, fontSize: 10.5, color: "#fafafa" }}>{t("onboarding.openCurio")}</Text>
                          </View>
                        </View>
                      </View>

                      <View
                        style={{
                          borderRadius: 12,
                          borderWidth: 1,
                          borderColor: captureFocus() === "notch" ? "#3b82f6" : "rgba(255,255,255,0.12)",
                          backgroundColor: captureFocus() === "notch" ? "rgba(59,130,246,0.16)" : "rgba(255,255,255,0.05)",
                          paddingHorizontal: 12,
                          paddingVertical: 14,
                          gap: 3,
                        }}
                      >
                        <Text style={{ fontFamily: FONT, fontSize: 12, fontWeight: "600", color: "#fafafa" }}>
                          {captureFocus() === "notch"
                            ? t("onboarding.capture.notch.preview")
                            : captureFocus() === "paste"
                              ? t("onboarding.capture.paste.preview")
                              : t("onboarding.capture.import.preview")}
                        </Text>
                        <Text style={{ fontFamily: FONT, fontSize: 10.5, color: "#a1a1aa" }}>
                          {t("onboarding.islandHiddenHint")}
                        </Text>
                      </View>
                    </View>
                  </View>

                  {/* 下方：入库结果即时预览 */}
                  <View style={{ flex: 1, padding: 20, justifyContent: "center", gap: 12 }}>
                    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                      <Text style={{ fontFamily: FONT, fontSize: 12.5, fontWeight: "600", color: C.text }}>
                        {t("onboarding.autoDoneTitle")}
                      </Text>
                      <Badge variant="success" size="sm" class="px-2">
                        {t("onboarding.localIndexBadge")}
                      </Badge>
                    </View>

                    <View style={{ flexDirection: "row", gap: 10 }}>
                      <View style={{ flex: 1, borderRadius: 12, borderWidth: 1, borderColor: C.border, backgroundColor: C.sidebar, padding: 12, gap: 6 }}>
                        <Icon name="palette" size={16} accent="#3b82f6" />
                        <Text style={{ fontFamily: FONT, fontSize: 12, fontWeight: "600", color: C.text }}>{t("onboarding.feat.colorTitle")}</Text>
                        <Text style={{ fontFamily: FONT, fontSize: 11, color: C.text2 }}>{t("onboarding.feat.colorDesc")}</Text>
                      </View>
                      <View style={{ flex: 1, borderRadius: 12, borderWidth: 1, borderColor: C.border, backgroundColor: C.sidebar, padding: 12, gap: 6 }}>
                        <Icon name="copy-check" size={16} accent="#10b981" />
                        <Text style={{ fontFamily: FONT, fontSize: 12, fontWeight: "600", color: C.text }}>{t("onboarding.feat.dedupTitle")}</Text>
                        <Text style={{ fontFamily: FONT, fontSize: 11, color: C.text2 }}>{t("onboarding.feat.dedupDesc")}</Text>
                      </View>
                      <View style={{ flex: 1, borderRadius: 12, borderWidth: 1, borderColor: C.border, backgroundColor: C.sidebar, padding: 12, gap: 6 }}>
                        <Icon name="maximize-2" size={16} accent="#8b5cf6" />
                        <Text style={{ fontFamily: FONT, fontSize: 12, fontWeight: "600", color: C.text }}>{t("onboarding.feat.spaceTitle")}</Text>
                        <Text style={{ fontFamily: FONT, fontSize: 11, color: C.text2 }}>{t("onboarding.feat.spaceDesc")}</Text>
                      </View>
                    </View>
                  </View>
                </View>
              </View>
            ) : (
              /* Step 3 右侧：AI 自动识别分类 + 当前主题实时效果预览 */
              <View style={{ flex: 1, paddingRight: 48, paddingBottom: 48, justifyContent: "center", gap: 22 }}>
                {/* 右对齐 AI 对话提示气泡 */}
                <View style={{ alignItems: "flex-end" }}>
                  <View
                    style={{
                      maxWidth: 360,
                      borderRadius: 14,
                      borderWidth: 1,
                      borderColor: C.border,
                      backgroundColor: C.bg,
                      paddingHorizontal: 16,
                      paddingVertical: 12,
                      gap: 4,
                      boxShadow: "0 4px 16px rgba(0,0,0,0.05)",
                    }}
                  >
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                      <Icon name="sparkles" size={13} accent={C.accent} />
                      <Text style={{ fontFamily: FONT, fontSize: 12.5, fontWeight: "600", color: C.text }}>
                        {isVLMReady(cfg()) ? t("onboarding.aiReady", { model: cfg().model }) : t("onboarding.aiExampleTitle")}
                      </Text>
                    </View>
                    <Text style={{ fontFamily: FONT, fontSize: 12, color: C.text2, lineHeight: 18 }}>
                      {t("onboarding.aiExampleDesc")}
                    </Text>
                  </View>
                </View>

                {/* 横向卡片预览组 */}
                <View style={{ gap: 10 }}>
                  <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                    <Text style={{ fontFamily: FONT, fontSize: 12.5, fontWeight: "600", color: C.text2 }}>
                      {t("onboarding.aiPreviewHeading")}
                    </Text>
                    <Badge variant="outline" size="sm" class="px-2">
                      {isDark() ? t("onboarding.darkMode") : t("onboarding.lightMode")}
                    </Badge>
                  </View>

                  <View style={{ flexDirection: "row", gap: 14 }}>
                    <Each of={AI_PREVIEW_CARDS} key={(c) => c.id}>
                      {(card) => (
                        <View
                          style={{
                            flex: 1,
                            borderRadius: 14,
                            borderWidth: 1,
                            borderColor: C.border,
                            backgroundColor: C.bg,
                            overflow: "hidden",
                            boxShadow: "0 6px 20px rgba(0,0,0,0.05)",
                          }}
                        >
                          <View
                            style={{
                              height: 118,
                              backgroundColor: card().colors[0],
                              padding: 12,
                              justifyContent: "space-between",
                            }}
                          >
                            <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                              <View style={{ paddingHorizontal: 7, paddingVertical: 2, borderRadius: 999, backgroundColor: "rgba(255,255,255,0.16)" }}>
                                <Text style={{ fontFamily: FONT, fontSize: 10, color: "#fafafa" }}>
                                  {`${t(card().folderKey)} · AI`}
                                </Text>
                              </View>
                              <Text style={{ fontFamily: MONO, fontSize: 9.5, color: "#d4d4d8" }}>
                                {card().format}
                              </Text>
                            </View>
                            <View style={{ gap: 5 }}>
                              <View style={{ width: "70%", height: 9, borderRadius: 4, backgroundColor: card().colors[1] }} />
                              <View style={{ width: "45%", height: 6, borderRadius: 3, backgroundColor: "rgba(255,255,255,0.22)" }} />
                            </View>
                          </View>

                          <View style={{ padding: 12, gap: 8 }}>
                            <Text style={{ fontFamily: FONT, fontSize: 12.5, fontWeight: "600", color: C.text, numberOfLines: 1 }}>
                              {t(card().titleKey)}
                            </Text>
                            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 4 }}>
                              <Each of={t(card().tagsKey).split(",")} key={(tag) => tag}>
                                {(tag) => (
                                  <Badge variant="secondary" size="sm" class="px-1.5">
                                    {`#${tag()}`}
                                  </Badge>
                                )}
                              </Each>
                            </View>
                          </View>
                        </View>
                      )}
                    </Each>
                  </View>
                </View>
              </View>
            )}
          </View>
        </View>
      ) : null}
    </>
  );
}

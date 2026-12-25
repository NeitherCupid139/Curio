// [INPUT]: 依赖 nsh 的 colorScheme/signal/Text/View、nsh/desktop 的 titleBar、components/ui 的 Badge/Button/Icon/Input/Kbd/Select/Tabs/TabsList/TabsTab/toastManager、../i18n、../providerIcons、../settingsData、../store、../theme 与 ../themes
// [OUTPUT]: 导出 OnboardingOverlay（极简原生居中三步引导舞台：56px 红绿灯避让顶栏、Step 1 明暗与 10 套主题实时换肤、Step 2 三列快捷采集卡片、Step 3 可选 AI 视觉模型配置与固定底栏）
// [POS]: curio/components 的全屏首次引导覆盖层，由 CurioApp 挂载；空库自动弹出，并支持从设置页通用栏重新查看。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { colorScheme, signal, Text, View } from "nsh";
import { titleBar } from "nsh/desktop";
import { Badge } from "../../components/ui/badge";
import { Button } from "../../components/ui/button";
import { Icon } from "../../components/ui/icon";
import { Input } from "../../components/ui/input";
import { Kbd } from "../../components/ui/kbd";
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

const CAPTURE_MODES: {
  id: string;
  icon: string;
  titleKey: string;
  descKey: string;
  shortcut?: string;
  tagKey?: string;
  accent: string;
}[] = [
  {
    id: "notch",
    icon: "sparkles",
    titleKey: "onboarding.capture.notch.title",
    descKey: "onboarding.capture.notch.desc",
    tagKey: "onboarding.capture.notch.tag",
    accent: "#10b981",
  },
  {
    id: "paste",
    icon: "clipboard",
    titleKey: "onboarding.capture.paste.title",
    descKey: "onboarding.capture.paste.desc",
    shortcut: "⌘V",
    accent: "#3b82f6",
  },
  {
    id: "import",
    icon: "folder-plus",
    titleKey: "onboarding.capture.import.title",
    descKey: "onboarding.capture.import.desc",
    shortcut: "⌘O",
    accent: "#8b5cf6",
  },
];

const SUPPORTED_FORMATS = ["PNG · WEBP · SVG", "MP4 · MOV", "GLB · OBJ · STL", "FIGMA"] as const;

export function OnboardingOverlay(props: { store: CurioStore }) {
  const { store } = props;
  const step = signal<number>(0);
  const testing = signal(false);
  const testMsg = signal("");
  const testOk = signal<boolean | null>(null);

  const isDark = () => colorScheme() === "dark";
  const cfg = () => store.vlmConfig();
  const activeProviderId = () => cfg().providerId || findVLMPresetByBaseUrl(cfg().baseUrl)?.id || "custom";

  const localeSelectItems: SelectOption[] = LOCALE_OPTIONS.map((opt) => ({
    value: opt.value,
    title: opt.label,
  }));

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
            backgroundColor: C.sidebar,
            flexDirection: "column",
            overflow: "hidden",
          }}
        >
          {/* 顶部 56px 导航条：严格避让 macOS 红绿灯与 Windows 控制钮，中段可拖拽 */}
          <View
            style={{
              height: titleBar().right > 0 ? Math.max(44, titleBar().height) : 56,
              flexShrink: 0,
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
              paddingLeft: titleBar().left > 0 ? titleBar().left + 12 : 20,
              paddingRight: titleBar().right > 0 ? titleBar().right + 16 : 20,
              gap: 12,
            }}
          >
            {/* 左：品牌标识 */}
            <View
              desktop={{ windowDrag: true }}
              style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: 8, height: "100%" }}
            >
              <View
                style={{
                  width: 24,
                  height: 24,
                  borderRadius: 6,
                  backgroundColor: C.accent,
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Icon name="images" size={13} color={isDark() ? "#18181b" : "#fafafa"} />
              </View>
              <Text style={{ fontFamily: FONT, fontSize: 13.5, fontWeight: "600", color: C.text }}>
                Curio
              </Text>
            </View>

            {/* 中：三步胶囊进度条 */}
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <Each of={STEPS} key={(n) => String(n)}>
                {(idx) => {
                  const active = () => step() === idx();
                  const passed = () => step() > idx();
                  return (
                    <View
                      role="button"
                      accessibilityLabel={t("onboarding.stepAria", { n: idx() + 1 })}
                      onPress={() => step.set(idx())}
                      style={{
                        width: active() ? 28 : 8,
                        height: 6,
                        borderRadius: 3,
                        backgroundColor: active()
                          ? C.text
                          : passed()
                            ? C.text2
                            : C.border,
                      }}
                    />
                  );
                }}
              </Each>
            </View>

            {/* 右：语言下拉 + 跳过 */}
            <View style={{ flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "flex-end", gap: 8 }}>
              <View style={{ width: 120 }}>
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
              <Button variant="ghost" size="sm" onPress={() => finish(false)}>
                {t("onboarding.skip")}
              </Button>
            </View>
          </View>

          {/* 中央悬浮岛屿舞台：定宽居中、固定高度比例，切步零跳动 */}
          <View
            style={{
              flex: 1,
              minHeight: 0,
              alignItems: "center",
              justifyContent: "center",
              paddingHorizontal: 32,
              paddingBottom: 24,
            }}
          >
            <View
              style={{
                width: "100%",
                maxWidth: 740,
                borderRadius: 20,
                borderWidth: 1,
                borderColor: C.border,
                backgroundColor: C.bg,
                boxShadow: "0 14px 40px rgba(0,0,0,0.08), 0 2px 8px rgba(0,0,0,0.04)",
                overflow: "hidden",
                flexDirection: "column",
              }}
            >
              {/* 内容主区 */}
              <View style={{ paddingHorizontal: 40, paddingTop: 36, paddingBottom: 32, minHeight: 380, justifyContent: "center" }}>
                {step() === 0 ? (
                  /* Step 1：外观明暗 + 10 套实时主题色卡 */
                  <View style={{ gap: 26 }}>
                    <View style={{ flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between", gap: 16 }}>
                      <View style={{ gap: 6, flex: 1 }}>
                        <Text style={{ fontFamily: FONT, fontSize: 26, fontWeight: "700", color: C.text }}>
                          Curio
                        </Text>
                        <Text style={{ fontFamily: FONT, fontSize: 13.5, color: C.text2 }}>
                          {t("onboarding.previewTitle")}
                        </Text>
                      </View>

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

                    {/* 10 套双色主题预览卡片网格（5 列 × 2 行） */}
                    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
                      <Each of={CURIO_THEMES} key={(item) => item.id}>
                        {(preset) => {
                          const selected = () => themeId() === preset().id;
                          const pal = () => (isDark() ? preset().dark : preset().light);
                          const name = () => themeDisplayName(preset().id, preset().name);
                          return (
                            <View
                              role="button"
                              accessibilityLabel={name()}
                              accessibilityState={{ selected: selected() }}
                              onPress={() => store.setThemePreset(preset().id)}
                              style={{
                                width: 122,
                                borderRadius: 12,
                                borderWidth: selected() ? 2 : 1,
                                borderColor: selected() ? C.text : C.border,
                                backgroundColor: pal().sidebar,
                                padding: 10,
                                gap: 10,
                              }}
                            >
                              <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                                <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
                                  <View
                                    style={{
                                      width: 14,
                                      height: 14,
                                      borderRadius: 7,
                                      backgroundColor: pal().accentFill,
                                    }}
                                  />
                                  <View
                                    style={{
                                      width: 14,
                                      height: 14,
                                      borderRadius: 7,
                                      backgroundColor: pal().background,
                                      borderWidth: 1,
                                      borderColor: pal().border,
                                    }}
                                  />
                                </View>
                                {selected() ? <Icon name="check" size={13} color={pal().foreground} /> : null}
                              </View>
                              <Text
                                style={{
                                  fontFamily: FONT,
                                  fontSize: 12,
                                  fontWeight: selected() ? "600" : "500",
                                  color: pal().foreground,
                                  numberOfLines: 1,
                                }}
                              >
                                {name()}
                              </Text>
                            </View>
                          );
                        }}
                      </Each>
                    </View>

                    {/* 支持格式极简胶囊条 */}
                    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                      <Each of={SUPPORTED_FORMATS} key={(f) => f}>
                        {(fmt) => (
                          <Badge variant="outline" size="sm" class="px-2">
                            {fmt()}
                          </Badge>
                        )}
                      </Each>
                    </View>
                  </View>
                ) : step() === 1 ? (
                  /* Step 2：三列极简快捷采集方式 */
                  <View style={{ gap: 26 }}>
                    <Text style={{ fontFamily: FONT, fontSize: 24, fontWeight: "700", color: C.text }}>
                      {t("onboarding.step2Title")}
                    </Text>

                    <View style={{ flexDirection: "row", gap: 12 }}>
                      <Each of={CAPTURE_MODES} key={(c) => c.id}>
                        {(card) => (
                          <View
                            style={{
                              flex: 1,
                              borderRadius: 14,
                              borderWidth: 1,
                              borderColor: C.border,
                              backgroundColor: C.sidebar,
                              padding: 18,
                              gap: 14,
                              justifyContent: "space-between",
                            }}
                          >
                            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                              <View
                                style={{
                                  width: 36,
                                  height: 36,
                                  borderRadius: 10,
                                  backgroundColor: C.bg,
                                  borderWidth: 1,
                                  borderColor: C.border,
                                  alignItems: "center",
                                  justifyContent: "center",
                                }}
                              >
                                <Icon name={card().icon} size={18} accent={card().accent} />
                              </View>
                              {card().shortcut ? (
                                <Kbd>{card().shortcut}</Kbd>
                              ) : card().tagKey ? (
                                <Badge variant="outline" size="sm" class="px-2">
                                  {t(card().tagKey!)}
                                </Badge>
                              ) : null}
                            </View>

                            <View style={{ gap: 5 }}>
                              <Text style={{ fontFamily: FONT, fontSize: 14, fontWeight: "600", color: C.text }}>
                                {t(card().titleKey)}
                              </Text>
                              <Text style={{ fontFamily: FONT, fontSize: 12, color: C.text2, lineHeight: 18 }}>
                                {t(card().descKey)}
                              </Text>
                            </View>
                          </View>
                        )}
                      </Each>
                    </View>

                    {/* 核心快捷键一览 */}
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 16 }}>
                      <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                        <Kbd>Space</Kbd>
                        <Text style={{ fontFamily: FONT, fontSize: 12, color: C.text2 }}>
                          {t("onboarding.feat.spaceTitle")}
                        </Text>
                      </View>
                      <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                        <Kbd>⌘J</Kbd>
                        <Text style={{ fontFamily: FONT, fontSize: 12, color: C.text2 }}>
                          {t("settings.search")}
                        </Text>
                      </View>
                      <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                        <Kbd>⌘,</Kbd>
                        <Text style={{ fontFamily: FONT, fontSize: 12, color: C.text2 }}>
                          {t("nav.settings")}
                        </Text>
                      </View>
                    </View>
                  </View>
                ) : (
                  /* Step 3：AI 视觉模型（可选）极简表单 */
                  <View style={{ gap: 22 }}>
                    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
                      <Text style={{ fontFamily: FONT, fontSize: 24, fontWeight: "700", color: C.text }}>
                        {t("onboarding.vlmOptional")}
                      </Text>
                      {isVLMReady(cfg()) ? (
                        <Badge variant="success" size="sm" class="px-2">
                          {t("onboarding.aiReady", { model: cfg().model })}
                        </Badge>
                      ) : null}
                    </View>

                    <View
                      style={{
                        borderRadius: 14,
                        borderWidth: 1,
                        borderColor: C.border,
                        backgroundColor: C.sidebar,
                        padding: 18,
                        gap: 12,
                      }}
                    >
                      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                        <View style={{ width: 200 }}>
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
                        <View style={{ flex: 1, minWidth: 0 }}>
                          <Input
                            size="sm"
                            placeholder="Base URL"
                            value={cfg().baseUrl}
                            onChange={(v) => store.updateVLMConfig({ baseUrl: v })}
                          />
                        </View>
                      </View>

                      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                        <View style={{ flex: 1, minWidth: 0 }}>
                          <Input
                            size="sm"
                            placeholder="Model"
                            value={cfg().model}
                            onChange={(v) => store.updateVLMConfig({ model: v })}
                          />
                        </View>
                        <View style={{ flex: 1, minWidth: 0 }}>
                          <Input
                            size="sm"
                            masked
                            placeholder={t("onboarding.apiKeyPlaceholder")}
                            value={cfg().apiKey}
                            onChange={(v) => store.updateVLMConfig({ apiKey: v })}
                          />
                        </View>
                        <Button size="sm" variant="outline" disabled={testing()} onPress={() => void handleTest()}>
                          {testing() ? t("onboarding.testing") : t("onboarding.test")}
                        </Button>
                      </View>

                      {testMsg() ? (
                        <Text
                          style={{
                            fontFamily: MONO,
                            fontSize: 11.5,
                            color: testOk() ? "#10b981" : "#ef4444",
                          }}
                        >
                          {testMsg()}
                        </Text>
                      ) : null}
                    </View>
                  </View>
                )}
              </View>

              {/* 固定底栏：零跳动操作区 */}
              <View
                style={{
                  height: 60,
                  flexShrink: 0,
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "space-between",
                  paddingHorizontal: 32,
                  borderTopWidth: 1,
                  borderTopColor: C.border,
                  backgroundColor: C.sidebar,
                }}
              >
                <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                  {step() > 0 ? (
                    <Button variant="ghost" size="sm" onPress={back}>
                      {t("common.prevStep")}
                    </Button>
                  ) : null}
                </View>

                <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                  {step() === STEPS.length - 1 ? (
                    <>
                      <Button variant="outline" size="sm" onPress={() => finish(true)}>
                        {t("onboarding.importNow")}
                      </Button>
                      <Button size="sm" onPress={() => finish(false)}>
                        {t("onboarding.enterCurio")}
                      </Button>
                    </>
                  ) : (
                    <Button size="sm" onPress={next}>
                      {t("common.continue")}
                    </Button>
                  )}
                </View>
              </View>
            </View>
          </View>
        </View>
      ) : null}
    </>
  );
}

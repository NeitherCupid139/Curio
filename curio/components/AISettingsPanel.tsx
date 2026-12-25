// [INPUT]: 依赖 nsgo 的 Clipboard/effect/signal/Text/View、curio/native 的 agentConfigInfo、components/ui 的 Button/Input/Select/Switch/Tabs 全家桶/Textarea/toastManager、../i18n、../seedData、../settingsData、../store、../theme 与 ../types
// [OUTPUT]: 导出 AISettingsPanel（支持内置 VLM 服务商配置与外部 Agent 自带 MCP Server / CLI 接入两种模式并存）
// [POS]: curio/components 的 AI 与外部 Agent 设置面板，由 SettingsDialog 挂载；内置 VLM 与外部 MCP/CLI 自由切换并用。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { Clipboard, colorScheme, effect, signal, Text, View } from "nsh";
import { agentConfigInfo } from "../native";
import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";
import { Select, type SelectOption } from "../../components/ui/select";
import { Switch } from "../../components/ui/switch";
import { Tabs, TabsList, TabsTab } from "../../components/ui/tabs";
import { Textarea } from "../../components/ui/textarea";
import { toastManager } from "../../components/ui/toast";
import { providerPresetLabel, t } from "../i18n";
import { providerIconUri } from "../providerIcons";
import { DEFAULT_VLM_CONFIG } from "../seedData";
import {
  findVLMPresetByBaseUrl,
  findVLMPresetById,
  HTTPS,
  isLocalBaseUrl,
  VLM_PRESETS,
  VLM_PROTOCOL_OPTIONS,
} from "../settingsData";
import type { CurioStore } from "../store";
import { C, FONT, MONO } from "../theme";
import type { VLMConfig, VLMProtocol, VLMProviderProfile } from "../types";

export function AISettingsPanel(props: {
  open: boolean;
  active: boolean;
  store?: CurioStore;
  surfaceCardBg: () => string;
  onTestStatusChange?: (status: "idle" | "ok" | "error") => void;
}) {
  const localCfg = signal<VLMConfig>(DEFAULT_VLM_CONFIG);
  const showKey = signal(false);
  const testing = signal(false);
  const testStatus = signal<"idle" | "ok" | "error">("idle");
  const setTestStatus = (s: "idle" | "ok" | "error") => {
    testStatus.set(s);
    props.onTestStatusChange?.(s);
  };
  const testResult = signal("");
  const fetchedModels = signal<string[]>([]);
  const fetchingModels = signal(false);
  const fetchModelsError = signal("");
  let wasOpen = false;
  let lastAutoFetchKey = "";
  let autoFetchTimer: ReturnType<typeof setTimeout> | null = null;

  const cfg = (): VLMConfig => (props.store ? props.store.vlmConfig() : localCfg());

  const activeProviderId = (): string => {
    const c = cfg();
    return c.providerId || findVLMPresetByBaseUrl(c.baseUrl)?.id || "custom";
  };

  const activePreset = () => findVLMPresetById(activeProviderId()) ?? VLM_PRESETS[VLM_PRESETS.length - 1];

  const activeProtocol = (): VLMProtocol => (cfg().protocol === "responses" ? "responses" : "chat_completions");

  const needsApiKey = () => {
    const preset = activePreset();
    if (!preset.requiresKey) return false;
    return !isLocalBaseUrl(cfg().baseUrl);
  };

  const patchCfg = (patch: Partial<VLMConfig>) => {
    if (props.store) {
      props.store.updateVLMConfig(patch);
      return;
    }
    localCfg.update((c) => {
      const id = c.providerId || "openai";
      const next: VLMConfig = { ...c, ...patch };
      const providers: Record<string, VLMProviderProfile> = { ...(c.providers ?? {}) };
      providers[id] = {
        baseUrl: next.baseUrl,
        apiKey: next.apiKey,
        model: next.model,
        protocol: next.protocol === "responses" ? "responses" : "chat_completions",
      };
      return { ...next, providerId: id, providers };
    });
  };

  const selectProvider = (id: string) => {
    if (!id || id === activeProviderId()) return;
    if (props.store) {
      props.store.selectVLMProvider(id);
    } else {
      const preset = findVLMPresetById(id);
      localCfg.update((c) => {
        const curId = c.providerId || "openai";
        const providers: Record<string, VLMProviderProfile> = { ...(c.providers ?? {}) };
        providers[curId] = {
          baseUrl: c.baseUrl,
          apiKey: c.apiKey,
          model: c.model,
          protocol: c.protocol === "responses" ? "responses" : "chat_completions",
        };
        const saved = providers[id];
        const nextProfile: VLMProviderProfile = saved ?? {
          baseUrl: preset?.baseUrl ?? "",
          apiKey: "",
          model: preset?.model ?? "",
          protocol: preset?.defaultProtocol ?? "chat_completions",
        };
        providers[id] = nextProfile;
        return {
          ...c,
          providerId: id,
          baseUrl: nextProfile.baseUrl,
          apiKey: nextProfile.apiKey,
          model: nextProfile.model,
          protocol: nextProfile.protocol,
          providers,
        };
      });
    }
    lastAutoFetchKey = "";
    fetchedModels.set([]);
    fetchModelsError.set("");
    setTestStatus("idle");
    testResult.set("");
  };

  const activeProviderLabel = () => providerPresetLabel(activePreset().id, activePreset().label);

  const providerOptions = (): SelectOption[] => {
    const dark = colorScheme() === "dark";
    return VLM_PRESETS.map((p) => {
      const uri = providerIconUri(p.id, dark);
      return {
        value: p.id,
        title: providerPresetLabel(p.id, p.label),
        iconUri: uri || undefined,
        iconName: uri ? undefined : "sliders-horizontal",
      };
    });
  };

  const handleFetchModels = async (silent = false) => {
    if (!props.store) {
      if (!silent) toastManager.add({ title: t("ai.previewNoFetch"), type: "info" });
      return;
    }
    const base = cfg().baseUrl.trim();
    const key = cfg().apiKey.trim();
    if (!base || (needsApiKey() && !key)) {
      if (!silent) fetchModelsError.set(needsApiKey() ? t("ai.needUrlKey") : t("ai.needUrl"));
      return;
    }
    fetchingModels.set(true);
    fetchModelsError.set("");
    try {
      const list = await props.store.fetchVLMModels();
      fetchedModels.set(list);
      if (list.length > 0 && !cfg().model.trim()) patchCfg({ model: list[0] });
      if (!silent) toastManager.add({ title: t("ai.fetchedModelsHint", { count: list.length }), type: "success" });
    } catch (err) {
      const msg = String(err instanceof Error ? err.message : err);
      fetchModelsError.set(msg);
      if (!silent) toastManager.add({ title: t("ai.fetchModelsError"), description: msg, type: "error" });
    } finally {
      fetchingModels.set(false);
    }
  };

  effect(() => {
    const isOpen = props.open;
    if (isOpen && !wasOpen) {
      queueMicrotask(() => {
        testResult.set("");
        setTestStatus("idle");
        fetchModelsError.set("");
      });
    }
    wasOpen = isOpen;
  });

  // 自动拉取当前服务商可用模型
  effect(() => {
    if (!props.open || !props.active || !props.store) {
      if (autoFetchTimer) {
        clearTimeout(autoFetchTimer);
        autoFetchTimer = null;
      }
      return;
    }
    const id = activeProviderId();
    const base = cfg().baseUrl.trim();
    const key = cfg().apiKey.trim();
    if (!base) return;
    if (needsApiKey() && key.length < 8) return;
    const sig = `${id}|${base}|${key}`;
    if (sig === lastAutoFetchKey) return;
    if (autoFetchTimer) clearTimeout(autoFetchTimer);
    autoFetchTimer = setTimeout(() => {
      lastAutoFetchKey = sig;
      void handleFetchModels(true);
    }, 450);
  });

  const availableModels = () => {
    const remote = fetchedModels();
    let list: string[];
    if (remote.length > 0) {
      const q = cfg().model.trim().toLowerCase();
      const exact = remote.includes(cfg().model.trim());
      const filtered = q && !exact ? remote.filter((m) => m.toLowerCase().includes(q)) : remote;
      list = filtered.length > 0 ? filtered : remote;
    } else {
      list = activePreset().models;
    }
    return list.slice(0, 36);
  };

  const pasteApiKey = async () => {
    try {
      const txt = (await Clipboard.readText()).trim();
      if (!txt) {
        toastManager.add({ title: t("ai.clipboardEmpty"), type: "info" });
        return;
      }
      patchCfg({ apiKey: txt });
      setTestStatus("idle");
      testResult.set("");
      toastManager.add({ title: t("ai.clipboardFilled", { provider: activeProviderLabel() }), type: "success" });
    } catch {
      toastManager.add({ title: t("ai.clipboardReadError"), type: "error" });
    }
  };

  const handleTest = async () => {
    if (!props.store) {
      toastManager.add({ title: t("ai.previewNoTest"), type: "info" });
      return;
    }
    const cleanBase = cfg().baseUrl.trim();
    const cleanKey = cfg().apiKey.trim();
    const cleanModel = cfg().model.trim();
    if (!cleanBase || !cleanModel || (needsApiKey() && !cleanKey)) {
      setTestStatus("error");
      testResult.set(needsApiKey() ? t("ai.needUrlKeyModel") : t("ai.needUrlModel"));
      return;
    }
    patchCfg({ baseUrl: cleanBase, apiKey: cleanKey, model: cleanModel });
    testing.set(true);
    setTestStatus("idle");
    testResult.set("");
    try {
      const msg = await props.store.testVLM();
      setTestStatus("ok");
      testResult.set(msg || t("ai.testOk"));
      toastManager.add({ title: t("ai.testSuccessToast", { provider: activeProviderLabel() }), description: msg, type: "success" });
    } catch (err) {
      const msg = String(err instanceof Error ? err.message : err);
      setTestStatus("error");
      testResult.set(msg);
      toastManager.add({ title: t("ai.testFailToast", { provider: activeProviderLabel() }), description: msg, type: "error" });
    } finally {
      testing.set(false);
    }
  };

  const modelHint = () =>
    fetchModelsError()
      ? fetchModelsError()
      : fetchedModels().length > 0
        ? t("ai.fetchedModelsHint", { count: fetchedModels().length })
        : t("ai.defaultModelsHint");

  const testDescColor = () =>
    testResult() ? (testStatus() === "error" ? C.red : testStatus() === "ok" ? C.success : undefined) : undefined;

  const protocolEndpointHint = () =>
    activeProtocol() === "responses" ? "/responses" : "/chat/completions";

  return (
    <View style={{ gap: 16 }}>
      {/* 服务商与独立配置 */}
      <View style={{ gap: 8 }}>
        <Text style={{ fontFamily: FONT, fontSize: 12.5, fontWeight: "600", color: C.text2, paddingLeft: 4 }}>
          {t("ai.group.config")}
        </Text>
        <View
          style={{
            borderRadius: 12,
            borderWidth: 1,
            borderColor: C.border,
            backgroundColor: props.surfaceCardBg(),
            overflow: "hidden",
          }}
        >
          <Row title={t("ai.provider")} desc={t("ai.providerDesc")}>
            <View style={{ width: 260 }}>
              <Select
                searchable
                searchPlaceholder={t("ai.providerSearch")}
                items={providerOptions()}
                value={activeProviderId()}
                onChange={(v) => {
                  if (v) selectProvider(v);
                }}
                accessibilityLabel={t("ai.providerAria")}
              />
            </View>
          </Row>

          <Row title={t("ai.protocol")} desc={protocolEndpointHint()}>
            <Tabs
              value={activeProtocol()}
              onChange={(v) => {
                patchCfg({ protocol: v as VLMProtocol });
                setTestStatus("idle");
                testResult.set("");
              }}
            >
              <TabsList size="sm">
                <Each of={VLM_PROTOCOL_OPTIONS} key={(o) => o.value}>
                  {(opt) => (
                    <TabsTab value={opt().value}>
                      {opt().value === "responses" ? t("ai.protocol.responses") : t("ai.protocol.chat")}
                    </TabsTab>
                  )}
                </Each>
              </TabsList>
            </Tabs>
          </Row>

          <Row title="Base URL">
            <View style={{ width: 340 }}>
              <Input
                value={cfg().baseUrl}
                onChange={(v) => {
                  patchCfg({ baseUrl: v });
                  setTestStatus("idle");
                }}
                placeholder={activePreset().baseUrl || `${HTTPS}api.example.com/v1`}
              />
            </View>
          </Row>

          <Row title="API Key">
            <View style={{ width: 340, flexDirection: "row", alignItems: "center", gap: 6 }}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Input
                  masked={!showKey()}
                  value={cfg().apiKey}
                  onChange={(v) => {
                    patchCfg({ apiKey: v });
                    setTestStatus("idle");
                  }}
                  placeholder={needsApiKey() ? `${activeProviderLabel()} API Key` : t("ai.apiKeyLocalPlaceholder")}
                />
              </View>
              <Button size="sm" variant="outline" onPress={() => void pasteApiKey()}>
                {t("common.paste")}
              </Button>
              <Button size="sm" variant="ghost" onPress={() => showKey.set(!showKey())}>
                {showKey() ? t("common.hide") : t("common.show")}
              </Button>
            </View>
          </Row>

          {/* 模型输入行 + 下方整行横向模型列表 */}
          <View>
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 20, paddingHorizontal: 16, paddingTop: 13, paddingBottom: availableModels().length > 0 ? 10 : 13 }}>
              <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
                <Text style={{ fontFamily: FONT, fontSize: 13.5, fontWeight: "600", color: C.text }}>
                  {t("ai.model")}
                </Text>
                <Text style={{ fontFamily: fetchModelsError() ? MONO : FONT, fontSize: 11.5, lineHeight: 16, color: fetchModelsError() ? C.red : C.text2 }}>
                  {modelHint()}
                </Text>
              </View>
              <View style={{ width: 340, flexShrink: 0, flexDirection: "row", alignItems: "center", gap: 6 }}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Input
                    value={cfg().model}
                    onChange={(v) => {
                      patchCfg({ model: v });
                      setTestStatus("idle");
                    }}
                    placeholder={activePreset().model || t("ai.modelPlaceholder")}
                  />
                </View>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={fetchingModels()}
                  onPress={() => {
                    lastAutoFetchKey = "";
                    void handleFetchModels(false);
                  }}
                >
                  {fetchingModels() ? t("ai.fetchingModels") : t("ai.fetchModels")}
                </Button>
              </View>
            </View>

            {availableModels().length > 0 ? (
              <View
                style={{
                  paddingHorizontal: 16,
                  paddingBottom: 14,
                  flexDirection: "row",
                  flexWrap: "wrap",
                  gap: 6,
                }}
              >
                <Each of={availableModels()} key={(m) => m}>
                  {(m) => {
                    const active = () => cfg().model.trim() === m();
                    return (
                      <View
                        role="button"
                        accessibilityLabel={m()}
                        accessibilityState={{ selected: active() }}
                        onPress={() => {
                          patchCfg({ model: m() });
                          setTestStatus("idle");
                        }}
                        class="cursor-pointer transition"
                        style={{
                          height: 28,
                          paddingHorizontal: 10,
                          borderRadius: 7,
                          borderWidth: 1,
                          borderColor: active() ? C.accent : C.border,
                          backgroundColor: active() ? C.bg : "transparent",
                          alignItems: "center",
                          justifyContent: "center",
                          boxShadow: active() ? "0 1px 2px rgba(0,0,0,0.06)" : "none",
                        }}
                      >
                        <Text
                          style={{
                            fontFamily: MONO,
                            fontSize: 11.5,
                            fontWeight: active() ? "600" : "400",
                            color: active() ? C.text : C.text2,
                          }}
                        >
                          {m()}
                        </Text>
                      </View>
                    );
                  }}
                </Each>
              </View>
            ) : null}
            <View style={{ height: 1, backgroundColor: C.border, marginHorizontal: 16 }} />
          </View>

          <Row title={t("ai.customPrompt")} last>
            <View style={{ width: 340 }}>
              <Textarea
                value={cfg().customPrompt}
                onChange={(v) => patchCfg({ customPrompt: v })}
                placeholder={t("ai.customPromptPlaceholder")}
              />
            </View>
          </Row>
        </View>
      </View>

      {/* 分类行为 */}
      <View style={{ gap: 8 }}>
        <Text style={{ fontFamily: FONT, fontSize: 12.5, fontWeight: "600", color: C.text2, paddingLeft: 4 }}>
          {t("ai.group.behavior")}
        </Text>
        <View
          style={{
            borderRadius: 12,
            borderWidth: 1,
            borderColor: C.border,
            backgroundColor: props.surfaceCardBg(),
            overflow: "hidden",
          }}
        >
          <Row title={t("ai.autoClassify")}>
            <Switch checked={cfg().autoClassify} onChange={(v) => patchCfg({ autoClassify: v })} />
          </Row>
          <Row title={t("ai.autoRename")} last>
            <Switch checked={cfg().autoRenameFiles} onChange={(v) => patchCfg({ autoRenameFiles: v })} />
          </Row>
        </View>
      </View>

      {/* 连通测试 */}
      <View style={{ gap: 8 }}>
        <Text style={{ fontFamily: FONT, fontSize: 12.5, fontWeight: "600", color: C.text2, paddingLeft: 4 }}>
          {t("ai.group.connectivity")}
        </Text>
        <View
          style={{
            borderRadius: 12,
            borderWidth: 1,
            borderColor: C.border,
            backgroundColor: props.surfaceCardBg(),
            overflow: "hidden",
          }}
        >
          <Row title={t("ai.testCurrent")} desc={testResult() || undefined} descColor={testDescColor()} last>
            <Button size="sm" variant="outline" disabled={testing()} onPress={() => void handleTest()}>
              {testing() ? t("ai.testing") : t("ai.testAction")}
            </Button>
          </Row>
        </View>
      </View>

      {/* 外部 Agent 接入：自带 MCP Server + CLI（与内置 VLM 并行共存） */}
      <ExternalAgentCard surfaceCardBg={props.surfaceCardBg} />
    </View>
  );
}

interface AgentConfigPayload {
  executablePath: string;
  libraryRoot: string;
  mcpConfigJson: string;
  cliStatsCmd: string;
  cliListCmd: string;
}

function ExternalAgentCard(props: { surfaceCardBg: () => string }) {
  const initial = ((): AgentConfigPayload | null => {
    try {
      const raw = agentConfigInfo();
      return raw ? (JSON.parse(raw) as AgentConfigPayload) : null;
    } catch {
      return null;
    }
  })();
  const info = signal<AgentConfigPayload | null>(initial);

  const copyMCP = () => {
    const data = info();
    if (!data?.mcpConfigJson) return;
    Clipboard.writeText(data.mcpConfigJson);
    toastManager.add({ title: t("ai.agent.copiedMCPToast"), type: "success" });
  };

  const copyCLI = () => {
    const data = info();
    if (!data?.cliStatsCmd) return;
    Clipboard.writeText(data.cliStatsCmd);
    toastManager.add({ title: t("ai.agent.copiedCLIToast"), type: "success" });
  };

  return (
    <View style={{ gap: 8 }}>
      <Text style={{ fontFamily: FONT, fontSize: 12.5, fontWeight: "600", color: C.text2, paddingLeft: 4 }}>
        {t("ai.agent.group")}
      </Text>
      <View
        style={{
          borderRadius: 12,
          borderWidth: 1,
          borderColor: C.border,
          backgroundColor: props.surfaceCardBg(),
          overflow: "hidden",
        }}
      >
        <Row
          title={t("ai.agent.mcpTitle")}
          desc={t("ai.agent.mcpDesc")}
        >
          <Button size="sm" variant="outline" onPress={copyMCP}>
            {t("ai.agent.copyMCP")}
          </Button>
        </Row>
        <Row
          title={t("ai.agent.cliTitle")}
          desc={info()?.cliStatsCmd || "curio cli stats | list | search | import | update"}
          last
        >
          <Button size="sm" variant="outline" onPress={copyCLI}>
            {t("ai.agent.copyCLI")}
          </Button>
        </Row>
      </View>
    </View>
  );
}

function Row(props: {
  title: string;
  desc?: string;
  descColor?: string;
  last?: boolean;
  children?: unknown;
}) {
  return (
    <View>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 20, paddingHorizontal: 16, paddingVertical: 13 }}>
        <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
          <Text style={{ fontFamily: FONT, fontSize: 13.5, fontWeight: "600", color: C.text }}>
            {props.title}
          </Text>
          {props.desc ? (
            <Text style={{ fontFamily: MONO, fontSize: 11.5, lineHeight: 16, color: props.descColor ?? C.text2 }}>
              {props.desc}
            </Text>
          ) : null}
        </View>
        <View style={{ flexShrink: 0, flexDirection: "row", alignItems: "center", gap: 8 }}>
          {props.children as never}
        </View>
      </View>
      {props.last ? null : <View style={{ height: 1, backgroundColor: C.border, marginHorizontal: 16 }} />}
    </View>
  );
}

// [INPUT]: 依赖 nsgo 的 Clipboard/colorScheme/effect/Scroll/signal/Text/token/View、curio/native 的 revealInFinder、components/ui 的 Badge/Button/Dialog/DialogPopup/Icon/Input/Select/Switch/Tabs 全家桶/toastManager、./AISettingsPanel、./BackupSettingsPanel、../i18n、../store、../settingsData、../theme、../themes 与 ../types
// [OUTPUT]: 导出 SettingsDialog（双栏 macOS 风格设置弹窗：左侧搜索与分组导航 + 右侧标题与圆角分组卡片，语言切换采用 Select 下拉菜单，AI 分类委托 AISettingsPanel，云盘备份委托 BackupSettingsPanel）
// [POS]: curio/components 的全局设置弹窗，收敛全部界面外观与配色主题、素材库、云盘备份、AI 接口与快捷键速查，修改即时保存。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { Clipboard, colorScheme, effect, Scroll, signal, Text, token, View } from "nsh";
import { appVersion, checkForUpdates, installUpdate, openExternalURL, revealInFinder } from "../native";
import { pendingUpdateCheck } from "../native/window-state";
import { Badge } from "../../components/ui/badge";
import { Button } from "../../components/ui/button";
import { Dialog, DialogPopup } from "../../components/ui/dialog";
import { Icon } from "../../components/ui/icon";
import { Input } from "../../components/ui/input";
import { Select, type SelectOption } from "../../components/ui/select";
import { Switch } from "../../components/ui/switch";
import { Tabs, TabsList, TabsTab } from "../../components/ui/tabs";
import { toastManager } from "../../components/ui/toast";
import { DEFAULT_VLM_CONFIG } from "../seedData";
import {
  LAYOUT_OPTIONS,
  SEARCH_INDEX,
  SETTINGS_SECTIONS,
  SHORTCUTS,
  THEME_OPTIONS,
  THUMB_CACHE_MB_OPTIONS,
  type SectionKey,
} from "../settingsData";
import { applyLocale, locale, LOCALE_OPTIONS, t, themeDisplayName, type Locale } from "../i18n";
import { formatBytes, isVLMReady, type CurioStore } from "../store";
import { applyColorSchemeMode, applyThemeId, C, colorSchemeMode, FONT, MONO, themeId } from "../theme";
import { CURIO_THEMES, type ColorSchemeMode, type ThemeId, type ThemePreset } from "../themes";
import type { LayoutMode, ThumbCacheStats, VLMConfig } from "../types";
import { AISettingsPanel } from "./AISettingsPanel";
import { BackupSettingsPanel, providerDisplayName } from "./BackupSettingsPanel";

function isDark(): boolean {
  return colorScheme() === "dark";
}

function surfaceCardBg(): string {
  return themeId() === "neutral" ? (isDark() ? "#1c1c1e" : "#f4f4f5") : C.muted;
}

interface UpdateInfoState {
  currentVersion: string;
  latestVersion: string;
  hasUpdate: boolean;
  releaseName: string;
  releaseNotes: string;
  publishedAt: string;
  htmlUrl: string;
  assetName: string;
  assetUrl: string;
  assetSize: number;
  repo: string;
  message?: string;
}

export function SettingsDialog(props: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  store?: CurioStore;
}) {
  const tab = signal<SectionKey>("ai");
  const searchQuery = signal("");
  const localCfg = signal<VLMConfig>(DEFAULT_VLM_CONFIG);
  const aiTestStatus = signal<"idle" | "ok" | "error">("idle");
  let initVer = "0.2.0";
  try {
    initVer = appVersion() || "0.2.0";
  } catch {}
  const currentVer = signal(initVer);
  const checkingUpdate = signal(false);
  const installingUpdate = signal(false);
  const updateInfo = signal<UpdateInfoState | null>(null);
  const updateError = signal("");
  const cacheStats = signal<ThumbCacheStats | null>(null);
  let wasOpen = false;

  const refreshCacheStats = () => {
    if (!props.store) return;
    cacheStats.set(props.store.getThumbCacheStats());
  };

  const handleCheckUpdate = async () => {
    checkingUpdate.set(true);
    updateError.set("");
    try {
      const raw = await checkForUpdates();
      const info = JSON.parse(raw) as UpdateInfoState & { error?: string };
      if (info.currentVersion) currentVer.set(info.currentVersion);
      if (info.error) {
        updateError.set(info.error);
        toastManager.add({ title: t("settings.general.updateCheckFailed"), description: info.error, type: "error" });
        return;
      }
      updateInfo.set(info);
      if (info.hasUpdate) {
        toastManager.add({ title: t("settings.general.updatesFound", { version: info.latestVersion }), description: info.releaseName || t("settings.general.updatesFromGitHub"), type: "success" });
      } else {
        toastManager.add({ title: info.message || t("settings.general.updatesCurrentLatest", { version: currentVer() }), type: "info" });
      }
    } catch (err) {
      const msg = String(err instanceof Error ? err.message : err);
      updateError.set(msg);
      toastManager.add({ title: t("settings.general.updateCheckFailed"), description: msg, type: "error" });
    } finally {
      checkingUpdate.set(false);
    }
  };

  const handleInstallUpdate = async () => {
    const info = updateInfo();
    if (!info) return;
    installingUpdate.set(true);
    try {
      const raw = await installUpdate(info.assetUrl || "", info.assetName || "", info.htmlUrl || "");
      const res = JSON.parse(raw || "{}") as { ok?: boolean; message?: string; error?: string };
      if (res.ok === false) {
        toastManager.add({ title: t("settings.general.updateDownloadFailed"), description: res.error || res.message || "", type: "error" });
      } else {
        toastManager.add({ title: res.message || t("settings.general.updateInstallStarted"), type: "success" });
      }
    } catch (err) {
      const msg = String(err instanceof Error ? err.message : err);
      toastManager.add({ title: t("settings.general.updateDownloadFailed"), description: msg, type: "error" });
    } finally {
      installingUpdate.set(false);
    }
  };

  const handleOpenReleasePage = async () => {
    const url = updateInfo()?.htmlUrl || "https://github.com/NeitherCupid139/Curio/releases";
    try {
      await openExternalURL(url);
    } catch {
      toastManager.add({ title: t("settings.general.openBrowserFailed"), type: "info" });
    }
  };

  const cfg = (): VLMConfig => (props.store ? props.store.vlmConfig() : localCfg());
  const aiConfigured = () => isVLMReady(cfg());
  const patchCfg = (patch: Partial<VLMConfig>) => {
    if (props.store) props.store.updateVLMConfig(patch);
    else localCfg.update((c) => ({ ...c, ...patch }));
  };

  let lastUpdateCheckSeq = pendingUpdateCheck();
  effect(() => {
    const seq = pendingUpdateCheck();
    if (seq !== lastUpdateCheckSeq) {
      lastUpdateCheckSeq = seq;
      queueMicrotask(() => {
        tab.set("general");
        searchQuery.set("");
        void handleCheckUpdate();
      });
    }
  });

  effect(() => {
    const isOpen = props.open;
    if (isOpen && !wasOpen) {
      queueMicrotask(() => {
        if (props.store) {
          const initial = props.store.settingsInitialTab();
          tab.set(initial === "vlm" ? "ai" : initial === "library" ? "library" : "general");
        }
        searchQuery.set("");
        refreshCacheStats();
      });
    }
    wasOpen = isOpen;
  });

  effect(() => {
    if (props.open && tab() === "library") {
      refreshCacheStats();
    }
  });

  const sectionLabel = (key: SectionKey): string => t(`settings.section.${key}`);
  const localeSelectItems: SelectOption[] = LOCALE_OPTIONS.map((opt) => ({
    value: opt.value,
    title: opt.label,
  }));
  const cacheCapItems: SelectOption[] = THUMB_CACHE_MB_OPTIONS.map((opt) => ({
    value: opt.value,
    title: opt.label,
  }));

  const searchResults = () => {
    const q = searchQuery().trim().toLowerCase();
    if (!q) return [];
    const terms = q.split(/\s+/).filter(Boolean);
    return SEARCH_INDEX.filter((entry) => {
      const sec = sectionLabel(entry.section);
      const title = entry.titleKey ? t(entry.titleKey) : entry.title;
      const desc = entry.descKey ? t(entry.descKey) : entry.desc;
      const hay = `${sec} ${entry.sectionLabel} ${title} ${entry.title} ${desc} ${entry.desc} ${entry.keywords}`.toLowerCase();
      return terms.every((term) => hay.includes(term));
    });
  };

  const currentSection = () => SETTINGS_SECTIONS.find((s) => s.key === tab()) ?? SETTINGS_SECTIONS[0];
  const pageTitle = () => (searchQuery().trim() ? t("settings.search") : sectionLabel(currentSection().key));

  const openLibFolder = async () => {
    const dir = props.store ? props.store.libRoot() : "";
    if (!dir) return;
    try {
      await revealInFinder(dir);
    } catch {
      toastManager.add({ title: t("settings.general.openFolderFailed"), type: "info" });
    }
  };



  const jumpToSection = (section: SectionKey) => {
    searchQuery.set("");
    tab.set(section);
  };

  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange}>
      <DialogPopup showCloseButton={false} class="h-[640px] max-w-[860px] overflow-hidden p-0">
        <View class="flex min-h-0 flex-1 flex-row overflow-hidden" style={{ backgroundColor: C.sidebar }}>
          {/* 左侧导航栏：搜索 + 分类列表 */}
          <View style={{ width: 204, flexShrink: 0, flexDirection: "column", paddingTop: 14, paddingBottom: 10, paddingHorizontal: 10, gap: 10, backgroundColor: C.sidebar }}>
            <View style={{ height: 32, flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 9, borderRadius: 8, borderWidth: 1, borderColor: C.border, backgroundColor: C.bg }}>
              <Icon name="search" size={13} color={token("muted-foreground")} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Input unstyled size="sm" value={searchQuery()} onChange={(v) => searchQuery.set(v)} placeholder={t("settings.search")} accessibilityLabel={t("settings.searchAria")} />
              </View>
              {searchQuery().trim() ? (
                <View role="button" accessibilityLabel={t("settings.clearSearch")} onPress={() => searchQuery.set("")} style={{ padding: 2 }}>
                  <Icon name="x" size={12} color={C.text2} />
                </View>
              ) : null}
            </View>

            <View style={{ gap: 2 }}>
              <Each of={SETTINGS_SECTIONS} key={(s) => s.key}>
                {(s) => (
                  <NavItem icon={s().icon} label={sectionLabel(s().key)} active={tab() === s().key} onPress={() => jumpToSection(s().key)} />
                )}
              </Each>
            </View>
          </View>

          {/* 右侧主面板：圆角卡片容器 + 固定标题 + 滚动设置区 */}
          <View style={{ flex: 1, minWidth: 0, minHeight: 0, paddingTop: 8, paddingRight: 8, paddingBottom: 8, paddingLeft: 0 }}>
            <View style={{ flex: 1, minWidth: 0, minHeight: 0, flexDirection: "column", borderRadius: 14, borderWidth: 1, borderColor: C.border, backgroundColor: C.bg, overflow: "hidden" }}>
              <View style={{ flexShrink: 0, flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 24, paddingTop: 18, paddingBottom: 12, gap: 12 }}>
                <Text style={{ fontFamily: FONT, fontSize: 20, fontWeight: "700", color: C.text }}>{pageTitle()}</Text>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flexShrink: 0 }}>
                  {tab() === "ai" && !searchQuery().trim() ? (
                    <Badge variant={aiTestStatus() === "ok" ? "success" : aiConfigured() ? "info" : "secondary"}>
                      {aiTestStatus() === "ok" ? t("settings.badge.connected") : aiConfigured() ? t("settings.badge.configured") : t("settings.badge.unconfigured")}
                    </Badge>
                  ) : null}
                  {tab() === "backup" && !searchQuery().trim() ? (
                    <Badge variant={props.store?.backupConfig().connected ? "success" : "secondary"}>
                      {props.store?.backupConfig().connected
                        ? t("settings.badge.backupConnected", { provider: providerDisplayName(props.store.backupConfig().provider) })
                        : t("settings.badge.backupDisconnected")}
                    </Badge>
                  ) : null}
                  <Button size="icon-sm" variant="ghost" accessibilityLabel={t("settings.close")} onPress={() => props.onOpenChange(false)}>
                    <Icon name="x" size={16} color={token("foreground")} />
                  </Button>
                </View>
              </View>

              <Scroll class="min-h-0 flex-1" contentStyle={{ paddingHorizontal: 24, paddingBottom: 24, gap: 16 }}>
                {searchQuery().trim() ? (
                  <View style={{ gap: 16 }}>
                    <SettingsGroup title={t("settings.searchResults")}>
                      {searchResults().length === 0 ? (
                        <View style={{ padding: 18, alignItems: "center" }}>
                          <Text style={{ fontFamily: FONT, fontSize: 12.5, color: C.text2 }}>{t("settings.noSearchResults")}</Text>
                        </View>
                      ) : (
                        <Each of={searchResults()} key={(e) => `${e.section}:${e.title}`}>
                          {(e) => {
                            const itemTitle = () => (e().titleKey ? t(e().titleKey!) : e().title);
                            const itemDesc = () => (e().descKey ? t(e().descKey!) : e().desc);
                            return (
                              <View
                                role="button"
                                accessibilityLabel={itemTitle()}
                                onPress={() => jumpToSection(e().section)}
                                class="flex w-full cursor-pointer flex-row items-center justify-between gap-3 px-4 py-3 transition hover:bg-accent/40"
                                style={{ borderBottomWidth: 1, borderBottomColor: C.border }}
                              >
                                <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                                  <Text style={{ fontFamily: FONT, fontSize: 13.5, fontWeight: "600", color: C.text }}>{itemTitle()}</Text>
                                  <Text style={{ fontFamily: FONT, fontSize: 12, color: C.text2 }}>{sectionLabel(e().section)} · {itemDesc()}</Text>
                                </View>
                                <Icon name="chevron-right" size={14} color={token("muted-foreground")} />
                              </View>
                            );
                          }}
                        </Each>
                      )}
                    </SettingsGroup>
                  </View>
                ) : tab() === "general" ? (
                  <View style={{ gap: 16 }}>
                    <SettingsGroup title={t("settings.general.languageGroup")}>
                      <SettingRow
                        title={t("settings.general.languageTitle")}
                        desc={t("settings.general.languageDesc")}
                        last
                      >
                        <View style={{ width: 176 }}>
                          <Select
                            size="sm"
                            items={localeSelectItems}
                            value={locale()}
                            onChange={(v) => {
                              if (!v) return;
                              if (props.store) {
                                props.store.setLocale(v as Locale);
                              } else {
                                applyLocale(v);
                              }
                            }}
                            accessibilityLabel={t("settings.general.languageSelectAria")}
                          />
                        </View>
                      </SettingRow>
                    </SettingsGroup>

                    <SettingsGroup title={t("settings.general.galleryImport")}>
                      {props.store ? (
                        <SwitchRow
                          title={t("settings.general.cardMinimalTitle")}
                          desc={t("settings.general.cardMinimalDesc")}
                          checked={props.store.cardMinimal()}
                          onChange={(v) => props.store!.cardMinimal.set(v)}
                        />
                      ) : null}
                      <SwitchRow
                        title={t("settings.general.importCopyTitle")}
                        desc={t("settings.general.importCopyDesc")}
                        checked={cfg().importCopyFiles}
                        onChange={(v) => patchCfg({ importCopyFiles: v })}
                        last={!props.store}
                      />
                      {props.store ? (
                        <SettingRow
                          title={t("settings.general.onboardingTitle")}
                          desc={t("settings.general.onboardingDesc")}
                          last
                        >
                          <Button
                            size="sm"
                            variant="outline"
                            onPress={() => {
                              props.onOpenChange(false);
                              props.store!.openOnboarding();
                            }}
                          >
                            {t("settings.general.onboardingAction")}
                          </Button>
                        </SettingRow>
                      ) : null}
                    </SettingsGroup>

                    <SettingsGroup title={t("settings.general.updatesGroup")}>
                      <SettingRow
                        title={`Curio v${currentVer()}`}
                        desc={
                          updateError()
                            ? updateError()
                            : updateInfo()
                              ? updateInfo()!.message || (updateInfo()!.hasUpdate ? t("settings.general.updatesFound", { version: updateInfo()!.latestVersion }) : t("settings.general.updatesLatest"))
                              : t("settings.general.updatesDefaultDesc")
                        }
                        descColor={updateError() ? C.red : updateInfo()?.hasUpdate ? C.success : undefined}
                        last={!updateInfo()?.hasUpdate}
                      >
                        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                          <Button size="sm" variant="ghost" onPress={() => void handleOpenReleasePage()}>
                            Releases
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={checkingUpdate()}
                            onPress={() => void handleCheckUpdate()}
                          >
                            {checkingUpdate() ? t("settings.general.checkingUpdate") : t("settings.general.checkUpdate")}
                          </Button>
                        </View>
                      </SettingRow>
                      {updateInfo()?.hasUpdate ? (
                        <View style={{ paddingHorizontal: 16, paddingVertical: 13, gap: 10 }}>
                          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
                            <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flex: 1, minWidth: 0 }}>
                              <Badge variant="success">{`v${updateInfo()!.latestVersion}`}</Badge>
                              <Text style={{ fontFamily: FONT, fontSize: 13, fontWeight: "600", color: C.text, numberOfLines: 1 }}>
                                {updateInfo()!.releaseName || `Curio v${updateInfo()!.latestVersion}`}
                              </Text>
                            </View>
                            <Button
                              size="sm"
                              disabled={installingUpdate()}
                              onPress={() => void handleInstallUpdate()}
                            >
                              {installingUpdate() ? t("settings.general.downloading") : updateInfo()!.assetUrl ? t("settings.general.downloadInstall") : t("settings.general.goDownload")}
                            </Button>
                          </View>
                          {updateInfo()!.releaseNotes ? (
                            <Text style={{ fontFamily: FONT, fontSize: 12, lineHeight: 17, color: C.text2 }}>
                              {updateInfo()!.releaseNotes.slice(0, 400)}
                            </Text>
                          ) : null}
                        </View>
                      ) : null}
                    </SettingsGroup>
                  </View>
                ) : tab() === "appearance" ? (
                  <View style={{ gap: 18 }}>
                    <SettingsGroup title={t("settings.appearance.group")}>
                      <SettingRow title={t("settings.appearance.modeTitle")} desc={t("settings.appearance.modeDesc")} last>
                        <Tabs
                          value={colorSchemeMode()}
                          onChange={(v) => {
                            const mode = (v === "light" || v === "dark" ? v : "system") as ColorSchemeMode;
                            if (props.store) props.store.setAppearanceMode(mode);
                            else applyColorSchemeMode(mode);
                          }}
                        >
                          <TabsList size="sm">
                            <Each of={THEME_OPTIONS} key={(o) => o.value}>
                              {(opt) => <TabsTab value={opt().value}>{t(`settings.appearance.${opt().value}`)}</TabsTab>}
                            </Each>
                          </TabsList>
                        </Tabs>
                      </SettingRow>
                    </SettingsGroup>

                    <View style={{ gap: 8 }}>
                      <Text style={{ fontFamily: FONT, fontSize: 12.5, fontWeight: "600", color: C.text2, paddingLeft: 4 }}>
                        {t("settings.appearance.theme")}
                      </Text>
                      <Text style={{ fontFamily: FONT, fontSize: 12, color: C.text3, paddingLeft: 4 }}>
                        {isDark() ? t("settings.appearance.darkWindow") : t("settings.appearance.lightWindow")}
                      </Text>
                      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10, paddingTop: 2 }}>
                        <Each of={CURIO_THEMES} key={(item) => item.id}>
                          {(preset) => (
                            <ThemeCard
                              preset={preset()}
                              dark={isDark()}
                              selected={themeId() === preset().id}
                              onSelect={(id) => {
                                if (props.store) props.store.setThemePreset(id);
                                else applyThemeId(id);
                              }}
                            />
                          )}
                        </Each>
                      </View>
                    </View>

                    {props.store ? (
                      <SettingsGroup title={t("settings.appearance.layoutGroup")}>
                        <SettingRow title={t("settings.appearance.layoutTitle")} desc={t("settings.appearance.layoutDesc")} last>
                          <Tabs
                            value={props.store.layoutMode()}
                            onChange={(v) => props.store!.layoutMode.set(v as LayoutMode)}
                          >
                            <TabsList size="sm">
                              <Each of={LAYOUT_OPTIONS} key={(o) => o.value}>
                                {(opt) => <TabsTab value={opt().value}>{t(`topbar.layout.${opt().value}`)}</TabsTab>}
                              </Each>
                            </TabsList>
                          </Tabs>
                        </SettingRow>
                      </SettingsGroup>
                    ) : null}
                  </View>
                ) : tab() === "library" ? (
                  <View style={{ gap: 16 }}>
                    <SettingsGroup title={t("settings.library.storageGroup")}>
                      <SettingRow title={t("settings.library.dirTitle")} desc={t("settings.library.dirDesc")}>
                        <View style={{ flexDirection: "row", gap: 6 }}>
                          <Button
                            size="sm"
                            variant="outline"
                            onPress={() => {
                              const p = props.store ? props.store.libRoot() : "~/Library/Application Support/Curio";
                              void Clipboard.writeText(p);
                              toastManager.add({ title: t("settings.library.copiedPath"), type: "info" });
                            }}
                          >
                            {t("settings.library.copyPath")}
                          </Button>
                          {props.store ? (
                            <Button size="sm" variant="outline" onPress={() => void openLibFolder()}>
                              {t("settings.library.openInFinder")}
                            </Button>
                          ) : null}
                        </View>
                      </SettingRow>
                      <View style={{ paddingHorizontal: 16, paddingBottom: 14 }}>
                        <Text style={{ fontFamily: MONO, fontSize: 11.5, color: C.text2 }}>
                          {props.store ? props.store.libRoot() : "~/Library/Application Support/Curio"}
                        </Text>
                      </View>
                    </SettingsGroup>

                    {props.store ? (
                      <SettingsGroup title={t("settings.library.cacheGroup")}>
                        <SettingRow
                          title={t("settings.library.cacheUsageTitle")}
                          desc={
                            cacheStats()
                              ? t("settings.library.cacheUsageDetail", {
                                  total: formatBytes(cacheStats()!.totalBytes),
                                  lgCount: cacheStats()!.lgFiles,
                                  lgSize: formatBytes(cacheStats()!.lgBytes),
                                  smCount: cacheStats()!.smFiles,
                                  smSize: formatBytes(cacheStats()!.smBytes),
                                })
                              : t("settings.library.cacheUsageDesc")
                          }
                        >
                          <Button size="sm" variant="outline" onPress={refreshCacheStats}>
                            {t("common.refresh")}
                          </Button>
                        </SettingRow>

                        <SettingRow
                          title={t("settings.library.cacheLruTitle")}
                          desc={t("settings.library.cacheLruDesc")}
                        >
                          <View style={{ width: 120 }}>
                            <Select
                              size="sm"
                              items={cacheCapItems}
                              value={String(props.store.thumbCacheMaxMb())}
                              onChange={(v) => {
                                const n = Number(v);
                                if (Number.isFinite(n) && n >= 64) {
                                  props.store!.setThumbCacheMaxMb(n);
                                  refreshCacheStats();
                                }
                              }}
                              accessibilityLabel={t("settings.library.cacheLruTitle")}
                            />
                          </View>
                        </SettingRow>

                        <SettingRow
                          title={t("settings.library.cacheActionsTitle")}
                          desc={
                            cacheStats()?.oversizedLgFiles
                              ? t("settings.library.cacheOversizedHint", { count: cacheStats()!.oversizedLgFiles })
                              : t("settings.library.cacheActionsDesc")
                          }
                          last
                        >
                          <View style={{ flexDirection: "row", gap: 6 }}>
                            {cacheStats()?.oversizedLgFiles ? (
                              <Button
                                size="sm"
                                variant="outline"
                                onPress={() => {
                                  props.store!.compactOversizedThumbsNow();
                                  refreshCacheStats();
                                }}
                              >
                                {t("settings.library.cacheCompactBtn")}
                              </Button>
                            ) : null}
                            <Button
                              size="sm"
                              variant="outline"
                              onPress={() => {
                                props.store!.runThumbGcNow();
                                refreshCacheStats();
                              }}
                            >
                              {t("settings.library.cacheCleanBtn")}
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={props.store.rebuildingThumbs()}
                              onPress={() => {
                                void props.store!.rebuildAllThumbnails().then(refreshCacheStats);
                              }}
                            >
                              {props.store.rebuildingThumbs()
                                ? t("settings.library.cacheRebuildingBtn")
                                : t("settings.library.cacheRebuildBtn")}
                            </Button>
                          </View>
                        </SettingRow>
                      </SettingsGroup>
                    ) : null}
                  </View>
                ) : tab() === "backup" ? (
                  <BackupSettingsPanel
                    open={props.open}
                    active={tab() === "backup" && searchQuery().trim() === ""}
                    store={props.store}
                    surfaceCardBg={surfaceCardBg}
                  />
                ) : tab() === "ai" ? (
                  <AISettingsPanel
                    open={props.open}
                    active={tab() === "ai" && searchQuery().trim() === ""}
                    store={props.store}
                    surfaceCardBg={surfaceCardBg}
                    onTestStatusChange={(s) => aiTestStatus.set(s)}
                  />
                ) : (
                  <View style={{ gap: 16 }}>
                    <SettingsGroup title={t("settings.shortcuts.group")}>
                      <Each of={SHORTCUTS} key={(s) => s.keys}>
                        {(s) => <ShortcutRow desc={s().descKey ? t(s().descKey!) : s().desc} keys={s().keys} />}
                      </Each>
                    </SettingsGroup>
                  </View>
                )}
              </Scroll>
            </View>
          </View>
        </View>
      </DialogPopup>
    </Dialog>
  );
}

function NavItem(props: { icon: string; label: string; active: boolean; onPress: () => void }) {
  return (
    <View
      role="button"
      accessibilityLabel={props.label}
      accessibilityState={{ selected: props.active }}
      onPress={props.onPress}
      class="flex h-[34px] w-full shrink-0 cursor-pointer flex-row items-center gap-[9px] rounded-lg border px-[10px] transition hover:bg-sidebar-accent"
      classList={{
        "border-border bg-background": props.active,
        "border-transparent": !props.active,
      }}
      style={{ boxShadow: props.active ? "0 1px 2px rgba(0,0,0,0.06)" : "none" }}
    >
      <Icon name={props.icon} size={15} color={token(props.active ? "foreground" : "muted-foreground")} />
      <Text style={{ fontFamily: FONT, fontSize: 13, fontWeight: props.active ? "600" : "500", color: props.active ? C.text : C.text2 }}>
        {props.label}
      </Text>
    </View>
  );
}

function SettingsGroup(props: { title: string; children?: unknown }) {
  return (
    <View style={{ gap: 8 }}>
      <Text style={{ fontFamily: FONT, fontSize: 12.5, fontWeight: "600", color: C.text2, paddingLeft: 4 }}>
        {props.title}
      </Text>
      <View style={{ borderRadius: 12, borderWidth: 1, borderColor: C.border, backgroundColor: surfaceCardBg(), overflow: "hidden" }}>
        {props.children as never}
      </View>
    </View>
  );
}

function SettingRow(props: {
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
            <Text style={{ fontFamily: FONT, fontSize: 12, lineHeight: 17, color: props.descColor ?? C.text2 }}>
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

function SwitchRow(props: {
  title: string;
  desc: string;
  checked: boolean;
  onChange: (v: boolean) => void;
  last?: boolean;
}) {
  return (
    <SettingRow title={props.title} desc={props.desc} last={props.last}>
      <Switch checked={props.checked} onChange={props.onChange} />
    </SettingRow>
  );
}

export function ThemeCard(props: {
  preset: ThemePreset;
  dark: boolean;
  selected: boolean;
  onSelect: (id: ThemeId) => void;
}) {
  const pal = () => (props.dark ? props.preset.dark : props.preset.light);
  const pv = () => (props.dark ? props.preset.previewDark : props.preset.previewLight);
  const swatch = (idx: number, fallback: string) => pv().dots[idx % pv().dots.length] || fallback;
  const displayName = () => themeDisplayName(props.preset.id, props.preset.name);

  return (
    <View
      role="button"
      accessibilityLabel={t("settings.appearance.themeAria", { name: displayName() })}
      accessibilityState={{ selected: props.selected }}
      onPress={() => props.onSelect(props.preset.id)}
      class="cursor-pointer transition hover:opacity-95 active:scale-[0.98]"
      style={{ width: 140, alignItems: "center", gap: 6 }}
    >
      <View
        style={{
          width: "100%",
          padding: 2,
          borderRadius: 14,
          borderWidth: 2,
          borderColor: props.selected ? pv().ring : "transparent",
        }}
      >
        {/* Curio 主窗口迷你缩略图：左微染侧栏 + 右圆角画布岛（顶栏 / 瀑布流素材卡 / 底栏缩放条） */}
        <View
          style={{
            width: "100%",
            height: 88,
            borderRadius: 10,
            overflow: "hidden",
            flexDirection: "row",
            backgroundColor: pal().sidebar,
            borderWidth: 1,
            borderColor: props.dark ? "#ffffff18" : "#00000014",
            padding: 3,
            gap: 3,
            boxShadow: props.dark ? "0 1px 3px rgba(0,0,0,0.35)" : "0 1px 3px rgba(0,0,0,0.06)",
          }}
        >
          {/* 迷你左侧栏 */}
          <View style={{ width: 32, flexShrink: 0, paddingHorizontal: 3, paddingVertical: 4, gap: 4 }}>
            <View style={{ flexDirection: "row", gap: 2, marginBottom: 2 }}>
              <View style={{ width: 4, height: 4, borderRadius: 2, backgroundColor: "#ff5f57" }} />
              <View style={{ width: 4, height: 4, borderRadius: 2, backgroundColor: "#febc2e" }} />
              <View style={{ width: 4, height: 4, borderRadius: 2, backgroundColor: "#28c840" }} />
            </View>
            <View style={{ height: 6, borderRadius: 2.5, backgroundColor: pal().primary, opacity: 0.9 }} />
            <View
              style={{
                height: 6,
                borderRadius: 2.5,
                backgroundColor: pv().chipBg,
                flexDirection: "row",
                alignItems: "center",
                paddingHorizontal: 2,
                gap: 2,
              }}
            >
              <View style={{ width: 2.5, height: 2.5, borderRadius: 1.5, backgroundColor: pal().info }} />
              <View style={{ flex: 1, height: 2, borderRadius: 1, backgroundColor: pal().foreground, opacity: 0.45 }} />
            </View>
            <View style={{ height: 3, width: "80%", borderRadius: 1.5, backgroundColor: pal()["muted-foreground"], opacity: 0.28 }} />
            <View style={{ height: 3, width: "68%", borderRadius: 1.5, backgroundColor: pal()["muted-foreground"], opacity: 0.24 }} />
            <View style={{ height: 3, width: "74%", borderRadius: 1.5, backgroundColor: pal()["muted-foreground"], opacity: 0.2 }} />
          </View>

          {/* 迷你主画布岛 */}
          <View
            style={{
              flex: 1,
              minWidth: 0,
              borderRadius: 6.5,
              backgroundColor: pal().background,
              borderWidth: 1,
              borderColor: pal().border,
              overflow: "hidden",
              flexDirection: "column",
            }}
          >
            {/* 迷你顶栏 */}
            <View
              style={{
                height: 12,
                flexShrink: 0,
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
                paddingHorizontal: 5,
                borderBottomWidth: 1,
                borderBottomColor: pal().border,
              }}
            >
              <View style={{ width: 16, height: 3, borderRadius: 1.5, backgroundColor: pal().foreground, opacity: 0.7 }} />
              <View style={{ flexDirection: "row", alignItems: "center", gap: 2 }}>
                <View style={{ width: 24, height: 5, borderRadius: 2.5, backgroundColor: pal().input }} />
                <View style={{ width: 5, height: 5, borderRadius: 2, backgroundColor: pal().muted }} />
              </View>
            </View>

            {/* 迷你瀑布流素材网格 */}
            <View style={{ flex: 1, minHeight: 0, flexDirection: "row", padding: 4, gap: 3 }}>
              <View style={{ flex: 1, gap: 3 }}>
                <View style={{ height: 26, borderRadius: 3, backgroundColor: swatch(4, pal().info), opacity: props.dark ? 0.52 : 0.36 }} />
                <View style={{ flex: 1, borderRadius: 3, backgroundColor: swatch(2, pal().muted), opacity: props.dark ? 0.45 : 0.3 }} />
              </View>
              <View style={{ flex: 1, gap: 3 }}>
                <View style={{ height: 17, borderRadius: 3, backgroundColor: swatch(1, pal().primary), opacity: props.dark ? 0.5 : 0.32 }} />
                <View style={{ flex: 1, borderRadius: 3, backgroundColor: swatch(6, pal().info), opacity: props.dark ? 0.5 : 0.34 }} />
              </View>
              <View style={{ flex: 1, gap: 3 }}>
                <View style={{ height: 22, borderRadius: 3, backgroundColor: swatch(3, pal().muted), opacity: props.dark ? 0.48 : 0.34 }} />
                <View style={{ flex: 1, borderRadius: 3, backgroundColor: swatch(5, pal().primary), opacity: props.dark ? 0.46 : 0.3 }} />
              </View>
            </View>

            {/* 迷你底栏缩放条 */}
            <View
              style={{
                height: 11,
                flexShrink: 0,
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "center",
                borderTopWidth: 1,
                borderTopColor: pal().border,
              }}
            >
              <View style={{ width: 32, height: 3, borderRadius: 1.5, backgroundColor: pal().input, position: "relative" }}>
                <View style={{ position: "absolute", left: 0, top: 0, width: 18, height: 3, borderRadius: 1.5, backgroundColor: pal().info }} />
                <View style={{ position: "absolute", left: 15, top: -1.5, width: 6, height: 6, borderRadius: 3, backgroundColor: "#ffffff", boxShadow: "0 0 2px rgba(0,0,0,0.28)" }} />
              </View>
            </View>
          </View>
        </View>
      </View>

      <Text
        style={{
          fontFamily: FONT,
          fontSize: 12,
          fontWeight: props.selected ? "600" : "400",
          color: props.selected ? C.text : C.text2,
        }}
      >
        {displayName()}
      </Text>
    </View>
  );
}

function ShortcutRow(props: { desc: string; keys: string }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 16, paddingHorizontal: 16, paddingVertical: 11, borderBottomWidth: 1, borderBottomColor: C.border }}>
      <Text style={{ flex: 1, minWidth: 0, fontFamily: FONT, fontSize: 13, color: C.text }}>
        {props.desc}
      </Text>
      <View style={{ paddingHorizontal: 8, height: 24, borderRadius: 6, borderWidth: 1, borderColor: C.border, backgroundColor: C.bg, alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
        <Text style={{ fontFamily: MONO, fontSize: 11, fontWeight: "600", color: C.text }}>
          {props.keys}
        </Text>
      </View>
    </View>
  );
}

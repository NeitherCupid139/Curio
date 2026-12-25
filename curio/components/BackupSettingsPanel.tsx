// [INPUT]: 依赖 nsgo 的 effect/signal/Text/token/View、curio/native 的 detectCloudDrives/listCloudBackups/pickBackupFolder/revealInFinder、components/ui 的 AlertDialog 全家桶/Badge/Button/Icon/Switch/Tabs 全家桶/toastManager、../i18n、../seedData、../settingsData、../store、../theme 与 ../types
// [OUTPUT]: 导出 BackupSettingsPanel（云盘备份设置面板：支持 iCloud 云盘、谷歌云盘、OneDrive 自动探测与手动选目录连接、立即增量备份、自动定时策略与历史快照恢复）与 providerDisplayName
// [POS]: curio/components 的云盘备份设置面板，由 SettingsDialog 挂载。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { effect, signal, Text, token, View } from "nsh";
import { detectCloudDrives, listCloudBackups, pickBackupFolder, revealInFinder } from "../native";
import {
  AlertDialog,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogPopup,
  AlertDialogTitle,
} from "../../components/ui/alert-dialog";
import { Badge } from "../../components/ui/badge";
import { Button } from "../../components/ui/button";
import { Icon } from "../../components/ui/icon";
import { Switch } from "../../components/ui/switch";
import { Tabs, TabsList, TabsTab } from "../../components/ui/tabs";
import { toastManager } from "../../components/ui/toast";
import { t } from "../i18n";
import { DEFAULT_BACKUP_CONFIG } from "../seedData";
import { BACKUP_INTERVAL_OPTIONS, BACKUP_KEEP_OPTIONS } from "../settingsData";
import { formatBytes, type CurioStore } from "../store";
import { C, FONT, MONO } from "../theme";
import type { BackupConfig, BackupSnapshot, CloudDriveOption, CloudProviderId } from "../types";

interface ProviderMeta {
  id: Exclude<CloudProviderId, "">;
  nameKey: string;
  shortDescKey: string;
  accent: string;
  icon: string;
}

const PROVIDERS: ProviderMeta[] = [
  {
    id: "icloud",
    nameKey: "backup.provider.icloud",
    shortDescKey: "backup.provider.icloudDesc",
    accent: "#3b82f6",
    icon: "cloud",
  },
  {
    id: "google_drive",
    nameKey: "backup.provider.google_drive",
    shortDescKey: "backup.provider.google_driveDesc",
    accent: "#10b981",
    icon: "cloud-sync",
  },
  {
    id: "onedrive",
    nameKey: "backup.provider.onedrive",
    shortDescKey: "backup.provider.onedriveDesc",
    accent: "#0ea5e9",
    icon: "cloud-upload",
  },
];

export function providerDisplayName(id: string): string {
  const p = PROVIDERS.find((item) => item.id === id);
  return p ? t(p.nameKey) : t("backup.provider.fallback");
}

function formatBackupTime(iso?: string): string {
  if (!iso) return t("backup.never");
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function BackupSettingsPanel(props: {
  open: boolean;
  active: boolean;
  store?: CurioStore;
  surfaceCardBg: () => string;
}) {
  const localCfg = signal<BackupConfig>(DEFAULT_BACKUP_CONFIG);
  const detected = signal<CloudDriveOption[]>([]);
  const selectedProvider = signal<Exclude<CloudProviderId, "">>("icloud");
  const snapshots = signal<BackupSnapshot[]>([]);
  const loadingSnapshots = signal(false);
  const pendingRestore = signal<BackupSnapshot | null>(null);
  let loadedOnce = false;

  const cfg = (): BackupConfig => (props.store ? props.store.backupConfig() : localCfg());

  const patchCfg = (patch: Partial<BackupConfig>) => {
    if (props.store) {
      props.store.updateBackupConfig(patch);
    } else {
      localCfg.update((c) => ({ ...c, ...patch }));
    }
  };

  const detectedFor = (id: Exclude<CloudProviderId, "">): CloudDriveOption | undefined =>
    detected().find((d) => d.id === id);

  const refreshDetected = async () => {
    try {
      const raw = await detectCloudDrives();
      const list = JSON.parse(raw || "[]") as CloudDriveOption[];
      if (Array.isArray(list)) {
        detected.set(list);
        const cur = cfg();
        if (cur.provider) {
          selectedProvider.set(cur.provider);
        } else {
          const firstAvail = list.find((d) => d.available);
          if (firstAvail) selectedProvider.set(firstAvail.id);
        }
      }
    } catch {
      // 非原生预览环境静默回退
    }
  };

  const refreshSnapshots = async (targetPath?: string) => {
    const p = (targetPath ?? cfg().targetPath).trim();
    if (!p) {
      queueMicrotask(() => snapshots.set([]));
      return;
    }
    loadingSnapshots.set(true);
    try {
      const raw = await listCloudBackups(p);
      const list = JSON.parse(raw || "[]") as BackupSnapshot[];
      snapshots.set(Array.isArray(list) ? list : []);
    } catch {
      snapshots.set([]);
    } finally {
      loadingSnapshots.set(false);
    }
  };

  effect(() => {
    if (!props.open || !props.active) {
      loadedOnce = false;
      return;
    }
    if (!loadedOnce) {
      loadedOnce = true;
      const cur = cfg();
      if (cur.provider) selectedProvider.set(cur.provider);
      void refreshDetected();
      void refreshSnapshots(cur.targetPath);
    }
  });

  const activePathForSelected = (): string => {
    const pid = selectedProvider();
    const c = cfg();
    if (c.provider === pid && c.targetPath) return c.targetPath;
    if (c.providerPaths?.[pid]) return c.providerPaths[pid];
    return detectedFor(pid)?.detectedPath ?? "";
  };

  const isSelectedConnected = (): boolean => {
    const c = cfg();
    return Boolean(c.connected && c.provider === selectedProvider() && c.targetPath);
  };

  const handleConnectAuto = async () => {
    const pid = selectedProvider();
    const name = providerDisplayName(pid);
    const candidate = activePathForSelected();
    if (candidate) {
      patchCfg({
        provider: pid,
        connected: true,
        targetPath: candidate,
        providerPaths: { ...(cfg().providerPaths ?? {}), [pid]: candidate },
      });
      toastManager.add({ title: t("backup.connectedToast", { name }), description: candidate, type: "success" });
      void refreshSnapshots(candidate);
      return;
    }
    await handlePickFolder();
  };

  const handlePickFolder = async () => {
    const pid = selectedProvider();
    const name = providerDisplayName(pid);
    try {
      const chosen = (await pickBackupFolder(name)).trim();
      if (!chosen) return;
      patchCfg({
        provider: pid,
        connected: true,
        targetPath: chosen,
        providerPaths: { ...(cfg().providerPaths ?? {}), [pid]: chosen },
      });
      toastManager.add({ title: t("backup.connectedToast", { name }), description: chosen, type: "success" });
      void refreshSnapshots(chosen);
    } catch (err) {
      toastManager.add({
        title: t("backup.pickFailedToast"),
        description: String(err instanceof Error ? err.message : err),
        type: "error",
      });
    }
  };

  const handleDisconnect = () => {
    const name = providerDisplayName(cfg().provider);
    patchCfg({
      connected: false,
      autoBackup: false,
    });
    snapshots.set([]);
    toastManager.add({ title: t("backup.disconnectedToast", { name }), type: "info" });
  };

  const handleRunBackup = async () => {
    if (!props.store) {
      toastManager.add({ title: t("backup.previewNoBackup"), type: "info" });
      return;
    }
    const res = await props.store.runBackupNow();
    if (res) {
      void refreshSnapshots(res.targetPath);
    }
  };

  const handleOpenPath = async (p: string) => {
    if (!p) return;
    try {
      await revealInFinder(p);
    } catch {
      toastManager.add({ title: t("backup.dirNotCreated"), type: "info" });
    }
  };

  const confirmRestore = async () => {
    const snap = pendingRestore();
    if (!snap || !props.store) {
      pendingRestore.set(null);
      return;
    }
    pendingRestore.set(null);
    await props.store.restoreBackupSnapshot(snap.id);
  };

  const backingUp = () => (props.store ? props.store.backingUp() : false);
  const restoring = () => (props.store ? props.store.restoringBackup() : false);
  const activeMeta = () => PROVIDERS.find((p) => p.id === selectedProvider()) ?? PROVIDERS[0];
  const activeDetected = () => detectedFor(selectedProvider());

  return (
    <View style={{ gap: 16 }}>
      {/* 云盘选择与连接 */}
      <View style={{ gap: 8 }}>
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 4 }}>
          <Text style={{ fontFamily: FONT, fontSize: 12.5, fontWeight: "600", color: C.text2 }}>
            {t("backup.selectCloud")}
          </Text>
          <Button size="xs" variant="ghost" onPress={() => void refreshDetected()}>
            {t("backup.rescan")}
          </Button>
        </View>

        <View style={{ flexDirection: "row", gap: 10 }}>
          <Each of={PROVIDERS} key={(p) => p.id}>
            {(p) => {
              const selected = () => selectedProvider() === p().id;
              const connected = () => cfg().connected && cfg().provider === p().id;
              const det = () => detectedFor(p().id);
              return (
                <View
                  role="button"
                  accessibilityLabel={t(p().nameKey)}
                  accessibilityState={{ selected: selected() }}
                  onPress={() => {
                    selectedProvider.set(p().id);
                    const nextPath =
                      cfg().provider === p().id
                        ? cfg().targetPath
                        : (cfg().providerPaths?.[p().id] ?? det()?.detectedPath ?? "");
                    if (cfg().connected && cfg().provider === p().id) {
                      void refreshSnapshots(nextPath);
                    }
                  }}
                  class="cursor-pointer transition"
                  style={{
                    flex: 1,
                    minWidth: 0,
                    padding: 12,
                    borderRadius: 12,
                    borderWidth: selected() ? 1.5 : 1,
                    borderColor: selected() ? p().accent : C.border,
                    backgroundColor: selected() ? C.bg : props.surfaceCardBg(),
                    gap: 8,
                    boxShadow: selected() ? "0 2px 8px rgba(0,0,0,0.06)" : "none",
                  }}
                >
                  <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
                    <View
                      style={{
                        width: 30,
                        height: 30,
                        borderRadius: 8,
                        backgroundColor: `${p().accent}1a`,
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      <Icon name={p().icon} size={16} accent={p().accent} />
                    </View>
                    {connected() ? (
                      <Badge variant="success" size="sm">{t("backup.badge.connected")}</Badge>
                    ) : det()?.available ? (
                      <Badge variant="secondary" size="sm">{t("backup.badge.detected")}</Badge>
                    ) : (
                      <Badge variant="outline" size="sm">{t("backup.badge.manual")}</Badge>
                    )}
                  </View>

                  <View style={{ gap: 2 }}>
                    <Text style={{ fontFamily: FONT, fontSize: 13.5, fontWeight: "600", color: C.text, numberOfLines: 1 }}>
                      {t(p().nameKey)}
                    </Text>
                    <Text style={{ fontFamily: FONT, fontSize: 11.5, color: C.text2, numberOfLines: 1 }}>
                      {det()?.accountHint || t(p().shortDescKey)}
                    </Text>
                  </View>
                </View>
              );
            }}
          </Each>
        </View>
      </View>

      {/* 连接目录与操作 */}
      <Group title={t("backup.configTitle", { name: t(activeMeta().nameKey) })} bg={props.surfaceCardBg}>
        <Row
          title={isSelectedConnected() ? t("backup.connectedTo", { name: t(activeMeta().nameKey) }) : t("backup.connectTo", { name: t(activeMeta().nameKey) })}
          desc={
            activePathForSelected()
              ? activePathForSelected()
              : activeDetected()?.available
                ? activeDetected()!.detectedPath
                : t("backup.notDetectedDesc", { name: t(activeMeta().nameKey) })
          }
          monoDesc={Boolean(activePathForSelected())}
          last={!cfg().connected}
        >
          {isSelectedConnected() ? (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
              <Button size="sm" variant="outline" onPress={() => void handlePickFolder()}>
                {t("backup.changeDir")}
              </Button>
              <Button size="sm" variant="ghost" onPress={() => void handleOpenPath(cfg().targetPath)}>
                {t("settings.library.openInFinder")}
              </Button>
              <Button size="sm" variant="ghost" onPress={handleDisconnect}>
                {t("backup.disconnect")}
              </Button>
            </View>
          ) : (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
              {activePathForSelected() ? (
                <Button size="sm" variant="outline" onPress={() => void handlePickFolder()}>
                  {t("backup.chooseDir")}
                </Button>
              ) : null}
              <Button size="sm" onPress={() => void handleConnectAuto()}>
                {activePathForSelected() ? t("backup.connectCloud") : t("backup.chooseCloudDir")}
              </Button>
            </View>
          )}
        </Row>

        {cfg().connected ? (
          <Row
            title={t("backup.runNowTitle")}
            desc={
              cfg().lastBackupMessage
                ? `${formatBackupTime(cfg().lastBackupAt)} · ${cfg().lastBackupMessage}`
                : t("backup.lastBackupFallback", { time: formatBackupTime(cfg().lastBackupAt) })
            }
            descColor={
              cfg().lastBackupStatus === "error"
                ? C.red
                : cfg().lastBackupStatus === "ok"
                  ? C.success
                  : undefined
            }
            last
          >
            <Button size="sm" disabled={backingUp() || restoring()} onPress={() => void handleRunBackup()}>
              {backingUp() ? t("backup.backingUp") : t("backup.runNow")}
            </Button>
          </Row>
        ) : null}
      </Group>

      {/* 备份策略 */}
      <Group title={t("backup.strategyGroup")} bg={props.surfaceCardBg}>
        <Row
          title={t("backup.autoTitle")}
          desc={t("backup.autoDesc")}
        >
          <Switch
            checked={cfg().autoBackup}
            onChange={(v) => {
              if (v && !cfg().connected) {
                toastManager.add({ title: t("backup.autoNeedConnect"), type: "warning" });
                return;
              }
              patchCfg({ autoBackup: v });
            }}
          />
        </Row>

        {cfg().autoBackup ? (
          <Row title={t("backup.intervalTitle")} desc={t("backup.intervalDesc")}>
            <Tabs
              value={String(cfg().autoIntervalHours || 24)}
              onChange={(v) => patchCfg({ autoIntervalHours: Number(v) || 24 })}
            >
              <TabsList size="sm">
                <Each of={BACKUP_INTERVAL_OPTIONS} key={(o) => o.value}>
                  {(o) => <TabsTab value={o().value}>{t(`backup.interval.${o().value}`)}</TabsTab>}
                </Each>
              </TabsList>
            </Tabs>
          </Row>
        ) : null}

        <Row
          title={t("backup.mediaTitle")}
          desc={t("backup.mediaDesc")}
        >
          <Switch
            checked={cfg().includeMedia}
            onChange={(v) => patchCfg({ includeMedia: v })}
          />
        </Row>

        <Row
          title={t("backup.versionsTitle")}
          desc={t("backup.versionsDesc")}
        >
          <Switch
            checked={cfg().includeVersions}
            onChange={(v) => patchCfg({ includeVersions: v })}
          />
        </Row>

        <Row title={t("backup.keepTitle")} desc={t("backup.keepDesc")} last>
          <Tabs
            value={String(cfg().keepSnapshots || 10)}
            onChange={(v) => patchCfg({ keepSnapshots: Number(v) || 10 })}
          >
            <TabsList size="sm">
              <Each of={BACKUP_KEEP_OPTIONS} key={(o) => o.value}>
                {(o) => <TabsTab value={o().value}>{t(`backup.keep.${o().value}`)}</TabsTab>}
              </Each>
            </TabsList>
          </Tabs>
        </Row>
      </Group>

      {/* 历史备份快照 */}
      {cfg().connected ? (
        <Group title={t("backup.snapshotsGroup")} bg={props.surfaceCardBg}>
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 16, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: C.border }}>
            <Text style={{ fontFamily: FONT, fontSize: 12, color: C.text2 }}>
              {loadingSnapshots()
                ? t("backup.loadingSnapshots")
                : snapshots().length > 0
                  ? t("backup.snapshotsCount", { count: snapshots().length })
                  : t("backup.noSnapshots")}
            </Text>
            <Button size="xs" variant="ghost" onPress={() => void refreshSnapshots()}>
              {t("common.refresh")}
            </Button>
          </View>

          {snapshots().length > 0 ? (
            <Each of={snapshots()} key={(s) => s.id}>
              {(s, idx) => (
                <Row
                  title={formatBackupTime(s().createdAt)}
                  desc={t("backup.snapshotDesc", {
                    provider: providerDisplayName(s().provider),
                    items: s().itemCount,
                    folders: s().folderCount,
                    size: formatBytes(s().totalBytes),
                  })}
                  last={idx() === snapshots().length - 1}
                >
                  <Button
                    size="xs"
                    variant="ghost"
                    onPress={() => void handleOpenPath(s().path || cfg().targetPath)}
                  >
                    {t("backup.finder")}
                  </Button>
                  <Button
                    size="xs"
                    variant="outline"
                    disabled={restoring() || backingUp()}
                    onPress={() => pendingRestore.set(s())}
                  >
                    {restoring() ? t("backup.restoring") : t("backup.restore")}
                  </Button>
                </Row>
              )}
            </Each>
          ) : null}
        </Group>
      ) : null}

      <AlertDialog
        open={pendingRestore() !== null}
        onOpenChange={(o) => {
          if (!o) pendingRestore.set(null);
        }}
      >
        <AlertDialogPopup>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("backup.restoreTitle")}</AlertDialogTitle>
            <AlertDialogDescription>
              {pendingRestore()
                ? t("backup.restoreDesc", {
                    time: formatBackupTime(pendingRestore()!.createdAt),
                    items: pendingRestore()!.itemCount,
                  })
                : ""}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <Button variant="outline" onPress={() => pendingRestore.set(null)}>{t("common.cancel")}</Button>
            <Button onPress={() => void confirmRestore()}>{t("backup.restoreConfirm")}</Button>
          </AlertDialogFooter>
        </AlertDialogPopup>
      </AlertDialog>
    </View>
  );
}

function Group(props: { title: string; bg: () => string; children?: unknown }) {
  return (
    <View style={{ gap: 8 }}>
      <Text style={{ fontFamily: FONT, fontSize: 12.5, fontWeight: "600", color: C.text2, paddingLeft: 4 }}>
        {props.title}
      </Text>
      <View
        style={{
          borderRadius: 12,
          borderWidth: 1,
          borderColor: C.border,
          backgroundColor: props.bg(),
          overflow: "hidden",
        }}
      >
        {props.children as never}
      </View>
    </View>
  );
}

function Row(props: {
  title: string;
  desc?: string;
  descColor?: string;
  monoDesc?: boolean;
  last?: boolean;
  children?: unknown;
}) {
  return (
    <View>
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 16,
          paddingHorizontal: 16,
          paddingVertical: 13,
        }}
      >
        <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
          <Text style={{ fontFamily: FONT, fontSize: 13.5, fontWeight: "600", color: C.text }}>
            {props.title}
          </Text>
          {props.desc ? (
            <Text
              style={{
                fontFamily: props.monoDesc ? MONO : FONT,
                fontSize: props.monoDesc ? 11.5 : 12,
                lineHeight: 17,
                color: props.descColor ?? C.text2,
              }}
            >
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

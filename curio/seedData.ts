// [INPUT]: 依赖 ./types 的 LibraryState 与 VLMConfig
// [OUTPUT]: 导出 VLM 默认配置与空库初始状态（无默认素材、无默认文件夹）
// [POS]: curio/ 的冷启动初始状态层，仅在本地 library.json 尚未建立时使用，保证首次打开为空库并引导用户导入。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import type { BackupConfig, LibraryState, VLMConfig } from "./types";

export const DEFAULT_VLM_CONFIG: VLMConfig = {
  providerId: "openai",
  protocol: "chat_completions",
  baseUrl: "https://api.openai.com/v1",
  apiKey: "",
  model: "gpt-4o-mini",
  providers: {},
  autoClassify: true,
  autoRenameFiles: true,
  customPrompt: "",
  importCopyFiles: true,
};

export const DEFAULT_BACKUP_CONFIG: BackupConfig = {
  provider: "",
  connected: false,
  targetPath: "",
  providerPaths: {},
  autoBackup: false,
  autoIntervalHours: 24,
  includeMedia: true,
  includeVersions: false,
  keepSnapshots: 10,
  lastBackupAt: "",
  lastBackupStatus: "",
  lastBackupMessage: "",
};

export function createSeedLibraryState(libraryRoot: string): LibraryState {
  return {
    schemaVersion: 1,
    libraryName: "Curio 素材库",
    libraryRoot,
    items: [],
    folders: [],
    vlm: DEFAULT_VLM_CONFIG,
    backup: DEFAULT_BACKUP_CONFIG,
  };
}

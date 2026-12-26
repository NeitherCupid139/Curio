// [INPUT]: 依赖 ./themes 的 ColorSchemeMode/ThemeId 与 ./i18n 的 Locale，与 internal/curiocore/models.go 的 JSON 协议一一对齐
// [OUTPUT]: 导出 Curio 前端领域类型、筛选状态、排序模式与视图枚举
// [POS]: curio/ 的类型契约层，供 store 与全部界面组件共享。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import type { Locale } from "./i18n";
import type { ColorSchemeMode, ThemeId } from "./themes";

export interface ItemVersion {
  id: string;
  label: string;
  filePath: string;
  format: string;
  mimeType?: string;
  sha256?: string;
  colors?: string[];
  width: number;
  height: number;
  sizeBytes: number;
  createdAt: string;
}

export interface ReferenceItem {
  id: string;
  title: string;
  kind: "image" | "video" | "figma" | "link" | "document" | "model";
  format: string;
  mimeType: string;
  filePath: string;
  previewUri: string;
  thumbUri?: string;
  thumbSmallUri?: string;
  sourceUrl: string;
  width: number;
  height: number;
  sizeBytes: number;
  sha256: string;
  tags: string[];
  suggestedTags: string[];
  folderIds: string[];
  suggestedFolder: string;
  rating: number;
  favorite?: boolean;
  note: string;
  summary: string;
  colors: string[];
  addedAt: string;
  reviewStatus: "none" | "pending" | "reviewed";
  importMode: "copy" | "link" | "builtin";
  versions: ItemVersion[];
}

export interface Folder {
  id: string;
  name: string;
  icon: string;
  color: string;
  source?: "user" | "ai";
}

export type VLMProtocol = "chat_completions" | "responses";

export interface VLMProviderProfile {
  baseUrl: string;
  apiKey: string;
  model: string;
  protocol?: VLMProtocol;
}

export interface VLMConfig {
  providerId?: string;
  protocol?: VLMProtocol;
  baseUrl: string;
  apiKey: string;
  model: string;
  providers?: Record<string, VLMProviderProfile>;
  autoClassify: boolean;
  autoRenameFiles: boolean;
  customPrompt: string;
  importCopyFiles: boolean;
}

export type CloudProviderId = "" | "icloud" | "google_drive" | "onedrive";

export interface BackupConfig {
  provider: CloudProviderId;
  connected: boolean;
  targetPath: string;
  providerPaths?: Record<string, string>;
  autoBackup: boolean;
  autoIntervalHours: number;
  includeMedia: boolean;
  includeVersions: boolean;
  keepSnapshots: number;
  lastBackupAt?: string;
  lastBackupStatus?: "" | "ok" | "error";
  lastBackupMessage?: string;
}

export interface CloudDriveOption {
  id: Exclude<CloudProviderId, "">;
  name: string;
  available: boolean;
  detectedPath: string;
  accountHint?: string;
}

export interface BackupSnapshot {
  id: string;
  createdAt: string;
  provider: string;
  itemCount: number;
  folderCount: number;
  copiedFiles: number;
  skippedFiles: number;
  totalBytes: number;
  includeMedia: boolean;
  appVersion?: string;
  path?: string;
}

export interface BackupResult {
  snapshotId: string;
  createdAt: string;
  targetPath: string;
  itemCount: number;
  folderCount: number;
  copiedFiles: number;
  skippedFiles: number;
  totalBytes: number;
  durationMs: number;
}

export interface RestoreResult {
  snapshotId: string;
  itemCount: number;
  folderCount: number;
  restoredFiles: number;
}

export interface LibraryState {
  schemaVersion: number;
  libraryName: string;
  libraryRoot: string;
  items: ReferenceItem[];
  folders: Folder[];
  vlm: VLMConfig;
  backup?: BackupConfig;
  colorScheme?: ColorSchemeMode;
  themeId?: ThemeId;
  locale?: Locale;
  onboardingCompleted?: boolean;
  cardMinimal?: boolean;
  layoutMode?: LayoutMode;
  thumbCacheMaxMb?: number;
}

export interface ThumbCacheStats {
  totalBytes: number;
  lgBytes: number;
  smBytes: number;
  lgFiles: number;
  smFiles: number;
  oversizedLgFiles: number;
}

export interface VLMClassifyResult {
  title: string;
  summary: string;
  tags: string[];
  suggestedFolder: string;
  mood: string;
}

export interface ImageToolRequest {
  itemId: string;
  action: "compress" | "convert" | "resize" | "rotate" | "flip" | "crop" | "adjust" | "frame" | "strip_exif";
  outputMode: "version" | "new_item";
  quality?: number;
  targetFormat?: "jpeg" | "png" | "webp";
  targetWidth?: number;
  targetHeight?: number;
  scalePercent?: number;
  rotateDegrees?: 90 | 180 | 270;
  flipAxis?: "horizontal" | "vertical";
  cropAspect?: "1:1" | "4:3" | "16:9" | "3:4" | "9:16" | "3:2" | "custom";
  cropX?: number;
  cropY?: number;
  cropW?: number;
  cropH?: number;
  brightness?: number;
  contrast?: number;
  hueRotate?: number;
  blur?: number;
  sharpen?: number;
  grayscale?: boolean;
  invert?: boolean;
  padding?: number;
  borderRadius?: number;
  bgHex?: string;
  opLabel?: string;
}

export interface ImageToolResult {
  outputMode: string;
  filePath: string;
  previewUri: string;
  thumbUri?: string;
  thumbSmallUri?: string;
  format: string;
  mimeType?: string;
  sha256?: string;
  colors?: string[];
  width: number;
  height: number;
  beforeBytes: number;
  afterBytes: number;
  savedPercent: number;
  version?: ItemVersion;
  createdItem?: ReferenceItem;
}

export type SystemViewKey =
  | "sys:all"
  | "sys:uncategorized"
  | "sys:untagged"
  | "sys:recent"
  | "sys:random"
  | "sys:to_review"
  | "sys:duplicates";

export type NavKey = SystemViewKey | `folder:${string}`;

export type SortKey = "newest" | "rating" | "title" | "size" | "random";

export type LayoutMode = "masonry" | "grid" | "list";

export type AspectFilter = "all" | "portrait" | "landscape" | "square";

export type InspectorTab = "info" | "similar" | "tools";

export interface FilterState {
  format: string; // all | PNG | JPEG | WEBP | SVG
  aspect: AspectFilter;
  minRating: number;
  colorHex: string;
  tag: string;
}

export interface SimilarMatch {
  item: ReferenceItem;
  score: number;
}

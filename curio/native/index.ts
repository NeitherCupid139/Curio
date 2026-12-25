// [INPUT]: 依赖 nsh 的 openUrl、nsh/desktop 的 FileDialog/revealPath、fs/promises、curio-native Rust 模块与 ./vlm、./updater、./assets
// [OUTPUT]: 导出 curio/native 全量业务接口（优先纯 NSH/TS，二进制图像/哈希/截图/缩略图/监听委托给 Rust CurioNative）
// [POS]: curio/native 的统一入口，取代原 Go bridge/curio_bridge.go，保持与 curio/store.ts 等调用方的契约兼容。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { openUrl } from "nsh";
import { FileDialog, revealPath } from "nsh/desktop";
import fs from "fs/promises";
import { CurioNative, ModelViewport as NativeModelViewport } from "curio-native";
import type { ReferenceItem } from "../types";

export { loadLocaleDict, providerIconUri } from "./assets";
export { appVersion, checkForUpdates, installUpdate } from "./updater";
export { classifyItemVLM, listVLMModels, testVLMConnection } from "./vlm";
export const ModelViewport = NativeModelViewport;

const ROOT_DIR = CurioNative.appDataDir() || ".";
const MEDIA_DIR = `${ROOT_DIR}/media`;
const THUMB_DIR = `${ROOT_DIR}/thumbs`;
const LIB_PATH = `${ROOT_DIR}/library.json`;

CurioNative.startLibraryWatcher(ROOT_DIR);

const IMAGE_EXTS = new Set(["png", "jpg", "jpeg", "webp", "gif", "heic", "avif", "tiff", "tif", "bmp", "svg"]);
const VIDEO_EXTS = new Set(["mp4", "mov", "m4v", "webm"]);
const MODEL_EXTS = new Set(["glb", "gltf", "obj", "stl"]);
const DESIGN_EXTS = new Set(["fig", "psd"]);

function extOf(nameOrPath: string): string {
  const base = nameOrPath.split("?")[0].split("#")[0];
  const idx = base.lastIndexOf(".");
  if (idx < 0) return "";
  return base.slice(idx + 1).toLowerCase();
}

function baseNameOf(p: string): string {
  const normalized = p.replace(/\\/g, "/");
  const idx = normalized.lastIndexOf("/");
  return idx >= 0 ? normalized.slice(idx + 1) : normalized;
}

function titleFromFilename(name: string): string {
  const dot = name.lastIndexOf(".");
  return dot > 0 ? name.slice(0, dot) : name;
}

function uid(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

function classifyFormat(ext: string): { kind: ReferenceItem["kind"]; format: string; mimeType: string } {
  if (VIDEO_EXTS.has(ext)) return { kind: "video", format: ext.toUpperCase(), mimeType: `video/${ext === "mov" ? "quicktime" : ext}` };
  if (MODEL_EXTS.has(ext)) return { kind: "model", format: ext.toUpperCase(), mimeType: `model/${ext}` };
  if (ext === "fig") return { kind: "figma", format: "FIGMA", mimeType: "application/octet-stream" };
  if (ext === "psd") return { kind: "document", format: "PSD", mimeType: "image/vnd.adobe.photoshop" };
  return { kind: "image", format: ext ? ext.toUpperCase() : "PNG", mimeType: `image/${ext === "jpg" ? "jpeg" : ext || "png"}` };
}

function fileUrl(absPath: string): string {
  if (!absPath) return "";
  if (absPath.startsWith("http://") || absPath.startsWith("https://") || absPath.startsWith("data:") || absPath.startsWith("file://")) {
    return absPath;
  }
  return `file://${absPath}`;
}

export function libraryRoot(): string {
  return ROOT_DIR;
}

export function libraryVersion(): number {
  return CurioNative.libraryVersion();
}

export async function waitLibraryVersion(since: number, timeoutMs = 15000): Promise<number> {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    const cur = CurioNative.libraryVersion();
    if (cur > since) return cur;
    await new Promise((r) => setTimeout(r, 350));
  }
  return CurioNative.libraryVersion();
}

export async function loadLibrary(): Promise<string> {
  const raw = CurioNative.readFileText(LIB_PATH);
  if (!raw || !raw.trim()) {
    return JSON.stringify({ exists: false, state: null });
  }
  return `{"exists":true,"state":${raw}}`;
}

export async function saveLibrary(stateJson: string): Promise<string> {
  const ok = CurioNative.writeFileAtomic(LIB_PATH, stateJson);
  if (!ok) {
    throw new Error("Failed to write library.json atomically");
  }
  return JSON.stringify({ ok: true, version: CurioNative.libraryVersion() });
}

export async function openExternalURL(url: string): Promise<void> {
  if (!url) return;
  await openUrl(url);
}

export async function revealInFinder(path: string): Promise<void> {
  if (!path) return;
  await revealPath(path.replace(/^file:\/\//, ""));
}

export async function copyImageToClipboard(path: string): Promise<boolean> {
  if (!path) return false;
  return CurioNative.copyImageToClipboard(path.replace(/^file:\/\//, ""));
}

export function agentConfigInfo(): string {
  const cliPath = `${ROOT_DIR}/bin/curio-cli`;
  return JSON.stringify({
    cliAvailable: true,
    mcpAvailable: true,
    cliPath,
    libraryPath: LIB_PATH,
    mcpConfig: {
      mcpServers: {
        curio: {
          command: "curio-cli",
          args: ["mcp"],
        },
      },
    },
    hint: "Rust curio-cli provides stdio MCP server (`curio-cli mcp`) and JSON CLI subcommands.",
  });
}

async function importSinglePath(srcPath: string, copyFiles = true): Promise<ReferenceItem | null> {
  const cleanSrc = srcPath.replace(/^file:\/\//, "");
  const name = baseNameOf(cleanSrc);
  const ext = extOf(name);
  if (!IMAGE_EXTS.has(ext) && !VIDEO_EXTS.has(ext) && !MODEL_EXTS.has(ext) && !DESIGN_EXTS.has(ext)) {
    return null;
  }

  const id = uid("ref");
  const safeExt = ext || "bin";
  let filePath = cleanSrc;
  if (copyFiles) {
    const dstPath = `${MEDIA_DIR}/${id}.${safeExt}`;
    if (!CurioNative.copyFile(cleanSrc, dstPath)) {
      return null;
    }
    filePath = dstPath;
  }

  const { kind, format, mimeType } = classifyFormat(ext);
  let width = 0;
  let height = 0;
  let palette: string[] = [];
  let sha256 = "";
  let sizeBytes = 0;
  let thumbPath = filePath;

  if (kind === "image") {
    try {
      const meta = JSON.parse(CurioNative.analyzeImage(filePath)) as {
        width: number;
        height: number;
        palette: string[];
        sha256: string;
        sizeBytes: number;
      };
      width = meta.width;
      height = meta.height;
      palette = meta.palette ?? [];
      sha256 = meta.sha256 ?? "";
      sizeBytes = meta.sizeBytes ?? 0;
    } catch {
      sha256 = CurioNative.hashFile(filePath);
    }
  } else {
    sha256 = CurioNative.hashFile(filePath);
    try {
      const st = await fs.stat(filePath);
      sizeBytes = st.size;
    } catch {
      sizeBytes = 0;
    }
    if (kind === "video") {
      const candidate = `${THUMB_DIR}/${id}.jpg`;
      if (CurioNative.extractVideoThumbnail(filePath, candidate)) {
        thumbPath = candidate;
      }
    } else if (kind === "figma") {
      const candidate = `${THUMB_DIR}/${id}.png`;
      if (CurioNative.extractFigThumbnail(filePath, candidate)) {
        thumbPath = candidate;
      }
    }
  }

  return {
    id,
    title: titleFromFilename(name),
    kind,
    format,
    mimeType,
    filePath,
    previewUri: fileUrl(filePath),
    thumbUri: fileUrl(thumbPath),
    sourceUrl: "",
    width,
    height,
    sizeBytes,
    sha256,
    tags: [],
    suggestedTags: [],
    folderIds: [],
    suggestedFolder: "",
    rating: 0,
    favorite: false,
    note: "",
    summary: "",
    colors: palette,
    addedAt: new Date().toISOString(),
    reviewStatus: "pending",
    importMode: copyFiles ? "copy" : "link",
    versions: [],
  };
}

export async function importFromPaths(pathsJson: string, copyFiles = true): Promise<string> {
  const paths = JSON.parse(pathsJson) as string[];
  const items: ReferenceItem[] = [];
  for (const p of paths) {
    const item = await importSinglePath(p, copyFiles);
    if (item) items.push(item);
  }
  return JSON.stringify(items);
}

export async function pickAndImportFiles(copyFiles = true): Promise<string> {
  const picked = await FileDialog.openFiles({
    title: "Import Reference Assets",
    filters: [
      {
        name: "Supported Assets",
        extensions: [...IMAGE_EXTS, ...VIDEO_EXTS, ...MODEL_EXTS, ...DESIGN_EXTS],
      },
    ],
  });
  if (!picked || picked.length === 0) return "[]";
  return importFromPaths(JSON.stringify(picked), copyFiles);
}

async function scanDirRecursive(dir: string, out: string[], limit = 500): Promise<void> {
  if (out.length >= limit) return;
  let entries: Array<{ name: string; isDirectory: () => boolean }>;
  try {
    entries = await fs.readdir(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    if (out.length >= limit) break;
    if (entry.name.startsWith(".")) continue;
    const full = `${dir}/${entry.name}`;
    if (entry.isDirectory()) {
      await scanDirRecursive(full, out, limit);
    } else if (
      IMAGE_EXTS.has(extOf(entry.name)) ||
      VIDEO_EXTS.has(extOf(entry.name)) ||
      MODEL_EXTS.has(extOf(entry.name)) ||
      DESIGN_EXTS.has(entry.name)
    ) {
      out.push(full);
    }
  }
}

export async function pickAndImportFolder(copyFiles = true): Promise<string> {
  const dir = await FileDialog.openFolder({ title: "Import Folder" });
  if (!dir) return "[]";
  const files: string[] = [];
  await scanDirRecursive(dir, files);
  return importFromPaths(JSON.stringify(files), copyFiles);
}

export async function captureRegion(): Promise<string> {
  const id = uid("shot");
  const dst = `${MEDIA_DIR}/${id}.png`;
  const ok = CurioNative.captureRegion(dst);
  if (!ok) return "[]";
  const item = await importSinglePath(dst, false);
  return JSON.stringify(item ? [item] : []);
}

export async function importDataURI(dataUri: string, filename = "clipboard.png"): Promise<string> {
  if (!dataUri) return "";
  const id = uid("clip");
  const ext = extOf(filename) || "png";
  const dst = `${MEDIA_DIR}/${id}.${ext}`;
  const written = CurioNative.writeDataUri(dataUri, dst);
  if (!written) return "";
  const item = await importSinglePath(dst, false);
  return item ? JSON.stringify(item) : "";
}

export async function importClipboardImage(dataUri?: string): Promise<string> {
  if (dataUri) {
    return importDataURI(dataUri, "clipboard.png");
  }
  return "";
}

export async function importFromURL(url: string): Promise<string> {
  if (!url) throw new Error("Empty URL");
  const resp = await fetch(url);
  if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
  const ct = (resp.headers.get("content-type") ?? "").toLowerCase();
  let ext = extOf(url);
  if (!ext) {
    if (ct.includes("png")) ext = "png";
    else if (ct.includes("webp")) ext = "webp";
    else if (ct.includes("gif")) ext = "gif";
    else if (ct.includes("mp4")) ext = "mp4";
    else ext = "jpg";
  }
  const buf = new Uint8Array(await resp.arrayBuffer());
  const id = uid("url");
  const dst = `${MEDIA_DIR}/${id}.${ext}`;
  await fs.mkdir(MEDIA_DIR, { recursive: true });
  await fs.writeFile(dst, buf);
  const item = await importSinglePath(dst, false);
  if (!item) throw new Error("Unsupported downloaded format");
  item.sourceUrl = url;
  return JSON.stringify(item);
}

export async function renameManagedFile(oldPath: string, newTitle: string): Promise<string> {
  const cleanOld = oldPath.replace(/^file:\/\//, "");
  const dir = cleanOld.slice(0, cleanOld.lastIndexOf("/"));
  const ext = extOf(cleanOld);
  const safeName = newTitle.replace(/[\\/:*?"<>|]+/g, "_").trim() || "asset";
  const nextPath = `${dir}/${safeName}${ext ? `.${ext}` : ""}`;
  if (nextPath === cleanOld) return cleanOld;
  await fs.rename(cleanOld, nextPath);
  return nextPath;
}

export async function cleanupDuplicateFiles(keepPathsJson: string): Promise<string> {
  const keep = new Set((JSON.parse(keepPathsJson) as string[]).map((p) => p.replace(/^file:\/\//, "")));
  let removed = 0;
  try {
    const entries = await fs.readdir(MEDIA_DIR);
    for (const name of entries) {
      const full = `${MEDIA_DIR}/${name}`;
      if (!keep.has(full)) {
        await fs.unlink(full).catch(() => {});
        removed++;
      }
    }
  } catch {
    // media dir may not exist yet
  }
  return JSON.stringify({ removed });
}

export async function runImageTool(itemJsonOrReqJson: string, reqJson?: string): Promise<string> {
  if (reqJson) {
    const item = JSON.parse(itemJsonOrReqJson) as ReferenceItem;
    const req = JSON.parse(reqJson) as Record<string, unknown>;
    const ext = (typeof req.format === "string" && req.format.toLowerCase()) || extOf(item.filePath) || "png";
    const dstPath = `${MEDIA_DIR}/ver_${Date.now().toString(36)}.${ext}`;
    return CurioNative.processImage(
      JSON.stringify({
        srcPath: item.filePath,
        dstPath,
        ...req,
      }),
    );
  }
  return CurioNative.processImage(itemJsonOrReqJson);
}

export async function detectCloudDrives(): Promise<string> {
  const home = CurioNative.homeDir();
  const candidates = [
    { id: "icloud", name: "iCloud Drive", detectedPath: `${home}/Library/Mobile Documents/com~apple~CloudDocs` },
    { id: "google_drive", name: "Google Drive", detectedPath: `${home}/Library/CloudStorage` },
    { id: "onedrive", name: "OneDrive", detectedPath: `${home}/OneDrive` },
  ];
  const found: Array<{ id: string; name: string; available: boolean; detectedPath: string }> = [];
  for (const c of candidates) {
    const available = await fs.exists(c.detectedPath).catch(() => false);
    found.push({ ...c, available });
  }
  return JSON.stringify(found);
}

export async function pickBackupFolder(_defaultPath?: string): Promise<string> {
  return (await FileDialog.openFolder({ title: "Select Backup Folder" })) ?? "";
}

export async function listCloudBackups(backupRoot: string): Promise<string> {
  if (!backupRoot) return "[]";
  const dir = `${backupRoot}/CurioBackups`;
  try {
    const entries = await fs.readdir(dir, { withFileTypes: true });
    const list = entries
      .filter((e) => e.isDirectory())
      .map((e) => ({ id: e.name, path: `${dir}/${e.name}`, createdAt: e.name }))
      .sort((a, b) => b.id.localeCompare(a.id));
    return JSON.stringify(list);
  } catch {
    return "[]";
  }
}

export async function runCloudBackup(backupRoot: string): Promise<string> {
  if (!backupRoot) throw new Error("Backup folder not configured");
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const target = `${backupRoot}/CurioBackups/${stamp}`;
  const copied = CurioNative.copyDir(ROOT_DIR, target);
  return JSON.stringify({
    ok: copied > 0,
    snapshotId: stamp,
    snapshotPath: target,
    itemCount: copied,
    copiedMedia: copied,
    copiedVersions: 0,
    skippedMedia: 0,
    skippedVersions: 0,
  });
}

export async function restoreCloudBackup(targetPath: string, snapshotId?: string): Promise<string> {
  const src = snapshotId ? `${targetPath}/CurioBackups/${snapshotId}` : targetPath;
  if (!src) throw new Error("Empty snapshot path");
  const copied = CurioNative.copyDir(src, ROOT_DIR);
  return JSON.stringify({
    ok: copied > 0,
    restoredMedia: copied,
    restoredVersions: 0,
  });
}

// 3D viewport control stubs (decoupled until native wgpu renderer lands).
export function getModelInfo(_path: string, _a?: unknown, _b?: unknown): string {
  return JSON.stringify({ triangles: 0, vertices: 0, meshes: 0 });
}
export function modelViewportSetZoom(_zoom: number): void {}
export function modelViewportZoom(_delta: number): void {}
export function modelViewportSetClay(_enabled: boolean): void {}
export function modelViewportSetWireframe(_enabled: boolean): void {}
export function modelViewportSetPreset(_yaw: number, _pitch?: number, _dist?: number): void {}

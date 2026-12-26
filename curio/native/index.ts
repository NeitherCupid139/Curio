// [INPUT]: 依赖 nsh 的 openUrl、nsh/desktop 的 FileDialog/revealPath、fs/promises、curio-native Rust 模块与 ./vlm、./updater、./assets
// [OUTPUT]: 导出 curio/native 全量业务接口（优先纯 NSH/TS，二进制图像/哈希/截图/缩略图/监听委托给 Rust CurioNative）
// [POS]: curio/native 的统一入口，取代原 Go bridge/curio_bridge.go，保持与 curio/store.ts 等调用方的契约兼容。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { openUrl, gpuView, platform, signal } from "nsh";
import { FileDialog, openPath, revealPath } from "nsh/desktop";
import fs from "fs/promises";
import { CurioNative } from "curio-native";
import { appVersion } from "./updater";
import { mainWindowHidden } from "./window-state";
import type { BackupConfig, BackupSnapshot, ReferenceItem } from "../types";

export { loadLocaleDict, loadLocaleDictObj, providerIconUri } from "./assets";
export { appVersion, checkForUpdates, installUpdate } from "./updater";
export { classifyItemVLM, listVLMModels, testVLMConnection } from "./vlm";

export interface ModelViewportStatusEvent {
  ok: boolean;
  error: string;
  triangles: number;
  vertices: number;
  meshes: number;
}

export interface ModelGpuProps {
  src: string;
  mode: "pbr" | "clay" | "wireframe";
  yaw: number;
  pitch: number;
  zoom: number;
  panX: number;
  panY: number;
}

export const ModelViewport = gpuView<ModelGpuProps, { status: ModelViewportStatusEvent }>(
  "curio/model-viewport",
  {
    props: ["src", "mode", "yaw", "pitch", "zoom", "panX", "panY"],
    events: ["status"],
  },
);

const ROOT_DIR = CurioNative.appDataDir() || ".";
const MEDIA_DIR = `${ROOT_DIR}/media`;
const THUMB_DIR = `${ROOT_DIR}/thumbs`;
const THUMB_SM_DIR = `${THUMB_DIR}/sm`;
const LIB_PATH = `${ROOT_DIR}/library.json`;
const THUMB_MAX_DIM = 480;
const THUMB_SM_DIM = 240;
const THUMB_LRU_MAX_BYTES = 256 * 1024 * 1024; // 256 MB disk LRU cap for 10,000+ asset libraries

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

function stripFileUrl(raw: string): string {
  let p = (raw || "").trim();
  if (p.startsWith("file://")) {
    p = p.replace(/^file:\/\/localhost/i, "").replace(/^file:\/\//i, "");
    try {
      p = decodeURIComponent(p);
    } catch {
      // keep raw path if malformed escape sequence
    }
    if (/^\/[A-Za-z]:/.test(p)) {
      p = p.slice(1);
    }
  }
  return p;
}

function fileUrl(absPath: string): string {
  if (!absPath) return "";
  if (absPath.startsWith("http://") || absPath.startsWith("https://") || absPath.startsWith("data:") || absPath.startsWith("file://")) {
    return absPath;
  }
  const normalized = absPath.replace(/\\/g, "/");
  return /^[A-Za-z]:/.test(normalized) ? `file:///${normalized}` : `file://${normalized}`;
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
    const stepMs = mainWindowHidden() ? 4000 : 1500;
    await new Promise((r) => setTimeout(r, stepMs));
  }
  return CurioNative.libraryVersion();
}

export function ensureItemThumbnail(srcPath: string, itemId: string, maxDim = THUMB_MAX_DIM): string {
  const pair = ensureItemDualThumbnails(srcPath, itemId, maxDim, THUMB_SM_DIM);
  return pair.thumbUri;
}

export function ensureItemDualThumbnails(
  srcPath: string,
  itemId: string,
  lgDim = THUMB_MAX_DIM,
  smDim = THUMB_SM_DIM,
): { thumbUri: string; thumbSmallUri: string } {
  const clean = stripFileUrl(srcPath);
  if (!clean || !itemId) return { thumbUri: "", thumbSmallUri: "" };
  const ext = extOf(clean);
  if (ext === "svg" || ext === "gif") {
    const u = fileUrl(clean);
    return { thumbUri: u, thumbSmallUri: u };
  }
  const lgDst = `${THUMB_DIR}/${itemId}.jpg`;
  const smDst = `${THUMB_SM_DIR}/${itemId}.jpg`;
  try {
    const raw = CurioNative.ensureDualThumbnails(clean, lgDst, smDst, lgDim, smDim);
    const parsed = JSON.parse(raw || "{}") as { thumbPath?: string; thumbSmallPath?: string };
    return {
      thumbUri: parsed.thumbPath ? fileUrl(parsed.thumbPath) : "",
      thumbSmallUri: parsed.thumbSmallPath ? fileUrl(parsed.thumbSmallPath) : "",
    };
  } catch {
    return { thumbUri: "", thumbSmallUri: "" };
  }
}

export function gcThumbnails(validIds: string[], maxBytes = THUMB_LRU_MAX_BYTES): {
  removedOrphans: number;
  evictedLru: number;
  totalBytes: number;
  remainingFiles: number;
} {
  try {
    const raw = CurioNative.gcThumbnails(THUMB_DIR, JSON.stringify(validIds), maxBytes);
    return JSON.parse(raw || "{}") as {
      removedOrphans: number;
      evictedLru: number;
      totalBytes: number;
      remainingFiles: number;
    };
  } catch {
    return { removedOrphans: 0, evictedLru: 0, totalBytes: 0, remainingFiles: 0 };
  }
}

export function getThumbCacheStats(): {
  totalBytes: number;
  lgBytes: number;
  smBytes: number;
  lgFiles: number;
  smFiles: number;
  oversizedLgFiles: number;
} {
  try {
    const raw = CurioNative.getThumbnailCacheStats(THUMB_DIR);
    return JSON.parse(raw || "{}") as {
      totalBytes: number;
      lgBytes: number;
      smBytes: number;
      lgFiles: number;
      smFiles: number;
      oversizedLgFiles: number;
    };
  } catch {
    return { totalBytes: 0, lgBytes: 0, smBytes: 0, lgFiles: 0, smFiles: 0, oversizedLgFiles: 0 };
  }
}

export function recompressOversizedThumbs(maxDim = THUMB_MAX_DIM): {
  checked: number;
  recompressed: number;
  beforeBytes: number;
  afterBytes: number;
  savedBytes: number;
} {
  try {
    const raw = CurioNative.recompressOversizedThumbnails(THUMB_DIR, maxDim);
    return JSON.parse(raw || "{}") as {
      checked: number;
      recompressed: number;
      beforeBytes: number;
      afterBytes: number;
      savedBytes: number;
    };
  } catch {
    return { checked: 0, recompressed: 0, beforeBytes: 0, afterBytes: 0, savedBytes: 0 };
  }
}

export function clearThumbCache(): { removedFiles: number; freedBytes: number } {
  try {
    const raw = CurioNative.clearThumbnailCache(THUMB_DIR);
    return JSON.parse(raw || "{}") as { removedFiles: number; freedBytes: number };
  } catch {
    return { removedFiles: 0, freedBytes: 0 };
  }
}

export function clearModelCache(): void {
  CurioNative.clearModelCache();
}

export async function loadLibrary(): Promise<string> {
  return CurioNative.dbLoadState(ROOT_DIR);
}

export async function loadLibraryMeta(): Promise<string> {
  return CurioNative.dbLoadMeta(ROOT_DIR);
}

export async function saveLibrary(stateJson: string): Promise<string> {
  const ver = CurioNative.dbReplaceState(ROOT_DIR, stateJson);
  if (!ver) {
    throw new Error("Failed to save library to SQLite");
  }
  return JSON.stringify({ ok: true, version: CurioNative.libraryVersion() });
}

export async function saveLibraryMeta(metaJson: string): Promise<number> {
  return CurioNative.dbSaveMeta(ROOT_DIR, metaJson);
}

export async function upsertLibraryItems(itemsJson: string): Promise<number> {
  return CurioNative.dbUpsertItems(ROOT_DIR, itemsJson);
}

export async function deleteLibraryItems(idsJson: string): Promise<number> {
  return CurioNative.dbDeleteItems(ROOT_DIR, idsJson);
}

export function searchLibraryIds(query: string): string[] {
  if (!query || !query.trim()) return [];
  try {
    const raw = CurioNative.dbSearchIds(ROOT_DIR, query);
    const parsed = JSON.parse(raw || "[]");
    return Array.isArray(parsed) ? (parsed as string[]) : [];
  } catch {
    return [];
  }
}

export function queryLibraryPage(req: {
  nav?: string;
  search?: string;
  format?: string;
  aspect?: string;
  minRating?: number;
  tag?: string;
  colorHex?: string;
  sortBy?: string;
  limit?: number;
  offset?: number;
}): { total: number; items: ReferenceItem[] } {
  try {
    const raw = CurioNative.dbQueryItems(ROOT_DIR, JSON.stringify(req));
    const parsed = JSON.parse(raw || "{}") as { total?: number; items?: ReferenceItem[] };
    return {
      total: Number(parsed.total ?? 0),
      items: Array.isArray(parsed.items) ? parsed.items : [],
    };
  } catch {
    return { total: 0, items: [] };
  }
}

export async function openExternalURL(url: string): Promise<void> {
  if (!url) return;
  await openUrl(url);
}

export async function openLocalPath(path: string): Promise<void> {
  const clean = stripFileUrl(path);
  if (!clean) return;
  await openPath(clean);
}

export async function revealInFinder(path: string): Promise<void> {
  const clean = stripFileUrl(path);
  if (!clean) return;
  await revealPath(clean);
}

export async function copyImageToClipboard(path: string): Promise<boolean> {
  const clean = stripFileUrl(path);
  if (!clean) return false;
  return CurioNative.copyImageToClipboard(clean);
}

export function agentConfigInfo(): string {
  const isWin = platform.os === "windows";
  const cliName = isWin ? "curio-cli.exe" : "curio-cli";
  const executablePath = `${ROOT_DIR}/bin/${cliName}`;
  const mcpObj = {
    mcpServers: {
      curio: {
        command: cliName,
        args: ["mcp"],
      },
    },
  };
  return JSON.stringify({
    cliAvailable: true,
    mcpAvailable: true,
    executablePath,
    cliPath: executablePath,
    libraryRoot: ROOT_DIR,
    libraryPath: LIB_PATH,
    mcpConfig: mcpObj,
    mcpConfigJson: JSON.stringify(mcpObj, null, 2),
    cliStatsCmd: `${cliName} stats`,
    cliListCmd: `${cliName} list`,
    hint: "Rust curio-cli provides stdio MCP server (`curio-cli mcp`) and JSON CLI subcommands.",
  });
}

async function importSinglePath(
  srcPath: string,
  copyFiles = true,
  importModeOverride?: "copy" | "link",
): Promise<ReferenceItem | null> {
  const cleanSrc = stripFileUrl(srcPath);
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
  let thumbPath = kind === "image" ? filePath : "";
  let thumbSmallPath = "";

  if (kind === "image") {
    try {
      const isVectorOrAnim = ext === "svg" || ext === "gif";
      const wantLg = isVectorOrAnim ? "" : `${THUMB_DIR}/${id}.jpg`;
      const wantSm = isVectorOrAnim ? "" : `${THUMB_SM_DIR}/${id}.jpg`;
      const meta = JSON.parse(
        CurioNative.analyzeImageDualThumb(filePath, wantLg, wantSm, THUMB_MAX_DIM, THUMB_SM_DIM),
      ) as {
        width: number;
        height: number;
        palette: string[];
        sha256: string;
        sizeBytes: number;
        thumbPath?: string;
        thumbSmallPath?: string;
      };
      width = meta.width;
      height = meta.height;
      palette = meta.palette ?? [];
      sha256 = meta.sha256 ?? "";
      sizeBytes = meta.sizeBytes ?? 0;
      if (meta.thumbPath) thumbPath = meta.thumbPath;
      if (meta.thumbSmallPath) thumbSmallPath = meta.thumbSmallPath;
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
        const smCandidate = `${THUMB_SM_DIR}/${id}.jpg`;
        if (CurioNative.ensureThumbnail(candidate, smCandidate, THUMB_SM_DIM)) {
          thumbSmallPath = smCandidate;
        }
      }
    } else if (kind === "figma") {
      const candidate = `${THUMB_DIR}/${id}.png`;
      if (CurioNative.extractFigThumbnail(filePath, candidate)) {
        thumbPath = candidate;
        const smCandidate = `${THUMB_SM_DIR}/${id}.jpg`;
        if (CurioNative.ensureThumbnail(candidate, smCandidate, THUMB_SM_DIM)) {
          thumbSmallPath = smCandidate;
        }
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
    thumbUri: thumbPath ? fileUrl(thumbPath) : "",
    thumbSmallUri: thumbSmallPath ? fileUrl(thumbSmallPath) : "",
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
    importMode: importModeOverride ?? (copyFiles ? "copy" : "link"),
    versions: [],
  };
}

export async function importFromPaths(pathsJson: string, copyFiles = true): Promise<string> {
  const rawPaths = JSON.parse(pathsJson) as string[];
  const expanded: string[] = [];
  for (const raw of rawPaths) {
    const clean = stripFileUrl(raw);
    if (!clean) continue;
    try {
      const st = await fs.stat(clean);
      if (st.isDirectory()) {
        await scanDirRecursive(clean, expanded);
        continue;
      }
    } catch {
      // Non-sandboxed paths may be copied by Rust directly via importSinglePath
    }
    expanded.push(clean);
  }
  const items: ReferenceItem[] = [];
  for (const p of expanded) {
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
    } else {
      const e = extOf(entry.name);
      if (IMAGE_EXTS.has(e) || VIDEO_EXTS.has(e) || MODEL_EXTS.has(e) || DESIGN_EXTS.has(e)) {
        out.push(full);
      }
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
  const item = await importSinglePath(dst, false, "copy");
  return JSON.stringify(item ? [item] : []);
}

export async function importDataURI(dataUri: string, filename = "clipboard.png"): Promise<string> {
  if (!dataUri) return "";
  const id = uid("clip");
  const ext = extOf(filename) || "png";
  const dst = `${MEDIA_DIR}/${id}.${ext}`;
  const written = CurioNative.writeDataUri(dataUri, dst);
  if (!written) return "";
  const item = await importSinglePath(dst, false, "copy");
  return item ? JSON.stringify(item) : "";
}

export async function importClipboardImage(dataUriOrUrl?: string): Promise<string> {
  if (!dataUriOrUrl) return "";
  const trimmed = dataUriOrUrl.trim();
  if (!trimmed) return "";
  if (trimmed.startsWith("data:")) {
    return importDataURI(trimmed, "clipboard.png");
  }
  if (trimmed.startsWith("file://") || trimmed.startsWith("/") || /^[A-Za-z]:[\\/]/.test(trimmed)) {
    const item = await importSinglePath(trimmed, true);
    return item ? JSON.stringify(item) : "";
  }
  // NSH Clipboard.readImage().url can be a fetchable internal/blob/http URL.
  try {
    const resp = await fetch(trimmed);
    if (!resp.ok) return "";
    const ct = (resp.headers.get("content-type") ?? "").toLowerCase();
    let ext = "png";
    if (ct.includes("jpeg") || ct.includes("jpg")) ext = "jpg";
    else if (ct.includes("webp")) ext = "webp";
    else if (ct.includes("gif")) ext = "gif";
    const buf = new Uint8Array(await resp.arrayBuffer());
    if (buf.length === 0) return "";
    const id = uid("clip");
    const dst = `${MEDIA_DIR}/${id}.${ext}`;
    await fs.mkdir(MEDIA_DIR, { recursive: true });
    await fs.writeFile(dst, buf);
    const item = await importSinglePath(dst, false, "copy");
    return item ? JSON.stringify(item) : "";
  } catch {
    return "";
  }
}

export async function importFromURL(url: string): Promise<string> {
  if (!url) throw new Error("Empty URL");
  const resp = await fetch(url);
  if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
  const ct = (resp.headers.get("content-type") ?? "").toLowerCase();
  if (ct.includes("text/html") || ct.includes("application/xhtml")) {
    throw new Error("URL points to a webpage (HTML), not a direct media file");
  }
  let ext = extOf(url);
  if (!ext || (!IMAGE_EXTS.has(ext) && !VIDEO_EXTS.has(ext) && !MODEL_EXTS.has(ext) && !DESIGN_EXTS.has(ext))) {
    if (ct.includes("png")) ext = "png";
    else if (ct.includes("jpeg") || ct.includes("jpg")) ext = "jpg";
    else if (ct.includes("webp")) ext = "webp";
    else if (ct.includes("gif")) ext = "gif";
    else if (ct.includes("svg")) ext = "svg";
    else if (ct.includes("avif")) ext = "avif";
    else if (ct.includes("mp4")) ext = "mp4";
    else if (ct.includes("webm")) ext = "webm";
    else if (ct.includes("quicktime")) ext = "mov";
    else if (ct.includes("gltf-binary")) ext = "glb";
    else throw new Error(`Unsupported content type: ${ct || "unknown"}`);
  }
  const buf = new Uint8Array(await resp.arrayBuffer());
  if (buf.length === 0) throw new Error("Downloaded file is empty");
  const id = uid("url");
  const dst = `${MEDIA_DIR}/${id}.${ext}`;
  await fs.mkdir(MEDIA_DIR, { recursive: true });
  await fs.writeFile(dst, buf);
  const item = await importSinglePath(dst, false, "copy");
  if (!item) {
    await fs.unlink(dst).catch(() => {});
    throw new Error("Unsupported downloaded format");
  }
  item.sourceUrl = url;
  return JSON.stringify(item);
}

export async function renameManagedFile(oldPath: string, newTitle: string): Promise<string> {
  const cleanOld = stripFileUrl(oldPath);
  const norm = cleanOld.replace(/\\/g, "/");
  const slash = norm.lastIndexOf("/");
  const dir = slash >= 0 ? norm.slice(0, slash) : ".";
  const ext = extOf(cleanOld);
  const safeBase = newTitle.replace(/[\\/:*?"<>|]+/g, "_").trim() || "asset";
  let candidate = `${dir}/${safeBase}${ext ? `.${ext}` : ""}`;
  if (candidate === norm) {
    const uri = fileUrl(cleanOld);
    return JSON.stringify({ filePath: cleanOld, previewUri: uri, thumbUri: uri });
  }
  for (let suffix = 1; suffix <= 999; suffix++) {
    const exists = await fs.exists(candidate).catch(() => false);
    if (!exists) break;
    candidate = `${dir}/${safeBase}-${suffix}${ext ? `.${ext}` : ""}`;
  }
  await fs.rename(cleanOld, candidate);
  const uri = fileUrl(candidate);
  return JSON.stringify({ filePath: candidate, previewUri: uri, thumbUri: uri });
}

export async function cleanupDuplicateFiles(dupesJson: string): Promise<string> {
  const parsed = JSON.parse(dupesJson || "[]") as Array<string | ReferenceItem>;
  const mediaRoot = MEDIA_DIR.replace(/\\/g, "/").replace(/\/+$/, "");
  let removed = 0;
  for (const entry of parsed) {
    const rawPath = typeof entry === "string" ? entry : entry?.filePath;
    if (!rawPath) continue;
    const clean = stripFileUrl(rawPath);
    const norm = clean.replace(/\\/g, "/");
    // Only delete copied files strictly inside Curio's managed MEDIA_DIR.
    if (!norm.startsWith(`${mediaRoot}/`)) continue;
    try {
      await fs.unlink(clean);
      removed++;
    } catch {
      // ignore already removed
    }
  }
  return JSON.stringify({ removed });
}

function buildToolOpLabel(req: Record<string, unknown>, outW: number, outH: number): string {
  if (typeof req.opLabel === "string" && req.opLabel.trim()) return req.opLabel.trim();
  const action = String(req.action ?? "");
  switch (action) {
    case "compress":
      return `压缩 ${req.quality ?? 80}%`;
    case "convert":
      return `转 ${String(req.targetFormat ?? "PNG").toUpperCase()}`;
    case "resize":
      if (typeof req.targetWidth === "number" || typeof req.targetHeight === "number") {
        return `尺寸 ${outW}×${outH}`;
      }
      return `缩放 ${req.scalePercent ?? 50}%`;
    case "rotate":
      return `旋转 ${req.rotateDegrees ?? 90}°`;
    case "flip":
      return req.flipAxis === "vertical" ? "垂直翻转" : "水平翻转";
    case "crop":
      if (req.cropAspect === "custom") return `自定义裁剪 ${outW}×${outH}`;
      return `裁剪 ${req.cropAspect ?? "1:1"}`;
    case "adjust": {
      if (req.grayscale) return "灰度滤镜";
      if (req.invert) return "反相滤镜";
      const parts: string[] = [];
      if (typeof req.brightness === "number" && req.brightness !== 0) parts.push("亮度");
      if (typeof req.contrast === "number" && req.contrast !== 0) parts.push("对比度");
      if (typeof req.hueRotate === "number" && req.hueRotate !== 0) parts.push("色相");
      if (typeof req.blur === "number" && req.blur > 0) parts.push("模糊");
      if (typeof req.sharpen === "number" && req.sharpen > 0) parts.push("锐化");
      return parts.length > 0 ? `调色(${parts.slice(0, 2).join("·")})` : "画面调节";
    }
    case "frame": {
      const hasPad = typeof req.padding === "number" && req.padding > 0;
      const hasRad = typeof req.borderRadius === "number" && req.borderRadius > 0;
      if (hasPad && hasRad) return "圆角留白框";
      if (hasPad) return `留白框 ${req.padding}px`;
      if (hasRad) return `圆角 ${req.borderRadius}px`;
      return "画框";
    }
    case "strip_exif":
      return "清除 EXIF";
    default:
      return "图片处理";
  }
}

function computeAspectCropRect(ow: number, oh: number, aspect: string): { x: number; y: number; w: number; h: number } | null {
  const parts = aspect.split(":").map((n) => Number(n));
  if (parts.length !== 2 || !parts[0] || !parts[1] || ow <= 0 || oh <= 0) return null;
  const targetRatio = parts[0] / parts[1];
  const curRatio = ow / oh;
  if (curRatio > targetRatio) {
    const w = Math.max(1, Math.round(oh * targetRatio));
    return { x: Math.floor((ow - w) / 2), y: 0, w, h: oh };
  }
  const h = Math.max(1, Math.round(ow / targetRatio));
  return { x: 0, y: Math.floor((oh - h) / 2), w: ow, h };
}

export async function runImageTool(itemJsonOrReqJson: string, reqJson?: string): Promise<string> {
  if (!reqJson) {
    return CurioNative.processImage(itemJsonOrReqJson);
  }
  const item = JSON.parse(itemJsonOrReqJson) as ReferenceItem;
  const req = JSON.parse(reqJson) as Record<string, unknown>;
  const action = String(req.action ?? "compress");
  const outputMode = req.outputMode === "new_item" ? "new_item" : "version";
  const srcPath = stripFileUrl(item.filePath);
  const srcExt = extOf(srcPath) || "png";

  // Frame with transparent background or border radius requires alpha-capable PNG/WEBP.
  let outExt = (typeof req.targetFormat === "string" && req.targetFormat.toLowerCase()) || srcExt;
  if (action === "frame" && (outExt === "jpg" || outExt === "jpeg")) {
    const bg = typeof req.bgHex === "string" ? req.bgHex.trim().toLowerCase() : "";
    if (!bg || bg === "transparent") outExt = "png";
  }
  const newId = uid(outputMode === "new_item" ? "ref" : "ver");
  const dstPath = `${MEDIA_DIR}/${newId}.${outExt}`;

  let ow = item.width > 0 ? item.width : 0;
  let oh = item.height > 0 ? item.height : 0;
  if (ow <= 0 || oh <= 0) {
    try {
      const probed = JSON.parse(CurioNative.analyzeImage(srcPath)) as { width?: number; height?: number };
      ow = probed.width ?? 0;
      oh = probed.height ?? 0;
    } catch {}
  }

  const nativeReq: Record<string, unknown> = {
    srcPath,
    dstPath,
    op: action,
    format: outExt,
    quality: typeof req.quality === "number" ? Math.round(req.quality) : 86,
  };

  if (action === "resize") {
    if (typeof req.targetWidth === "number" && req.targetWidth > 0) {
      nativeReq.width = Math.round(req.targetWidth);
    }
    if (typeof req.targetHeight === "number" && req.targetHeight > 0) {
      nativeReq.height = Math.round(req.targetHeight);
    }
    if (!nativeReq.width && !nativeReq.height && typeof req.scalePercent === "number" && ow > 0 && oh > 0) {
      const ratio = Math.max(5, Math.min(400, req.scalePercent)) / 100;
      nativeReq.width = Math.max(1, Math.round(ow * ratio));
      nativeReq.height = Math.max(1, Math.round(oh * ratio));
    }
  } else if (action === "rotate") {
    nativeReq.rotateDeg = typeof req.rotateDegrees === "number" ? req.rotateDegrees : 90;
  } else if (action === "flip") {
    if (req.flipAxis === "vertical") nativeReq.flipV = true;
    else nativeReq.flipH = true;
  } else if (action === "crop") {
    if (req.cropAspect === "custom") {
      nativeReq.cropX = Math.max(0, Math.round(Number(req.cropX ?? 0)));
      nativeReq.cropY = Math.max(0, Math.round(Number(req.cropY ?? 0)));
      nativeReq.cropW = Math.max(1, Math.round(Number(req.cropW ?? ow)));
      nativeReq.cropH = Math.max(1, Math.round(Number(req.cropH ?? oh)));
    } else if (typeof req.cropAspect === "string") {
      const rect = computeAspectCropRect(ow, oh, req.cropAspect);
      if (rect) {
        nativeReq.cropX = rect.x;
        nativeReq.cropY = rect.y;
        nativeReq.cropW = rect.w;
        nativeReq.cropH = rect.h;
      }
    }
  } else if (action === "adjust") {
    if (typeof req.brightness === "number") nativeReq.brightness = Math.round(req.brightness);
    if (typeof req.contrast === "number") nativeReq.contrast = req.contrast;
    if (typeof req.hueRotate === "number") nativeReq.hueRotate = Math.round(req.hueRotate);
    if (typeof req.blur === "number") nativeReq.blur = req.blur;
    if (typeof req.sharpen === "number") nativeReq.sharpen = req.sharpen;
    if (typeof req.grayscale === "boolean") nativeReq.grayscale = req.grayscale;
    if (typeof req.invert === "boolean") nativeReq.invert = req.invert;
  } else if (action === "frame") {
    if (typeof req.padding === "number") nativeReq.padding = Math.max(0, Math.round(req.padding));
    if (typeof req.borderRadius === "number") nativeReq.borderRadius = Math.max(0, Math.round(req.borderRadius));
    if (typeof req.bgHex === "string") nativeReq.bgHex = req.bgHex;
  }

  const procRaw = CurioNative.processImage(JSON.stringify(nativeReq));
  const proc = JSON.parse(procRaw || "{}") as {
    ok?: boolean;
    path?: string;
    width?: number;
    height?: number;
    sizeBytes?: number;
    error?: string;
  };
  if (!proc.ok || !proc.path) {
    throw new Error(proc.error || "Image processing failed");
  }

  const beforeBytes = item.sizeBytes || 0;
  const afterBytes = proc.sizeBytes || 0;
  const savedPercent = beforeBytes > 0 ? Math.max(0, Math.round(((beforeBytes - afterBytes) / beforeBytes) * 100)) : 0;
  const outW = proc.width || ow;
  const outH = proc.height || oh;
  const opLabel = buildToolOpLabel(req, outW, outH);
  const outFormat = outExt.toUpperCase();
  const nowIso = new Date().toISOString();
  const uri = fileUrl(proc.path);
  let thumbUri = uri;
  let thumbSmallUri = uri;

  let sha256 = "";
  let palette = item.colors;
  try {
    const isVectorOrAnim = outExt === "svg" || outExt === "gif";
    const wantLg = isVectorOrAnim ? "" : `${THUMB_DIR}/${newId}.jpg`;
    const wantSm = isVectorOrAnim ? "" : `${THUMB_SM_DIR}/${newId}.jpg`;
    const meta = JSON.parse(
      CurioNative.analyzeImageDualThumb(proc.path, wantLg, wantSm, THUMB_MAX_DIM, THUMB_SM_DIM),
    ) as {
      palette?: string[];
      sha256?: string;
      thumbPath?: string;
      thumbSmallPath?: string;
    };
    sha256 = meta.sha256 ?? "";
    if (Array.isArray(meta.palette) && meta.palette.length > 0) palette = meta.palette;
    if (meta.thumbPath) thumbUri = fileUrl(meta.thumbPath);
    if (meta.thumbSmallPath) thumbSmallUri = fileUrl(meta.thumbSmallPath);
  } catch {
    sha256 = CurioNative.hashFile(proc.path);
  }

  if (outputMode === "new_item") {
    const createdItem: ReferenceItem = {
      ...item,
      id: newId,
      title: `${item.title} · ${opLabel}`,
      format: outFormat,
      mimeType: `image/${outExt === "jpg" ? "jpeg" : outExt}`,
      filePath: proc.path,
      previewUri: uri,
      thumbUri,
      thumbSmallUri,
      width: outW,
      height: outH,
      sizeBytes: afterBytes,
      sha256,
      colors: palette,
      addedAt: nowIso,
      versions: [],
    };
    return JSON.stringify({
      outputMode,
      filePath: proc.path,
      previewUri: uri,
      thumbUri,
      thumbSmallUri,
      format: outFormat,
      width: outW,
      height: outH,
      beforeBytes,
      afterBytes,
      savedPercent,
      createdItem,
    });
  }

  const version = {
    id: newId,
    label: opLabel,
    filePath: proc.path,
    format: outFormat,
    width: outW,
    height: outH,
    sizeBytes: afterBytes,
    createdAt: nowIso,
  };
  return JSON.stringify({
    outputMode,
    filePath: proc.path,
    previewUri: uri,
    thumbUri,
    thumbSmallUri,
    format: outFormat,
    mimeType: `image/${outExt === "jpg" ? "jpeg" : outExt}`,
    sha256,
    colors: palette,
    width: outW,
    height: outH,
    beforeBytes,
    afterBytes,
    savedPercent,
    version,
  });
}

export async function detectCloudDrives(): Promise<string> {
  const home = CurioNative.homeDir().replace(/\\/g, "/");
  const isWin = platform.os === "windows";
  const candidates = isWin
    ? [
        { id: "icloud", name: "iCloud Drive", detectedPath: `${home}/iCloudDrive` },
        { id: "google_drive", name: "Google Drive", detectedPath: `${home}/Google Drive` },
        { id: "onedrive", name: "OneDrive", detectedPath: `${home}/OneDrive` },
      ]
    : [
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

async function removeDirRecursive(dir: string): Promise<void> {
  const entries = await fs.readdir(dir, { withFileTypes: true }).catch(() => []);
  for (const e of entries) {
    const p = `${dir}/${e.name}`;
    if (e.isDirectory()) {
      await removeDirRecursive(p);
    } else {
      await fs.unlink(p).catch(() => {});
    }
  }
  await fs.rmdir(dir).catch(() => {});
}

function isoFromSnapshotId(id: string): string {
  // Convert "2026-12-25T17-22-58-123Z" back to valid ISO-8601.
  const m = id.match(/^(\d{4}-\d{2}-\d{2})T(\d{2})-(\d{2})-(\d{2})(?:-(\d{3}))?Z?$/);
  if (!m) return id;
  return `${m[1]}T${m[2]}:${m[3]}:${m[4]}.${m[5] ?? "000"}Z`;
}

export async function listCloudBackups(backupRoot: string): Promise<string> {
  if (!backupRoot) return "[]";
  const dir = `${stripFileUrl(backupRoot).replace(/[\\/]+$/, "")}/CurioBackups`;
  try {
    const entries = await fs.readdir(dir, { withFileTypes: true });
    const list: BackupSnapshot[] = [];
    for (const e of entries) {
      if (!e.isDirectory()) continue;
      const snapPath = `${dir}/${e.name}`;
      let meta: Partial<BackupSnapshot> = {};
      try {
        const raw = CurioNative.readFileText(`${snapPath}/manifest.json`);
        if (raw) meta = JSON.parse(raw) as Partial<BackupSnapshot>;
      } catch {}
      if (meta.itemCount === undefined) {
        try {
          const libRaw = CurioNative.readFileText(`${snapPath}/library.json`);
          if (libRaw) {
            const st = JSON.parse(libRaw) as { items?: unknown[]; folders?: unknown[] };
            meta.itemCount = Array.isArray(st.items) ? st.items.length : 0;
            meta.folderCount = Array.isArray(st.folders) ? st.folders.length : 0;
          }
        } catch {}
      }
      list.push({
        id: meta.id || e.name,
        createdAt: meta.createdAt || isoFromSnapshotId(e.name),
        provider: meta.provider || "",
        itemCount: meta.itemCount ?? 0,
        folderCount: meta.folderCount ?? 0,
        copiedFiles: meta.copiedFiles ?? 0,
        skippedFiles: meta.skippedFiles ?? 0,
        totalBytes: meta.totalBytes ?? 0,
        includeMedia: meta.includeMedia ?? true,
        appVersion: meta.appVersion,
        path: snapPath,
      });
    }
    list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return JSON.stringify(list);
  } catch {
    return "[]";
  }
}

export async function runCloudBackup(backupRoot: string, cfgJson?: string): Promise<string> {
  const cleanRoot = stripFileUrl(backupRoot).replace(/[\\/]+$/, "");
  if (!cleanRoot) throw new Error("Backup folder not configured");
  const normDataRoot = ROOT_DIR.replace(/\\/g, "/").replace(/\/+$/, "");
  const normBackupRoot = cleanRoot.replace(/\\/g, "/");
  if (normBackupRoot === normDataRoot || normBackupRoot.startsWith(`${normDataRoot}/`)) {
    throw new Error("Backup directory cannot be inside the Curio library directory");
  }
  const cfg: Partial<BackupConfig> = cfgJson ? (JSON.parse(cfgJson) as Partial<BackupConfig>) : {};
  const started = Date.now();
  const createdAt = new Date().toISOString();
  const stamp = createdAt.replace(/[:.]/g, "-");
  const backupsDir = `${cleanRoot}/CurioBackups`;
  const target = `${backupsDir}/${stamp}`;

  // Checkpoint SQLite WAL and refresh compatible library.json snapshot before backup copy.
  CurioNative.dbCheckpointExport(ROOT_DIR, LIB_PATH);

  let itemCount = 0;
  let folderCount = 0;
  let totalBytes = 0;
  try {
    const libRaw = CurioNative.readFileText(LIB_PATH);
    if (libRaw) {
      const st = JSON.parse(libRaw) as { items?: Array<{ sizeBytes?: number }>; folders?: unknown[] };
      itemCount = Array.isArray(st.items) ? st.items.length : 0;
      folderCount = Array.isArray(st.folders) ? st.folders.length : 0;
      if (Array.isArray(st.items)) {
        for (const it of st.items) totalBytes += Number(it.sizeBytes || 0);
      }
    }
  } catch {}

  let copied = 0;
  if (cfg.includeMedia === false) {
    const dbCopied = CurioNative.copyFile(`${ROOT_DIR}/library.db`, `${target}/library.db`);
    const jsonCopied = CurioNative.copyFile(LIB_PATH, `${target}/library.json`);
    if (!dbCopied && !jsonCopied) {
      throw new Error("Failed to copy library database to backup folder");
    }
    copied = (dbCopied ? 1 : 0) + (jsonCopied ? 1 : 0);
  } else {
    copied = CurioNative.copyDir(ROOT_DIR, target);
    if (copied <= 0) {
      throw new Error("Failed to copy library files to backup folder");
    }
  }

  const manifest: BackupSnapshot = {
    id: stamp,
    createdAt,
    provider: cfg.provider || "",
    itemCount,
    folderCount,
    copiedFiles: copied,
    skippedFiles: 0,
    totalBytes,
    includeMedia: cfg.includeMedia !== false,
    appVersion: appVersion(),
    path: target,
  };
  CurioNative.writeFileAtomic(`${target}/manifest.json`, JSON.stringify(manifest, null, 2));

  // Enforce keepSnapshots retention policy.
  const keep = Math.max(1, Math.min(50, Number(cfg.keepSnapshots || 10)));
  try {
    const entries = (await fs.readdir(backupsDir, { withFileTypes: true }))
      .filter((e) => e.isDirectory())
      .map((e) => e.name)
      .sort((a, b) => b.localeCompare(a));
    for (const stale of entries.slice(keep)) {
      await removeDirRecursive(`${backupsDir}/${stale}`);
    }
  } catch {}

  return JSON.stringify({
    snapshotId: stamp,
    createdAt,
    targetPath: target,
    itemCount,
    folderCount,
    copiedFiles: copied,
    skippedFiles: 0,
    totalBytes,
    durationMs: Date.now() - started,
  });
}

export async function restoreCloudBackup(targetPath: string, snapshotId?: string): Promise<string> {
  const cleanTarget = stripFileUrl(targetPath).replace(/[\\/]+$/, "");
  const src = snapshotId ? `${cleanTarget}/CurioBackups/${snapshotId}` : cleanTarget;
  if (!src) throw new Error("Empty snapshot path");
  const hasDbInSnap = await fs.exists(`${src}/library.db`).catch(() => false);
  const copied = CurioNative.copyDir(src, ROOT_DIR);
  if (copied <= 0) {
    throw new Error("Failed to restore files from backup snapshot");
  }
  // If restoring a legacy JSON-only snapshot, import it into SQLite so library.db stays authoritative.
  if (!hasDbInSnap) {
    const legacyRaw = CurioNative.readFileText(LIB_PATH);
    if (legacyRaw) {
      CurioNative.dbReplaceState(ROOT_DIR, legacyRaw);
    }
  }
  let itemCount = 0;
  let folderCount = 0;
  try {
    const metaRaw = CurioNative.dbLoadMeta(ROOT_DIR);
    if (metaRaw) {
      const parsed = JSON.parse(metaRaw) as {
        meta?: { folders?: unknown[] };
        stats?: { total?: number };
      };
      itemCount = Number(parsed.stats?.total ?? 0);
      folderCount = Array.isArray(parsed.meta?.folders) ? parsed.meta.folders.length : 0;
    }
  } catch {}
  return JSON.stringify({
    snapshotId: snapshotId || baseNameOf(src),
    itemCount,
    folderCount,
    restoredFiles: copied,
  });
}

// Shared reactive state for the native wgpu 3D viewport (driven by ModelViewer & ImageDetailStage).
export const modelViewportYaw = signal(32);
export const modelViewportPitch = signal(22);
export const modelViewportZoomLevel = signal(1);
export const modelViewportPanX = signal(0);
export const modelViewportPanY = signal(0);
export const modelViewportMode = signal<"pbr" | "clay" | "wireframe">("pbr");

export function getModelInfo(path: string): string {
  if (!path) return JSON.stringify({ triangles: 0, vertices: 0, meshes: 0 });
  return CurioNative.getModelInfo(stripFileUrl(path));
}

export function modelViewportSetZoom(zoom: number): void {
  const clamped = Math.max(0.35, Math.min(4.5, zoom));
  modelViewportZoomLevel.set(clamped);
}

export function modelViewportZoom(factor: number): void {
  // factor < 1 zooms in (camera closer => higher zoom multiplier), factor > 1 zooms out.
  if (!Number.isFinite(factor) || factor <= 0) return;
  modelViewportSetZoom(modelViewportZoomLevel() / factor);
}

export function modelViewportSetClay(enabled: boolean): void {
  if (enabled) modelViewportMode.set("clay");
  else if (modelViewportMode() === "clay") modelViewportMode.set("pbr");
}

export function modelViewportSetWireframe(enabled: boolean): void {
  if (enabled) modelViewportMode.set("wireframe");
  else if (modelViewportMode() === "wireframe") modelViewportMode.set("pbr");
}

export function modelViewportSetPreset(yaw: number, pitch = 22, dist = 0): void {
  modelViewportYaw.set(yaw);
  modelViewportPitch.set(Math.max(-85, Math.min(85, pitch)));
  modelViewportPanX.set(0);
  modelViewportPanY.set(0);
  if (dist > 0) {
    modelViewportSetZoom(1 / dist);
  }
}

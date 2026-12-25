// [INPUT]: 依赖 fs/promises、curio-native 的 CurioNative、../i18n 的 locale、标准 fetch 与 ../types 的 VLMConfig/VLMClassifyResult
// [OUTPUT]: 导出 listVLMModels、classifyItemVLM（多模态发图 + 双协议）、testVLMConnection
// [POS]: curio/native 的 OpenAI 兼容 VLM API 客户端，支持 /chat/completions 与 /responses 双协议、本地大图压缩转 Base64 视觉输入与 429/5xx 指数退避重试。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import fs from "fs/promises";
import { CurioNative } from "curio-native";
import { locale } from "../i18n";
import type { VLMClassifyResult, VLMConfig } from "../types";

const B64_CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
const MAX_RAW_IMAGE_BYTES = 950 * 1024;

function bytesToBase64(bytes: Uint8Array): string {
  let out = "";
  const len = bytes.length;
  for (let i = 0; i < len; i += 3) {
    const b0 = bytes[i];
    const b1 = i + 1 < len ? bytes[i + 1] : 0;
    const b2 = i + 2 < len ? bytes[i + 2] : 0;
    const triple = (b0 << 16) | (b1 << 8) | b2;
    out += B64_CHARS[(triple >> 18) & 63];
    out += B64_CHARS[(triple >> 12) & 63];
    out += i + 1 < len ? B64_CHARS[(triple >> 6) & 63] : "=";
    out += i + 2 < len ? B64_CHARS[triple & 63] : "=";
  }
  return out;
}

function normalizeBaseUrl(raw: string): string {
  return (raw || "https://api.openai.com/v1")
    .trim()
    .replace(/\/+(chat\/completions|responses|models)\/?$/i, "")
    .replace(/\/+$/, "");
}

function stripFileUrl(src: string): string {
  const trimmed = src.trim();
  if (!trimmed.startsWith("file://")) return trimmed;
  let path = trimmed.slice("file://".length);
  // Decode percent-encoded paths (spaces, CJK filenames).
  try {
    path = decodeURIComponent(path);
  } catch {
    // Keep original if malformed percent sequence.
  }
  // Windows file:///C:/... -> C:/...
  if (/^\/[A-Za-z]:\//.test(path)) {
    path = path.slice(1);
  }
  return path;
}

function mimeFromPath(path: string): string {
  const ext = path.split("?")[0].split(".").pop()?.toLowerCase() ?? "";
  switch (ext) {
    case "png":
      return "image/png";
    case "webp":
      return "image/webp";
    case "gif":
      return "image/gif";
    case "jpg":
    case "jpeg":
    default:
      return "image/jpeg";
  }
}

const VLM_RASTER_EXTS = new Set(["png", "jpg", "jpeg", "webp", "gif", "heic", "avif", "bmp", "tif", "tiff"]);

async function resolveImageDataUrl(imageSource: string): Promise<string> {
  const trimmed = (imageSource || "").trim();
  if (!trimmed) return "";
  if (trimmed.startsWith("data:") || trimmed.startsWith("http://") || trimmed.startsWith("https://")) {
    return trimmed;
  }
  const localPath = stripFileUrl(trimmed);
  const ext = (localPath.split(".").pop() || "").toLowerCase();
  if (!VLM_RASTER_EXTS.has(ext)) {
    return "";
  }
  let bytes = await fs.readFile(localPath);
  let mime = mimeFromPath(localPath);

  // Compress large raster images to a lightweight JPEG before base64 upload to keep latency low.
  if (bytes.length > MAX_RAW_IMAGE_BYTES && mime !== "image/gif") {
    const rand = Math.random().toString(36).slice(2, 8);
    const tmpDst = `${CurioNative.appDataDir() || "."}/.vlm_tmp_${Date.now().toString(36)}_${rand}.jpg`;
    try {
      const procRaw = CurioNative.processImage(
        JSON.stringify({
          srcPath: localPath,
          dstPath: tmpDst,
          op: "compress",
          format: "jpeg",
          quality: 78,
        }),
      );
      const proc = JSON.parse(procRaw || "{}") as { ok?: boolean };
      if (proc.ok) {
        const compressed = await fs.readFile(tmpDst);
        if (compressed.length > 0 && compressed.length < bytes.length) {
          bytes = compressed;
          mime = "image/jpeg";
        }
      }
    } catch {
      // Fall back to original image bytes if compression fails.
    } finally {
      await fs.unlink(tmpDst).catch(() => {});
    }
  }

  return `data:${mime};base64,${bytesToBase64(bytes)}`;
}

function authHeaders(cfg: VLMConfig): Record<string, string> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (cfg.apiKey && cfg.apiKey.trim()) {
    headers["Authorization"] = `Bearer ${cfg.apiKey.trim()}`;
  }
  return headers;
}

async function fetchWithRetry(url: string, init: RequestInit, retries = 2): Promise<Response> {
  let lastErr: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const resp = await fetch(url, init);
      if (resp.status === 429 || resp.status >= 500) {
        if (attempt < retries) {
          await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
          continue;
        }
      }
      return resp;
    } catch (err) {
      lastErr = err;
      if (attempt < retries) {
        await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
        continue;
      }
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error(String(lastErr));
}

export async function listVLMModels(cfgJson: string): Promise<string> {
  const cfg = JSON.parse(cfgJson) as VLMConfig;
  const base = normalizeBaseUrl(cfg.baseUrl);
  const resp = await fetchWithRetry(`${base}/models`, {
    method: "GET",
    headers: authHeaders(cfg),
  });
  if (!resp.ok) {
    const text = await resp.text().catch(() => "");
    throw new Error(`HTTP ${resp.status}: ${text.slice(0, 200)}`);
  }
  const data = (await resp.json()) as { data?: Array<{ id?: string }> };
  const models = (data.data ?? [])
    .map((m) => (m.id ?? "").trim())
    .filter(Boolean)
    .sort();
  return JSON.stringify(models);
}

export async function testVLMConnection(cfgJson: string): Promise<string> {
  const cfg = JSON.parse(cfgJson) as VLMConfig;
  const base = normalizeBaseUrl(cfg.baseUrl);
  const started = Date.now();
  const resp = await fetchWithRetry(
    `${base}/models`,
    {
      method: "GET",
      headers: authHeaders(cfg),
    },
    1,
  );
  if (!resp.ok) {
    const text = await resp.text().catch(() => "");
    throw new Error(`HTTP ${resp.status}: ${text.slice(0, 200)}`);
  }
  const latencyMs = Date.now() - started;
  return `${cfg.model || "OK"} · ${latencyMs}ms`;
}

function extractJsonObject(raw: string): Record<string, unknown> {
  const cleaned = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start >= 0 && end > start) {
    return JSON.parse(cleaned.slice(start, end + 1)) as Record<string, unknown>;
  }
  return JSON.parse(cleaned) as Record<string, unknown>;
}

function parseFolderNames(foldersJson: string): string[] {
  if (!foldersJson || !foldersJson.trim()) return [];
  try {
    const parsed = JSON.parse(foldersJson) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((entry) => {
        if (typeof entry === "string") return entry.trim();
        if (entry && typeof entry === "object" && typeof (entry as { name?: unknown }).name === "string") {
          return ((entry as { name: string }).name).trim();
        }
        return "";
      })
      .filter(Boolean);
  } catch {
    return [];
  }
}

function extractTextFromContent(content: unknown): string {
  if (typeof content === "string") return content;
  if (Array.isArray(content)) {
    return content
      .map((part) => {
        if (typeof part === "string") return part;
        if (part && typeof part === "object" && typeof (part as { text?: unknown }).text === "string") {
          return (part as { text: string }).text;
        }
        return "";
      })
      .join("");
  }
  return "";
}

function languageDirective(): string {
  const loc = locale();
  if (loc === "zh-TW") return "Traditional Chinese (繁體中文)";
  if (loc.startsWith("zh")) return "Simplified Chinese (简体中文)";
  if (loc === "ja") return "Japanese (日本語)";
  if (loc === "ko") return "Korean (한국어)";
  return "English";
}

/**
 * Classifies a visual reference asset via a multimodal VLM API.
 * Matches curio/store.ts signature: (cfgJson, imageSource, foldersJson, titleHint).
 */
export async function classifyItemVLM(
  cfgJson: string,
  imageSource: string,
  foldersJson: string,
  titleHint = "",
): Promise<string> {
  const cfg = JSON.parse(cfgJson) as VLMConfig;
  const folderNames = parseFolderNames(foldersJson);
  const imageUrl = await resolveImageDataUrl(imageSource);
  const base = normalizeBaseUrl(cfg.baseUrl);
  const lang = languageDirective();

  const promptLines = [
    `Analyze this visual design reference image and return STRICT JSON only (no markdown fences, no commentary) in ${lang}:`,
    `{"title":"concise descriptive title (4-14 chars)","summary":"one-sentence visual/design takeaway","tags":["3-6 concise design tags"],"suggestedFolder":"best matching existing folder name or a concise new folder name","mood":"overall visual mood"}`,
    `Existing folders (prefer one if closely relevant): [${folderNames.join(", ") || "none"}]`,
  ];
  if (titleHint && titleHint.trim()) {
    promptLines.push(`Optional hint: ${titleHint.trim()}`);
  }
  if (cfg.customPrompt && cfg.customPrompt.trim()) {
    promptLines.push(`User custom tagging instructions: ${cfg.customPrompt.trim()}`);
  }
  const prompt = promptLines.join("\n");

  const useResponses = cfg.protocol === "responses";
  const endpoint = useResponses ? `${base}/responses` : `${base}/chat/completions`;
  const body = useResponses
    ? {
        model: cfg.model,
        input: [
          {
            role: "user",
            content: [
              { type: "input_text", text: prompt },
              ...(imageUrl ? [{ type: "input_image", image_url: imageUrl }] : []),
            ],
          },
        ],
      }
    : {
        model: cfg.model,
        messages: [
          {
            role: "system",
            content: "You are an expert visual design reference librarian. Always respond with valid JSON only.",
          },
          {
            role: "user",
            content: [
              { type: "text", text: prompt },
              ...(imageUrl ? [{ type: "image_url", image_url: { url: imageUrl } }] : []),
            ],
          },
        ],
        temperature: 0.2,
      };

  const resp = await fetchWithRetry(endpoint, {
    method: "POST",
    headers: authHeaders(cfg),
    body: JSON.stringify(body),
  });
  if (!resp.ok) {
    const text = await resp.text().catch(() => "");
    throw new Error(`HTTP ${resp.status}: ${text.slice(0, 240)}`);
  }

  const payload = (await resp.json()) as {
    choices?: Array<{ message?: { content?: unknown } }>;
    output_text?: string;
    output?: Array<{ content?: Array<{ text?: string }> }>;
  };

  let rawText = "";
  if (useResponses) {
    rawText =
      payload.output_text ??
      payload.output
        ?.flatMap((o) => o.content ?? [])
        .map((c) => c.text ?? "")
        .join("") ??
      "{}";
  } else {
    rawText = extractTextFromContent(payload.choices?.[0]?.message?.content) || "{}";
  }

  let parsed: Record<string, unknown> = {};
  try {
    parsed = extractJsonObject(rawText);
  } catch {
    parsed = { summary: rawText.slice(0, 160) };
  }

  const result: VLMClassifyResult = {
    title: typeof parsed.title === "string" ? parsed.title.trim() : "",
    summary: typeof parsed.summary === "string" ? parsed.summary.trim() : "",
    tags: Array.isArray(parsed.tags)
      ? parsed.tags
          .filter((x): x is string => typeof x === "string")
          .map((s) => s.trim().replace(/^#/, ""))
          .filter(Boolean)
      : [],
    suggestedFolder: typeof parsed.suggestedFolder === "string" ? parsed.suggestedFolder.trim() : "",
    mood: typeof parsed.mood === "string" ? parsed.mood.trim() : "",
  };
  return JSON.stringify(result);
}

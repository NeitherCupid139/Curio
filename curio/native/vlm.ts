// [INPUT]: 依赖标准 fetch 与 ../types 的 VLMConfig/VLMClassifyResult
// [OUTPUT]: 导出 listVLMModels、classifyItemVLM、testVLMConnection（纯 NSH/TS 实现，零 Rust）
// [POS]: curio/native 的 OpenAI 兼容 VLM API 客户端，支持 /chat/completions 与 /responses 双协议与 429/5xx 指数退避重试。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import type { ReferenceItem, VLMClassifyResult, VLMConfig } from "../types";

function normalizeBaseUrl(raw: string): string {
  const trimmed = (raw || "https://api.openai.com/v1").trim().replace(/\/+$/, "");
  return trimmed;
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
  const resp = await fetchWithRetry(`${base}/models`, {
    method: "GET",
    headers: authHeaders(cfg),
  }, 1);
  if (!resp.ok) {
    const text = await resp.text().catch(() => "");
    throw new Error(`HTTP ${resp.status}: ${text.slice(0, 200)}`);
  }
  const latencyMs = Date.now() - started;
  return JSON.stringify({ ok: true, latencyMs, model: cfg.model || "" });
}

function extractJsonObject(raw: string): Record<string, unknown> {
  const trimmed = raw.trim();
  const start = trimmed.indexOf("{");
  const end = trimmed.lastIndexOf("}");
  if (start >= 0 && end > start) {
    return JSON.parse(trimmed.slice(start, end + 1)) as Record<string, unknown>;
  }
  return JSON.parse(trimmed) as Record<string, unknown>;
}

export async function classifyItemVLM(
  itemJson: string,
  foldersJson: string,
  cfgJson: string,
  _extra?: unknown,
): Promise<string> {
  const item = JSON.parse(itemJson) as ReferenceItem;
  const folders = JSON.parse(foldersJson) as Array<{ id: string; name: string }>;
  const cfg = JSON.parse(cfgJson) as VLMConfig;
  const base = normalizeBaseUrl(cfg.baseUrl);
  const folderNames = folders.map((f) => `${f.id}:${f.name}`).join(", ");
  const prompt = [
    "Classify this visual reference asset and respond with strict JSON only:",
    `{"title":"","summary":"","tags":[],"suggestedFolder":"","mood":""}`,
    `Available folders: [${folderNames || "none"}]`,
    `Existing title: ${item.title || ""}`,
    `Format: ${item.format || ""}`,
    `Dominant colors: ${(item.colors ?? []).join(", ")}`,
    `Source URL: ${item.sourceUrl || ""}`,
  ].join("\n");

  const useResponses = cfg.protocol === "responses";
  const endpoint = useResponses ? `${base}/responses` : `${base}/chat/completions`;
  const body = useResponses
    ? {
        model: cfg.model,
        input: prompt,
      }
    : {
        model: cfg.model,
        messages: [
          { role: "system", content: "You are a visual reference librarian. Return strict JSON only." },
          { role: "user", content: prompt },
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
    choices?: Array<{ message?: { content?: string } }>;
    output_text?: string;
    output?: Array<{ content?: Array<{ text?: string }> }>;
  };

  let rawText = "";
  if (useResponses) {
    rawText =
      payload.output_text ??
      payload.output?.[0]?.content?.map((c) => c.text ?? "").join("") ??
      "{}";
  } else {
    rawText = payload.choices?.[0]?.message?.content ?? "{}";
  }

  let parsed: Record<string, unknown> = {};
  try {
    parsed = extractJsonObject(rawText);
  } catch {
    parsed = { summary: rawText.slice(0, 160) };
  }

  const result: VLMClassifyResult = {
    title: typeof parsed.title === "string" ? parsed.title : item.title,
    summary: typeof parsed.summary === "string" ? parsed.summary : "",
    tags: Array.isArray(parsed.tags) ? parsed.tags.filter((x): x is string => typeof x === "string") : [],
    suggestedFolder: typeof parsed.suggestedFolder === "string" ? parsed.suggestedFolder : "",
    mood: typeof parsed.mood === "string" ? parsed.mood : "",
  };
  return JSON.stringify(result);
}

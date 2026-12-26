// [INPUT]: 依赖 nsh 的 appInfo 与 openUrl、标准 fetch
// [OUTPUT]: 导出 appVersion、checkForUpdates、installUpdate（纯 NSH/TS 实现，带 5 分钟缓存与 ETag 304）
// [POS]: curio/native 的版本更新检查模块，直接查询 GitHub Releases API。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { appInfo, openUrl, platform } from "nsh";

const REPO = "NeitherCupid139/Curio";
const CACHE_TTL_MS = 5 * 60 * 1000;

let cachedEtag = "";
let cachedAt = 0;
let cachedPayload = "";

export function appVersion(): string {
  return appInfo().version ?? "0.3.1";
}

function compareSemver(a: string, b: string): number {
  const pa = a.replace(/^v/, "").split(".").map((n) => parseInt(n, 10) || 0);
  const pb = b.replace(/^v/, "").split(".").map((n) => parseInt(n, 10) || 0);
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i++) {
    const va = pa[i] ?? 0;
    const vb = pb[i] ?? 0;
    if (va !== vb) return va - vb;
  }
  return 0;
}

export async function checkForUpdates(_ownerOrForce?: string | boolean, _repo?: string, force = false): Promise<string> {
  const actualForce = typeof _ownerOrForce === "boolean" ? _ownerOrForce : force;
  const current = appVersion();
  const now = Date.now();
  if (!actualForce && cachedPayload && now - cachedAt < CACHE_TTL_MS) {
    return cachedPayload;
  }
  try {
    const headers: Record<string, string> = {
      Accept: "application/vnd.github+json",
    };
    if (cachedEtag) headers["If-None-Match"] = cachedEtag;

    const resp = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`, {
      method: "GET",
      headers,
    });
    if (resp.status === 304 && cachedPayload) {
      cachedAt = now;
      return cachedPayload;
    }
    if (!resp.ok) {
      const releasesUrl = `https://github.com/${REPO}/releases`;
      return JSON.stringify({
        currentVersion: current,
        latestVersion: current,
        hasUpdate: false,
        releaseName: "",
        releaseNotes: "",
        publishedAt: "",
        htmlUrl: releasesUrl,
        releaseUrl: releasesUrl,
        assetName: "",
        assetUrl: "",
        downloadUrl: "",
        assetSize: 0,
        repo: REPO,
        error: `HTTP ${resp.status}`,
      });
    }
    const etag = resp.headers.get("etag");
    if (etag) cachedEtag = etag;
    const data = (await resp.json()) as {
      tag_name?: string;
      name?: string;
      html_url?: string;
      body?: string;
      published_at?: string;
      assets?: Array<{ name?: string; browser_download_url?: string; size?: number }>;
    };
    const latest = (data.tag_name ?? current).replace(/^v/, "");
    const hasUpdate = compareSemver(latest, current) > 0;
    const os = platform.os;
    const assets = data.assets ?? [];
    const matchedAsset =
      os === "windows"
        ? assets.find((a) => /windows.*\.(zip|exe|msi)$/i.test(a.name ?? "")) ??
          assets.find((a) => /\.(exe|msi|zip)$/i.test(a.name ?? ""))
        : os === "macos"
          ? assets.find((a) => /macos.*\.dmg$/i.test(a.name ?? "")) ??
            assets.find((a) => /\.dmg$/i.test(a.name ?? ""))
          : assets.find((a) => /\.(AppImage|tar\.gz|deb)$/i.test(a.name ?? ""));
    const htmlUrl = data.html_url ?? `https://github.com/${REPO}/releases`;
    const assetUrl = matchedAsset?.browser_download_url ?? htmlUrl;
    const notes = (data.body ?? "").slice(0, 800);
    cachedPayload = JSON.stringify({
      currentVersion: current,
      latestVersion: latest,
      hasUpdate,
      releaseName: data.name ?? data.tag_name ?? "",
      releaseNotes: notes,
      notes,
      publishedAt: data.published_at ?? "",
      htmlUrl,
      releaseUrl: htmlUrl,
      assetName: matchedAsset?.name ?? "",
      assetUrl,
      downloadUrl: assetUrl,
      assetSize: matchedAsset?.size ?? 0,
      repo: REPO,
    });
    cachedAt = now;
    return cachedPayload;
  } catch (err) {
    const releasesUrl = `https://github.com/${REPO}/releases`;
    return JSON.stringify({
      currentVersion: current,
      latestVersion: current,
      hasUpdate: false,
      releaseName: "",
      releaseNotes: "",
      publishedAt: "",
      htmlUrl: releasesUrl,
      releaseUrl: releasesUrl,
      assetName: "",
      assetUrl: "",
      downloadUrl: "",
      assetSize: 0,
      repo: REPO,
      error: err instanceof Error ? err.message : String(err),
    });
  }
}

export async function installUpdate(assetUrl: string, _assetName?: string, htmlUrl?: string): Promise<string> {
  const url = assetUrl || htmlUrl || "";
  if (!url) return JSON.stringify({ ok: false, error: "empty url" });
  const res = await openUrl(url);
  return JSON.stringify({ ok: res.opened, message: res.opened ? "Opened download link in browser" : "Failed to open URL" });
}

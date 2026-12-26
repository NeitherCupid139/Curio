#!/usr/bin/env node
// 内存与空闲 CPU 回归门禁（C3）：
//   1. 运行 Rust 10,000 条 SQLite+FTS5 分页/检索压测与双档缩略图 LRU/孤儿 GC 单测（全平台）。
//   2. 在 macOS 上隔离启动打包产物 Curio.app，经 `footprint` 与精确 CPU 时间差值校验：
//      - phys_footprint_peak < 120 MB（默认，可用 CURIO_MAX_PEAK_MB 覆盖）
//      - phys_footprint      <  95 MB（默认，可用 CURIO_MAX_FOOTPRINT_MB 覆盖）
//      - 空闲期平均 CPU      < 0.5%  （默认，可用 CURIO_MAX_IDLE_CPU 覆盖）
// 用法：
//   node scripts/perf-gate.mjs --app dist/macos/Curio.app --seed-items 10000
//   node scripts/perf-gate.mjs --rust-only
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const argv = process.argv.slice(2);

function argValue(flag, fallback) {
  const idx = argv.indexOf(flag);
  if (idx >= 0 && idx + 1 < argv.length) return argv[idx + 1];
  return fallback;
}

const rustOnly = argv.includes("--rust-only");
const skipRust = argv.includes("--skip-rust");
const appPath = resolve(root, argValue("--app", "dist/macos/Curio.app"));
const seedItems = Math.max(0, Number(process.env.CURIO_SEED_ITEMS ?? argValue("--seed-items", "0")) || 0);
const maxPeakMb = Number(process.env.CURIO_MAX_PEAK_MB ?? argValue("--max-peak-mb", "120"));
const maxFootprintMb = Number(process.env.CURIO_MAX_FOOTPRINT_MB ?? argValue("--max-footprint-mb", "95"));
const maxIdleCpu = Number(process.env.CURIO_MAX_IDLE_CPU ?? argValue("--max-idle-cpu", "0.5"));
const warmupSec = Number(argValue("--warmup-sec", "5"));
const sampleSec = Number(argValue("--sample-sec", "4"));

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function parseSizeToMb(valStr, unit) {
  const n = Number(valStr);
  if (!Number.isFinite(n)) return NaN;
  const u = (unit || "B").toUpperCase();
  if (u === "GB" || u === "G") return n * 1024;
  if (u === "MB" || u === "M") return n;
  if (u === "KB" || u === "K") return n / 1024;
  return n / (1024 * 1024);
}

function parseCpuSeconds(timeStr) {
  // Formats from `ps -o time=`: "0:01.23" or "1-02:03:04" or "02:03.45"
  const s = timeStr.trim();
  let days = 0;
  let rest = s;
  if (rest.includes("-")) {
    const [d, r] = rest.split("-");
    days = Number(d) || 0;
    rest = r;
  }
  const parts = rest.split(":").map(Number);
  if (parts.some((x) => !Number.isFinite(x))) return NaN;
  if (parts.length === 3) return days * 86400 + parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return days * 86400 + parts[0] * 60 + parts[1];
  return parts[0] ?? NaN;
}

function readCpuSeconds(pid) {
  const out = execFileSync("ps", ["-o", "time=", "-p", String(pid)], { encoding: "utf8" });
  return parseCpuSeconds(out);
}

function readFootprint(pid) {
  const out = execFileSync("footprint", [String(pid)], { encoding: "utf8" });
  const fpMatch = out.match(/phys_footprint:\s*([0-9.]+)\s*([KMGB]+)/i);
  const peakMatch = out.match(/phys_footprint_peak:\s*([0-9.]+)\s*([KMGB]+)/i);
  return {
    footprintMb: fpMatch ? parseSizeToMb(fpMatch[1], fpMatch[2]) : NaN,
    peakMb: peakMatch ? parseSizeToMb(peakMatch[1], peakMatch[2]) : NaN,
  };
}

function runRustBenchGate() {
  console.log("[perf-gate] Running Rust SQLite 10K FTS5 & dual-thumb LRU/GC gate...");
  execFileSync(
    "cargo",
    [
      "test",
      "--manifest-path",
      join(root, "ext/curio-native/Cargo.toml"),
      "--release",
      "sqlite_fts5_10k_items_windowed_query_benchmark",
    ],
    { stdio: "inherit" },
  );
  execFileSync(
    "cargo",
    [
      "test",
      "--manifest-path",
      join(root, "ext/curio-native/Cargo.toml"),
      "--release",
      "dual_tier_thumbnails_and_gc_orphan_and_lru",
    ],
    { stdio: "inherit" },
  );
  console.log("[perf-gate] Rust 10K FTS5 & thumbnail LRU/GC gate PASSED.");
}

function seedSyntheticSqliteLibrary(tmpHome, count) {
  const dataDir = join(tmpHome, "Library/Application Support/Curio");
  mkdirSync(dataDir, { recursive: true });
  const dbPath = join(dataDir, "library.db");
  const sqlFile = join(tmpHome, "seed.sql");

  const sql = [
    "PRAGMA journal_mode = WAL;",
    "PRAGMA synchronous = OFF;",
    "CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);",
    "CREATE TABLE folders (id TEXT PRIMARY KEY, sort_order INTEGER NOT NULL DEFAULT 0, name TEXT NOT NULL, icon TEXT NOT NULL DEFAULT 'folder', color TEXT NOT NULL DEFAULT '#5393FF', source TEXT NOT NULL DEFAULT 'user');",
    "CREATE TABLE items (id TEXT PRIMARY KEY, title TEXT NOT NULL DEFAULT '', kind TEXT NOT NULL DEFAULT 'image', format TEXT NOT NULL DEFAULT '', mime_type TEXT NOT NULL DEFAULT '', file_path TEXT NOT NULL DEFAULT '', preview_uri TEXT NOT NULL DEFAULT '', thumb_uri TEXT NOT NULL DEFAULT '', thumb_small_uri TEXT NOT NULL DEFAULT '', source_url TEXT NOT NULL DEFAULT '', width INTEGER NOT NULL DEFAULT 0, height INTEGER NOT NULL DEFAULT 0, size_bytes INTEGER NOT NULL DEFAULT 0, sha256 TEXT NOT NULL DEFAULT '', suggested_folder TEXT NOT NULL DEFAULT '', rating INTEGER NOT NULL DEFAULT 0, favorite INTEGER NOT NULL DEFAULT 0, note TEXT NOT NULL DEFAULT '', summary TEXT NOT NULL DEFAULT '', added_at TEXT NOT NULL DEFAULT '', review_status TEXT NOT NULL DEFAULT 'none', import_mode TEXT NOT NULL DEFAULT 'copy', tags_json TEXT NOT NULL DEFAULT '[]', suggested_tags_json TEXT NOT NULL DEFAULT '[]', folder_ids_json TEXT NOT NULL DEFAULT '[]', colors_json TEXT NOT NULL DEFAULT '[]', versions_json TEXT NOT NULL DEFAULT '[]');",
    "CREATE INDEX idx_items_fav_added ON items(favorite DESC, added_at DESC);",
    "CREATE INDEX idx_items_sha256 ON items(sha256);",
    "CREATE INDEX idx_items_review ON items(review_status);",
    "CREATE INDEX idx_items_format ON items(format);",
    "CREATE INDEX idx_items_rating ON items(rating);",
    "CREATE TABLE item_folders (item_id TEXT NOT NULL, folder_id TEXT NOT NULL, PRIMARY KEY (item_id, folder_id));",
    "CREATE INDEX idx_item_folders_folder ON item_folders(folder_id);",
    "CREATE TABLE item_tags (item_id TEXT NOT NULL, tag TEXT NOT NULL, PRIMARY KEY (item_id, tag));",
    "CREATE INDEX idx_item_tags_tag ON item_tags(tag);",
    "CREATE VIRTUAL TABLE items_fts USING fts5(id UNINDEXED, title, summary, note, tags, suggested_tags, suggested_folder, format, kind, folder_names, tokenize='trigram');",
    "BEGIN;",
    "INSERT INTO meta (key, value) VALUES ('db_initialized','1'),('schema_version','1'),('library_name','PerfGate 10K'),('onboarding_completed','true'),('data_version','1');",
    "INSERT INTO folders (id, sort_order, name, icon, color, source) VALUES ('f_ui',0,'UI Design','palette','#5393FF','user'),('f_3d',1,'3D Render','box','#10B981','user');",
    `WITH RECURSIVE cnt(x) AS (SELECT 1 UNION ALL SELECT x + 1 FROM cnt WHERE x < ${count})
     INSERT INTO items (id, title, kind, format, mime_type, file_path, preview_uri, thumb_uri, thumb_small_uri, width, height, size_bytes, sha256, rating, favorite, note, summary, added_at, review_status, import_mode, tags_json, folder_ids_json, colors_json)
     SELECT
       printf('ref_%05d', x),
       printf('Reference Asset #%05d 视觉灵感', x),
       'image',
       CASE WHEN x % 3 = 0 THEN 'PNG' ELSE 'JPG' END,
       CASE WHEN x % 3 = 0 THEN 'image/png' ELSE 'image/jpeg' END,
       '', '', '', '',
       1200, 900, 120000 + x,
       printf('sha_%05d', x),
       x % 6,
       CASE WHEN x % 50 = 0 THEN 1 ELSE 0 END,
       'synthetic perf benchmark item',
       'minimal design layout reference',
       printf('2026-12-%02dT%02d:%02d:%02dZ', 1 + (x % 25), (x / 3600) % 24, (x / 60) % 60, x % 60),
       CASE WHEN x % 10 = 0 THEN 'pending' ELSE 'reviewed' END,
       'copy',
       printf('["tag_%d","ui"]', x % 20),
       CASE WHEN x % 2 = 0 THEN '["f_ui"]' ELSE '[]' END,
       '["#5393ff","#10b981"]'
     FROM cnt;`,
    `WITH RECURSIVE cnt(x) AS (SELECT 1 UNION ALL SELECT x + 1 FROM cnt WHERE x < ${count})
     INSERT INTO item_folders (item_id, folder_id) SELECT printf('ref_%05d', x), 'f_ui' FROM cnt WHERE x % 2 = 0;`,
    `WITH RECURSIVE cnt(x) AS (SELECT 1 UNION ALL SELECT x + 1 FROM cnt WHERE x < ${count})
     INSERT INTO item_tags (item_id, tag) SELECT printf('ref_%05d', x), printf('tag_%d', x % 20) FROM cnt;`,
    `INSERT INTO items_fts (id, title, summary, note, tags, suggested_tags, suggested_folder, format, kind, folder_names)
     SELECT id, title, summary, note, tags_json, '', '', format, kind, CASE WHEN folder_ids_json != '[]' THEN 'UI Design' ELSE '' END FROM items;`,
    "COMMIT;",
    "PRAGMA wal_checkpoint(TRUNCATE);",
  ].join("\n");

  writeFileSync(sqlFile, sql, "utf8");
  execFileSync("sqlite3", [dbPath, `.read ${sqlFile}`], { stdio: "pipe" });
  rmSync(sqlFile, { force: true });
  console.log(`[perf-gate] Seeded ${count} synthetic SQLite+FTS5 items at ${dbPath}`);
}

async function runMacAppGate() {
  const binPath = join(appPath, "Contents/MacOS/Curio");
  if (!existsSync(binPath)) {
    throw new Error(`Curio binary not found at ${binPath}`);
  }

  const tmpHome = mkdtempSync(join(tmpdir(), "curio-perf-gate-"));
  let child = null;
  try {
    if (seedItems > 0) {
      seedSyntheticSqliteLibrary(tmpHome, seedItems);
    }
    console.log(
      `[perf-gate] Launching isolated Curio (${binPath}, seed=${seedItems}) | limits: peak<${maxPeakMb}MB, footprint<${maxFootprintMb}MB, idleCPU<${maxIdleCpu}%`,
    );
    child = spawn(binPath, [], {
      env: { ...process.env, HOME: tmpHome },
      stdio: "ignore",
    });

    const pid = child.pid;
    let exitedEarly = false;
    child.once("exit", () => {
      exitedEarly = true;
    });

    await sleep(warmupSec * 1000);
    if (exitedEarly || !pid) {
      throw new Error(
        "Curio exited during warmup (likely singleInstance detected another running Curio instance; close existing Curio or run in CI).",
      );
    }

    const cpuStart = readCpuSeconds(pid);
    await sleep(sampleSec * 1000);
    if (exitedEarly) {
      throw new Error("Curio exited unexpectedly during idle CPU sampling window.");
    }
    const cpuEnd = readCpuSeconds(pid);
    const { footprintMb, peakMb } = readFootprint(pid);
    const idleCpuPct = ((cpuEnd - cpuStart) / sampleSec) * 100;

    console.log(
      `[perf-gate] Measured: phys_footprint=${footprintMb.toFixed(1)}MB, phys_footprint_peak=${peakMb.toFixed(1)}MB, idle_cpu=${idleCpuPct.toFixed(2)}%`,
    );

    const failures = [];
    if (!Number.isFinite(peakMb) || peakMb >= maxPeakMb) {
      failures.push(`phys_footprint_peak ${peakMb.toFixed(1)}MB >= ${maxPeakMb}MB`);
    }
    if (!Number.isFinite(footprintMb) || footprintMb >= maxFootprintMb) {
      failures.push(`phys_footprint ${footprintMb.toFixed(1)}MB >= ${maxFootprintMb}MB`);
    }
    if (!Number.isFinite(idleCpuPct) || idleCpuPct >= maxIdleCpu) {
      failures.push(`idle_cpu ${idleCpuPct.toFixed(2)}% >= ${maxIdleCpu}%`);
    }

    if (failures.length > 0) {
      throw new Error(`Performance regression gate FAILED:\n  - ${failures.join("\n  - ")}`);
    }
    console.log("[perf-gate] macOS memory & idle CPU gate PASSED.");
  } finally {
    if (child && !child.killed) {
      try {
        child.kill("SIGTERM");
        await sleep(300);
        if (!child.killed) child.kill("SIGKILL");
      } catch {}
    }
    rmSync(tmpHome, { recursive: true, force: true });
  }
}

(async () => {
  if (!skipRust) {
    runRustBenchGate();
  }
  if (!rustOnly && process.platform === "darwin") {
    await runMacAppGate();
  }
})().catch((err) => {
  console.error(`[perf-gate] ERROR: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});

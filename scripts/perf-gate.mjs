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
import { existsSync, mkdtempSync, rmSync } from "node:fs";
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
const warmupSec = Number(argValue("--warmup-sec", "8"));
const sampleSec = Number(argValue("--sample-sec", "6"));
const maxWindows = Math.max(1, Number(argValue("--max-windows", "3")) || 3);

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
  const pidStr = String(pid);
  const attempts = [
    ["footprint", [pidStr], /phys_footprint:\s*([0-9.]+)\s*([KMGB]+)/i, /phys_footprint_peak:\s*([0-9.]+)\s*([KMGB]+)/i],
    ["sudo", ["-n", "footprint", pidStr], /phys_footprint:\s*([0-9.]+)\s*([KMGB]+)/i, /phys_footprint_peak:\s*([0-9.]+)\s*([KMGB]+)/i],
    ["vmmap", ["--summary", pidStr], /Physical footprint:\s*([0-9.]+)\s*([KMGB]+)/i, /Physical footprint \(peak\):\s*([0-9.]+)\s*([KMGB]+)/i],
    ["sudo", ["-n", "vmmap", "--summary", pidStr], /Physical footprint:\s*([0-9.]+)\s*([KMGB]+)/i, /Physical footprint \(peak\):\s*([0-9.]+)\s*([KMGB]+)/i],
  ];
  for (const [cmd, cmdArgs, fpRe, peakRe] of attempts) {
    try {
      const out = execFileSync(cmd, cmdArgs, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
      const fpMatch = out.match(fpRe);
      const peakMatch = out.match(peakRe);
      if (fpMatch && peakMatch) {
        return {
          footprintMb: parseSizeToMb(fpMatch[1], fpMatch[2]),
          peakMb: parseSizeToMb(peakMatch[1], peakMatch[2]),
        };
      }
    } catch {
      // Try next collector (CI runners may restrict direct task_for_pid without sudo).
    }
  }
  return { footprintMb: NaN, peakMb: NaN };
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
  const libDir = join(tmpHome, "Library/Application Support/Curio");
  const out = execFileSync(
    "cargo",
    [
      "run",
      "--release",
      "--manifest-path",
      join(root, "ext/curio-native/Cargo.toml"),
      "--bin",
      "curio-cli",
      "--",
      "seed-synthetic",
      String(count),
      libDir,
    ],
    {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "inherit"],
    },
  );
  console.log(`[perf-gate] Seeded ${count} synthetic SQLite+FTS5 items via bundled curio-cli: ${out.trim()}`);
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

    // Sample up to `maxWindows` consecutive windows so one-shot macOS post-launch OS
    // housekeeping (e.g. AppKit talagent/LaunchServices on fresh HOME in CI VMs) does not
    // trigger false positives, while any sustained CPU leak still fails every window.
    let idleCpuPct = NaN;
    const windowReadings = [];
    for (let w = 1; w <= maxWindows; w++) {
      const cpuStart = readCpuSeconds(pid);
      await sleep(sampleSec * 1000);
      if (exitedEarly) {
        throw new Error("Curio exited unexpectedly during idle CPU sampling window.");
      }
      const cpuEnd = readCpuSeconds(pid);
      idleCpuPct = ((cpuEnd - cpuStart) / sampleSec) * 100;
      windowReadings.push(idleCpuPct);
      if (Number.isFinite(idleCpuPct) && idleCpuPct < maxIdleCpu) {
        break;
      }
      if (w < maxWindows) {
        console.log(
          `[perf-gate] Window ${w}/${maxWindows}: idle_cpu=${idleCpuPct.toFixed(2)}% >= ${maxIdleCpu}% (settling, sampling next ${sampleSec}s window...)`,
        );
      }
    }

    const { footprintMb, peakMb } = readFootprint(pid);

    console.log(
      `[perf-gate] Measured: phys_footprint=${footprintMb.toFixed(1)}MB, phys_footprint_peak=${peakMb.toFixed(1)}MB, idle_cpu=${idleCpuPct.toFixed(2)}% (windows=[${windowReadings.map((v) => `${v.toFixed(2)}%`).join(", ")}])`,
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
      try {
        const thr = execFileSync("ps", ["-M", "-o", "pcpu,time,state", "-p", String(pid)], { encoding: "utf8" });
        console.error(`[perf-gate] Per-thread snapshot at failure:\n${thr.trim()}`);
      } catch {}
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

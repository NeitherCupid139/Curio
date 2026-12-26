//! Minimal Rust nshm for Curio: native wgpu 3D model renderer (nsh-gpu), Kubai vector icons,
//! binary media processing, hashing, atomic large-file I/O, region screenshot, thumbnail
//! extraction, orphan host-window guard, and external library change detection.
//! Everything NSH TSX can do directly (UI, state, Tray, Menu, Window, fetch VLM, updater,
//! i18n, Clipboard, FileDialog, openPath/revealPath) lives in TypeScript.

use std::collections::{HashMap, HashSet};
use std::fs::{self, File};
use std::io::{Cursor, Read, Write};
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::atomic::{AtomicBool, AtomicIsize, AtomicU64, Ordering};
use std::sync::{Mutex, OnceLock};
use std::time::{SystemTime, UNIX_EPOCH};

use base64::Engine as _;
use image::imageops::FilterType;
use image::{DynamicImage, GenericImageView, ImageFormat, ImageReader};
use nsh_core::prelude::*;
use nsh_gpu::GpuRegistry as _;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};

pub mod db;
mod kubai;
mod kubai_data;
mod model_viewer;

static LIBRARY_VERSION: AtomicU64 = AtomicU64::new(1);
static WATCH_STARTED: OnceLock<Mutex<bool>> = OnceLock::new();
static LAST_LOCAL_LIB_SIG: OnceLock<Mutex<Option<(SystemTime, u64)>>> = OnceLock::new();
static LAST_LOCAL_DB_VER: AtomicU64 = AtomicU64::new(0);

struct AsyncWaiterState {
    seq: u64,
    value: u64,
    wakers: Vec<std::task::Waker>,
}

struct AsyncEventCell {
    inner: Mutex<AsyncWaiterState>,
}

impl AsyncEventCell {
    const fn new(initial_value: u64) -> Self {
        Self {
            inner: Mutex::new(AsyncWaiterState {
                seq: 0,
                value: initial_value,
                wakers: Vec::new(),
            }),
        }
    }

    fn notify_value(&self, value: u64) {
        let wakers = {
            let mut st = self.inner.lock().unwrap_or_else(|e| e.into_inner());
            st.seq = st.seq.wrapping_add(1);
            st.value = value;
            std::mem::take(&mut st.wakers)
        };
        for w in wakers {
            w.wake();
        }
    }

    #[cfg(target_os = "macos")]
    fn notify_if_changed(&self, value: u64) {
        let wakers = {
            let mut st = self.inner.lock().unwrap_or_else(|e| e.into_inner());
            if st.seq > 0 && st.value == value {
                return;
            }
            st.seq = st.seq.wrapping_add(1);
            st.value = value;
            std::mem::take(&mut st.wakers)
        };
        for w in wakers {
            w.wake();
        }
    }

    fn wait_value_gt(&'static self, since: u64) -> impl std::future::Future<Output = u64> {
        struct WaitValueGt {
            cell: &'static AsyncEventCell,
            since: u64,
        }
        impl std::future::Future for WaitValueGt {
            type Output = u64;
            fn poll(
                self: std::pin::Pin<&mut Self>,
                cx: &mut std::task::Context<'_>,
            ) -> std::task::Poll<Self::Output> {
                let mut st = self.cell.inner.lock().unwrap_or_else(|e| e.into_inner());
                if st.value > self.since {
                    return std::task::Poll::Ready(st.value);
                }
                if !st.wakers.iter().any(|w| w.will_wake(cx.waker())) {
                    st.wakers.push(cx.waker().clone());
                }
                std::task::Poll::Pending
            }
        }
        WaitValueGt { cell: self, since }
    }

    fn wait_seq_packed(&'static self, since_seq: u64) -> impl std::future::Future<Output = u64> {
        struct WaitSeqPacked {
            cell: &'static AsyncEventCell,
            since_seq: u64,
        }
        impl std::future::Future for WaitSeqPacked {
            type Output = u64;
            fn poll(
                self: std::pin::Pin<&mut Self>,
                cx: &mut std::task::Context<'_>,
            ) -> std::task::Poll<Self::Output> {
                let mut st = self.cell.inner.lock().unwrap_or_else(|e| e.into_inner());
                if st.seq > self.since_seq {
                    return std::task::Poll::Ready((st.seq << 1) | (st.value & 1));
                }
                if !st.wakers.iter().any(|w| w.will_wake(cx.waker())) {
                    st.wakers.push(cx.waker().clone());
                }
                std::task::Poll::Pending
            }
        }
        WaitSeqPacked {
            cell: self,
            since_seq,
        }
    }
}

static LIBRARY_EVENTS: AsyncEventCell = AsyncEventCell::new(1);
static DRAG_CAPSULE_EVENTS: AsyncEventCell = AsyncEventCell::new(0);

#[cfg(target_os = "macos")]
static DRAG_WATCHER_ACTIVE: AtomicBool = AtomicBool::new(false);
#[cfg(target_os = "macos")]
static DRAG_CAPSULE_SHOWN: AtomicBool = AtomicBool::new(false);
#[cfg(target_os = "macos")]
static LAST_DRAG_CHANGE_COUNT: AtomicIsize = AtomicIsize::new(isize::MIN);
#[cfg(target_os = "macos")]
static DRAG_EVAL_EPOCH: OnceLock<std::time::Instant> = OnceLock::new();
#[cfg(target_os = "macos")]
static DRAG_LAST_EVAL_MS: AtomicU64 = AtomicU64::new(0);

#[cfg(target_os = "macos")]
fn release_memory_pressure_macos() {
    unsafe extern "C" {
        fn malloc_zone_pressure_relief(zone: *mut std::ffi::c_void, goal: usize) -> usize;
    }
    unsafe {
        let _ = malloc_zone_pressure_relief(std::ptr::null_mut(), 0);
    }
}

#[cfg(not(target_os = "macos"))]
fn release_memory_pressure_macos() {}

#[cfg(target_os = "macos")]
fn drag_pasteboard_has_supported_payload(pb: &objc2_app_kit::NSPasteboard) -> bool {
    let Some(types) = pb.types() else {
        return false;
    };
    for ty in types.iter() {
        let s = ty.to_string();
        if s == "public.file-url"
            || s == "NSFilenamesPboardType"
            || s == "public.image"
            || s == "public.png"
            || s == "public.jpeg"
            || s == "public.tiff"
            || s == "public.webp"
            || s == "public.heic"
            || s == "public.url"
            || s == "Apple URL pasteboard type"
            || s == "com.apple.pasteboard.promised-file-url"
            || s == "com.apple.pasteboard.promised-file-content-type"
        {
            return true;
        }
    }
    false
}

#[cfg(target_os = "macos")]
fn sync_drag_pasteboard_baseline_macos() {
    use objc2_app_kit::{NSPasteboard, NSPasteboardNameDrag};
    let pb = unsafe { NSPasteboard::pasteboardWithName(NSPasteboardNameDrag) };
    LAST_DRAG_CHANGE_COUNT.store(pb.changeCount(), Ordering::Relaxed);
}

#[cfg(target_os = "macos")]
fn eval_drag_capsule_macos(is_mouse_up: bool) {
    use objc2_app_kit::{NSEvent, NSPasteboard, NSPasteboardNameDrag};

    if !DRAG_WATCHER_ACTIVE.load(Ordering::Relaxed) {
        return;
    }

    let left_down = !is_mouse_up && (NSEvent::pressedMouseButtons() & 1) != 0;
    if !left_down {
        if DRAG_CAPSULE_SHOWN.swap(false, Ordering::SeqCst) {
            let pb = unsafe { NSPasteboard::pasteboardWithName(NSPasteboardNameDrag) };
            LAST_DRAG_CHANGE_COUNT.store(pb.changeCount(), Ordering::Relaxed);
            DRAG_CAPSULE_EVENTS.notify_if_changed(0);
        }
        return;
    }

    // Coalesce rapid LeftMouseDragged callbacks to <=25Hz while probing pasteboard changeCount.
    let now_ms = DRAG_EVAL_EPOCH
        .get_or_init(std::time::Instant::now)
        .elapsed()
        .as_millis() as u64;
    let prev_ms = DRAG_LAST_EVAL_MS.load(Ordering::Relaxed);
    if now_ms.saturating_sub(prev_ms) < 40 {
        return;
    }
    DRAG_LAST_EVAL_MS.store(now_ms, Ordering::Relaxed);

    let pb = unsafe { NSPasteboard::pasteboardWithName(NSPasteboardNameDrag) };
    let cc = pb.changeCount();
    let prev_cc = LAST_DRAG_CHANGE_COUNT.load(Ordering::Relaxed);
    if cc == prev_cc {
        return;
    }
    LAST_DRAG_CHANGE_COUNT.store(cc, Ordering::Relaxed);

    if drag_pasteboard_has_supported_payload(&pb) {
        DRAG_CAPSULE_SHOWN.store(true, Ordering::SeqCst);
        DRAG_CAPSULE_EVENTS.notify_value(1);
    }
}

fn bump_library_version() {
    let next = LIBRARY_VERSION.fetch_add(1, Ordering::SeqCst) + 1;
    LIBRARY_EVENTS.notify_value(next);
}

/// Exported to TSX as `import { CurioNative, KubaiIcon } from "curio-native"`
/// plus GPU view renderer `"curio/model-viewport"` via `gpuView(...)`.
#[native_module("curio-native")]
fn native(registry: &mut Registry) {
    registry
        .gpu_renderer("curio/model-viewport", model_viewer::ModelGpuRenderer::new)
        .register::<kubai::KubaiIcon>()
        .module::<CurioNative>();
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct ImageMeta {
    width: u32,
    height: u32,
    palette: Vec<String>,
    sha256: String,
    size_bytes: u64,
    #[serde(skip_serializing_if = "String::is_empty")]
    thumb_path: String,
    #[serde(skip_serializing_if = "String::is_empty")]
    thumb_small_path: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct ThumbGcReport {
    removed_orphans: u64,
    evicted_lru: u64,
    total_bytes: u64,
    remaining_files: u64,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct ThumbCacheStats {
    total_bytes: u64,
    lg_bytes: u64,
    sm_bytes: u64,
    lg_files: u64,
    sm_files: u64,
    oversized_lg_files: u64,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct ThumbRecompressReport {
    checked: u64,
    recompressed: u64,
    before_bytes: u64,
    after_bytes: u64,
    saved_bytes: u64,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct ProcessImageReq {
    src_path: String,
    dst_path: String,
    op: String,
    quality: Option<u8>,
    format: Option<String>,
    width: Option<u32>,
    height: Option<u32>,
    crop_x: Option<u32>,
    crop_y: Option<u32>,
    crop_w: Option<u32>,
    crop_h: Option<u32>,
    rotate_deg: Option<i32>,
    flip_h: Option<bool>,
    flip_v: Option<bool>,
    brightness: Option<i32>,
    contrast: Option<f32>,
    hue_rotate: Option<i32>,
    blur: Option<f32>,
    sharpen: Option<f32>,
    grayscale: Option<bool>,
    invert: Option<bool>,
    padding: Option<u32>,
    border_radius: Option<u32>,
    bg_hex: Option<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct ProcessImageResp {
    ok: bool,
    path: String,
    width: u32,
    height: u32,
    size_bytes: u64,
    error: String,
}

fn compute_sha256_bytes(bytes: &[u8]) -> String {
    let mut hasher = Sha256::new();
    hasher.update(bytes);
    let digest = hasher.finalize();
    let mut hex = String::with_capacity(64);
    for b in digest {
        use std::fmt::Write as _;
        let _ = write!(&mut hex, "{b:02x}");
    }
    hex
}

fn compute_sha256_file(path: &Path) -> Result<String, String> {
    let mut file = File::open(path).map_err(|e| e.to_string())?;
    let mut hasher = Sha256::new();
    let mut buf = [0u8; 64 * 1024];
    loop {
        let n = file.read(&mut buf).map_err(|e| e.to_string())?;
        if n == 0 {
            break;
        }
        hasher.update(&buf[..n]);
    }
    let digest = hasher.finalize();
    let mut hex = String::with_capacity(64);
    for b in digest {
        use std::fmt::Write as _;
        let _ = write!(&mut hex, "{b:02x}");
    }
    Ok(hex)
}

fn extract_palette(img: &DynamicImage, max_colors: usize) -> Vec<String> {
    let thumb = img.resize(64, 64, FilterType::Triangle).to_rgba8();
    let mut buckets: HashMap<(u8, u8, u8), usize> = HashMap::new();
    for px in thumb.pixels() {
        if px[3] < 96 {
            continue;
        }
        // Quantize to 24-step RGB buckets for fast, deterministic palette extraction.
        let r = (px[0] / 24).saturating_mul(24);
        let g = (px[1] / 24).saturating_mul(24);
        let b = (px[2] / 24).saturating_mul(24);
        *buckets.entry((r, g, b)).or_insert(0) += 1;
    }
    let mut entries: Vec<((u8, u8, u8), usize)> = buckets.into_iter().collect();
    entries.sort_by(|a, b| b.1.cmp(&a.1));
    entries
        .into_iter()
        .take(max_colors)
        .map(|((r, g, b), _)| format!("#{r:02x}{g:02x}{b:02x}"))
        .collect()
}

fn default_app_data_dir() -> PathBuf {
    #[cfg(target_os = "macos")]
    {
        if let Ok(home) = std::env::var("HOME") {
            return PathBuf::from(home).join("Library/Application Support/Curio");
        }
    }
    #[cfg(target_os = "windows")]
    {
        if let Ok(appdata) = std::env::var("APPDATA") {
            return PathBuf::from(appdata).join("Curio");
        }
    }
    if let Ok(xdg) = std::env::var("XDG_DATA_HOME") {
        return PathBuf::from(xdg).join("curio");
    }
    if let Ok(home) = std::env::var("HOME") {
        return PathBuf::from(home).join(".local/share/curio");
    }
    PathBuf::from(".").join(".curio")
}

fn copy_dir_all(src: &Path, dst: &Path) -> Result<u64, String> {
    fs::create_dir_all(dst).map_err(|e| e.to_string())?;
    let mut count = 0u64;
    for entry in fs::read_dir(src).map_err(|e| e.to_string())? {
        let entry = entry.map_err(|e| e.to_string())?;
        let ty = entry.file_type().map_err(|e| e.to_string())?;
        let target = dst.join(entry.file_name());
        if ty.is_dir() {
            count += copy_dir_all(&entry.path(), &target)?;
        } else {
            fs::copy(entry.path(), &target).map_err(|e| e.to_string())?;
            count += 1;
        }
    }
    Ok(count)
}

fn parse_hex_rgba(hex: &str) -> Option<[u8; 4]> {
    let s = hex.trim().trim_start_matches('#');
    if s.eq_ignore_ascii_case("transparent") || s.is_empty() {
        return Some([0, 0, 0, 0]);
    }
    if !s.is_ascii() {
        return None;
    }
    if s.len() == 6 {
        let r = u8::from_str_radix(&s[0..2], 16).ok()?;
        let g = u8::from_str_radix(&s[2..4], 16).ok()?;
        let b = u8::from_str_radix(&s[4..6], 16).ok()?;
        return Some([r, g, b, 255]);
    }
    if s.len() == 8 {
        let r = u8::from_str_radix(&s[0..2], 16).ok()?;
        let g = u8::from_str_radix(&s[2..4], 16).ok()?;
        let b = u8::from_str_radix(&s[4..6], 16).ok()?;
        let a = u8::from_str_radix(&s[6..8], 16).ok()?;
        return Some([r, g, b, a]);
    }
    None
}

fn apply_frame_and_radius(img: DynamicImage, padding: u32, radius: u32, bg_hex: Option<&str>) -> DynamicImage {
    let mut src = img.to_rgba8();
    let (sw, sh) = src.dimensions();
    let r = radius.min(sw / 2).min(sh / 2) as f32;

    if r > 0.5 {
        let rw = sw as f32;
        let rh = sh as f32;
        for y in 0..sh {
            let fy = y as f32 + 0.5;
            let dy = if fy < r {
                r - fy
            } else if fy > rh - r {
                fy - (rh - r)
            } else {
                0.0
            };
            if dy <= 0.0 {
                continue;
            }
            for x in 0..sw {
                let fx = x as f32 + 0.5;
                let dx = if fx < r {
                    r - fx
                } else if fx > rw - r {
                    fx - (rw - r)
                } else {
                    0.0
                };
                if dx <= 0.0 {
                    continue;
                }
                let dist = (dx * dx + dy * dy).sqrt();
                if dist > r + 0.5 {
                    src.get_pixel_mut(x, y)[3] = 0;
                } else if dist > r - 0.5 {
                    let cov = (r + 0.5 - dist).clamp(0.0, 1.0);
                    let px = src.get_pixel_mut(x, y);
                    px[3] = ((px[3] as f32) * cov).round() as u8;
                }
            }
        }
    }

    let pad = padding.min(400);
    let bg = bg_hex.and_then(parse_hex_rgba).unwrap_or([0, 0, 0, 0]);
    if pad == 0 && bg[3] == 0 {
        return DynamicImage::ImageRgba8(src);
    }

    let nw = sw + pad * 2;
    let nh = sh + pad * 2;
    let mut canvas = image::RgbaImage::from_pixel(nw, nh, image::Rgba(bg));
    for y in 0..sh {
        for x in 0..sw {
            let fg = src.get_pixel(x, y).0;
            let fa = fg[3] as f32 / 255.0;
            if fa <= 0.0 {
                continue;
            }
            let dst = canvas.get_pixel_mut(x + pad, y + pad);
            if fa >= 0.999 || dst[3] == 0 {
                *dst = image::Rgba(fg);
            } else {
                let ba = dst[3] as f32 / 255.0;
                let out_a = fa + ba * (1.0 - fa);
                if out_a > 0.0 {
                    for c in 0..3 {
                        let v = (fg[c] as f32 * fa + dst[c] as f32 * ba * (1.0 - fa)) / out_a;
                        dst[c] = v.round().clamp(0.0, 255.0) as u8;
                    }
                    dst[3] = (out_a * 255.0).round().clamp(0.0, 255.0) as u8;
                }
            }
        }
    }
    DynamicImage::ImageRgba8(canvas)
}

fn write_jpeg_thumb(img: &DynamicImage, dst: &Path, max_dim: u32, quality: u8) -> Result<DynamicImage, String> {
    if let Some(parent) = dst.parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    let cap = max_dim.clamp(64, 2048);
    let (w, h) = img.dimensions();
    let resized = if w > cap || h > cap {
        img.resize(cap, cap, FilterType::Triangle)
    } else {
        img.clone()
    };
    let mut out = File::create(dst).map_err(|e| e.to_string())?;
    let mut enc = image::codecs::jpeg::JpegEncoder::new_with_quality(&mut out, quality.clamp(40, 95));
    enc.encode_image(&resized.to_rgb8()).map_err(|e| e.to_string())?;
    Ok(resized)
}

fn write_dual_thumbs_from_img(
    img: &DynamicImage,
    lg_path: &str,
    sm_path: &str,
    lg_dim: u32,
    sm_dim: u32,
) -> (String, String) {
    let mut out_lg = String::new();
    let mut out_sm = String::new();
    let mut intermediate: Option<DynamicImage> = None;

    if !lg_path.is_empty() && lg_dim > 0 {
        if let Ok(resized_lg) = write_jpeg_thumb(img, Path::new(lg_path), lg_dim, 80) {
            out_lg = lg_path.to_owned();
            intermediate = Some(resized_lg);
        }
    }
    if !sm_path.is_empty() && sm_dim > 0 {
        let src_for_sm = intermediate.as_ref().unwrap_or(img);
        if write_jpeg_thumb(src_for_sm, Path::new(sm_path), sm_dim, 78).is_ok() {
            out_sm = sm_path.to_owned();
        }
    }
    (out_lg, out_sm)
}

fn save_dynamic_image(img: &DynamicImage, dst: &Path, format_hint: Option<&str>, quality: u8) -> Result<(), String> {
    if let Some(parent) = dst.parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    let ext = format_hint
        .map(|s| s.to_ascii_lowercase())
        .or_else(|| dst.extension().map(|e| e.to_string_lossy().to_ascii_lowercase()))
        .unwrap_or_else(|| "png".to_owned());

    match ext.as_str() {
        "jpg" | "jpeg" => {
            let mut out = File::create(dst).map_err(|e| e.to_string())?;
            let q = quality.clamp(10, 100);
            let mut enc = image::codecs::jpeg::JpegEncoder::new_with_quality(&mut out, q);
            enc.encode_image(&img.to_rgb8()).map_err(|e| e.to_string())
        }
        "webp" => img.save_with_format(dst, ImageFormat::WebP).map_err(|e| e.to_string()),
        "gif" => img.save_with_format(dst, ImageFormat::Gif).map_err(|e| e.to_string()),
        "tiff" | "tif" => img.save_with_format(dst, ImageFormat::Tiff).map_err(|e| e.to_string()),
        "bmp" => img.save_with_format(dst, ImageFormat::Bmp).map_err(|e| e.to_string()),
        _ => img.save_with_format(dst, ImageFormat::Png).map_err(|e| e.to_string()),
    }
}

/// Native helpers exposed to TSX.
#[module]
pub struct CurioNative;

#[module]
impl CurioNative {
    /// Returns the OS-standard Curio library root directory.
    pub fn app_data_dir() -> String {
        default_app_data_dir().to_string_lossy().into_owned()
    }

    /// Returns the user's home directory, or empty string if unavailable.
    pub fn home_dir() -> String {
        std::env::var("HOME")
            .or_else(|_| std::env::var("USERPROFILE"))
            .unwrap_or_default()
    }

    /// Computes SHA-256 hex digest of a file on disk.
    pub fn hash_file(path: String) -> String {
        compute_sha256_file(Path::new(&path)).unwrap_or_default()
    }

    /// Atomic UTF-8 write via temp file + rename (supports files larger than NSH's 8 MiB fs limit).
    pub fn write_file_atomic(path: String, content: String) -> bool {
        let p = Path::new(&path);
        if let Some(parent) = p.parent() {
            if fs::create_dir_all(parent).is_err() {
                return false;
            }
        }
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_nanos())
            .unwrap_or(0);
        let tmp = p.with_extension(format!("tmp.{nanos}"));
        let ok = File::create(&tmp)
            .and_then(|mut f| {
                f.write_all(content.as_bytes())?;
                f.sync_all()
            })
            .and_then(|_| fs::rename(&tmp, p))
            .is_ok();
        if !ok {
            let _ = fs::remove_file(&tmp);
        }
        if ok && p.file_name().and_then(|n| n.to_str()) == Some("library.json") {
            let sig = fs::metadata(p)
                .ok()
                .and_then(|m| Some((m.modified().ok()?, m.len())));
            if let Ok(mut guard) = LAST_LOCAL_LIB_SIG.get_or_init(|| Mutex::new(None)).lock() {
                *guard = sig;
            }
            bump_library_version();
        }
        ok
    }

    /// Reads a UTF-8 file of any size (returns empty string if missing or unreadable).
    pub fn read_file_text(path: String) -> String {
        fs::read_to_string(path).unwrap_or_default()
    }

    /// Copies a binary file creating destination parent directories if needed.
    pub fn copy_file(src: String, dst: String) -> bool {
        let d = Path::new(&dst);
        if let Some(parent) = d.parent() {
            if fs::create_dir_all(parent).is_err() {
                return false;
            }
        }
        fs::copy(src, d).is_ok()
    }

    /// Recursively copies a directory and returns the number of files copied (or 0 on failure).
    pub fn copy_dir(src: String, dst: String) -> u64 {
        copy_dir_all(Path::new(&src), Path::new(&dst)).unwrap_or(0)
    }

    /// Decodes a `data:*;base64,...` URI and writes it to `dst`, returning JSON metadata.
    pub fn write_data_uri(data_uri: String, dst: String) -> String {
        let Some((_meta, b64)) = data_uri.split_once(",") else {
            return String::new();
        };
        let Ok(bytes) = base64::engine::general_purpose::STANDARD.decode(b64.trim()) else {
            return String::new();
        };
        let p = Path::new(&dst);
        if let Some(parent) = p.parent() {
            let _ = fs::create_dir_all(parent);
        }
        if fs::write(p, &bytes).is_err() {
            return String::new();
        }
        let sha256 = compute_sha256_bytes(&bytes);
        serde_json::json!({
            "path": dst,
            "sizeBytes": bytes.len(),
            "sha256": sha256,
        })
        .to_string()
    }

    /// Extracts image dimensions, dominant hex palette, SHA-256 and byte size as JSON.
    pub fn analyze_image(path: String) -> String {
        Self::analyze_image_with_thumb(path, String::new(), 0)
    }

    /// Single-pass image analysis + compact JPEG thumbnail generation (avoids decoding full-res images twice).
    pub fn analyze_image_with_thumb(path: String, thumb_path: String, max_dim: u32) -> String {
        Self::analyze_image_dual_thumb(path, thumb_path, String::new(), max_dim, 0)
    }

    /// Single-pass image analysis + dual-tier (`480px` + `240px`) JPEG thumbnail generation.
    pub fn analyze_image_dual_thumb(
        path: String,
        lg_path: String,
        sm_path: String,
        lg_dim: u32,
        sm_dim: u32,
    ) -> String {
        let p = Path::new(&path);
        let size_bytes = fs::metadata(p).map(|m| m.len()).unwrap_or(0);
        let sha256 = compute_sha256_file(p).unwrap_or_default();
        let mut generated_lg = String::new();
        let mut generated_sm = String::new();
        let (width, height, palette) = ImageReader::open(p)
            .ok()
            .and_then(|r| r.with_guessed_format().ok())
            .and_then(|r| r.decode().ok())
            .map(|img| {
                let (w, h) = img.dimensions();
                let (lg, sm) = write_dual_thumbs_from_img(&img, &lg_path, &sm_path, lg_dim, sm_dim);
                generated_lg = lg;
                generated_sm = sm;
                (w, h, extract_palette(&img, 6))
            })
            .unwrap_or((0, 0, Vec::new()));

        release_memory_pressure_macos();

        serde_json::to_string(&ImageMeta {
            width,
            height,
            palette,
            sha256,
            size_bytes,
            thumb_path: generated_lg,
            thumb_small_path: generated_sm,
        })
        .unwrap_or_default()
    }

    /// Generates a compact JPEG thumbnail (`max_dim` max side, quality 80) for an image file.
    pub fn ensure_thumbnail(src_path: String, dst_path: String, max_dim: u32) -> bool {
        if src_path.is_empty() || dst_path.is_empty() {
            return false;
        }
        let Ok(img) = ImageReader::open(&src_path)
            .and_then(|r| r.with_guessed_format())
            .map_err(|_| ())
            .and_then(|r| r.decode().map_err(|_| ()))
        else {
            return false;
        };
        write_jpeg_thumb(&img, Path::new(&dst_path), max_dim.max(64), 80).is_ok()
    }

    /// Ensures dual-tier thumbnails (`lg_path` + `sm_path`). If `lg_path` already exists on disk and only
    /// `sm_path` is missing, resizes directly from `lg_path` without re-decoding the full-resolution source.
    pub fn ensure_dual_thumbnails(
        src_path: String,
        lg_path: String,
        sm_path: String,
        lg_dim: u32,
        sm_dim: u32,
    ) -> String {
        let lg_exists = !lg_path.is_empty() && Path::new(&lg_path).exists();
        let sm_exists = !sm_path.is_empty() && Path::new(&sm_path).exists();
        if lg_exists && (sm_path.is_empty() || sm_exists) {
            return serde_json::json!({
                "thumbPath": lg_path,
                "thumbSmallPath": if sm_exists { sm_path } else { String::new() },
            })
            .to_string();
        }
        // Fast path: lg thumbnail already exists, only need 240px sm tier.
        if lg_exists && !sm_path.is_empty() && !sm_exists {
            if let Ok(lg_img) = ImageReader::open(&lg_path)
                .and_then(|r| r.with_guessed_format())
                .map_err(|_| ())
                .and_then(|r| r.decode().map_err(|_| ()))
            {
                let sm_ok = write_jpeg_thumb(&lg_img, Path::new(&sm_path), sm_dim.max(64), 78).is_ok();
                return serde_json::json!({
                    "thumbPath": lg_path,
                    "thumbSmallPath": if sm_ok { sm_path } else { String::new() },
                })
                .to_string();
            }
        }
        if src_path.is_empty() {
            return r#"{"thumbPath":"","thumbSmallPath":""}"#.to_owned();
        }
        let Ok(img) = ImageReader::open(&src_path)
            .and_then(|r| r.with_guessed_format())
            .map_err(|_| ())
            .and_then(|r| r.decode().map_err(|_| ()))
        else {
            return r#"{"thumbPath":"","thumbSmallPath":""}"#.to_owned();
        };
        let (out_lg, out_sm) = write_dual_thumbs_from_img(&img, &lg_path, &sm_path, lg_dim, sm_dim);
        serde_json::json!({
            "thumbPath": out_lg,
            "thumbSmallPath": out_sm,
        })
        .to_string()
    }

    /// Reclaims orphaned thumbnails in `<thumbs_dir>` (and `<thumbs_dir>/sm`) whose file stem is not in
    /// `valid_ids_json`, then enforces a disk LRU byte budget (`max_bytes`) by evicting oldest-accessed files.
    pub fn gc_thumbnails(thumbs_dir: String, valid_ids_json: String, max_bytes: u64) -> String {
        let valid_ids: HashSet<String> = serde_json::from_str::<Vec<String>>(&valid_ids_json)
            .unwrap_or_default()
            .into_iter()
            .collect();
        let root = Path::new(&thumbs_dir);
        let mut removed_orphans = 0u64;
        let mut evicted_lru = 0u64;
        let mut kept: Vec<(PathBuf, u64, SystemTime)> = Vec::new();
        let mut total_bytes = 0u64;

        for dir in [root.to_path_buf(), root.join("sm")] {
            let Ok(entries) = fs::read_dir(&dir) else {
                continue;
            };
            for entry in entries.flatten() {
                let p = entry.path();
                if p.is_dir() {
                    // Reclaim legacy Go-era cache subdirectories (e.g. pdf-pages/, model-frames/) inside thumbs/.
                    if dir == root && p.file_name().and_then(|s| s.to_str()) != Some("sm") {
                        fn count_files(d: &Path) -> u64 {
                            let mut n = 0u64;
                            if let Ok(rd) = fs::read_dir(d) {
                                for e in rd.flatten() {
                                    let ep = e.path();
                                    if ep.is_dir() {
                                        n += count_files(&ep);
                                    } else if ep.is_file() {
                                        n += 1;
                                    }
                                }
                            }
                            n
                        }
                        let sub_files = count_files(&p);
                        if fs::remove_dir_all(&p).is_ok() {
                            removed_orphans += sub_files;
                        }
                    }
                    continue;
                }
                if !p.is_file() {
                    continue;
                }
                let stem = p
                    .file_stem()
                    .and_then(|s| s.to_str())
                    .unwrap_or_default();
                let is_orphan = !valid_ids.is_empty() && !valid_ids.contains(stem);
                if is_orphan {
                    if fs::remove_file(&p).is_ok() {
                        removed_orphans += 1;
                    }
                    continue;
                }
                if let Ok(meta) = entry.metadata() {
                    let len = meta.len();
                    let ts = meta
                        .accessed()
                        .or_else(|_| meta.modified())
                        .unwrap_or(UNIX_EPOCH);
                    total_bytes = total_bytes.saturating_add(len);
                    kept.push((p, len, ts));
                }
            }
        }

        if max_bytes > 0 && total_bytes > max_bytes {
            let target_bytes = (max_bytes as f64 * 0.85) as u64;
            kept.sort_by_key(|(_, _, ts)| *ts);
            let mut remaining = kept.len() as u64;
            for (p, len, _) in kept {
                if total_bytes <= target_bytes {
                    break;
                }
                if fs::remove_file(&p).is_ok() {
                    total_bytes = total_bytes.saturating_sub(len);
                    evicted_lru += 1;
                    remaining = remaining.saturating_sub(1);
                }
            }
            return serde_json::to_string(&ThumbGcReport {
                removed_orphans,
                evicted_lru,
                total_bytes,
                remaining_files: remaining,
            })
            .unwrap_or_default();
        }

        serde_json::to_string(&ThumbGcReport {
            removed_orphans,
            evicted_lru,
            total_bytes,
            remaining_files: kept.len() as u64,
        })
        .unwrap_or_default()
    }

    /// Returns disk usage & file counts for both 480px (`thumbs/`) and 240px (`thumbs/sm/`) cache tiers.
    pub fn get_thumbnail_cache_stats(thumbs_dir: String) -> String {
        let root = Path::new(&thumbs_dir);
        let mut lg_bytes = 0u64;
        let mut sm_bytes = 0u64;
        let mut lg_files = 0u64;
        let mut sm_files = 0u64;
        let mut oversized_lg_files = 0u64;

        if let Ok(entries) = fs::read_dir(root) {
            for entry in entries.flatten() {
                let p = entry.path();
                if !p.is_file() {
                    continue;
                }
                if let Ok(meta) = entry.metadata() {
                    lg_bytes = lg_bytes.saturating_add(meta.len());
                    lg_files += 1;
                }
                if let Ok((w, h)) = ImageReader::open(&p)
                    .and_then(|r| r.with_guessed_format())
                    .map_err(|_| ())
                    .and_then(|r| r.into_dimensions().map_err(|_| ()))
                {
                    if w > 480 || h > 480 {
                        oversized_lg_files += 1;
                    }
                }
            }
        }
        if let Ok(entries) = fs::read_dir(root.join("sm")) {
            for entry in entries.flatten() {
                let p = entry.path();
                if !p.is_file() {
                    continue;
                }
                if let Ok(meta) = entry.metadata() {
                    sm_bytes = sm_bytes.saturating_add(meta.len());
                    sm_files += 1;
                }
            }
        }

        serde_json::to_string(&ThumbCacheStats {
            total_bytes: lg_bytes.saturating_add(sm_bytes),
            lg_bytes,
            sm_bytes,
            lg_files,
            sm_files,
            oversized_lg_files,
        })
        .unwrap_or_default()
    }

    /// Recompresses oversized thumbnails in `<thumbs_dir>` (e.g. legacy 640px thumbs) down to `max_dim` (default 480px).
    pub fn recompress_oversized_thumbnails(thumbs_dir: String, max_dim: u32) -> String {
        let cap = max_dim.clamp(128, 1024);
        let root = Path::new(&thumbs_dir);
        let mut checked = 0u64;
        let mut recompressed = 0u64;
        let mut before_bytes = 0u64;
        let mut after_bytes = 0u64;

        if let Ok(entries) = fs::read_dir(root) {
            for entry in entries.flatten() {
                let p = entry.path();
                if !p.is_file() {
                    continue;
                }
                let ext = p
                    .extension()
                    .and_then(|e| e.to_str())
                    .map(|s| s.to_ascii_lowercase())
                    .unwrap_or_default();
                if ext != "jpg" && ext != "jpeg" && ext != "png" && ext != "webp" {
                    continue;
                }
                checked += 1;
                let orig_len = entry.metadata().map(|m| m.len()).unwrap_or(0);
                let Ok((w, h)) = ImageReader::open(&p)
                    .and_then(|r| r.with_guessed_format())
                    .map_err(|_| ())
                    .and_then(|r| r.into_dimensions().map_err(|_| ()))
                else {
                    continue;
                };
                if w <= cap && h <= cap {
                    continue;
                }
                let Ok(img) = ImageReader::open(&p)
                    .and_then(|r| r.with_guessed_format())
                    .map_err(|_| ())
                    .and_then(|r| r.decode().map_err(|_| ()))
                else {
                    continue;
                };
                let tmp = p.with_extension("recomp.tmp");
                if write_jpeg_thumb(&img, &tmp, cap, 80).is_ok() {
                    let new_len = fs::metadata(&tmp).map(|m| m.len()).unwrap_or(orig_len);
                    if fs::rename(&tmp, &p).is_ok() {
                        recompressed += 1;
                        before_bytes = before_bytes.saturating_add(orig_len);
                        after_bytes = after_bytes.saturating_add(new_len);
                    } else {
                        let _ = fs::remove_file(&tmp);
                    }
                } else {
                    let _ = fs::remove_file(&tmp);
                }
            }
        }

        serde_json::to_string(&ThumbRecompressReport {
            checked,
            recompressed,
            before_bytes,
            after_bytes,
            saved_bytes: before_bytes.saturating_sub(after_bytes),
        })
        .unwrap_or_default()
    }

    /// Removes all cached thumbnail files inside `<thumbs_dir>` (including `sm/` and legacy subdirs; `media/` untouched).
    pub fn clear_thumbnail_cache(thumbs_dir: String) -> String {
        let root = Path::new(&thumbs_dir);
        let mut removed_files = 0u64;
        let mut freed_bytes = 0u64;
        fn clear_dir_recursive(dir: &Path, is_root: bool, removed: &mut u64, freed: &mut u64) {
            let Ok(entries) = fs::read_dir(dir) else {
                return;
            };
            for entry in entries.flatten() {
                let p = entry.path();
                if p.is_dir() {
                    clear_dir_recursive(&p, false, removed, freed);
                    if !is_root && p.file_name().and_then(|s| s.to_str()) != Some("sm") {
                        let _ = fs::remove_dir(&p);
                    }
                } else if p.is_file() {
                    let len = entry.metadata().map(|m| m.len()).unwrap_or(0);
                    if fs::remove_file(&p).is_ok() {
                        *removed += 1;
                        *freed = freed.saturating_add(len);
                    }
                }
            }
        }
        clear_dir_recursive(root, true, &mut removed_files, &mut freed_bytes);
        serde_json::json!({
            "removedFiles": removed_files,
            "freedBytes": freed_bytes,
        })
        .to_string()
    }

    // -----------------------------------------------------------------------
    // SQLite + FTS5 storage engine bindings (C2)
    // -----------------------------------------------------------------------

    /// Loads the full library state from SQLite (auto-migrating legacy `library.json` on first open).
    pub fn db_load_state(root_dir: String) -> String {
        let p = Path::new(&root_dir);
        let out = db::load_full_state(p)
            .map(|v| v.to_string())
            .unwrap_or_else(|_| r#"{"exists":false,"state":null}"#.to_owned());
        LAST_LOCAL_DB_VER.store(db::read_data_version(p), Ordering::SeqCst);
        out
    }

    /// Loads only metadata, folders, and O(1) SQL aggregate nav stats (zero item row decoding).
    pub fn db_load_meta(root_dir: String) -> String {
        let p = Path::new(&root_dir);
        let out = db::load_bootstrap_meta(p)
            .map(|v| v.to_string())
            .unwrap_or_else(|_| r#"{"exists":false,"meta":null,"stats":{"total":0}}"#.to_owned());
        LAST_LOCAL_DB_VER.store(db::read_data_version(p), Ordering::SeqCst);
        out
    }

    /// Atomically replaces the entire SQLite library state (used for initial seed or backup restore).
    pub fn db_replace_state(root_dir: String, state_json: String) -> u64 {
        match db::replace_full_state(Path::new(&root_dir), &state_json) {
            Ok(ver) => {
                LAST_LOCAL_DB_VER.store(ver, Ordering::SeqCst);
                bump_library_version();
                ver
            }
            Err(_) => 0,
        }
    }

    /// Incrementally persists metadata and folders in O(1) without touching item rows.
    pub fn db_save_meta(root_dir: String, meta_json: String) -> u64 {
        match db::save_meta(Path::new(&root_dir), &meta_json) {
            Ok(ver) => {
                LAST_LOCAL_DB_VER.store(ver, Ordering::SeqCst);
                bump_library_version();
                ver
            }
            Err(_) => 0,
        }
    }

    /// Incrementally upserts modified/new items + updates relational folder/tag & FTS5 trigram indexes.
    pub fn db_upsert_items(root_dir: String, items_json: String) -> u64 {
        match db::upsert_items(Path::new(&root_dir), &items_json) {
            Ok(ver) => {
                LAST_LOCAL_DB_VER.store(ver, Ordering::SeqCst);
                bump_library_version();
                ver
            }
            Err(_) => 0,
        }
    }

    /// Incrementally deletes items by ID from SQLite + FTS5 indexes.
    pub fn db_delete_items(root_dir: String, ids_json: String) -> u64 {
        match db::delete_items(Path::new(&root_dir), &ids_json) {
            Ok(ver) => {
                LAST_LOCAL_DB_VER.store(ver, Ordering::SeqCst);
                bump_library_version();
                ver
            }
            Err(_) => 0,
        }
    }

    /// Executes FTS5 trigram + short-term search and returns matching item IDs as JSON array.
    pub fn db_search_ids(root_dir: String, query: String) -> String {
        db::search_ids(Path::new(&root_dir), &query)
            .and_then(|ids| serde_json::to_string(&ids).map_err(|e| e.to_string()))
            .unwrap_or_else(|_| "[]".to_owned())
    }

    /// Executes SQL-filtered, sorted, paginated query (for O(visible window) large libraries).
    pub fn db_query_items(root_dir: String, query_json: String) -> String {
        let req: db::QueryRequest = serde_json::from_str(&query_json).unwrap_or_default();
        db::query_items(Path::new(&root_dir), &req)
            .map(|v| v.to_string())
            .unwrap_or_else(|_| r#"{"total":0,"items":[]}"#.to_owned())
    }

    /// Checkpoints SQLite WAL and exports a compatible `library.json` snapshot for cloud backups.
    pub fn db_checkpoint_export(root_dir: String, dst_json: String) -> u64 {
        db::checkpoint_and_export_json(Path::new(&root_dir), Path::new(&dst_json))
            .map(|n| n as u64)
            .unwrap_or(0)
    }

    /// Prepares a compact `data:image/jpeg;base64,...` payload in-memory for VLM calls (zero temp files, zero JS byte loops).
    pub fn prepare_vlm_image_data_uri(src_path: String, max_dim: u32, quality: u32) -> String {
        let p = Path::new(&src_path);
        let Ok(img) = ImageReader::open(p)
            .and_then(|r| r.with_guessed_format())
            .map_err(|_| ())
            .and_then(|r| r.decode().map_err(|_| ()))
        else {
            // Fall back to raw file bytes if image crate cannot decode (e.g. HEIC/AVIF).
            let Ok(raw) = fs::read(p) else {
                return String::new();
            };
            if raw.is_empty() {
                return String::new();
            }
            let ext = p
                .extension()
                .and_then(|e| e.to_str())
                .map(|s| s.to_ascii_lowercase())
                .unwrap_or_default();
            let mime = match ext.as_str() {
                "png" => "image/png",
                "webp" => "image/webp",
                "gif" => "image/gif",
                _ => "image/jpeg",
            };
            let b64 = base64::engine::general_purpose::STANDARD.encode(&raw);
            return format!("data:{mime};base64,{b64}");
        };
        let cap = max_dim.clamp(256, 2048);
        let (w, h) = img.dimensions();
        let resized = if w > cap || h > cap {
            img.resize(cap, cap, FilterType::Triangle)
        } else {
            img
        };
        let mut buf = Cursor::new(Vec::<u8>::with_capacity(96 * 1024));
        let mut enc = image::codecs::jpeg::JpegEncoder::new_with_quality(&mut buf, quality.clamp(50, 95) as u8);
        if enc.encode_image(&resized.to_rgb8()).is_err() {
            return String::new();
        }
        let b64 = base64::engine::general_purpose::STANDARD.encode(buf.get_ref());
        format!("data:image/jpeg;base64,{b64}")
    }

    /// Runs built-in image tools (compress, convert, resize, transform/crop, stripExif).
    pub fn process_image(req_json: String) -> String {
        let resp = (|| -> Result<ProcessImageResp, String> {
            let req: ProcessImageReq = serde_json::from_str(&req_json).map_err(|e| e.to_string())?;
            let img = ImageReader::open(&req.src_path)
                .map_err(|e| e.to_string())?
                .with_guessed_format()
                .map_err(|e| e.to_string())?
                .decode()
                .map_err(|e| e.to_string())?;

            let mut out = img;
            match req.op.as_str() {
                "resize" => {
                    let (ow, oh) = out.dimensions();
                    let (w, h) = match (req.width, req.height) {
                        (Some(w), Some(h)) if w > 0 && h > 0 => (w, h),
                        (Some(w), _) if w > 0 => (w, ((oh as f64) * (w as f64) / (ow.max(1) as f64)).round().max(1.0) as u32),
                        (_, Some(h)) if h > 0 => (((ow as f64) * (h as f64) / (oh.max(1) as f64)).round().max(1.0) as u32, h),
                        _ => (ow.max(1), oh.max(1)),
                    };
                    out = out.resize_exact(w.clamp(1, 16384), h.clamp(1, 16384), FilterType::Lanczos3);
                }
                "crop" | "transform" | "rotate" | "flip" => {
                    if let (Some(x), Some(y), Some(w), Some(h)) = (req.crop_x, req.crop_y, req.crop_w, req.crop_h) {
                        let (ow, oh) = out.dimensions();
                        if w > 0 && h > 0 && ow > 0 && oh > 0 {
                            let cx = x.min(ow.saturating_sub(1));
                            let cy = y.min(oh.saturating_sub(1));
                            let cw = w.min(ow - cx).max(1);
                            let ch = h.min(oh - cy).max(1);
                            out = out.crop_imm(cx, cy, cw, ch);
                        }
                    }
                    match req.rotate_deg.unwrap_or(0).rem_euclid(360) {
                        90 => out = out.rotate90(),
                        180 => out = out.rotate180(),
                        270 => out = out.rotate270(),
                        _ => {}
                    }
                    if req.flip_h.unwrap_or(false) {
                        out = out.fliph();
                    }
                    if req.flip_v.unwrap_or(false) {
                        out = out.flipv();
                    }
                }
                "adjust" => {
                    if let Some(b) = req.brightness {
                        if b != 0 {
                            out = out.brighten(b.clamp(-100, 100));
                        }
                    }
                    if let Some(c) = req.contrast {
                        if c.abs() > 0.1 {
                            out = out.adjust_contrast(c.clamp(-100.0, 100.0));
                        }
                    }
                    if let Some(h) = req.hue_rotate {
                        if h != 0 {
                            out = out.huerotate(h);
                        }
                    }
                    if let Some(sigma) = req.blur {
                        if sigma > 0.05 {
                            out = out.blur(sigma.clamp(0.1, 12.0));
                        }
                    }
                    if let Some(sigma) = req.sharpen {
                        if sigma > 0.05 {
                            out = out.unsharpen(sigma.clamp(0.1, 6.0), 2);
                        }
                    }
                    if req.grayscale.unwrap_or(false) {
                        out = out.grayscale();
                    }
                    if req.invert.unwrap_or(false) {
                        out.invert();
                    }
                }
                "frame" => {
                    let pad = req.padding.unwrap_or(0);
                    let radius = req.border_radius.unwrap_or(0);
                    out = apply_frame_and_radius(out, pad, radius, req.bg_hex.as_deref());
                }
                _ => {
                    // compress / convert / strip_exif: re-encoding strips metadata automatically.
                }
            }

            let dst = Path::new(&req.dst_path);
            let quality = req.quality.unwrap_or(82);
            save_dynamic_image(&out, dst, req.format.as_deref(), quality)?;
            let size_bytes = fs::metadata(dst).map(|m| m.len()).unwrap_or(0);
            let (w, h) = out.dimensions();
            Ok(ProcessImageResp {
                ok: true,
                path: req.dst_path,
                width: w,
                height: h,
                size_bytes,
                error: String::new(),
            })
        })();

        match resp {
            Ok(r) => serde_json::to_string(&r).unwrap_or_default(),
            Err(err) => serde_json::to_string(&ProcessImageResp {
                ok: false,
                path: String::new(),
                width: 0,
                height: 0,
                size_bytes: 0,
                error: err,
            })
            .unwrap_or_default(),
        }
    }

    /// Captures an interactive screen region on macOS (`screencapture -i`).
    pub fn capture_region(dst_path: String) -> bool {
        #[cfg(target_os = "macos")]
        {
            if let Some(parent) = Path::new(&dst_path).parent() {
                let _ = fs::create_dir_all(parent);
            }
            let status = Command::new("/usr/sbin/screencapture")
                .args(["-i", "-x", &dst_path])
                .status();
            return status.map(|s| s.success()).unwrap_or(false)
                && Path::new(&dst_path).exists();
        }
        #[cfg(not(target_os = "macos"))]
        {
            let _ = dst_path;
            false
        }
    }

    /// Copies a local image file to the system clipboard on macOS (converting non-PNG images to PNG first).
    pub fn copy_image_to_clipboard(path: String) -> bool {
        #[cfg(target_os = "macos")]
        {
            let src = Path::new(&path);
            if !src.exists() {
                return false;
            }
            let is_png = src
                .extension()
                .and_then(|e| e.to_str())
                .is_some_and(|e| e.eq_ignore_ascii_case("png"));
            let mut temp_png: Option<PathBuf> = None;
            let effective_path = if is_png {
                path.clone()
            } else {
                let Ok(img) = ImageReader::open(src)
                    .and_then(|r| r.with_guessed_format())
                    .map_err(|_| ())
                    .and_then(|r| r.decode().map_err(|_| ()))
                else {
                    return false;
                };
                let nanos = SystemTime::now()
                    .duration_since(UNIX_EPOCH)
                    .map(|d| d.as_nanos())
                    .unwrap_or(0);
                let tmp = std::env::temp_dir().join(format!("curio_clip_{nanos}.png"));
                if img.save_with_format(&tmp, ImageFormat::Png).is_err() {
                    return false;
                }
                let s = tmp.to_string_lossy().into_owned();
                temp_png = Some(tmp);
                s
            };
            let escaped = effective_path.replace('\\', "\\\\").replace('"', "\\\"");
            let script = format!(
                "set the clipboard to (read (POSIX file \"{escaped}\") as «class PNGf»)"
            );
            let ok = Command::new("/usr/bin/osascript")
                .args(["-e", &script])
                .status()
                .map(|s| s.success())
                .unwrap_or(false);
            if let Some(tmp) = temp_png {
                let _ = fs::remove_file(tmp);
            }
            return ok;
        }
        #[cfg(not(target_os = "macos"))]
        {
            let _ = path;
            false
        }
    }

    /// Extracts embedded `thumbnail.png` from a `.fig` archive.
    pub fn extract_fig_thumbnail(src_path: String, dst_path: String) -> bool {
        let Ok(file) = File::open(&src_path) else {
            return false;
        };
        let Ok(mut archive) = zip::ZipArchive::new(file) else {
            return false;
        };
        let candidate = ["thumbnail.png", "meta.png"]
            .into_iter()
            .find(|name| archive.by_name(name).is_ok());
        let Some(name) = candidate else {
            return false;
        };
        let Ok(mut entry) = archive.by_name(name) else {
            return false;
        };
        let dst = Path::new(&dst_path);
        if let Some(parent) = dst.parent() {
            let _ = fs::create_dir_all(parent);
        }
        let Ok(mut out) = File::create(dst) else {
            return false;
        };
        std::io::copy(&mut entry, &mut out).is_ok()
    }

    /// Extracts a video poster thumbnail via `ffmpeg` (if installed) or macOS `qlmanage`.
    pub fn extract_video_thumbnail(src_path: String, dst_path: String) -> bool {
        let dst = Path::new(&dst_path);
        if let Some(parent) = dst.parent() {
            let _ = fs::create_dir_all(parent);
        }
        if Command::new("ffmpeg")
            .args([
                "-y",
                "-ss",
                "0.5",
                "-i",
                &src_path,
                "-frames:v",
                "1",
                "-q:v",
                "3",
                &dst_path,
            ])
            .status()
            .map(|s| s.success())
            .unwrap_or(false)
            && dst.exists()
        {
            return true;
        }
        #[cfg(target_os = "macos")]
        {
            let tmp_dir = dst.parent().unwrap_or_else(|| Path::new("/tmp"));
            if Command::new("/usr/bin/qlmanage")
                .args(["-t", "-s", "800", "-o", &tmp_dir.to_string_lossy(), &src_path])
                .status()
                .map(|s| s.success())
                .unwrap_or(false)
            {
                if let Some(name) = Path::new(&src_path).file_name() {
                    let ql_out = tmp_dir.join(format!("{}.png", name.to_string_lossy()));
                    if ql_out.exists() && fs::rename(&ql_out, dst).is_ok() {
                        return true;
                    }
                }
            }
        }
        false
    }

    /// Returns layered SVG markup for a Kubai icon tinted with `accent_hex`.
    pub fn kubai_svg(name: String, accent_hex: String) -> String {
        kubai::render_kubai_svg(&name, &accent_hex).unwrap_or_default()
    }

    /// Parses a 3D model file (GLB/glTF/OBJ/STL) and returns JSON geometry stats.
    pub fn get_model_info(path: String) -> String {
        let stats = model_viewer::inspect_model_info(&path);
        serde_json::to_string(&stats).unwrap_or_else(|_| {
            r#"{"triangles":0,"vertices":0,"meshes":0}"#.to_owned()
        })
    }

    /// Releases cached CPU vertex & texture buffers for 3D models.
    pub fn clear_model_cache() {
        model_viewer::clear_model_cache();
    }

    /// Switches macOS `NSApplication` activation policy between `Regular` (shown in Dock)
    /// and `Accessory` (menu-bar tray only, hidden from Dock) when the main window hides/shows.
    pub fn set_dock_visible(visible: bool) {
        #[cfg(target_os = "macos")]
        {
            fn apply_on_main(mtm: objc2::MainThreadMarker, visible: bool) {
                use objc2_app_kit::{NSApplication, NSApplicationActivationPolicy};

                let app = NSApplication::sharedApplication(mtm);
                let policy = if visible {
                    NSApplicationActivationPolicy::Regular
                } else {
                    NSApplicationActivationPolicy::Accessory
                };
                app.setActivationPolicy(policy);
                if visible {
                    app.activate();
                }
            }

            if let Some(mtm) = objc2::MainThreadMarker::new() {
                apply_on_main(mtm, visible);
            } else {
                dispatch2::DispatchQueue::main().exec_async(move || {
                    if let Some(mtm) = objc2::MainThreadMarker::new() {
                        apply_on_main(mtm, visible);
                    }
                });
            }
        }
        #[cfg(not(target_os = "macos"))]
        {
            let _ = visible;
        }
    }

    /// Hides and neutralizes NSH 0.11's implicit borderless 1200x800 host window on macOS
    /// so closing the main `<Window id="main">` or triggering Dock reopen never leaves a
    /// blank white rectangle behind.
    pub fn dismiss_orphan_host_windows() {
        #[cfg(target_os = "macos")]
        {
            fn sweep_on_main(mtm: objc2::MainThreadMarker) {
                use objc2_app_kit::{NSApplication, NSColor, NSWindowStyleMask};

                let app = NSApplication::sharedApplication(mtm);
                let windows = app.windows();
                for win in windows.iter() {
                    let is_nsh_window = win
                        .class()
                        .name()
                        .to_str()
                        .is_ok_and(|name| name == "NshWindow");
                    if !is_nsh_window {
                        continue;
                    }
                    // Declared `<Window id="main">` has `Titled`; `curio-drop-capsule` is `NshPanel`
                    // at screenSaver level. Only NSH's invisible host root window is an
                    // `NshWindow` with `Borderless` styleMask at normal level (0).
                    if win.styleMask() == NSWindowStyleMask::Borderless && win.level() == 0 {
                        win.setOpaque(false);
                        win.setBackgroundColor(Some(&NSColor::clearColor()));
                        win.setAlphaValue(0.0);
                        win.setIgnoresMouseEvents(true);
                        win.orderOut(None);
                    }
                }
            }

            if let Some(mtm) = objc2::MainThreadMarker::new() {
                sweep_on_main(mtm);
            } else {
                dispatch2::DispatchQueue::main().exec_async(|| {
                    if let Some(mtm) = objc2::MainThreadMarker::new() {
                        sweep_on_main(mtm);
                    }
                });
            }
        }
    }

    /// Returns global pointer coordinates in primary-display top-left points as `"x,y"`.
    pub fn cursor_pos() -> String {
        #[cfg(target_os = "macos")]
        {
            #[repr(C)]
            #[derive(Copy, Clone)]
            struct CGPoint {
                x: f64,
                y: f64,
            }
            #[link(name = "CoreGraphics", kind = "framework")]
            unsafe extern "C" {
                fn CGEventCreate(source: *const std::ffi::c_void) -> *const std::ffi::c_void;
                fn CGEventGetLocation(event: *const std::ffi::c_void) -> CGPoint;
            }
            #[link(name = "CoreFoundation", kind = "framework")]
            unsafe extern "C" {
                fn CFRelease(cf: *const std::ffi::c_void);
            }
            unsafe {
                let ev = CGEventCreate(std::ptr::null());
                if ev.is_null() {
                    return String::new();
                }
                let pt = CGEventGetLocation(ev);
                CFRelease(ev);
                return format!("{:.1},{:.1}", pt.x, pt.y);
            }
        }
        #[cfg(not(target_os = "macos"))]
        {
            String::new()
        }
    }

    /// Zero-allocation global pointer zone check on macOS:
    /// returns `2` if inside `[min_x..=max_x, min_y..=max_y]`, `1` if `y <= near_y`, `0` if far, `-1` if unavailable.
    pub fn cursor_in_rect(min_x: f64, max_x: f64, min_y: f64, max_y: f64, near_y: f64) -> i32 {
        #[cfg(target_os = "macos")]
        {
            #[repr(C)]
            #[derive(Copy, Clone)]
            struct CGPoint {
                x: f64,
                y: f64,
            }
            #[link(name = "CoreGraphics", kind = "framework")]
            unsafe extern "C" {
                fn CGEventCreate(source: *const std::ffi::c_void) -> *const std::ffi::c_void;
                fn CGEventGetLocation(event: *const std::ffi::c_void) -> CGPoint;
            }
            #[link(name = "CoreFoundation", kind = "framework")]
            unsafe extern "C" {
                fn CFRelease(cf: *const std::ffi::c_void);
            }
            unsafe {
                let ev = CGEventCreate(std::ptr::null());
                if ev.is_null() {
                    return -1;
                }
                let pt = CGEventGetLocation(ev);
                CFRelease(ev);
                if pt.x >= min_x && pt.x <= max_x && pt.y >= min_y && pt.y <= max_y {
                    return 2;
                }
                if pt.y <= near_y {
                    return 1;
                }
                return 0;
            }
        }
        #[cfg(not(target_os = "macos"))]
        {
            let _ = (min_x, max_x, min_y, max_y, near_y);
            -1
        }
    }

    /// Releases Rust-side caches (Kubai icon drawings, 3D model cache) and asks macOS libmalloc
    /// to return unused physical pages back to the OS kernel.
    pub fn trim_memory() {
        kubai::clear_drawing_cache();
        model_viewer::clear_model_cache();
        release_memory_pressure_macos();
    }

    /// Returns whether the primary (left) mouse button is currently held down on macOS.
    /// Used only while the drag drop capsule is visible to detect drag session completion;
    /// if released, also resets the internal drag-shown latch so subsequent drags always trigger.
    pub fn is_left_mouse_down() -> bool {
        #[cfg(target_os = "macos")]
        {
            use objc2_app_kit::NSEvent;
            let down = (NSEvent::pressedMouseButtons() & 1) != 0;
            if !down && DRAG_CAPSULE_SHOWN.swap(false, Ordering::SeqCst) {
                sync_drag_pasteboard_baseline_macos();
            }
            down
        }
        #[cfg(not(target_os = "macos"))]
        {
            false
        }
    }

    /// Resets the drag-shown latch and syncs pasteboard baseline after a drop completes or cancels.
    pub fn reset_drag_capsule_state() {
        #[cfg(target_os = "macos")]
        {
            DRAG_CAPSULE_SHOWN.store(false, Ordering::SeqCst);
            sync_drag_pasteboard_baseline_macos();
        }
    }

    /// Configures macOS OS-event-driven global/local drag monitors (`LeftMouseDragged` + `LeftMouseUp` only).
    /// Zero `MouseMoved` overhead, zero polling, 0.00% idle CPU: wakes `wait_drag_capsule_state` only
    /// when `NSPasteboardNameDrag` starts carrying a supported image/file/URL drag payload.
    pub fn set_drag_capsule_watcher(active: bool) {
        #[cfg(target_os = "macos")]
        {
            DRAG_WATCHER_ACTIVE.store(active, Ordering::SeqCst);
            if !active {
                DRAG_CAPSULE_SHOWN.store(false, Ordering::SeqCst);
                DRAG_CAPSULE_EVENTS.notify_value(0);
            }

            fn apply_monitors_on_main(_mtm: objc2::MainThreadMarker, active: bool) {
                use std::cell::RefCell;
                use std::ptr::NonNull;
                use objc2::rc::Retained;
                use objc2::runtime::AnyObject;
                use objc2_app_kit::{NSEvent, NSEventMask, NSEventType};

                thread_local! {
                    static MONITORS: RefCell<Vec<Retained<AnyObject>>> = const { RefCell::new(Vec::new()) };
                }

                MONITORS.with(|slot| {
                    let mut list = slot.borrow_mut();
                    if !active {
                        for mon in list.drain(..) {
                            unsafe { NSEvent::removeMonitor(&mon) };
                        }
                        return;
                    }
                    if !list.is_empty() {
                        return;
                    }
                    sync_drag_pasteboard_baseline_macos();
                    let mask = NSEventMask::LeftMouseDragged | NSEventMask::LeftMouseUp;
                    let global_block = block2::RcBlock::new(|ev: NonNull<NSEvent>| {
                        let is_up = unsafe { ev.as_ref().r#type() == NSEventType::LeftMouseUp };
                        eval_drag_capsule_macos(is_up);
                    });
                    if let Some(mon) =
                        NSEvent::addGlobalMonitorForEventsMatchingMask_handler(mask, &global_block)
                    {
                        list.push(mon);
                    }
                    let local_block = block2::RcBlock::new(|ev: NonNull<NSEvent>| -> *mut NSEvent {
                        let is_up = unsafe { ev.as_ref().r#type() == NSEventType::LeftMouseUp };
                        eval_drag_capsule_macos(is_up);
                        ev.as_ptr()
                    });
                    if let Some(mon) = unsafe {
                        NSEvent::addLocalMonitorForEventsMatchingMask_handler(mask, &local_block)
                    } {
                        list.push(mon);
                    }
                });
            }

            if let Some(mtm) = objc2::MainThreadMarker::new() {
                apply_monitors_on_main(mtm, active);
            } else {
                dispatch2::DispatchQueue::main().exec_async(move || {
                    if let Some(mtm) = objc2::MainThreadMarker::new() {
                        apply_monitors_on_main(mtm, active);
                    }
                });
            }
        }
        #[cfg(not(target_os = "macos"))]
        {
            let _ = active;
        }
    }

    /// Suspends with zero CPU until the drag capsule state transitions beyond `since_seq`.
    /// Returns `(seq << 1) | (active ? 1 : 0)`.
    pub async fn wait_drag_capsule_state(since_seq: u64) -> u64 {
        DRAG_CAPSULE_EVENTS.wait_seq_packed(since_seq).await
    }

    /// Monotonic version counter bumped on local atomic saves and external `library.json` changes.
    pub fn library_version() -> u64 {
        LIBRARY_VERSION.load(Ordering::SeqCst)
    }

    /// Suspends with zero CPU until `LIBRARY_VERSION` advances past `since`.
    pub async fn wait_library_version(since: u64) -> u64 {
        let cur = LIBRARY_VERSION.load(Ordering::SeqCst);
        if cur > since {
            return cur;
        }
        LIBRARY_EVENTS.wait_value_gt(since).await
    }

    /// Starts an event-driven background watcher on `<root_dir>/library.json` (kqueue on macOS, polling fallback elsewhere).
    pub fn start_library_watcher(root_dir: String) {
        let mutex = WATCH_STARTED.get_or_init(|| Mutex::new(false));
        let mut started = mutex.lock().unwrap_or_else(|e| e.into_inner());
        if *started {
            return;
        }
        *started = true;
        drop(started);

        std::thread::spawn(move || {
            let root = PathBuf::from(&root_dir);
            let lib_path = root.join("library.json");
            let db_file = db::db_path(&root);
            let wal_file = root.join("library.db-wal");
            let file_sig = |p: &Path| -> Option<(SystemTime, u64)> {
                fs::metadata(p).ok().and_then(|m| Some((m.modified().ok()?, m.len())))
            };
            let mut last_sig = file_sig(&lib_path);
            let mut last_db_sig = (file_sig(&db_file), file_sig(&wal_file));
            let mut last_db_ver: u64 = if db_file.exists() {
                db::read_data_version(&root)
            } else {
                0
            };

            let check_changed = |last_sig: &mut Option<(SystemTime, u64)>,
                                 last_db_sig: &mut (Option<(SystemTime, u64)>, Option<(SystemTime, u64)>),
                                 last_db_ver: &mut u64| {
                let cur_db_sig = (file_sig(&db_file), file_sig(&wal_file));
                if cur_db_sig != *last_db_sig {
                    *last_db_sig = cur_db_sig;
                    if db_file.exists() {
                        let cur_ver = db::read_data_version(&root);
                        if cur_ver != *last_db_ver {
                            *last_db_ver = cur_ver;
                            let local_ver = LAST_LOCAL_DB_VER.load(Ordering::SeqCst);
                            if cur_ver > 0 && cur_ver != local_ver {
                                bump_library_version();
                            }
                        }
                    }
                }
                let cur_sig = file_sig(&lib_path);
                if cur_sig != *last_sig {
                    *last_sig = cur_sig;
                    let is_local_self_write = LAST_LOCAL_LIB_SIG
                        .get_or_init(|| Mutex::new(None))
                        .lock()
                        .ok()
                        .is_some_and(|g| *g == cur_sig);
                    if cur_sig.is_some() && !is_local_self_write {
                        bump_library_version();
                    }
                }
            };

            #[cfg(target_os = "macos")]
            {
                use std::ffi::CString;
                use std::os::raw::{c_char, c_int};

                #[repr(C)]
                #[derive(Copy, Clone)]
                struct KEvent {
                    ident: usize,
                    filter: i16,
                    flags: u16,
                    fflags: u32,
                    data: isize,
                    udata: *mut std::ffi::c_void,
                }
                #[repr(C)]
                #[derive(Copy, Clone)]
                struct Timespec {
                    tv_sec: i64,
                    tv_nsec: i64,
                }
                const O_EVTONLY: c_int = 0x8000;
                const EVFILT_VNODE: i16 = -4;
                const EV_ADD: u16 = 0x0001;
                const EV_CLEAR: u16 = 0x0020;
                const NOTE_DELETE: u32 = 0x0001;
                const NOTE_WRITE: u32 = 0x0002;
                const NOTE_EXTEND: u32 = 0x0004;
                const NOTE_ATTRIB: u32 = 0x0008;
                const NOTE_RENAME: u32 = 0x0020;

                unsafe extern "C" {
                    fn kqueue() -> c_int;
                    fn kevent(
                        kq: c_int,
                        changelist: *const KEvent,
                        nchanges: c_int,
                        eventlist: *mut KEvent,
                        nevents: c_int,
                        timeout: *const Timespec,
                    ) -> c_int;
                    fn open(path: *const c_char, oflag: c_int, ...) -> c_int;
                    fn close(fd: c_int) -> c_int;
                }

                let _ = fs::create_dir_all(&root);
                if let Ok(c_dir) = CString::new(root.to_string_lossy().as_bytes()) {
                    unsafe {
                        let kq = kqueue();
                        let dir_fd = open(c_dir.as_ptr(), O_EVTONLY);
                        if kq >= 0 && dir_fd >= 0 {
                            let change = KEvent {
                                ident: dir_fd as usize,
                                filter: EVFILT_VNODE,
                                flags: EV_ADD | EV_CLEAR,
                                fflags: NOTE_DELETE | NOTE_WRITE | NOTE_EXTEND | NOTE_ATTRIB | NOTE_RENAME,
                                data: 0,
                                udata: std::ptr::null_mut(),
                            };
                            let mut out = change;
                            let ts = Timespec { tv_sec: 30, tv_nsec: 0 };
                            if kevent(kq, &change, 1, std::ptr::null_mut(), 0, std::ptr::null()) >= 0 {
                                loop {
                                    let n = kevent(kq, std::ptr::null(), 0, &mut out, 1, &ts);
                                    if n < 0 {
                                        std::thread::sleep(std::time::Duration::from_secs(2));
                                    } else if n > 0 {
                                        // Coalesce burst file writes inside root_dir before stat/check.
                                        std::thread::sleep(std::time::Duration::from_millis(250));
                                    }
                                    check_changed(&mut last_sig, &mut last_db_sig, &mut last_db_ver);
                                }
                            }
                            close(dir_fd);
                            close(kq);
                        } else {
                            if dir_fd >= 0 {
                                close(dir_fd);
                            }
                            if kq >= 0 {
                                close(kq);
                            }
                        }
                    }
                }
            }

            loop {
                std::thread::sleep(std::time::Duration::from_millis(2500));
                check_changed(&mut last_sig, &mut last_db_sig, &mut last_db_ver);
            }
        });
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use image::{Rgba, RgbaImage};

    fn write_test_png(path: &Path, w: u32, h: u32) {
        let mut img = RgbaImage::new(w, h);
        for y in 0..h {
            for x in 0..w {
                img.put_pixel(x, y, Rgba([((x * 3) % 255) as u8, ((y * 5) % 255) as u8, 120, 255]));
            }
        }
        img.save_with_format(path, ImageFormat::Png).unwrap();
    }

    #[test]
    fn process_image_custom_crop_adjust_frame_and_resize() {
        let dir = std::env::temp_dir().join(format!("curio_img_tool_test_{}", std::process::id()));
        let _ = fs::create_dir_all(&dir);
        let src = dir.join("src.png");
        write_test_png(&src, 120, 80);

        // 1. Custom crop (x=10, y=5, w=50, h=40)
        let crop_dst = dir.join("crop.png");
        let crop_req = serde_json::json!({
            "srcPath": src,
            "dstPath": crop_dst,
            "op": "crop",
            "format": "png",
            "cropX": 10,
            "cropY": 5,
            "cropW": 50,
            "cropH": 40
        });
        let crop_res: serde_json::Value =
            serde_json::from_str(&CurioNative::process_image(crop_req.to_string())).unwrap();
        assert_eq!(crop_res["ok"], true);
        assert_eq!(crop_res["width"], 50);
        assert_eq!(crop_res["height"], 40);

        // 2. Color adjust (brightness + contrast + grayscale)
        let adj_dst = dir.join("adjust.png");
        let adj_req = serde_json::json!({
            "srcPath": src,
            "dstPath": adj_dst,
            "op": "adjust",
            "format": "png",
            "brightness": 15,
            "contrast": 10.0,
            "grayscale": true
        });
        let adj_res: serde_json::Value =
            serde_json::from_str(&CurioNative::process_image(adj_req.to_string())).unwrap();
        assert_eq!(adj_res["ok"], true);
        assert_eq!(adj_res["width"], 120);
        assert_eq!(adj_res["height"], 80);
        let adj_img = ImageReader::open(&adj_dst).unwrap().decode().unwrap().to_rgba8();
        let px = adj_img.get_pixel(20, 20);
        assert_eq!(px[0], px[1]);
        assert_eq!(px[1], px[2]);

        // 3. Frame with padding + rounded corners on transparent canvas
        let frame_dst = dir.join("frame.png");
        let frame_req = serde_json::json!({
            "srcPath": src,
            "dstPath": frame_dst,
            "op": "frame",
            "format": "png",
            "padding": 10,
            "borderRadius": 16,
            "bgHex": "transparent"
        });
        let frame_res: serde_json::Value =
            serde_json::from_str(&CurioNative::process_image(frame_req.to_string())).unwrap();
        assert_eq!(frame_res["ok"], true);
        assert_eq!(frame_res["width"], 140);
        assert_eq!(frame_res["height"], 100);
        let framed = ImageReader::open(&frame_dst).unwrap().decode().unwrap().to_rgba8();
        // Outer corner in padding should be transparent, center should be opaque.
        assert_eq!(framed.get_pixel(0, 0)[3], 0);
        assert_eq!(framed.get_pixel(70, 50)[3], 255);

        // 4. Single-axis resize infers height proportionally (120x80 -> width 60 => height 40)
        let resize_dst = dir.join("resize.png");
        let resize_req = serde_json::json!({
            "srcPath": src,
            "dstPath": resize_dst,
            "op": "resize",
            "format": "png",
            "width": 60
        });
        let resize_res: serde_json::Value =
            serde_json::from_str(&CurioNative::process_image(resize_req.to_string())).unwrap();
        assert_eq!(resize_res["ok"], true);
        assert_eq!(resize_res["width"], 60);
        assert_eq!(resize_res["height"], 40);

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn parse_hex_rgba_handles_non_ascii_without_panic() {
        assert_eq!(parse_hex_rgba("透明"), None);
        assert_eq!(parse_hex_rgba("transparent"), Some([0, 0, 0, 0]));
        assert_eq!(parse_hex_rgba("#ff8800"), Some([255, 136, 0, 255]));
    }

    #[test]
    fn analyze_image_with_thumb_and_vlm_data_uri_downscale() {
        let dir = std::env::temp_dir().join(format!("curio_thumb_test_{}", std::process::id()));
        let _ = fs::create_dir_all(&dir);
        let src = dir.join("big.png");
        let thumb = dir.join("thumb.jpg");
        write_test_png(&src, 1200, 800);

        let raw = CurioNative::analyze_image_with_thumb(
            src.to_string_lossy().into_owned(),
            thumb.to_string_lossy().into_owned(),
            480,
        );
        let meta: serde_json::Value = serde_json::from_str(&raw).unwrap();
        assert_eq!(meta["width"], 1200);
        assert_eq!(meta["height"], 800);
        assert!(thumb.exists());

        let thumb_img = ImageReader::open(&thumb).unwrap().decode().unwrap();
        let (tw, th) = thumb_img.dimensions();
        assert!(tw <= 480 && th <= 480);

        let data_uri = CurioNative::prepare_vlm_image_data_uri(
            src.to_string_lossy().into_owned(),
            512,
            78,
        );
        assert!(data_uri.starts_with("data:image/jpeg;base64,"));

        let d1 = kubai::build_kubai_drawing("folder", "#5393FF", 18.0, 0.0);
        let d2 = kubai::build_kubai_drawing("folder", "#5393ff", 18.0, 0.0);
        assert_eq!(d1.ops.len(), d2.ops.len());
        assert!(!d1.ops.is_empty());

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn dual_tier_thumbnails_and_gc_orphan_and_lru() {
        let dir = std::env::temp_dir().join(format!("curio_dual_gc_{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        let thumbs_dir = dir.join("thumbs");
        let sm_dir = thumbs_dir.join("sm");
        fs::create_dir_all(&sm_dir).unwrap();

        let src = dir.join("hero.png");
        write_test_png(&src, 1000, 750);
        let lg = thumbs_dir.join("a1.jpg");
        let sm = sm_dir.join("a1.jpg");

        let meta_raw = CurioNative::analyze_image_dual_thumb(
            src.to_string_lossy().into_owned(),
            lg.to_string_lossy().into_owned(),
            sm.to_string_lossy().into_owned(),
            480,
            240,
        );
        let meta: serde_json::Value = serde_json::from_str(&meta_raw).unwrap();
        assert_eq!(meta["width"], 1000);
        assert!(lg.exists() && sm.exists());
        let (lw, lh) = ImageReader::open(&lg).unwrap().decode().unwrap().dimensions();
        let (sw, sh) = ImageReader::open(&sm).unwrap().decode().unwrap().dimensions();
        assert!(lw <= 480 && lh <= 480);
        assert!(sw <= 240 && sh <= 240);

        // Create orphan files + legacy subdirectory + extra files to trigger orphan GC and LRU eviction
        let orphan1 = thumbs_dir.join("dead_id.jpg");
        let orphan2 = sm_dir.join("dead_id.jpg");
        let legacy_pdf_dir = thumbs_dir.join("pdf-pages");
        fs::create_dir_all(&legacy_pdf_dir).unwrap();
        let legacy_pdf = legacy_pdf_dir.join("old-p0-1800.png");
        let keep2 = thumbs_dir.join("a2.jpg");
        fs::write(&orphan1, vec![1u8; 4096]).unwrap();
        fs::write(&orphan2, vec![2u8; 2048]).unwrap();
        fs::write(&legacy_pdf, vec![4u8; 4096]).unwrap();
        fs::write(&keep2, vec![3u8; 16384]).unwrap();

        let gc_raw = CurioNative::gc_thumbnails(
            thumbs_dir.to_string_lossy().into_owned(),
            r#"["a1","a2"]"#.to_owned(),
            8192,
        );
        let report: serde_json::Value = serde_json::from_str(&gc_raw).unwrap();
        assert_eq!(report["removedOrphans"], 3);
        assert!(!orphan1.exists() && !orphan2.exists() && !legacy_pdf_dir.exists());
        assert!(report["evictedLru"].as_u64().unwrap() >= 1);
        assert!(report["totalBytes"].as_u64().unwrap() <= 8192);

        let _ = fs::remove_dir_all(&dir);
    }
}

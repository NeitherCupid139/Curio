//! Minimal Rust nshm for Curio: native wgpu 3D model renderer (nsh-gpu), Kubai vector icons,
//! binary media processing, hashing, atomic large-file I/O, region screenshot, thumbnail
//! extraction, orphan host-window guard, and external library change detection.
//! Everything NSH TSX can do directly (UI, state, Tray, Menu, Window, fetch VLM, updater,
//! i18n, Clipboard, FileDialog, openPath/revealPath) lives in TypeScript.

use std::collections::HashMap;
use std::fs::{self, File};
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Mutex, OnceLock};
use std::time::{SystemTime, UNIX_EPOCH};

use base64::Engine as _;
use image::imageops::FilterType;
use image::{DynamicImage, GenericImageView, ImageFormat, ImageReader};
use nsh_core::prelude::*;
use nsh_gpu::GpuRegistry as _;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};

mod kubai;
mod kubai_data;
mod model_viewer;

static LIBRARY_VERSION: AtomicU64 = AtomicU64::new(1);
static WATCH_STARTED: OnceLock<Mutex<bool>> = OnceLock::new();
static LAST_LOCAL_LIB_SIG: OnceLock<Mutex<Option<(SystemTime, u64)>>> = OnceLock::new();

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
            LIBRARY_VERSION.fetch_add(1, Ordering::SeqCst);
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
        let p = Path::new(&path);
        let size_bytes = fs::metadata(p).map(|m| m.len()).unwrap_or(0);
        let sha256 = compute_sha256_file(p).unwrap_or_default();
        let (width, height, palette) = ImageReader::open(p)
            .ok()
            .and_then(|r| r.with_guessed_format().ok())
            .and_then(|r| r.decode().ok())
            .map(|img| {
                let (w, h) = img.dimensions();
                (w, h, extract_palette(&img, 6))
            })
            .unwrap_or((0, 0, Vec::new()));

        serde_json::to_string(&ImageMeta {
            width,
            height,
            palette,
            sha256,
            size_bytes,
        })
        .unwrap_or_default()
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
                    // Declared `<Window id="main">` has `Titled`; `curio-notch` is `NshPanel`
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

    /// Monotonic version counter bumped on local atomic saves and external `library.json` changes.
    pub fn library_version() -> u64 {
        LIBRARY_VERSION.load(Ordering::SeqCst)
    }

    /// Starts a lightweight background watcher on `<root_dir>/library.json`.
    pub fn start_library_watcher(root_dir: String) {
        let mutex = WATCH_STARTED.get_or_init(|| Mutex::new(false));
        let mut started = mutex.lock().unwrap_or_else(|e| e.into_inner());
        if *started {
            return;
        }
        *started = true;
        drop(started);

        std::thread::spawn(move || {
            let lib_path = Path::new(&root_dir).join("library.json");
            let mut last_sig: Option<(SystemTime, u64)> = fs::metadata(&lib_path)
                .ok()
                .and_then(|m| Some((m.modified().ok()?, m.len())));
            loop {
                std::thread::sleep(std::time::Duration::from_millis(1500));
                let cur_sig = fs::metadata(&lib_path)
                    .ok()
                    .and_then(|m| Some((m.modified().ok()?, m.len())));
                if cur_sig != last_sig {
                    last_sig = cur_sig;
                    let is_local_self_write = LAST_LOCAL_LIB_SIG
                        .get_or_init(|| Mutex::new(None))
                        .lock()
                        .ok()
                        .is_some_and(|g| *g == cur_sig);
                    if cur_sig.is_some() && !is_local_self_write {
                        LIBRARY_VERSION.fetch_add(1, Ordering::SeqCst);
                    }
                }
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
}

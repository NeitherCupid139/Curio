//! Minimal Rust nshm for Curio: binary media processing, hashing, atomic large-file I/O,
//! region screenshot, thumbnail extraction, and external library change detection.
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
use nsh_base::theme;
use nsh_core::prelude::*;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};

mod kubai;
mod kubai_data;

static LIBRARY_VERSION: AtomicU64 = AtomicU64::new(1);
static WATCH_STARTED: OnceLock<Mutex<bool>> = OnceLock::new();

/// Exported to TSX as `import { CurioNative, KubaiIcon, ModelViewport } from "curio-native"`.
#[native_module("curio-native")]
fn native(registry: &mut Registry) {
    registry
        .register::<ModelViewport>()
        .register::<kubai::KubaiIcon>()
        .module::<CurioNative>();
}

/// Props for [`ModelViewport`].
#[derive(Debug, Clone, PartialEq, Props)]
pub struct ModelViewportProps {
    /// Absolute path to the 3D model file (GLB/glTF/OBJ/STL).
    pub src: Prop<SharedString>,
    /// Visual style: "pbr" | "clay" | "wireframe".
    #[props(default)]
    pub mode: Prop<SharedString>,
    /// Zoom factor (0.5 - 3.0).
    #[props(default)]
    pub zoom: Prop<f64>,
}

/// Events emitted by [`ModelViewport`].
#[derive(Debug, Clone, PartialEq, Event)]
pub enum ModelViewportEvent {
    /// Fired when the user double-clicks or requests opening externally.
    OpenExternal,
}

/// Placeholder native viewport for 3D model files (GLB/glTF/OBJ/STL).
/// Keeps the TSX API boundary ready for a future wgpu renderer.
#[component]
pub fn ModelViewport(props: ModelViewportProps, cx: Scope<ModelViewportEvent>) -> impl IntoElement {
    let src = props.src;
    let label = move || {
        let s = src.get();
        Path::new(s.as_str())
            .file_name()
            .map(|n| n.to_string_lossy().into_owned())
            .unwrap_or_else(|| "3D Model".to_owned())
    };

    view()
        .size_full()
        .items_center()
        .justify_center()
        .gap_3()
        .bg(move || theme().muted)
        .rounded_xl()
        .child(
            text(label)
                .text_sm()
                .font_weight(FontWeight::MEDIUM)
                .text_color(move || theme().foreground),
        )
        .child(
            text("Native 3D viewport migration pending (wgpu)")
                .text_xs()
                .text_color(move || theme().muted_foreground),
        )
        .child(
            view()
                .px_3()
                .py_1p5()
                .rounded_lg()
                .bg(move || theme().primary)
                .on_press(move || cx.emit(ModelViewportEvent::OpenExternal))
                .child(
                    text("Open in Preview")
                        .text_xs()
                        .font_weight(FontWeight::MEDIUM)
                        .text_color(move || theme().primary_foreground),
                ),
        )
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
                    let w = req.width.unwrap_or(out.width()).max(1);
                    let h = req.height.unwrap_or(out.height()).max(1);
                    out = out.resize_exact(w, h, FilterType::Lanczos3);
                }
                "crop" | "transform" => {
                    if let (Some(x), Some(y), Some(w), Some(h)) = (req.crop_x, req.crop_y, req.crop_w, req.crop_h) {
                        if w > 0 && h > 0 {
                            out = out.crop_imm(x, y, w, h);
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
                _ => {
                    // compress / convert / stripExif: re-encoding strips metadata automatically.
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

    /// Copies a local image file to the system clipboard on macOS.
    pub fn copy_image_to_clipboard(path: String) -> bool {
        #[cfg(target_os = "macos")]
        {
            if !Path::new(&path).exists() {
                return false;
            }
            let escaped = path.replace('\\', "\\\\").replace('"', "\\\"");
            let script = format!(
                "set the clipboard to (read (POSIX file \"{escaped}\") as «class PNGf»)"
            );
            return Command::new("/usr/bin/osascript")
                .args(["-e", &script])
                .status()
                .map(|s| s.success())
                .unwrap_or(false);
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
                    if cur_sig.is_some() {
                        LIBRARY_VERSION.fetch_add(1, Ordering::SeqCst);
                    }
                }
            }
        });
    }
}

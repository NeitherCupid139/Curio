//! Exact 1:1 Rust port of `nsgo-icons-kubai` v0.1.0 (`program.go` + `render.go` + `icon.go`)
//! rendering directly via NSH's native `nsh_core::prelude::canvas(Drawing)` — zero SVG/XML parsing.

use std::collections::HashMap;
use std::fmt::Write as _;
use std::sync::{Arc, Mutex, OnceLock};

use nsh_core::Color;
use nsh_core::canvas::{
    CanvasGradient, CanvasOp, Drawing, FillRule, LineCap, LineJoin, Num, Paint, Path, PathOp,
};
use nsh_core::prelude::*;

use crate::kubai_data::lookup_program;

#[derive(Hash, PartialEq, Eq)]
struct DrawingCacheKey {
    name: String,
    accent: String,
    size_tenths: u32,
}

static REST_DRAWING_CACHE: OnceLock<Mutex<HashMap<DrawingCacheKey, Drawing>>> = OnceLock::new();
const REST_CACHE_MAX_ENTRIES: usize = 96;

pub fn clear_drawing_cache() {
    if let Some(cache) = REST_DRAWING_CACHE.get() {
        let mut guard = cache.lock().unwrap_or_else(|e| e.into_inner());
        guard.clear();
        guard.shrink_to_fit();
    }
}

const VIEW_BOX: f32 = 31.0;
const SHADOW_PAD: f32 = 2.5;
const FULL_BOX: f32 = VIEW_BOX + 2.0 * SHADOW_PAD; // 36.0
const SHADOW_OFFSET_Y: f32 = 2.0;
const SHADOW_BLUR: f32 = 4.0;
const SHADOW_ALPHA: f32 = 0.21;
const LIGHT_DEPTH: f32 = 0.7;
const LIGHT_ALPHA: f32 = 0.5;
const OUTSIDE: f32 = 40.0;
const MOTION_SAMPLES: f64 = 48.0;

// Reference blue (#5393FF) that every Kubai icon color is authored against.
const REF_RGB: [f64; 3] = [83.0, 147.0, 255.0];

/// Upstream easing curve: `cubic-bezier(0.22, 1, 0.36, 1)` (8-step Newton-Raphson).
pub fn ease_kubai(x: f64) -> f64 {
    if x <= 0.0 {
        return 0.0;
    }
    if x >= 1.0 {
        return 1.0;
    }
    let (x1, y1, x2, y2) = (0.22_f64, 1.0_f64, 0.36_f64, 1.0_f64);
    let cx = 3.0 * x1;
    let bx = 3.0 * (x2 - x1) - cx;
    let ax = 1.0 - cx - bx;
    let cy = 3.0 * y1;
    let by = 3.0 * (y2 - y1) - cy;
    let ay = 1.0 - cy - by;
    let mut t = x;
    for _ in 0..8 {
        let e = ((ax * t + bx) * t + cx) * t - x;
        if e.abs() < 1e-5 {
            break;
        }
        let d = (3.0 * ax * t + 2.0 * bx) * t + cx;
        if d.abs() < 1e-6 {
            break;
        }
        t -= e / d;
    }
    ((ay * t + by) * t + cy) * t
}

fn frame_x(i: usize) -> f64 {
    let n = MOTION_SAMPLES as usize + 1;
    if i < n {
        ease_kubai(i as f64 / MOTION_SAMPLES)
    } else {
        1.0 + ease_kubai((i - n) as f64 / MOTION_SAMPLES)
    }
}

#[derive(Clone, Copy)]
struct Rgb(f64, f64, f64, f64); // 0..255, alpha 0..1

impl Rgb {
    fn from_hex6(s: &str) -> Self {
        let v = u32::from_str_radix(s, 16).unwrap_or(0x5393FF);
        Rgb(
            ((v >> 16) & 0xFF) as f64,
            ((v >> 8) & 0xFF) as f64,
            (v & 0xFF) as f64,
            1.0,
        )
    }

    fn from_hex_any(s: &str) -> Self {
        let h = s.trim().trim_start_matches('#');
        if h.is_ascii() && h.len() >= 6 {
            let mut c = Self::from_hex6(&h[..6]);
            if h.len() >= 8 {
                if let Ok(a) = u8::from_str_radix(&h[6..8], 16) {
                    c.3 = a as f64 / 255.0;
                }
            }
            c
        } else {
            Self::from_hex6("5393FF")
        }
    }

    fn to_color(self) -> Color {
        Color::rgba(
            self.0.clamp(0.0, 255.0).round() as u8,
            self.1.clamp(0.0, 255.0).round() as u8,
            self.2.clamp(0.0, 255.0).round() as u8,
            (self.3.clamp(0.0, 1.0) * 255.0).round() as u8,
        )
    }

    fn with_alpha(self, a: f64) -> Self {
        Rgb(self.0, self.1, self.2, a)
    }

    fn to_hex(self) -> String {
        format!(
            "#{:02x}{:02x}{:02x}",
            self.0.clamp(0.0, 255.0).round() as u8,
            self.1.clamp(0.0, 255.0).round() as u8,
            self.2.clamp(0.0, 255.0).round() as u8
        )
    }
}

/// Exact port of `nsgo-icons-kubai`'s `tint(src, sel)`:
/// linear relative-lightness shift against `REF_RGB = [83, 147, 255]`.
fn tint(src: Rgb, sel: Rgb) -> Rgb {
    let s = [src.0, src.1, src.2];
    let t = [sel.0, sel.1, sel.2];
    let mut out = [0.0_f64; 3];
    for i in 0..3 {
        let amt = if i == 2 {
            (s[0] - REF_RGB[0]) / (255.0 - REF_RGB[0])
        } else {
            (s[i] - REF_RGB[i]) / (255.0 - REF_RGB[i])
        };
        out[i] = if amt >= 0.0 {
            t[i] + (255.0 - t[i]) * amt
        } else {
            t[i] * (1.0 + amt)
        };
    }
    Rgb(out[0], out[1], out[2], src.3)
}

/// Resolves a Kubai template color token (`w`, `#RRGGBB`, `tRRGGBB{c|e|b}`, `p<inner>`).
fn resolve_color(tok: &str, accent: Rgb) -> Rgb {
    if tok == "w" {
        return Rgb(255.0, 255.0, 255.0, 1.0);
    }
    if let Some(inner) = tok.strip_prefix('p') {
        let base = resolve_color(inner, accent);
        return Rgb(
            base.0 + (255.0 - base.0) * 0.14,
            base.1 + (255.0 - base.1) * 0.14,
            base.2 + (255.0 - base.2) * 0.14,
            base.3,
        );
    }
    if let Some(hex) = tok.strip_prefix('#') {
        return Rgb::from_hex_any(hex);
    }
    if let Some(rest) = tok.strip_prefix('t') {
        if rest.len() >= 7 {
            let src = Rgb::from_hex6(&rest[..6]);
            let mode = rest.as_bytes()[6];
            if mode == b'b' && rest.len() >= 13 {
                return Rgb::from_hex6(&rest[7..13]);
            }
            return tint(src, accent);
        }
    }
    accent
}

struct Track {
    xs: Vec<f64>,
    ys: Vec<f64>,
}

impl Track {
    fn at(&self, x: f64) -> f32 {
        if self.xs.is_empty() {
            return 0.0;
        }
        if x <= self.xs[0] {
            return self.ys[0] as f32;
        }
        for i in 1..self.xs.len() {
            if x <= self.xs[i] {
                let (a, b) = (self.xs[i - 1], self.xs[i]);
                let span = b - a;
                if span.abs() < 1e-9 {
                    return self.ys[i] as f32;
                }
                return (self.ys[i - 1] + (self.ys[i] - self.ys[i - 1]) * (x - a) / span) as f32;
            }
        }
        self.ys[self.ys.len() - 1] as f32
    }
}

/// Exact port of `parseTrack` from `nsgo-icons-kubai/program.go`.
fn parse_tracks(tracks_part: &str) -> Vec<Track> {
    if tracks_part.trim().is_empty() {
        return Vec::new();
    }
    let mut out = Vec::new();
    for raw in tracks_part.split(" ; ") {
        let s = raw.trim();
        if s.is_empty() {
            out.push(Track { xs: vec![0.0], ys: vec![0.0] });
            continue;
        }
        if let Some(rest) = s.strip_prefix('=') {
            let f: Vec<&str> = rest.split_whitespace().collect();
            let a = f.first().and_then(|v| v.parse::<f64>().ok()).unwrap_or(0.0);
            let b = f.get(1).and_then(|v| v.parse::<f64>().ok()).unwrap_or(0.0);
            out.push(Track {
                xs: vec![0.0, 1.0, 2.0],
                ys: vec![a, b, a],
            });
            continue;
        }
        let mirror = s.starts_with('~');
        let body = s.strip_prefix('~').unwrap_or(s);
        let f: Vec<&str> = body.split_whitespace().collect();
        let mut xs = Vec::new();
        let mut ys = Vec::new();
        let mut i = 0;
        while i + 1 < f.len() {
            if let (Ok(k), Ok(v)) = (f[i].parse::<usize>(), f[i + 1].parse::<f64>()) {
                xs.push(frame_x(k));
                ys.push(v);
            }
            i += 2;
        }
        if mirror && xs.len() >= 2 {
            let n = xs.len();
            for j in (0..n - 1).rev() {
                xs.push(2.0 - xs[j]);
                ys.push(ys[j]);
            }
        }
        out.push(Track { xs, ys });
    }
    out
}

/// Exact port of `parser.num()` handling `@<idx>`, `@<idx>+<off>`, and `@<idx>-<off>`.
fn parse_num(tok: &str, tracks: &[Track], motion_x: f64) -> f32 {
    if let Some(rest) = tok.strip_prefix('@') {
        if let Some(pos) = rest.find(['+', '-']) {
            let idx = rest[..pos].parse::<usize>().unwrap_or(0);
            let off = rest[pos..].parse::<f32>().unwrap_or(0.0);
            let delta = tracks.get(idx).map(|t| t.at(motion_x)).unwrap_or(0.0);
            return off + delta;
        }
        let idx = rest.parse::<usize>().unwrap_or(0);
        return tracks.get(idx).map(|t| t.at(motion_x)).unwrap_or(0.0);
    }
    tok.parse::<f32>().unwrap_or(0.0)
}

fn shift_path_y(p: &Path, dy: f32) -> Path {
    let v: Vec<PathOp> = p
        .iter()
        .map(|op| match op.clone() {
            PathOp::MoveTo(x, Num::Const(y)) => PathOp::MoveTo(x, Num::Const(y + dy)),
            PathOp::LineTo(x, Num::Const(y)) => PathOp::LineTo(x, Num::Const(y + dy)),
            PathOp::QuadTo([x1, Num::Const(y1), x, Num::Const(y)]) => {
                PathOp::QuadTo([x1, Num::Const(y1 + dy), x, Num::Const(y + dy)])
            }
            PathOp::CubicTo([x1, Num::Const(y1), x2, Num::Const(y2), x, Num::Const(y)]) => {
                PathOp::CubicTo([
                    x1,
                    Num::Const(y1 + dy),
                    x2,
                    Num::Const(y2 + dy),
                    x,
                    Num::Const(y + dy),
                ])
            }
            other => other,
        })
        .collect();
    Arc::from(v)
}

/// Builds a native `nsh_core::canvas::Drawing` from a Kubai DSL program with exact
/// 1:1 `nsgo-icons-kubai` geometry, tinting, shadow, highlight, clips, and track motion.
/// `motion_x`: `0.0` at rest, `1.0` at hover peak, `2.0` at rest after way out.
pub fn build_kubai_drawing(name: &str, accent_hex: &str, size_pts: f32, motion_x: f64) -> Drawing {
    let is_rest = motion_x <= 1e-6 || motion_x >= 2.0 - 1e-6;
    if is_rest {
        let key = DrawingCacheKey {
            name: name.to_owned(),
            accent: accent_hex.to_ascii_lowercase(),
            size_tenths: (size_pts.max(0.0) * 10.0).round() as u32,
        };
        let cache = REST_DRAWING_CACHE.get_or_init(|| Mutex::new(HashMap::new()));
        if let Some(hit) = cache.lock().unwrap_or_else(|e| e.into_inner()).get(&key) {
            return hit.clone();
        }
        let built = build_kubai_drawing_uncached(name, accent_hex, size_pts, 0.0);
        let mut guard = cache.lock().unwrap_or_else(|e| e.into_inner());
        if guard.len() >= REST_CACHE_MAX_ENTRIES {
            guard.clear();
        }
        guard.insert(key, built.clone());
        return built;
    }
    build_kubai_drawing_uncached(name, accent_hex, size_pts, motion_x)
}

fn build_kubai_drawing_uncached(name: &str, accent_hex: &str, size_pts: f32, motion_x: f64) -> Drawing {
    let mut drawing = Drawing::default();
    let Some(program) = lookup_program(name) else {
        return drawing;
    };
    let (ops_part, tracks_part) = program.split_once(" | ").unwrap_or((program, ""));
    let tracks = parse_tracks(tracks_part);
    let tokens: Vec<&str> = ops_part.split_whitespace().collect();
    let accent = Rgb::from_hex_any(accent_hex);

    // Exact 1:1 match with nsgo-icons-kubai/icon.go:
    // k = box.Width / (31 + 2 * 2.5); Scale(k, k); Translate(2.5, 3 + 2.5)
    let scale = if size_pts > 0.0 {
        size_pts / FULL_BOX
    } else {
        1.0
    };
    let ops = &mut drawing.ops;
    ops.push(CanvasOp::Save);
    ops.push(CanvasOp::Transform([
        Num::Const(scale),
        Num::Const(0.0),
        Num::Const(0.0),
        Num::Const(scale),
        Num::Const(SHADOW_PAD * scale),
        Num::Const((3.0 + SHADOW_PAD) * scale),
    ]));

    let mut gradients: Vec<(Vec<f32>, Vec<Rgb>)> = Vec::new();
    let mut paths: Vec<Path> = Vec::new();

    let mut i = 0;
    while i < tokens.len() {
        match tokens[i] {
            "G" => {
                i += 1;
                if i < tokens.len() {
                    let n: usize = tokens[i].parse().unwrap_or(0);
                    i += 1;
                    let mut offsets = Vec::with_capacity(n);
                    let mut cols = Vec::with_capacity(n);
                    for _ in 0..n {
                        if i + 1 < tokens.len() {
                            offsets.push(parse_num(tokens[i], &tracks, motion_x));
                            cols.push(resolve_color(tokens[i + 1], accent));
                            i += 2;
                        }
                    }
                    gradients.push((offsets, cols));
                }
            }
            "P" => {
                i += 1;
                let mut pops = Vec::<PathOp>::new();
                while i < tokens.len() && tokens[i] != ";" {
                    match tokens[i] {
                        "M" if i + 2 < tokens.len() => {
                            let x = parse_num(tokens[i + 1], &tracks, motion_x);
                            let y = parse_num(tokens[i + 2], &tracks, motion_x);
                            pops.push(PathOp::MoveTo(Num::Const(x), Num::Const(y)));
                            i += 3;
                        }
                        "L" if i + 2 < tokens.len() => {
                            let x = parse_num(tokens[i + 1], &tracks, motion_x);
                            let y = parse_num(tokens[i + 2], &tracks, motion_x);
                            pops.push(PathOp::LineTo(Num::Const(x), Num::Const(y)));
                            i += 3;
                        }
                        "Q" if i + 4 < tokens.len() => {
                            let x1 = parse_num(tokens[i + 1], &tracks, motion_x);
                            let y1 = parse_num(tokens[i + 2], &tracks, motion_x);
                            let x = parse_num(tokens[i + 3], &tracks, motion_x);
                            let y = parse_num(tokens[i + 4], &tracks, motion_x);
                            pops.push(PathOp::QuadTo([
                                Num::Const(x1),
                                Num::Const(y1),
                                Num::Const(x),
                                Num::Const(y),
                            ]));
                            i += 5;
                        }
                        "C" if i + 6 < tokens.len() => {
                            let x1 = parse_num(tokens[i + 1], &tracks, motion_x);
                            let y1 = parse_num(tokens[i + 2], &tracks, motion_x);
                            let x2 = parse_num(tokens[i + 3], &tracks, motion_x);
                            let y2 = parse_num(tokens[i + 4], &tracks, motion_x);
                            let x = parse_num(tokens[i + 5], &tracks, motion_x);
                            let y = parse_num(tokens[i + 6], &tracks, motion_x);
                            pops.push(PathOp::CubicTo([
                                Num::Const(x1),
                                Num::Const(y1),
                                Num::Const(x2),
                                Num::Const(y2),
                                Num::Const(x),
                                Num::Const(y),
                            ]));
                            i += 7;
                        }
                        "Z" => {
                            pops.push(PathOp::Close);
                            i += 1;
                        }
                        _ => i += 1,
                    }
                }
                if i < tokens.len() && tokens[i] == ";" {
                    i += 1;
                }
                paths.push(Arc::from(pops));
            }
            "S" => {
                ops.push(CanvasOp::Save);
                i += 1;
            }
            "R" => {
                ops.push(CanvasOp::Restore);
                i += 1;
            }
            "X" if i + 6 < tokens.len() => {
                ops.push(CanvasOp::Transform([
                    Num::Const(parse_num(tokens[i + 1], &tracks, motion_x)),
                    Num::Const(parse_num(tokens[i + 2], &tracks, motion_x)),
                    Num::Const(parse_num(tokens[i + 3], &tracks, motion_x)),
                    Num::Const(parse_num(tokens[i + 4], &tracks, motion_x)),
                    Num::Const(parse_num(tokens[i + 5], &tracks, motion_x)),
                    Num::Const(parse_num(tokens[i + 6], &tracks, motion_x)),
                ]));
                i += 7;
            }
            "A" if i + 1 < tokens.len() => {
                let a = parse_num(tokens[i + 1], &tracks, motion_x).clamp(0.0, 1.0);
                ops.push(CanvasOp::GlobalAlpha(Num::Const(a)));
                i += 2;
            }
            "W" => {
                let sc = tint(Rgb::from_hex6("8AB6FF"), accent).with_alpha(SHADOW_ALPHA as f64);
                ops.push(CanvasOp::ShadowColor(sc.to_color()));
                ops.push(CanvasOp::ShadowBlur(Points(SHADOW_BLUR * scale)));
                ops.push(CanvasOp::ShadowOffset(Point {
                    x: Points(0.0),
                    y: Points(SHADOW_OFFSET_Y * scale),
                }));
                i += 1;
            }
            "w" => {
                ops.push(CanvasOp::ShadowColor(Color::TRANSPARENT));
                ops.push(CanvasOp::ShadowBlur(Points(0.0)));
                ops.push(CanvasOp::ShadowOffset(Point {
                    x: Points(0.0),
                    y: Points(0.0),
                }));
                i += 1;
            }
            "F" if i + 2 < tokens.len() => {
                let pidx: usize = tokens[i + 1].parse().unwrap_or(0);
                i += 2;
                let paint = parse_paint(&tokens, &mut i, &gradients, accent, &tracks, motion_x);
                let rule = parse_rule(&tokens, &mut i);
                if let Some(p) = paths.get(pidx) {
                    ops.push(CanvasOp::FillStyle(paint));
                    ops.push(CanvasOp::Fill(Some(Arc::clone(p)), rule));
                }
            }
            "K" if i + 2 < tokens.len() => {
                let pidx: usize = tokens[i + 1].parse().unwrap_or(0);
                i += 2;
                let paint = parse_paint(&tokens, &mut i, &gradients, accent, &tracks, motion_x);
                let width = if i < tokens.len() {
                    let w = parse_num(tokens[i], &tracks, motion_x);
                    i += 1;
                    w
                } else {
                    1.8
                };
                let (mut cap, mut join) = (LineCap::Round, LineJoin::Round);
                if i < tokens.len() {
                    let b = tokens[i].as_bytes();
                    if b.len() >= 2 {
                        cap = match b[0] {
                            b'b' => LineCap::Butt,
                            b's' => LineCap::Square,
                            _ => LineCap::Round,
                        };
                        join = match b[1] {
                            b'm' => LineJoin::Miter,
                            b'v' => LineJoin::Bevel,
                            _ => LineJoin::Round,
                        };
                    }
                    i += 1;
                }
                let mut dash_arr = Vec::<Points>::new();
                let mut dash_off = 0.0_f32;
                if i < tokens.len() {
                    let n: usize = tokens[i].parse().unwrap_or(0);
                    i += 1;
                    for _ in 0..n {
                        if i < tokens.len() {
                            dash_arr.push(Points(parse_num(tokens[i], &tracks, motion_x)));
                            i += 1;
                        }
                    }
                    if n > 0 && i < tokens.len() {
                        dash_off = parse_num(tokens[i], &tracks, motion_x);
                        i += 1;
                    }
                }
                if let Some(p) = paths.get(pidx) {
                    ops.push(CanvasOp::StrokeStyle(paint));
                    ops.push(CanvasOp::LineWidth(Num::Const(width)));
                    ops.push(CanvasOp::LineCap(cap));
                    ops.push(CanvasOp::LineJoin(join));
                    if !dash_arr.is_empty() {
                        ops.push(CanvasOp::LineDash(Arc::from(dash_arr)));
                        ops.push(CanvasOp::LineDashOffset(Num::Const(dash_off)));
                    }
                    ops.push(CanvasOp::Stroke(Some(Arc::clone(p))));
                    if nsh_has_dash(ops) {
                        ops.push(CanvasOp::LineDash(Arc::from(Vec::<Points>::new())));
                    }
                }
            }
            "c" if i + 1 < tokens.len() => {
                let pidx: usize = tokens[i + 1].parse().unwrap_or(0);
                i += 2;
                let rule = parse_rule(&tokens, &mut i);
                if let Some(p) = paths.get(pidx) {
                    ops.push(CanvasOp::Clip(Some(Arc::clone(p)), rule));
                }
            }
            "o" if i + 1 < tokens.len() => {
                let pidx: usize = tokens[i + 1].parse().unwrap_or(0);
                i += 2;
                let _rule = parse_rule(&tokens, &mut i);
                if let Some(p) = paths.get(pidx) {
                    let mut cutout = Vec::<PathOp>::with_capacity(p.len() + 1);
                    cutout.push(PathOp::Rect([
                        Num::Const(-OUTSIDE),
                        Num::Const(-OUTSIDE),
                        Num::Const(VIEW_BOX + 2.0 * OUTSIDE),
                        Num::Const(VIEW_BOX + 2.0 * OUTSIDE),
                    ]));
                    cutout.extend(p.iter().cloned());
                    ops.push(CanvasOp::Clip(Some(Arc::from(cutout)), FillRule::EvenOdd));
                }
            }
            "H" if i + 1 < tokens.len() => {
                let pidx: usize = tokens[i + 1].parse().unwrap_or(0);
                i += 2;
                let rule = parse_rule(&tokens, &mut i);
                if let Some(p) = paths.get(pidx) {
                    let shifted = shift_path_y(p, LIGHT_DEPTH);
                    let mut ring = Vec::<PathOp>::with_capacity(p.len() + shifted.len());
                    ring.extend(p.iter().cloned());
                    ring.extend(shifted.iter().cloned());
                    ops.push(CanvasOp::Save);
                    ops.push(CanvasOp::Clip(Some(Arc::clone(p)), rule));
                    ops.push(CanvasOp::FillStyle(Paint::Color(
                        Rgb(255.0, 255.0, 255.0, LIGHT_ALPHA as f64).to_color(),
                    )));
                    ops.push(CanvasOp::Fill(Some(Arc::from(ring)), FillRule::EvenOdd));
                    ops.push(CanvasOp::Restore);
                }
            }
            _ => i += 1,
        }
    }

    ops.push(CanvasOp::Restore);
    drawing
}

fn nsh_has_dash(ops: &[CanvasOp]) -> bool {
    matches!(ops.get(ops.len().saturating_sub(2)), Some(CanvasOp::LineDashOffset(_)))
}

fn parse_rule(tokens: &[&str], i: &mut usize) -> FillRule {
    if *i < tokens.len() && tokens[*i] == "e" {
        *i += 1;
        FillRule::EvenOdd
    } else {
        if *i < tokens.len() && tokens[*i] == "n" {
            *i += 1;
        }
        FillRule::NonZero
    }
}

fn parse_paint(
    tokens: &[&str],
    i: &mut usize,
    gradients: &[(Vec<f32>, Vec<Rgb>)],
    accent: Rgb,
    tracks: &[Track],
    motion_x: f64,
) -> Paint {
    let tok = tokens[*i];
    if let Some(gstr) = tok.strip_prefix('g') {
        let gidx: usize = gstr.parse().unwrap_or(0);
        *i += 1;
        if *i + 3 < tokens.len() {
            let x0 = parse_num(tokens[*i], tracks, motion_x);
            let y0 = parse_num(tokens[*i + 1], tracks, motion_x);
            let x1 = parse_num(tokens[*i + 2], tracks, motion_x);
            let y1 = parse_num(tokens[*i + 3], tracks, motion_x);
            *i += 4;
            if let Some((offs, cols)) = gradients.get(gidx) {
                let mut grad = CanvasGradient::linear(
                    Point { x: Points(x0), y: Points(y0) },
                    Point { x: Points(x1), y: Points(y1) },
                );
                for (o, c) in offs.iter().zip(cols.iter()) {
                    grad.stops.push((Percentage(*o), c.to_color()));
                }
                return Paint::Gradient(Arc::new(grad));
            }
        }
        return Paint::Color(accent.to_color());
    }
    *i += 1;
    Paint::Color(resolve_color(tok, accent).to_color())
}

/// Optional SVG exporter retained for menu/tray/CLI use cases.
pub fn render_kubai_svg(name: &str, accent_hex: &str) -> Option<String> {
    let program = lookup_program(name)?;
    let (ops_part, _) = program.split_once(" | ").unwrap_or((program, ""));
    let tokens: Vec<&str> = ops_part.split_whitespace().collect();
    let accent = Rgb::from_hex_any(accent_hex);
    let mut paths = Vec::<String>::new();
    let mut body = String::new();
    let mut i = 0;
    while i < tokens.len() {
        match tokens[i] {
            "P" => {
                i += 1;
                let mut d = String::new();
                while i < tokens.len() && tokens[i] != ";" {
                    match tokens[i] {
                        "M" | "L" if i + 2 < tokens.len() => {
                            let _ = write!(&mut d, "{}{} {} ", tokens[i], tokens[i + 1], tokens[i + 2]);
                            i += 3;
                        }
                        "Q" if i + 4 < tokens.len() => {
                            let _ = write!(&mut d, "Q{} {} {} {} ", tokens[i + 1], tokens[i + 2], tokens[i + 3], tokens[i + 4]);
                            i += 5;
                        }
                        "C" if i + 6 < tokens.len() => {
                            let _ = write!(&mut d, "C{} {} {} {} {} {} ", tokens[i + 1], tokens[i + 2], tokens[i + 3], tokens[i + 4], tokens[i + 5], tokens[i + 6]);
                            i += 7;
                        }
                        "Z" => {
                            d.push_str("Z ");
                            i += 1;
                        }
                        _ => i += 1,
                    }
                }
                if i < tokens.len() && tokens[i] == ";" {
                    i += 1;
                }
                paths.push(d);
            }
            "F" if i + 2 < tokens.len() => {
                let pidx: usize = tokens[i + 1].parse().unwrap_or(0);
                if let Some(d) = paths.get(pidx) {
                    let _ = write!(&mut body, r#"<path d="{d}" fill="{}"/>"#, accent.to_hex());
                }
                i += 3;
            }
            _ => i += 1,
        }
    }
    Some(format!(
        r#"<svg xmlns="http://www.w3.org/2000/svg" viewBox="-2 -3 35 31">{body}</svg>"#
    ))
}

/// Props for [`KubaiIcon`].
#[derive(Debug, Clone, PartialEq, Props)]
pub struct KubaiIconProps {
    /// Icon kebab name (e.g. `"folder"`, `"camera"`, `"sparkles"`).
    pub name: Prop<SharedString>,
    /// Square render size in points (`full` canvas side including shadow bleed).
    #[props(default)]
    pub size: Prop<f64>,
    /// Accent hex color (e.g. `"#5393FF"`).
    #[props(default)]
    pub color: Prop<SharedString>,
    /// Controlled hover progress in `[0.0, 1.0]` (0 = rest, 1 = hover peak).
    #[props(default)]
    pub progress: Prop<f64>,
    /// Controlled hover flag (used when `progress` is 0).
    #[props(default)]
    pub hovered: Prop<bool>,
}

/// Layered tinted Kubai icon rendered natively via `nsh_core::prelude::canvas(Drawing)`.
/// Zero SVG/XML parsing at runtime.
#[component]
pub fn KubaiIcon(props: KubaiIconProps) -> impl IntoElement {
    let name = props.name;
    let color = props.color;
    let size = props.size;
    let ext_progress = props.progress;
    let ext_hovered = props.hovered;

    let side = move || {
        let s = size.get() as f32;
        Points(if s <= 0.0 { 16.0 } else { s })
    };

    canvas(move || {
        let n = name.get();
        let c = color.get();
        let ep = ext_progress.get();
        let p = if ep > 0.0 {
            ep.clamp(0.0, 2.0)
        } else if ext_hovered.get() {
            1.0
        } else {
            0.0
        };
        let s = size.get() as f32;
        let dim = if s <= 0.0 { 16.0 } else { s };
        let hex = if c.is_empty() { "#5393FF" } else { c.as_str() };
        Painter::from(build_kubai_drawing(n.as_str(), hex, dim, p))
    })
    .w(side)
    .h(side)
}

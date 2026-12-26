// [INPUT]: 依赖 nsh_gpu (GpuRenderer/GpuContext/GpuFrame/wgpu)、bytemuck、gltf 与标准库文件系统/数学
// [OUTPUT]: 导出 ModelGpuRenderer（4× MSAA + Studio IBL PBR/Clay/Wireframe 原生 wgpu 3D 渲染器）与 inspect_model_info（GLB/glTF/OBJ/STL 几何统计）
// [POS]: ext/curio-native 的原生 GPU 3D 模型解析与渲染模块，由 lib.rs 注册为 "curio/model-viewport" gpuView 并暴露几何信息查询。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md

use std::collections::HashMap;
use std::fs;
use std::path::Path;
use std::sync::{Arc, Mutex, OnceLock};

use bytemuck::{Pod, Zeroable};
use nsh_core::JsonValue;
use nsh_gpu::wgpu;
use nsh_gpu::{GpuContext, GpuFrame, GpuRenderer};
use serde::Serialize;

const MSAA_SAMPLES: u32 = 4;

#[derive(Debug, Clone, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ModelStats {
    pub triangles: u64,
    pub vertices: u64,
    pub meshes: u64,
}

#[repr(C)]
#[derive(Clone, Copy, Pod, Zeroable)]
struct ModelVertex {
    position: [f32; 3],
    normal: [f32; 3],
    uv: [f32; 2],
    bary: [f32; 3],
    color: [f32; 4],
}

#[repr(C)]
#[derive(Clone, Copy, Pod, Zeroable)]
struct SceneUniforms {
    view_proj: [[f32; 4]; 4],
    camera_pos: [f32; 4],
    /// x = mode (0=pbr, 1=clay, 2=wireframe), y = floor_y, z = time, w = aspect
    params: [f32; 4],
}

#[repr(C)]
#[derive(Clone, Copy, Pod, Zeroable)]
struct MaterialUniforms {
    base_color: [f32; 4],
    /// x = metallic, y = roughness, z = has_texture (0 or 1), w = unused
    pbr: [f32; 4],
}

#[derive(Clone)]
struct TextureData {
    width: u32,
    height: u32,
    rgba: Vec<u8>,
}

#[derive(Clone)]
struct ParsedSubmesh {
    vertex_offset: u32,
    vertex_count: u32,
    base_color: [f32; 4],
    metallic: f32,
    roughness: f32,
    texture_index: Option<usize>,
}

#[derive(Clone)]
struct ParsedModel {
    vertices: Vec<ModelVertex>,
    submeshes: Vec<ParsedSubmesh>,
    textures: Vec<TextureData>,
    floor_y: f32,
    stats: ModelStats,
}

static MODEL_CACHE: OnceLock<Mutex<HashMap<String, Arc<ParsedModel>>>> = OnceLock::new();

fn hex_nibble(b: u8) -> Option<u8> {
    match b {
        b'0'..=b'9' => Some(b - b'0'),
        b'a'..=b'f' => Some(b - b'a' + 10),
        b'A'..=b'F' => Some(b - b'A' + 10),
        _ => None,
    }
}

fn percent_decode(s: &str) -> String {
    let bytes = s.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' && i + 2 < bytes.len() {
            if let (Some(hi), Some(lo)) = (hex_nibble(bytes[i + 1]), hex_nibble(bytes[i + 2])) {
                out.push((hi << 4) | lo);
                i += 3;
                continue;
            }
        }
        out.push(bytes[i]);
        i += 1;
    }
    String::from_utf8(out).unwrap_or_else(|_| s.to_owned())
}

fn clean_path(raw: &str) -> String {
    let trimmed = raw.trim();
    if let Some(rest) = trimmed.strip_prefix("file://") {
        let rest = rest.strip_prefix("localhost").unwrap_or(rest);
        let decoded = percent_decode(rest);
        let bytes = decoded.as_bytes();
        if bytes.len() >= 3 && bytes[0] == b'/' && bytes[1].is_ascii_alphabetic() && bytes[2] == b':' {
            return decoded[1..].to_owned();
        }
        return decoded;
    }
    trimmed.to_owned()
}

fn load_cached_model(raw_path: &str) -> Result<Arc<ParsedModel>, String> {
    let path = clean_path(raw_path);
    if path.is_empty() {
        return Err("empty model path".to_owned());
    }
    let cache = MODEL_CACHE.get_or_init(|| Mutex::new(HashMap::new()));
    if let Some(hit) = cache.lock().unwrap_or_else(|e| e.into_inner()).get(&path) {
        return Ok(Arc::clone(hit));
    }

    let parsed = Arc::new(parse_model_file(Path::new(&path))?);
    let mut guard = cache.lock().unwrap_or_else(|e| e.into_inner());
    // Keep cache strictly bounded to 2 recent models to prevent multi-hundred-MB CPU buffer retention.
    if guard.len() >= 2 {
        guard.clear();
    }
    guard.insert(path, Arc::clone(&parsed));
    Ok(parsed)
}

pub fn clear_model_cache() {
    if let Some(cache) = MODEL_CACHE.get() {
        cache.lock().unwrap_or_else(|e| e.into_inner()).clear();
    }
}

pub fn inspect_model_info(raw_path: &str) -> ModelStats {
    load_cached_model(raw_path)
        .map(|m| m.stats.clone())
        .unwrap_or_default()
}

// ---------------------------------------------------------------------------
// Minimal 3D math (mat4 / vec3) — avoids extra dependency bloat
// ---------------------------------------------------------------------------

fn v3_add(a: [f32; 3], b: [f32; 3]) -> [f32; 3] {
    [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
}

fn v3_sub(a: [f32; 3], b: [f32; 3]) -> [f32; 3] {
    [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
}

fn v3_scale(a: [f32; 3], s: f32) -> [f32; 3] {
    [a[0] * s, a[1] * s, a[2] * s]
}

fn v3_dot(a: [f32; 3], b: [f32; 3]) -> f32 {
    a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}

fn v3_cross(a: [f32; 3], b: [f32; 3]) -> [f32; 3] {
    [
        a[1] * b[2] - a[2] * b[1],
        a[2] * b[0] - a[0] * b[2],
        a[0] * b[1] - a[1] * b[0],
    ]
}

fn v3_norm(a: [f32; 3]) -> [f32; 3] {
    let len = v3_dot(a, a).sqrt();
    if len > 1e-8 {
        [a[0] / len, a[1] / len, a[2] / len]
    } else {
        [0.0, 1.0, 0.0]
    }
}

fn mat4_identity() -> [[f32; 4]; 4] {
    [
        [1.0, 0.0, 0.0, 0.0],
        [0.0, 1.0, 0.0, 0.0],
        [0.0, 0.0, 1.0, 0.0],
        [0.0, 0.0, 0.0, 1.0],
    ]
}

fn mat4_mul(a: [[f32; 4]; 4], b: [[f32; 4]; 4]) -> [[f32; 4]; 4] {
    let mut out = [[0.0f32; 4]; 4];
    for c in 0..4 {
        for r in 0..4 {
            out[c][r] = a[0][r] * b[c][0]
                + a[1][r] * b[c][1]
                + a[2][r] * b[c][2]
                + a[3][r] * b[c][3];
        }
    }
    out
}

fn mat4_transform_point(m: [[f32; 4]; 4], p: [f32; 3]) -> [f32; 3] {
    let x = m[0][0] * p[0] + m[1][0] * p[1] + m[2][0] * p[2] + m[3][0];
    let y = m[0][1] * p[0] + m[1][1] * p[1] + m[2][1] * p[2] + m[3][1];
    let z = m[0][2] * p[0] + m[1][2] * p[1] + m[2][2] * p[2] + m[3][2];
    let w = m[0][3] * p[0] + m[1][3] * p[1] + m[2][3] * p[2] + m[3][3];
    if w.abs() > 1e-6 && (w - 1.0).abs() > 1e-6 {
        [x / w, y / w, z / w]
    } else {
        [x, y, z]
    }
}

fn mat4_transform_normal(m: [[f32; 4]; 4], n: [f32; 3]) -> [f32; 3] {
    let x = m[0][0] * n[0] + m[1][0] * n[1] + m[2][0] * n[2];
    let y = m[0][1] * n[0] + m[1][1] * n[1] + m[2][1] * n[2];
    let z = m[0][2] * n[0] + m[1][2] * n[1] + m[2][2] * n[2];
    v3_norm([x, y, z])
}

fn mat4_perspective_rh(fov_y_rad: f32, aspect: f32, z_near: f32, z_far: f32) -> [[f32; 4]; 4] {
    let f = 1.0 / (fov_y_rad * 0.5).tan();
    let nf = 1.0 / (z_near - z_far);
    [
        [f / aspect.max(0.01), 0.0, 0.0, 0.0],
        [0.0, f, 0.0, 0.0],
        [0.0, 0.0, z_far * nf, -1.0],
        [0.0, 0.0, z_near * z_far * nf, 0.0],
    ]
}

fn mat4_look_at_rh(eye: [f32; 3], target: [f32; 3], up: [f32; 3]) -> [[f32; 4]; 4] {
    let f = v3_norm(v3_sub(target, eye));
    let s = v3_norm(v3_cross(f, up));
    let u = v3_cross(s, f);
    [
        [s[0], u[0], -f[0], 0.0],
        [s[1], u[1], -f[1], 0.0],
        [s[2], u[2], -f[2], 0.0],
        [-v3_dot(s, eye), -v3_dot(u, eye), v3_dot(f, eye), 1.0],
    ]
}

// ---------------------------------------------------------------------------
// Multi-format 3D parsers (GLB / glTF, OBJ, STL) + AABB normalization
// ---------------------------------------------------------------------------

fn parse_model_file(path: &Path) -> Result<ParsedModel, String> {
    let ext = path
        .extension()
        .and_then(|e| e.to_str())
        .map(|s| s.to_ascii_lowercase())
        .unwrap_or_default();

    let mut model = match ext.as_str() {
        "glb" | "gltf" => parse_gltf(path)?,
        "obj" => parse_obj(path)?,
        "stl" => parse_stl(path)?,
        _ => return Err(format!("Unsupported 3D format: .{ext}")),
    };

    if model.vertices.is_empty() {
        return Err("Model contains no renderable triangles".to_owned());
    }
    normalize_model(&mut model);
    Ok(model)
}

fn normalize_model(model: &mut ParsedModel) {
    let mut min_p = [f32::INFINITY; 3];
    let mut max_p = [f32::NEG_INFINITY; 3];
    for v in &model.vertices {
        for i in 0..3 {
            if v.position[i].is_finite() {
                min_p[i] = min_p[i].min(v.position[i]);
                max_p[i] = max_p[i].max(v.position[i]);
            }
        }
    }
    if !min_p[0].is_finite() || !max_p[0].is_finite() {
        model.floor_y = -0.5;
        return;
    }

    let center = [
        (min_p[0] + max_p[0]) * 0.5,
        (min_p[1] + max_p[1]) * 0.5,
        (min_p[2] + max_p[2]) * 0.5,
    ];
    let dx = max_p[0] - min_p[0];
    let dy = max_p[1] - min_p[1];
    let dz = max_p[2] - min_p[2];
    let radius = (dx * dx + dy * dy + dz * dz).sqrt() * 0.5;
    let scale = if radius > 1e-6 { 1.0 / radius } else { 1.0 };

    let mut norm_min_y = f32::INFINITY;
    for v in &mut model.vertices {
        v.position = [
            (v.position[0] - center[0]) * scale,
            (v.position[1] - center[1]) * scale,
            (v.position[2] - center[2]) * scale,
        ];
        norm_min_y = norm_min_y.min(v.position[1]);
    }
    model.floor_y = if norm_min_y.is_finite() {
        norm_min_y - 0.008
    } else {
        -0.5
    };
}

fn push_triangle(
    out: &mut Vec<ModelVertex>,
    p: [[f32; 3]; 3],
    n: Option<[[f32; 3]; 3]>,
    uv: [[f32; 2]; 3],
    col: [[f32; 4]; 3],
) {
    let normals = match n {
        Some(ns) => [v3_norm(ns[0]), v3_norm(ns[1]), v3_norm(ns[2])],
        None => {
            let face = v3_norm(v3_cross(v3_sub(p[1], p[0]), v3_sub(p[2], p[0])));
            [face, face, face]
        }
    };
    const BARY: [[f32; 3]; 3] = [[1.0, 0.0, 0.0], [0.0, 1.0, 0.0], [0.0, 0.0, 1.0]];
    for i in 0..3 {
        out.push(ModelVertex {
            position: p[i],
            normal: normals[i],
            uv: uv[i],
            bary: BARY[i],
            color: col[i],
        });
    }
}

const MAX_MODEL_TEX_DIM: u32 = 2048;

fn convert_gltf_image(img: &gltf::image::Data) -> TextureData {
    let w = img.width.max(1);
    let h = img.height.max(1);
    let pixels = &img.pixels;
    let rgba = match img.format {
        gltf::image::Format::R8G8B8A8 => pixels.clone(),
        gltf::image::Format::R8G8B8 => {
            let mut out = Vec::with_capacity((w * h * 4) as usize);
            for chunk in pixels.chunks_exact(3) {
                out.extend_from_slice(&[chunk[0], chunk[1], chunk[2], 255]);
            }
            out
        }
        gltf::image::Format::R8 => {
            let mut out = Vec::with_capacity((w * h * 4) as usize);
            for &g in pixels {
                out.extend_from_slice(&[g, g, g, 255]);
            }
            out
        }
        gltf::image::Format::R8G8 => {
            let mut out = Vec::with_capacity((w * h * 4) as usize);
            for chunk in pixels.chunks_exact(2) {
                out.extend_from_slice(&[chunk[0], chunk[0], chunk[0], chunk[1]]);
            }
            out
        }
        _ => {
            // 16-bit / float formats: fall back to neutral white if exotic.
            vec![255u8; (w * h * 4) as usize]
        }
    };
    if w > MAX_MODEL_TEX_DIM || h > MAX_MODEL_TEX_DIM {
        if let Some(buf) = image::RgbaImage::from_raw(w, h, rgba.clone()) {
            let resized = image::DynamicImage::ImageRgba8(buf)
                .resize(MAX_MODEL_TEX_DIM, MAX_MODEL_TEX_DIM, image::imageops::FilterType::Triangle)
                .to_rgba8();
            let (nw, nh) = resized.dimensions();
            return TextureData {
                width: nw,
                height: nh,
                rgba: resized.into_raw(),
            };
        }
    }
    TextureData {
        width: w,
        height: h,
        rgba,
    }
}

fn parse_gltf(path: &Path) -> Result<ParsedModel, String> {
    let (doc, buffers, images) =
        gltf::import(path).map_err(|e| format!("Failed to load glTF/GLB: {e}"))?;

    // Only decode images actually referenced as base_color_texture to avoid wasting RAM on unused PBR maps.
    let mut used_tex_remap: HashMap<usize, usize> = HashMap::new();
    let mut textures: Vec<TextureData> = Vec::new();
    let mut vertices = Vec::new();
    let mut submeshes = Vec::new();
    let mut total_source_vertices = 0u64;
    let mut mesh_count = 0u64;

    #[allow(clippy::too_many_arguments)]
    fn visit_node(
        node: gltf::Node<'_>,
        parent_mat: [[f32; 4]; 4],
        buffers: &[gltf::buffer::Data],
        images: &[gltf::image::Data],
        used_tex_remap: &mut HashMap<usize, usize>,
        textures: &mut Vec<TextureData>,
        vertices: &mut Vec<ModelVertex>,
        submeshes: &mut Vec<ParsedSubmesh>,
        total_source_vertices: &mut u64,
        mesh_count: &mut u64,
    ) {
        let local = node.transform().matrix();
        let world = mat4_mul(parent_mat, local);

        if let Some(mesh) = node.mesh() {
            *mesh_count += 1;
            for prim in mesh.primitives() {
                if prim.mode() != gltf::mesh::Mode::Triangles {
                    continue;
                }
                let reader = prim.reader(|buffer| buffers.get(buffer.index()).map(|v| v.0.as_slice()));
                let Some(positions_iter) = reader.read_positions() else {
                    continue;
                };
                let positions: Vec<[f32; 3]> = positions_iter
                    .map(|p| mat4_transform_point(world, p))
                    .collect();
                *total_source_vertices += positions.len() as u64;

                let normals: Option<Vec<[f32; 3]>> = reader
                    .read_normals()
                    .map(|iter| iter.map(|n| mat4_transform_normal(world, n)).collect());
                let uvs: Vec<[f32; 2]> = reader
                    .read_tex_coords(0)
                    .map(|tc| tc.into_f32().collect())
                    .unwrap_or_default();
                let colors: Vec<[f32; 4]> = reader
                    .read_colors(0)
                    .map(|c| c.into_rgba_f32().collect())
                    .unwrap_or_default();

                let indices: Vec<usize> = match reader.read_indices() {
                    Some(idx) => idx.into_u32().map(|i| i as usize).collect(),
                    None => (0..positions.len()).collect(),
                };

                let start = vertices.len() as u32;
                for tri in indices.chunks_exact(3) {
                    let (i0, i1, i2) = (tri[0], tri[1], tri[2]);
                    if i0 >= positions.len() || i1 >= positions.len() || i2 >= positions.len() {
                        continue;
                    }
                    let p = [positions[i0], positions[i1], positions[i2]];
                    let n = normals.as_ref().and_then(|ns| {
                        if i0 < ns.len() && i1 < ns.len() && i2 < ns.len() {
                            Some([ns[i0], ns[i1], ns[i2]])
                        } else {
                            None
                        }
                    });
                    let uv = [
                        uvs.get(i0).copied().unwrap_or([0.0, 0.0]),
                        uvs.get(i1).copied().unwrap_or([0.0, 0.0]),
                        uvs.get(i2).copied().unwrap_or([0.0, 0.0]),
                    ];
                    let col = [
                        colors.get(i0).copied().unwrap_or([1.0, 1.0, 1.0, 1.0]),
                        colors.get(i1).copied().unwrap_or([1.0, 1.0, 1.0, 1.0]),
                        colors.get(i2).copied().unwrap_or([1.0, 1.0, 1.0, 1.0]),
                    ];
                    push_triangle(vertices, p, n, uv, col);
                }

                let count = vertices.len() as u32 - start;
                if count > 0 {
                    let mat = prim.material();
                    let pbr = mat.pbr_metallic_roughness();
                    let tex_idx = pbr.base_color_texture().and_then(|info| {
                        let raw_idx = info.texture().source().index();
                        if let Some(&mapped) = used_tex_remap.get(&raw_idx) {
                            return Some(mapped);
                        }
                        let img = images.get(raw_idx)?;
                        let mapped = textures.len();
                        textures.push(convert_gltf_image(img));
                        used_tex_remap.insert(raw_idx, mapped);
                        Some(mapped)
                    });
                    submeshes.push(ParsedSubmesh {
                        vertex_offset: start,
                        vertex_count: count,
                        base_color: pbr.base_color_factor(),
                        metallic: pbr.metallic_factor(),
                        roughness: pbr.roughness_factor().clamp(0.04, 1.0),
                        texture_index: tex_idx,
                    });
                }
            }
        }

        for child in node.children() {
            visit_node(
                child,
                world,
                buffers,
                images,
                used_tex_remap,
                textures,
                vertices,
                submeshes,
                total_source_vertices,
                mesh_count,
            );
        }
    }

    if let Some(scene) = doc.default_scene().or_else(|| doc.scenes().next()) {
        for node in scene.nodes() {
            visit_node(
                node,
                mat4_identity(),
                &buffers,
                &images,
                &mut used_tex_remap,
                &mut textures,
                &mut vertices,
                &mut submeshes,
                &mut total_source_vertices,
                &mut mesh_count,
            );
        }
    } else {
        let mut child_indices = std::collections::HashSet::new();
        for node in doc.nodes() {
            for c in node.children() {
                child_indices.insert(c.index());
            }
        }
        for node in doc.nodes() {
            if child_indices.contains(&node.index()) {
                continue;
            }
            visit_node(
                node,
                mat4_identity(),
                &buffers,
                &images,
                &mut used_tex_remap,
                &mut textures,
                &mut vertices,
                &mut submeshes,
                &mut total_source_vertices,
                &mut mesh_count,
            );
        }
    }

    let triangles = (vertices.len() / 3) as u64;
    Ok(ParsedModel {
        vertices,
        submeshes,
        textures,
        floor_y: -0.5,
        stats: ModelStats {
            triangles,
            vertices: total_source_vertices.max(triangles * 3),
            meshes: mesh_count.max(1),
        },
    })
}

fn parse_obj(path: &Path) -> Result<ParsedModel, String> {
    let text = fs::read_to_string(path).map_err(|e| format!("Failed to read OBJ: {e}"))?;
    let mut positions: Vec<[f32; 3]> = Vec::new();
    let mut normals: Vec<[f32; 3]> = Vec::new();
    let mut uvs: Vec<[f32; 2]> = Vec::new();
    let mut vertices: Vec<ModelVertex> = Vec::new();
    let mut mesh_count = 0u64;

    let resolve_idx = |raw: &str, len: usize| -> Option<usize> {
        let i: isize = raw.parse().ok()?;
        if i > 0 {
            let idx = (i - 1) as usize;
            (idx < len).then_some(idx)
        } else if i < 0 {
            let idx = len as isize + i;
            (idx >= 0 && (idx as usize) < len).then_some(idx as usize)
        } else {
            None
        }
    };

    for line in text.lines() {
        let line = line.trim();
        if line.is_empty() || line.starts_with('#') {
            continue;
        }
        let mut parts = line.split_whitespace();
        match parts.next() {
            Some("o") | Some("g") => mesh_count += 1,
            Some("v") => {
                let x = parts.next().and_then(|s| s.parse::<f32>().ok()).unwrap_or(0.0);
                let y = parts.next().and_then(|s| s.parse::<f32>().ok()).unwrap_or(0.0);
                let z = parts.next().and_then(|s| s.parse::<f32>().ok()).unwrap_or(0.0);
                positions.push([x, y, z]);
            }
            Some("vn") => {
                let x = parts.next().and_then(|s| s.parse::<f32>().ok()).unwrap_or(0.0);
                let y = parts.next().and_then(|s| s.parse::<f32>().ok()).unwrap_or(1.0);
                let z = parts.next().and_then(|s| s.parse::<f32>().ok()).unwrap_or(0.0);
                normals.push(v3_norm([x, y, z]));
            }
            Some("vt") => {
                let u = parts.next().and_then(|s| s.parse::<f32>().ok()).unwrap_or(0.0);
                let v = parts.next().and_then(|s| s.parse::<f32>().ok()).unwrap_or(0.0);
                uvs.push([u, 1.0 - v]);
            }
            Some("f") => {
                let face: Vec<(usize, Option<usize>, Option<usize>)> = parts
                    .filter_map(|tok| {
                        let mut seg = tok.split('/');
                        let vi = resolve_idx(seg.next()?, positions.len())?;
                        let ti = seg.next().and_then(|s| {
                            if s.is_empty() {
                                None
                            } else {
                                resolve_idx(s, uvs.len())
                            }
                        });
                        let ni = seg.next().and_then(|s| {
                            if s.is_empty() {
                                None
                            } else {
                                resolve_idx(s, normals.len())
                            }
                        });
                        Some((vi, ti, ni))
                    })
                    .collect();
                if face.len() < 3 {
                    continue;
                }
                for i in 1..(face.len() - 1) {
                    let tri = [face[0], face[i], face[i + 1]];
                    let p = [positions[tri[0].0], positions[tri[1].0], positions[tri[2].0]];
                    let n = match (tri[0].2, tri[1].2, tri[2].2) {
                        (Some(a), Some(b), Some(c)) => Some([normals[a], normals[b], normals[c]]),
                        _ => None,
                    };
                    let uv = [
                        tri[0].1.map(|t| uvs[t]).unwrap_or([0.0, 0.0]),
                        tri[1].1.map(|t| uvs[t]).unwrap_or([0.0, 0.0]),
                        tri[2].1.map(|t| uvs[t]).unwrap_or([0.0, 0.0]),
                    ];
                    push_triangle(
                        &mut vertices,
                        p,
                        n,
                        uv,
                        [[1.0; 4], [1.0; 4], [1.0; 4]],
                    );
                }
            }
            _ => {}
        }
    }

    let count = vertices.len() as u32;
    let triangles = (vertices.len() / 3) as u64;
    Ok(ParsedModel {
        vertices,
        submeshes: vec![ParsedSubmesh {
            vertex_offset: 0,
            vertex_count: count,
            base_color: [0.82, 0.84, 0.87, 1.0],
            metallic: 0.08,
            roughness: 0.48,
            texture_index: None,
        }],
        textures: Vec::new(),
        floor_y: -0.5,
        stats: ModelStats {
            triangles,
            vertices: positions.len() as u64,
            meshes: mesh_count.max(1),
        },
    })
}

fn parse_stl(path: &Path) -> Result<ParsedModel, String> {
    let bytes = fs::read(path).map_err(|e| format!("Failed to read STL: {e}"))?;
    let mut vertices = Vec::new();

    // Check binary STL: 80-byte header + u32 triangle count + 50 bytes per triangle.
    let is_binary = bytes.len() >= 84 && {
        let count = u32::from_le_bytes([bytes[80], bytes[81], bytes[82], bytes[83]]) as usize;
        84 + count.saturating_mul(50) == bytes.len()
    };

    if is_binary {
        let count = u32::from_le_bytes([bytes[80], bytes[81], bytes[82], bytes[83]]) as usize;
        vertices.reserve(count * 3);
        let read_f32 = |off: usize| -> f32 {
            f32::from_le_bytes([bytes[off], bytes[off + 1], bytes[off + 2], bytes[off + 3]])
        };
        for i in 0..count {
            let base = 84 + i * 50;
            let p0 = [read_f32(base + 12), read_f32(base + 16), read_f32(base + 20)];
            let p1 = [read_f32(base + 24), read_f32(base + 28), read_f32(base + 32)];
            let p2 = [read_f32(base + 36), read_f32(base + 40), read_f32(base + 44)];
            push_triangle(
                &mut vertices,
                [p0, p1, p2],
                None,
                [[0.0; 2]; 3],
                [[1.0; 4]; 3],
            );
        }
    } else {
        let text = String::from_utf8_lossy(&bytes);
        let mut tri_pts: Vec<[f32; 3]> = Vec::with_capacity(3);
        for line in text.lines() {
            let trimmed = line.trim();
            if let Some(rest) = trimmed.strip_prefix("vertex") {
                let mut nums = rest.split_whitespace().filter_map(|s| s.parse::<f32>().ok());
                if let (Some(x), Some(y), Some(z)) = (nums.next(), nums.next(), nums.next()) {
                    tri_pts.push([x, y, z]);
                    if tri_pts.len() == 3 {
                        push_triangle(
                            &mut vertices,
                            [tri_pts[0], tri_pts[1], tri_pts[2]],
                            None,
                            [[0.0; 2]; 3],
                            [[1.0; 4]; 3],
                        );
                        tri_pts.clear();
                    }
                }
            }
        }
    }

    let count = vertices.len() as u32;
    let triangles = (vertices.len() / 3) as u64;
    Ok(ParsedModel {
        vertices,
        submeshes: vec![ParsedSubmesh {
            vertex_offset: 0,
            vertex_count: count,
            base_color: [0.80, 0.83, 0.87, 1.0],
            metallic: 0.12,
            roughness: 0.42,
            texture_index: None,
        }],
        textures: Vec::new(),
        floor_y: -0.5,
        stats: ModelStats {
            triangles,
            vertices: count as u64,
            meshes: 1,
        },
    })
}

// ---------------------------------------------------------------------------
// WGSL Shaders (Studio Backdrop, Subtle Floor Grid, PBR / Clay / Wireframe)
// ---------------------------------------------------------------------------

const BG_SHADER: &str = r#"
struct Scene {
    view_proj: mat4x4<f32>,
    camera_pos: vec4<f32>,
    params: vec4<f32>,
};
@group(0) @binding(0) var<uniform> scene: Scene;

struct VsOut {
    @builtin(position) pos: vec4<f32>,
    @location(0) uv: vec2<f32>,
};

@vertex
fn vs_main(@builtin(vertex_index) idx: u32) -> VsOut {
    var positions = array<vec2<f32>, 3>(
        vec2<f32>(-1.0, -1.0),
        vec2<f32>(3.0, -1.0),
        vec2<f32>(-1.0, 3.0),
    );
    let p = positions[idx];
    var out: VsOut;
    out.pos = vec4<f32>(p, 0.9999, 1.0);
    out.uv = p * 0.5 + 0.5;
    return out;
}

@fragment
fn fs_main(in: VsOut) -> @location(0) vec4<f32> {
    let centered = in.uv - vec2<f32>(0.5, 0.46);
    let d = clamp(length(centered * vec2<f32>(1.15, 1.0)), 0.0, 1.0);
    // Subtle studio dark-slate radial gradient (already in sRGB space for nsh-gpu).
    let inner = vec3<f32>(0.125, 0.140, 0.175);
    let outer = vec3<f32>(0.062, 0.068, 0.088);
    let col = mix(inner, outer, smoothstep(0.0, 1.0, d));
    return vec4<f32>(col, 1.0);
}
"#;

const GRID_SHADER: &str = r#"
struct Scene {
    view_proj: mat4x4<f32>,
    camera_pos: vec4<f32>,
    params: vec4<f32>,
};
@group(0) @binding(0) var<uniform> scene: Scene;

struct VsOut {
    @builtin(position) clip_pos: vec4<f32>,
    @location(0) world_xz: vec2<f32>,
};

@vertex
fn vs_main(@builtin(vertex_index) idx: u32) -> VsOut {
    let extent = 6.0;
    var corners = array<vec2<f32>, 6>(
        vec2<f32>(-extent, -extent),
        vec2<f32>(extent, -extent),
        vec2<f32>(extent, extent),
        vec2<f32>(-extent, -extent),
        vec2<f32>(extent, extent),
        vec2<f32>(-extent, extent),
    );
    let xz = corners[idx];
    let world = vec4<f32>(xz.x, scene.params.y, xz.y, 1.0);
    var out: VsOut;
    out.clip_pos = scene.view_proj * world;
    out.world_xz = xz;
    return out;
}

@fragment
fn fs_main(in: VsOut) -> @location(0) vec4<f32> {
    let coord = in.world_xz * 2.5;
    let deriv = fwidth(coord);
    let grid = abs(fract(coord - 0.5) - 0.5) / max(deriv, vec2<f32>(1e-4));
    let line = 1.0 - min(min(grid.x, grid.y), 1.0);

    let dist = length(in.world_xz);
    let fade = 1.0 - smoothstep(1.4, 5.2, dist);

    var color = vec3<f32>(0.42, 0.46, 0.56);
    let axis_x = 1.0 - smoothstep(0.0, max(fwidth(in.world_xz.y) * 1.4, 0.004), abs(in.world_xz.y));
    let axis_z = 1.0 - smoothstep(0.0, max(fwidth(in.world_xz.x) * 1.4, 0.004), abs(in.world_xz.x));
    color = mix(color, vec3<f32>(0.78, 0.34, 0.36), axis_x * 0.65);
    color = mix(color, vec3<f32>(0.34, 0.56, 0.85), axis_z * 0.65);

    let alpha = line * fade * 0.24;
    if alpha < 0.003 {
        discard;
    }
    return vec4<f32>(color * alpha, alpha);
}
"#;

const MODEL_SHADER: &str = r#"
struct Scene {
    view_proj: mat4x4<f32>,
    camera_pos: vec4<f32>,
    params: vec4<f32>,
};

struct Material {
    base_color: vec4<f32>,
    pbr: vec4<f32>,
};

@group(0) @binding(0) var<uniform> scene: Scene;
@group(1) @binding(0) var<uniform> material: Material;
@group(1) @binding(1) var base_tex: texture_2d<f32>;
@group(1) @binding(2) var base_sampler: sampler;

struct VsIn {
    @location(0) position: vec3<f32>,
    @location(1) normal: vec3<f32>,
    @location(2) uv: vec2<f32>,
    @location(3) bary: vec3<f32>,
    @location(4) color: vec4<f32>,
};

struct VsOut {
    @builtin(position) clip_pos: vec4<f32>,
    @location(0) world_pos: vec3<f32>,
    @location(1) normal: vec3<f32>,
    @location(2) uv: vec2<f32>,
    @location(3) bary: vec3<f32>,
    @location(4) color: vec4<f32>,
};

@vertex
fn vs_main(in: VsIn) -> VsOut {
    var out: VsOut;
    out.clip_pos = scene.view_proj * vec4<f32>(in.position, 1.0);
    out.world_pos = in.position;
    out.normal = in.normal;
    out.uv = in.uv;
    out.bary = in.bary;
    out.color = in.color;
    return out;
}

const PI: f32 = 3.14159265359;

fn srgb_to_linear(c: vec3<f32>) -> vec3<f32> {
    return pow(max(c, vec3<f32>(0.0)), vec3<f32>(2.2));
}

fn linear_to_srgb(c: vec3<f32>) -> vec3<f32> {
    return pow(clamp(c, vec3<f32>(0.0), vec3<f32>(1.0)), vec3<f32>(1.0 / 2.2));
}

fn aces_tonemap(x: vec3<f32>) -> vec3<f32> {
    let a = 2.51;
    let b = 0.03;
    let c = 2.43;
    let d = 0.59;
    let e = 0.14;
    return clamp((x * (a * x + b)) / (x * (c * x + d) + e), vec3<f32>(0.0), vec3<f32>(1.0));
}

fn distribution_ggx(ndh: f32, roughness: f32) -> f32 {
    let a = roughness * roughness;
    let a2 = a * a;
    let denom = ndh * ndh * (a2 - 1.0) + 1.0;
    return a2 / max(PI * denom * denom, 1e-5);
}

fn geometry_smith(ndv: f32, ndl: f32, roughness: f32) -> f32 {
    let r = roughness + 1.0;
    let k = (r * r) / 8.0;
    let gv = ndv / max(ndv * (1.0 - k) + k, 1e-5);
    let gl = ndl / max(ndl * (1.0 - k) + k, 1e-5);
    return gv * gl;
}

fn fresnel_schlick(cos_theta: f32, f0: vec3<f32>) -> vec3<f32> {
    return f0 + (vec3<f32>(1.0) - f0) * pow(clamp(1.0 - cos_theta, 0.0, 1.0), 5.0);
}

fn shade_light(
    n: vec3<f32>,
    v: vec3<f32>,
    l: vec3<f32>,
    radiance: vec3<f32>,
    albedo: vec3<f32>,
    metallic: f32,
    roughness: f32,
    f0: vec3<f32>,
) -> vec3<f32> {
    let ndl = max(dot(n, l), 0.0);
    if ndl <= 0.0 {
        return vec3<f32>(0.0);
    }
    let ndv = max(dot(n, v), 0.001);
    let h = normalize(v + l);
    let ndh = max(dot(n, h), 0.0);
    let hdv = max(dot(h, v), 0.0);

    let ndf = distribution_ggx(ndh, roughness);
    let g = geometry_smith(ndv, ndl, roughness);
    let f = fresnel_schlick(hdv, f0);

    let spec = (ndf * g * f) / max(4.0 * ndv * ndl, 1e-4);
    let kd = (vec3<f32>(1.0) - f) * (1.0 - metallic);
    return (kd * albedo / PI + spec) * radiance * ndl;
}

@fragment
fn fs_main(in: VsOut, @builtin(front_facing) front: bool) -> @location(0) vec4<f32> {
    var n = normalize(in.normal);
    if !front {
        n = -n;
    }
    let v = normalize(scene.camera_pos.xyz - in.world_pos);
    let mode = i32(round(scene.params.x));

    // Studio three-point lighting directions
    let key_dir = normalize(vec3<f32>(2.4, 3.6, 2.8));
    let fill_dir = normalize(vec3<f32>(-2.8, 1.4, 1.6));
    let rim_dir = normalize(vec3<f32>(-0.8, 2.2, -3.2));

    let key_col = vec3<f32>(2.55, 2.48, 2.38);
    let fill_col = vec3<f32>(0.92, 1.04, 1.24);
    let rim_col = vec3<f32>(1.20, 1.32, 1.55);

    if mode == 2 {
        // Antialiased barycentric wireframe over dark shaded silhouette
        let d = fwidth(in.bary);
        let a3 = smoothstep(vec3<f32>(0.0), d * 1.35, in.bary);
        let edge = 1.0 - min(min(a3.x, a3.y), a3.z);
        let ndl = max(dot(n, key_dir), 0.0) * 0.55 + max(dot(n, fill_dir), 0.0) * 0.25 + 0.18;
        let base_col = vec3<f32>(0.11, 0.13, 0.17) * (0.65 + ndl * 0.65);
        let wire_col = vec3<f32>(0.56, 0.78, 1.0);
        let out_col = mix(base_col, wire_col, edge);
        return vec4<f32>(clamp(out_col, vec3<f32>(0.0), vec3<f32>(1.0)), 1.0);
    }

    var albedo: vec3<f32>;
    var metallic: f32;
    var roughness: f32;

    if mode == 1 {
        // Sculptor's warm matte clay
        albedo = vec3<f32>(0.76, 0.73, 0.69);
        metallic = 0.02;
        roughness = 0.68;
    } else {
        let sampled = textureSample(base_tex, base_sampler, in.uv);
        let tex_rgb = select(vec3<f32>(1.0), srgb_to_linear(sampled.rgb), material.pbr.z > 0.5);
        albedo = material.base_color.rgb * in.color.rgb * tex_rgb;
        metallic = clamp(material.pbr.x, 0.0, 1.0);
        roughness = clamp(material.pbr.y, 0.05, 1.0);
    }

    let f0 = mix(vec3<f32>(0.04), albedo, metallic);
    var lo = vec3<f32>(0.0);
    lo += shade_light(n, v, key_dir, key_col, albedo, metallic, roughness, f0);
    lo += shade_light(n, v, fill_dir, fill_col, albedo, metallic, roughness, f0);
    lo += shade_light(n, v, rim_dir, rim_col, albedo, metallic, roughness, f0);

    // Studio hemisphere ambient IBL + subtle fresnel reflection
    let sky = vec3<f32>(0.34, 0.39, 0.48);
    let ground = vec3<f32>(0.12, 0.12, 0.14);
    let hemi = mix(ground, sky, n.y * 0.5 + 0.5);
    let ndv = max(dot(n, v), 0.0);
    let f_env = fresnel_schlick(ndv, f0);
    let spec_env = mix(sky * 0.9, vec3<f32>(0.95, 0.97, 1.0), 1.0 - roughness) * f_env * (1.0 - roughness * 0.65);
    let diffuse_env = hemi * albedo * (1.0 - metallic) * 0.52;

    let color_lin = lo + diffuse_env + spec_env * 0.55;
    let mapped = aces_tonemap(color_lin * 1.08);
    let srgb = linear_to_srgb(mapped);
    return vec4<f32>(srgb, 1.0);
}
"#;

// ---------------------------------------------------------------------------
// GPU resources & GpuRenderer implementation
// ---------------------------------------------------------------------------

struct GpuSubmesh {
    vertex_offset: u32,
    vertex_count: u32,
    bind_group: wgpu::BindGroup,
}

struct GpuLoadedModel {
    vertex_buffer: wgpu::Buffer,
    submeshes: Vec<GpuSubmesh>,
    floor_y: f32,
}

struct PipelineBundle {
    format: wgpu::TextureFormat,
    bg_pipeline: wgpu::RenderPipeline,
    grid_pipeline: wgpu::RenderPipeline,
    model_pipeline: wgpu::RenderPipeline,
}

struct Attachments {
    width: u32,
    height: u32,
    format: wgpu::TextureFormat,
    msaa_view: wgpu::TextureView,
    depth_view: wgpu::TextureView,
}

pub struct ModelGpuRenderer {
    // Props driven from TSX
    src: String,
    mode: u32,
    yaw_deg: f32,
    pitch_deg: f32,
    zoom: f32,
    pan_x: f32,
    pan_y: f32,
    src_dirty: bool,

    // Shared device resources
    scene_buffer: Option<wgpu::Buffer>,
    scene_bgl: Option<wgpu::BindGroupLayout>,
    scene_bg: Option<wgpu::BindGroup>,
    material_bgl: Option<wgpu::BindGroupLayout>,
    sampler: Option<wgpu::Sampler>,
    white_view: Option<wgpu::TextureView>,
    bg_shader: Option<wgpu::ShaderModule>,
    grid_shader: Option<wgpu::ShaderModule>,
    model_shader: Option<wgpu::ShaderModule>,

    pipelines: Option<PipelineBundle>,
    attachments: Option<Attachments>,
    loaded: Option<GpuLoadedModel>,
    last_error: Option<String>,
    pending_status_emit: bool,
    loaded_stats: ModelStats,
}

impl ModelGpuRenderer {
    pub fn new() -> Self {
        Self {
            src: String::new(),
            mode: 0,
            yaw_deg: 32.0,
            pitch_deg: 22.0,
            zoom: 1.0,
            pan_x: 0.0,
            pan_y: 0.0,
            src_dirty: false,
            scene_buffer: None,
            scene_bgl: None,
            scene_bg: None,
            material_bgl: None,
            sampler: None,
            white_view: None,
            bg_shader: None,
            grid_shader: None,
            model_shader: None,
            pipelines: None,
            attachments: None,
            loaded: None,
            last_error: None,
            pending_status_emit: false,
            loaded_stats: ModelStats::default(),
        }
    }

    fn ensure_pipelines(&mut self, device: &wgpu::Device, format: wgpu::TextureFormat) {
        if self.pipelines.as_ref().is_some_and(|p| p.format == format) {
            return;
        }
        let (
            Some(scene_bgl),
            Some(material_bgl),
            Some(bg_shader),
            Some(grid_shader),
            Some(model_shader),
        ) = (
            &self.scene_bgl,
            &self.material_bgl,
            &self.bg_shader,
            &self.grid_shader,
            &self.model_shader,
        )
        else {
            return;
        };

        let bg_layout = device.create_pipeline_layout(&wgpu::PipelineLayoutDescriptor {
            label: Some("curio-bg-layout"),
            bind_group_layouts: &[Some(scene_bgl)],
            immediate_size: 0,
        });
        let bg_pipeline = device.create_render_pipeline(&wgpu::RenderPipelineDescriptor {
            label: Some("curio-bg-pipeline"),
            layout: Some(&bg_layout),
            vertex: wgpu::VertexState {
                module: bg_shader,
                entry_point: Some("vs_main"),
                compilation_options: Default::default(),
                buffers: &[],
            },
            primitive: wgpu::PrimitiveState::default(),
            depth_stencil: Some(wgpu::DepthStencilState {
                format: wgpu::TextureFormat::Depth32Float,
                depth_write_enabled: Some(false),
                depth_compare: Some(wgpu::CompareFunction::Always),
                stencil: Default::default(),
                bias: Default::default(),
            }),
            multisample: wgpu::MultisampleState {
                count: MSAA_SAMPLES,
                mask: !0,
                alpha_to_coverage_enabled: false,
            },
            fragment: Some(wgpu::FragmentState {
                module: bg_shader,
                entry_point: Some("fs_main"),
                compilation_options: Default::default(),
                targets: &[Some(wgpu::ColorTargetState {
                    format,
                    blend: None,
                    write_mask: wgpu::ColorWrites::ALL,
                })],
            }),
            multiview_mask: None,
            cache: None,
        });

        let grid_pipeline = device.create_render_pipeline(&wgpu::RenderPipelineDescriptor {
            label: Some("curio-grid-pipeline"),
            layout: Some(&bg_layout),
            vertex: wgpu::VertexState {
                module: grid_shader,
                entry_point: Some("vs_main"),
                compilation_options: Default::default(),
                buffers: &[],
            },
            primitive: wgpu::PrimitiveState {
                cull_mode: None,
                ..Default::default()
            },
            depth_stencil: Some(wgpu::DepthStencilState {
                format: wgpu::TextureFormat::Depth32Float,
                depth_write_enabled: Some(false),
                depth_compare: Some(wgpu::CompareFunction::LessEqual),
                stencil: Default::default(),
                bias: Default::default(),
            }),
            multisample: wgpu::MultisampleState {
                count: MSAA_SAMPLES,
                mask: !0,
                alpha_to_coverage_enabled: false,
            },
            fragment: Some(wgpu::FragmentState {
                module: grid_shader,
                entry_point: Some("fs_main"),
                compilation_options: Default::default(),
                targets: &[Some(wgpu::ColorTargetState {
                    format,
                    blend: Some(wgpu::BlendState::PREMULTIPLIED_ALPHA_BLENDING),
                    write_mask: wgpu::ColorWrites::ALL,
                })],
            }),
            multiview_mask: None,
            cache: None,
        });

        let model_layout = device.create_pipeline_layout(&wgpu::PipelineLayoutDescriptor {
            label: Some("curio-model-layout"),
            bind_group_layouts: &[Some(scene_bgl), Some(material_bgl)],
            immediate_size: 0,
        });
        let vertex_attrs = [
            wgpu::VertexAttribute {
                offset: 0,
                shader_location: 0,
                format: wgpu::VertexFormat::Float32x3,
            },
            wgpu::VertexAttribute {
                offset: 12,
                shader_location: 1,
                format: wgpu::VertexFormat::Float32x3,
            },
            wgpu::VertexAttribute {
                offset: 24,
                shader_location: 2,
                format: wgpu::VertexFormat::Float32x2,
            },
            wgpu::VertexAttribute {
                offset: 32,
                shader_location: 3,
                format: wgpu::VertexFormat::Float32x3,
            },
            wgpu::VertexAttribute {
                offset: 44,
                shader_location: 4,
                format: wgpu::VertexFormat::Float32x4,
            },
        ];
        let model_pipeline = device.create_render_pipeline(&wgpu::RenderPipelineDescriptor {
            label: Some("curio-model-pipeline"),
            layout: Some(&model_layout),
            vertex: wgpu::VertexState {
                module: model_shader,
                entry_point: Some("vs_main"),
                compilation_options: Default::default(),
                buffers: &[Some(wgpu::VertexBufferLayout {
                    array_stride: std::mem::size_of::<ModelVertex>() as wgpu::BufferAddress,
                    step_mode: wgpu::VertexStepMode::Vertex,
                    attributes: &vertex_attrs,
                })],
            },
            primitive: wgpu::PrimitiveState {
                topology: wgpu::PrimitiveTopology::TriangleList,
                cull_mode: None,
                ..Default::default()
            },
            depth_stencil: Some(wgpu::DepthStencilState {
                format: wgpu::TextureFormat::Depth32Float,
                depth_write_enabled: Some(true),
                depth_compare: Some(wgpu::CompareFunction::LessEqual),
                stencil: Default::default(),
                bias: Default::default(),
            }),
            multisample: wgpu::MultisampleState {
                count: MSAA_SAMPLES,
                mask: !0,
                alpha_to_coverage_enabled: false,
            },
            fragment: Some(wgpu::FragmentState {
                module: model_shader,
                entry_point: Some("fs_main"),
                compilation_options: Default::default(),
                targets: &[Some(wgpu::ColorTargetState {
                    format,
                    blend: None,
                    write_mask: wgpu::ColorWrites::ALL,
                })],
            }),
            multiview_mask: None,
            cache: None,
        });

        self.pipelines = Some(PipelineBundle {
            format,
            bg_pipeline,
            grid_pipeline,
            model_pipeline,
        });
    }

    fn ensure_attachments(
        &mut self,
        device: &wgpu::Device,
        width: u32,
        height: u32,
        format: wgpu::TextureFormat,
    ) {
        if self.attachments.as_ref().is_some_and(|a| {
            a.width == width && a.height == height && a.format == format
        }) {
            return;
        }
        let extent = wgpu::Extent3d {
            width: width.max(1),
            height: height.max(1),
            depth_or_array_layers: 1,
        };
        let msaa_tex = device.create_texture(&wgpu::TextureDescriptor {
            label: Some("curio-msaa"),
            size: extent,
            mip_level_count: 1,
            sample_count: MSAA_SAMPLES,
            dimension: wgpu::TextureDimension::D2,
            format,
            usage: wgpu::TextureUsages::RENDER_ATTACHMENT,
            view_formats: &[],
        });
        let depth_tex = device.create_texture(&wgpu::TextureDescriptor {
            label: Some("curio-depth"),
            size: extent,
            mip_level_count: 1,
            sample_count: MSAA_SAMPLES,
            dimension: wgpu::TextureDimension::D2,
            format: wgpu::TextureFormat::Depth32Float,
            usage: wgpu::TextureUsages::RENDER_ATTACHMENT,
            view_formats: &[],
        });
        self.attachments = Some(Attachments {
            width,
            height,
            format,
            msaa_view: msaa_tex.create_view(&Default::default()),
            depth_view: depth_tex.create_view(&Default::default()),
        });
    }

    fn upload_model_if_dirty(&mut self, device: &wgpu::Device, queue: &wgpu::Queue) {
        if !self.src_dirty {
            return;
        }
        self.src_dirty = false;
        self.loaded = None;
        self.last_error = None;
        self.loaded_stats = ModelStats::default();
        self.pending_status_emit = true;

        if self.src.trim().is_empty() {
            self.attachments = None;
            return;
        }

        let (Some(material_bgl), Some(sampler), Some(white_view)) =
            (&self.material_bgl, &self.sampler, &self.white_view)
        else {
            return;
        };

        let parsed = match load_cached_model(&self.src) {
            Ok(m) => m,
            Err(err) => {
                self.last_error = Some(err);
                return;
            }
        };

        let vbytes = bytemuck::cast_slice(&parsed.vertices);
        let vertex_buffer = device.create_buffer(&wgpu::BufferDescriptor {
            label: Some("curio-model-vb"),
            size: (vbytes.len() as u64).max(4),
            usage: wgpu::BufferUsages::VERTEX | wgpu::BufferUsages::COPY_DST,
            mapped_at_creation: false,
        });
        if !vbytes.is_empty() {
            queue.write_buffer(&vertex_buffer, 0, vbytes);
        }

        // Upload embedded textures
        let max_dim = device.limits().max_texture_dimension_2d.min(4096);
        let mut gpu_tex_views: Vec<Option<wgpu::TextureView>> =
            Vec::with_capacity(parsed.textures.len());
        for tex in &parsed.textures {
            if tex.width == 0
                || tex.height == 0
                || tex.width > max_dim
                || tex.height > max_dim
                || tex.rgba.len() != (tex.width * tex.height * 4) as usize
            {
                gpu_tex_views.push(None);
                continue;
            }
            let size = wgpu::Extent3d {
                width: tex.width,
                height: tex.height,
                depth_or_array_layers: 1,
            };
            let gpu_tex = device.create_texture(&wgpu::TextureDescriptor {
                label: Some("curio-model-tex"),
                size,
                mip_level_count: 1,
                sample_count: 1,
                dimension: wgpu::TextureDimension::D2,
                format: wgpu::TextureFormat::Rgba8Unorm,
                usage: wgpu::TextureUsages::TEXTURE_BINDING | wgpu::TextureUsages::COPY_DST,
                view_formats: &[],
            });
            queue.write_texture(
                wgpu::TexelCopyTextureInfo {
                    texture: &gpu_tex,
                    mip_level: 0,
                    origin: wgpu::Origin3d::ZERO,
                    aspect: wgpu::TextureAspect::All,
                },
                &tex.rgba,
                wgpu::TexelCopyBufferLayout {
                    offset: 0,
                    bytes_per_row: Some(4 * tex.width),
                    rows_per_image: Some(tex.height),
                },
                size,
            );
            gpu_tex_views.push(Some(gpu_tex.create_view(&Default::default())));
        }

        let mut submeshes = Vec::with_capacity(parsed.submeshes.len());
        for sm in &parsed.submeshes {
            let tex_view = sm
                .texture_index
                .and_then(|i| gpu_tex_views.get(i))
                .and_then(|v| v.as_ref());
            let has_tex = if tex_view.is_some() { 1.0 } else { 0.0 };
            let mat_uniform = MaterialUniforms {
                base_color: sm.base_color,
                pbr: [sm.metallic, sm.roughness, has_tex, 0.0],
            };
            let mat_buf = device.create_buffer(&wgpu::BufferDescriptor {
                label: Some("curio-mat-ub"),
                size: std::mem::size_of::<MaterialUniforms>() as u64,
                usage: wgpu::BufferUsages::UNIFORM | wgpu::BufferUsages::COPY_DST,
                mapped_at_creation: false,
            });
            queue.write_buffer(&mat_buf, 0, bytemuck::bytes_of(&mat_uniform));

            let bg = device.create_bind_group(&wgpu::BindGroupDescriptor {
                label: Some("curio-mat-bg"),
                layout: material_bgl,
                entries: &[
                    wgpu::BindGroupEntry {
                        binding: 0,
                        resource: mat_buf.as_entire_binding(),
                    },
                    wgpu::BindGroupEntry {
                        binding: 1,
                        resource: wgpu::BindingResource::TextureView(tex_view.unwrap_or(white_view)),
                    },
                    wgpu::BindGroupEntry {
                        binding: 2,
                        resource: wgpu::BindingResource::Sampler(sampler),
                    },
                ],
            });
            submeshes.push(GpuSubmesh {
                vertex_offset: sm.vertex_offset,
                vertex_count: sm.vertex_count,
                bind_group: bg,
            });
        }

        self.loaded_stats = parsed.stats.clone();
        self.loaded = Some(GpuLoadedModel {
            vertex_buffer,
            submeshes,
            floor_y: parsed.floor_y,
        });
    }
}

impl GpuRenderer for ModelGpuRenderer {
    fn prepare(&mut self, cx: &GpuContext<'_>) {
        let device = cx.device();
        let queue = cx.queue();

        let scene_buffer = device.create_buffer(&wgpu::BufferDescriptor {
            label: Some("curio-scene-ub"),
            size: std::mem::size_of::<SceneUniforms>() as u64,
            usage: wgpu::BufferUsages::UNIFORM | wgpu::BufferUsages::COPY_DST,
            mapped_at_creation: false,
        });
        let scene_bgl = device.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
            label: Some("curio-scene-bgl"),
            entries: &[wgpu::BindGroupLayoutEntry {
                binding: 0,
                visibility: wgpu::ShaderStages::VERTEX_FRAGMENT,
                ty: wgpu::BindingType::Buffer {
                    ty: wgpu::BufferBindingType::Uniform,
                    has_dynamic_offset: false,
                    min_binding_size: None,
                },
                count: None,
            }],
        });
        let scene_bg = device.create_bind_group(&wgpu::BindGroupDescriptor {
            label: Some("curio-scene-bg"),
            layout: &scene_bgl,
            entries: &[wgpu::BindGroupEntry {
                binding: 0,
                resource: scene_buffer.as_entire_binding(),
            }],
        });

        let material_bgl = device.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
            label: Some("curio-mat-bgl"),
            entries: &[
                wgpu::BindGroupLayoutEntry {
                    binding: 0,
                    visibility: wgpu::ShaderStages::FRAGMENT,
                    ty: wgpu::BindingType::Buffer {
                        ty: wgpu::BufferBindingType::Uniform,
                        has_dynamic_offset: false,
                        min_binding_size: None,
                    },
                    count: None,
                },
                wgpu::BindGroupLayoutEntry {
                    binding: 1,
                    visibility: wgpu::ShaderStages::FRAGMENT,
                    ty: wgpu::BindingType::Texture {
                        sample_type: wgpu::TextureSampleType::Float { filterable: true },
                        view_dimension: wgpu::TextureViewDimension::D2,
                        multisampled: false,
                    },
                    count: None,
                },
                wgpu::BindGroupLayoutEntry {
                    binding: 2,
                    visibility: wgpu::ShaderStages::FRAGMENT,
                    ty: wgpu::BindingType::Sampler(wgpu::SamplerBindingType::Filtering),
                    count: None,
                },
            ],
        });

        let sampler = device.create_sampler(&wgpu::SamplerDescriptor {
            label: Some("curio-linear-sampler"),
            address_mode_u: wgpu::AddressMode::Repeat,
            address_mode_v: wgpu::AddressMode::Repeat,
            address_mode_w: wgpu::AddressMode::Repeat,
            mag_filter: wgpu::FilterMode::Linear,
            min_filter: wgpu::FilterMode::Linear,
            mipmap_filter: wgpu::MipmapFilterMode::Linear,
            ..Default::default()
        });

        let white_tex = device.create_texture(&wgpu::TextureDescriptor {
            label: Some("curio-white-1x1"),
            size: wgpu::Extent3d {
                width: 1,
                height: 1,
                depth_or_array_layers: 1,
            },
            mip_level_count: 1,
            sample_count: 1,
            dimension: wgpu::TextureDimension::D2,
            format: wgpu::TextureFormat::Rgba8Unorm,
            usage: wgpu::TextureUsages::TEXTURE_BINDING | wgpu::TextureUsages::COPY_DST,
            view_formats: &[],
        });
        queue.write_texture(
            wgpu::TexelCopyTextureInfo {
                texture: &white_tex,
                mip_level: 0,
                origin: wgpu::Origin3d::ZERO,
                aspect: wgpu::TextureAspect::All,
            },
            &[255, 255, 255, 255],
            wgpu::TexelCopyBufferLayout {
                offset: 0,
                bytes_per_row: Some(4),
                rows_per_image: Some(1),
            },
            wgpu::Extent3d {
                width: 1,
                height: 1,
                depth_or_array_layers: 1,
            },
        );

        self.scene_buffer = Some(scene_buffer);
        self.scene_bgl = Some(scene_bgl);
        self.scene_bg = Some(scene_bg);
        self.material_bgl = Some(material_bgl);
        self.sampler = Some(sampler);
        self.white_view = Some(white_tex.create_view(&Default::default()));
        self.bg_shader = Some(device.create_shader_module(wgpu::ShaderModuleDescriptor {
            label: Some("curio-bg-wgsl"),
            source: wgpu::ShaderSource::Wgsl(BG_SHADER.into()),
        }));
        self.grid_shader = Some(device.create_shader_module(wgpu::ShaderModuleDescriptor {
            label: Some("curio-grid-wgsl"),
            source: wgpu::ShaderSource::Wgsl(GRID_SHADER.into()),
        }));
        self.model_shader = Some(device.create_shader_module(wgpu::ShaderModuleDescriptor {
            label: Some("curio-model-wgsl"),
            source: wgpu::ShaderSource::Wgsl(MODEL_SHADER.into()),
        }));
        if !self.src.is_empty() {
            self.src_dirty = true;
        }
    }

    fn set_prop(&mut self, name: &str, value: Option<&JsonValue>) {
        match name {
            "src" => {
                let next = value
                    .and_then(|v| v.as_str())
                    .map(clean_path)
                    .unwrap_or_default();
                if next != self.src {
                    self.src = next;
                    self.src_dirty = true;
                }
            }
            "mode" => {
                let m = value.and_then(|v| v.as_str()).unwrap_or("pbr");
                self.mode = match m {
                    "clay" => 1,
                    "wireframe" => 2,
                    _ => 0,
                };
            }
            "yaw" => {
                if let Some(v) = value.and_then(|v| v.as_f64()) {
                    self.yaw_deg = v as f32;
                }
            }
            "pitch" => {
                if let Some(v) = value.and_then(|v| v.as_f64()) {
                    self.pitch_deg = (v as f32).clamp(-86.0, 86.0);
                }
            }
            "zoom" => {
                if let Some(v) = value.and_then(|v| v.as_f64()) {
                    self.zoom = (v as f32).clamp(0.25, 6.0);
                }
            }
            "panX" => {
                if let Some(v) = value.and_then(|v| v.as_f64()) {
                    self.pan_x = (v as f32).clamp(-3.0, 3.0);
                }
            }
            "panY" => {
                if let Some(v) = value.and_then(|v| v.as_f64()) {
                    self.pan_y = (v as f32).clamp(-3.0, 3.0);
                }
            }
            _ => {}
        }
    }

    fn render(&mut self, frame: &mut GpuFrame<'_>) {
        let width = frame.width();
        let height = frame.height();
        if width == 0 || height == 0 {
            return;
        }
        let format = frame.format();
        self.ensure_pipelines(frame.device(), format);
        self.ensure_attachments(frame.device(), width, height, format);
        self.upload_model_if_dirty(frame.device(), frame.queue());

        if self.pending_status_emit {
            self.pending_status_emit = false;
            frame.emit(
                "status",
                serde_json::json!({
                    "ok": self.last_error.is_none() && self.loaded.is_some(),
                    "error": self.last_error.clone().unwrap_or_default(),
                    "triangles": self.loaded_stats.triangles,
                    "vertices": self.loaded_stats.vertices,
                    "meshes": self.loaded_stats.meshes,
                }),
            );
        }

        let (Some(pipelines), Some(attachments), Some(scene_buf), Some(scene_bg)) = (
            &self.pipelines,
            &self.attachments,
            &self.scene_buffer,
            &self.scene_bg,
        ) else {
            return;
        };

        let aspect = (width as f32) / (height as f32).max(1.0);
        let yaw = self.yaw_deg.to_radians();
        let pitch = self.pitch_deg.to_radians();
        let dist = 2.85 / self.zoom.max(0.25);
        let eye_offset = [
            dist * pitch.cos() * yaw.sin(),
            dist * pitch.sin(),
            dist * pitch.cos() * yaw.cos(),
        ];

        // Camera-relative pan in view right/up plane
        let forward = v3_norm(v3_scale(eye_offset, -1.0));
        let right = v3_norm(v3_cross(forward, [0.0, 1.0, 0.0]));
        let up = v3_cross(right, forward);
        let target = v3_add(v3_scale(right, self.pan_x), v3_scale(up, self.pan_y));
        let eye = v3_add(target, eye_offset);

        let view = mat4_look_at_rh(eye, target, [0.0, 1.0, 0.0]);
        let proj = mat4_perspective_rh(40.0f32.to_radians(), aspect, 0.02, 100.0);
        let view_proj = mat4_mul(proj, view);
        let floor_y = self.loaded.as_ref().map(|m| m.floor_y).unwrap_or(-0.5);

        let uniform = SceneUniforms {
            view_proj,
            camera_pos: [eye[0], eye[1], eye[2], 1.0],
            params: [
                self.mode as f32,
                floor_y,
                frame.time().as_secs_f32(),
                aspect,
            ],
        };
        frame
            .queue()
            .write_buffer(scene_buf, 0, bytemuck::bytes_of(&uniform));

        let target_view = frame.target().clone();
        let mut rpass = frame.encoder().begin_render_pass(&wgpu::RenderPassDescriptor {
            label: Some("curio-model-pass"),
            color_attachments: &[Some(wgpu::RenderPassColorAttachment {
                view: &attachments.msaa_view,
                depth_slice: None,
                resolve_target: Some(&target_view),
                ops: wgpu::Operations {
                    load: wgpu::LoadOp::Clear(wgpu::Color {
                        r: 0.068,
                        g: 0.075,
                        b: 0.095,
                        a: 1.0,
                    }),
                    store: wgpu::StoreOp::Discard,
                },
            })],
            depth_stencil_attachment: Some(wgpu::RenderPassDepthStencilAttachment {
                view: &attachments.depth_view,
                depth_ops: Some(wgpu::Operations {
                    load: wgpu::LoadOp::Clear(1.0),
                    store: wgpu::StoreOp::Discard,
                }),
                stencil_ops: None,
            }),
            timestamp_writes: None,
            occlusion_query_set: None,
            multiview_mask: None,
        });

        // 1. Studio radial backdrop
        rpass.set_pipeline(&pipelines.bg_pipeline);
        rpass.set_bind_group(0, scene_bg, &[]);
        rpass.draw(0..3, 0..1);

        // 2. Subtle reference floor grid
        rpass.set_pipeline(&pipelines.grid_pipeline);
        rpass.set_bind_group(0, scene_bg, &[]);
        rpass.draw(0..6, 0..1);

        // 3. 3D model submeshes
        if let Some(model) = &self.loaded {
            rpass.set_pipeline(&pipelines.model_pipeline);
            rpass.set_bind_group(0, scene_bg, &[]);
            rpass.set_vertex_buffer(0, model.vertex_buffer.slice(..));
            for sm in &model.submeshes {
                rpass.set_bind_group(1, &sm.bind_group, &[]);
                rpass.draw(sm.vertex_offset..(sm.vertex_offset + sm.vertex_count), 0..1);
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_and_normalizes_obj_tetrahedron() {
        let dir = std::env::temp_dir().join("curio_model_test");
        let _ = fs::create_dir_all(&dir);
        let obj_path = dir.join("tetra.obj");
        fs::write(
            &obj_path,
            "o Tetra\nv 0 0 0\nv 10 0 0\nv 0 10 0\nv 0 0 10\nf 1 2 3\nf 1 2 4\nf 2 3 4\nf 3 1 4\n",
        )
        .unwrap();
        let parsed = parse_model_file(&obj_path).expect("parse obj");
        assert_eq!(parsed.stats.triangles, 4);
        assert_eq!(parsed.stats.vertices, 4);
        assert_eq!(parsed.stats.meshes, 1);
        for v in &parsed.vertices {
            let r = (v.position[0].powi(2) + v.position[1].powi(2) + v.position[2].powi(2)).sqrt();
            assert!(r <= 1.05, "normalized vertex out of unit sphere: {r}");
        }
        let _ = fs::remove_file(&obj_path);
    }

    #[test]
    fn parses_ascii_stl_triangle() {
        let dir = std::env::temp_dir().join("curio_model_test");
        let _ = fs::create_dir_all(&dir);
        let stl_path = dir.join("tri.stl");
        fs::write(
            &stl_path,
            "solid tri\nfacet normal 0 0 1\nouter loop\nvertex 0 0 0\nvertex 2 0 0\nvertex 0 2 0\nendloop\nendfacet\nendsolid tri\n",
        )
        .unwrap();
        let parsed = parse_model_file(&stl_path).expect("parse ascii stl");
        assert_eq!(parsed.stats.triangles, 1);
        assert_eq!(parsed.vertices.len(), 3);
        let _ = fs::remove_file(&stl_path);
    }
}

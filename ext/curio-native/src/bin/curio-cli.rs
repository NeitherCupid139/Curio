//! Standalone Curio MCP/CLI binary in Rust.
//! Shares the exact same `library.json` store as the NSH desktop app.
//! Usage:
//!   curio-cli mcp                 # stdio JSON-RPC 2.0 MCP Server
//!   curio-cli stats               # JSON library summary
//!   curio-cli list [query]        # List items (optional text filter)
//!   curio-cli search <query>      # Multi-field search
//!   curio-cli get <id>            # Single item details
//!   curio-cli folders             # List folders
//!   curio-cli folder-create <name>
//!   curio-cli folder-delete <id>
//!   curio-cli tags                # List tags with counts
//!   curio-cli import <path>       # Copy & register a local asset into the library
//!   curio-cli update <id> <json>  # Patch item fields (title, tags, folderIds, note, rating, favorite)
//!   curio-cli delete <id>         # Remove item by ID
//!   curio-cli mcp-config          # Print MCP client JSON snippet

use std::collections::BTreeMap;
use std::fs;
use std::io::{self, BufRead, Read, Write};
use std::path::{Path, PathBuf};

use serde_json::{json, Value};
use sha2::{Digest, Sha256};

fn library_path() -> PathBuf {
    #[cfg(target_os = "macos")]
    {
        if let Ok(home) = std::env::var("HOME") {
            return PathBuf::from(home).join("Library/Application Support/Curio/library.json");
        }
    }
    #[cfg(target_os = "windows")]
    {
        if let Ok(appdata) = std::env::var("APPDATA") {
            return PathBuf::from(appdata).join("Curio/library.json");
        }
    }
    if let Ok(xdg) = std::env::var("XDG_DATA_HOME") {
        return PathBuf::from(xdg).join("curio/library.json");
    }
    if let Ok(home) = std::env::var("HOME") {
        return PathBuf::from(home).join(".local/share/curio/library.json");
    }
    PathBuf::from("library.json")
}

fn load_state() -> Value {
    let p = library_path();
    fs::read_to_string(&p)
        .ok()
        .and_then(|s| serde_json::from_str::<Value>(&s).ok())
        .unwrap_or_else(|| json!({ "schemaVersion": 1, "libraryName": "Curio", "items": [], "folders": [] }))
}

fn save_state(state: &Value) -> io::Result<()> {
    let p = library_path();
    if let Some(parent) = p.parent() {
        fs::create_dir_all(parent)?;
    }
    let tmp = p.with_extension(format!("json.{}.{}.tmp", std::process::id(), chrono_stamp()));
    let raw = serde_json::to_string_pretty(state).unwrap_or_else(|_| "{}".to_owned());
    fs::write(&tmp, raw)?;
    fs::rename(tmp, p)
}

fn cmd_stats(state: &Value) -> Value {
    let items = state["items"].as_array().map(|a| a.len()).unwrap_or(0);
    let folders = state["folders"].as_array().map(|a| a.len()).unwrap_or(0);
    let mut tags = BTreeMap::<String, usize>::new();
    if let Some(arr) = state["items"].as_array() {
        for it in arr {
            if let Some(ts) = it["tags"].as_array() {
                for t in ts {
                    if let Some(s) = t.as_str() {
                        *tags.entry(s.to_owned()).or_insert(0) += 1;
                    }
                }
            }
        }
    }
    json!({
        "libraryPath": library_path(),
        "items": items,
        "folders": folders,
        "tags": tags.len(),
    })
}

fn filter_items(state: &Value, query: &str) -> Vec<Value> {
    let q = query.trim().to_ascii_lowercase();
    let Some(arr) = state["items"].as_array() else {
        return Vec::new();
    };
    arr.iter()
        .filter(|it| {
            if q.is_empty() {
                return true;
            }
            let hay = format!(
                "{} {} {} {}",
                it["title"].as_str().unwrap_or(""),
                it["summary"].as_str().unwrap_or(""),
                it["note"].as_str().unwrap_or(""),
                it["tags"]
                    .as_array()
                    .map(|ts| ts.iter().filter_map(|x| x.as_str()).collect::<Vec<_>>().join(" "))
                    .unwrap_or_default()
            )
            .to_ascii_lowercase();
            hay.contains(&q)
        })
        .cloned()
        .collect()
}

fn handle_tool_call(name: &str, args: &Value) -> Value {
    let mut state = load_state();
    match name {
        "curio_stats" => cmd_stats(&state),
        "curio_list" | "curio_search" => {
            let q = args["query"].as_str().unwrap_or("");
            json!({ "items": filter_items(&state, q) })
        }
        "curio_get" => {
            let id = args["id"].as_str().unwrap_or("");
            let found = state["items"]
                .as_array()
                .and_then(|a| a.iter().find(|it| it["id"].as_str() == Some(id)).cloned());
            json!({ "item": found })
        }
        "curio_folders" => json!({ "folders": state["folders"] }),
        "curio_folder_create" => {
            let fname = args["name"].as_str().unwrap_or("New Folder").trim().to_owned();
            let id = format!("fld_{}", chrono_stamp());
            let folder = json!({ "id": id, "name": fname, "icon": "folder", "color": "#5393FF", "source": "ai" });
            if let Some(arr) = state["folders"].as_array_mut() {
                arr.push(folder.clone());
            } else {
                state["folders"] = json!([folder.clone()]);
            }
            let ok = save_state(&state).is_ok();
            json!({ "ok": ok, "folder": folder })
        }
        "curio_folder_delete" => {
            let id = args["id"].as_str().unwrap_or("");
            let before = state["folders"].as_array().map(|a| a.len()).unwrap_or(0);
            if let Some(arr) = state["folders"].as_array_mut() {
                arr.retain(|f| f["id"].as_str() != Some(id));
            }
            if let Some(items) = state["items"].as_array_mut() {
                for it in items.iter_mut() {
                    if let Some(fids) = it["folderIds"].as_array_mut() {
                        fids.retain(|f| f.as_str() != Some(id));
                    }
                }
            }
            let after = state["folders"].as_array().map(|a| a.len()).unwrap_or(0);
            let _ = save_state(&state);
            json!({ "ok": after < before, "removed": before.saturating_sub(after) })
        }
        "curio_tags" => {
            let mut tags = BTreeMap::<String, usize>::new();
            if let Some(arr) = state["items"].as_array() {
                for it in arr {
                    if let Some(ts) = it["tags"].as_array() {
                        for t in ts {
                            if let Some(s) = t.as_str() {
                                *tags.entry(s.to_owned()).or_insert(0) += 1;
                            }
                        }
                    }
                }
            }
            json!({ "tags": tags })
        }
        "curio_delete" => {
            let id = args["id"].as_str().unwrap_or("");
            let before = state["items"].as_array().map(|a| a.len()).unwrap_or(0);
            if let Some(arr) = state["items"].as_array_mut() {
                arr.retain(|it| it["id"].as_str() != Some(id));
            }
            let after = state["items"].as_array().map(|a| a.len()).unwrap_or(0);
            let _ = save_state(&state);
            json!({ "ok": after < before, "removed": before.saturating_sub(after) })
        }
        "curio_import" => {
            let src = args["path"].as_str().unwrap_or("").trim();
            if src.is_empty() {
                return json!({ "ok": false, "error": "missing path" });
            }
            let src_path = Path::new(src);
            if !src_path.exists() {
                return json!({ "ok": false, "error": format!("file not found: {src}") });
            }
            let ext = src_path
                .extension()
                .map(|e| e.to_string_lossy().to_ascii_lowercase())
                .unwrap_or_else(|| "png".to_owned());
            let id = format!("ref_cli_{}", chrono_stamp());
            let root = library_path()
                .parent()
                .map(|p| p.to_path_buf())
                .unwrap_or_else(|| PathBuf::from("."));
            let media_dir = root.join("media");
            if fs::create_dir_all(&media_dir).is_err() {
                return json!({ "ok": false, "error": "failed to create media dir" });
            }
            let dst_path = media_dir.join(format!("{id}.{ext}"));
            if fs::copy(src_path, &dst_path).is_err() {
                return json!({ "ok": false, "error": "failed to copy asset" });
            }
            let size_bytes = fs::metadata(&dst_path).map(|m| m.len()).unwrap_or(0);
            let sha256 = sha256_file(&dst_path).unwrap_or_default();
            let title = args["title"]
                .as_str()
                .filter(|s| !s.trim().is_empty())
                .map(|s| s.to_owned())
                .unwrap_or_else(|| {
                    src_path
                        .file_stem()
                        .map(|s| s.to_string_lossy().into_owned())
                        .unwrap_or_else(|| id.clone())
                });
            let (kind, mime_type) = match ext.as_str() {
                "mp4" | "m4v" => ("video", "video/mp4"),
                "mov" => ("video", "video/quicktime"),
                "webm" => ("video", "video/webm"),
                "glb" => ("model", "model/gltf-binary"),
                "gltf" => ("model", "model/gltf+json"),
                "obj" => ("model", "model/obj"),
                "stl" => ("model", "model/stl"),
                "fig" => ("figma", "application/octet-stream"),
                "psd" => ("document", "image/vnd.adobe.photoshop"),
                "jpg" | "jpeg" => ("image", "image/jpeg"),
                "webp" => ("image", "image/webp"),
                "gif" => ("image", "image/gif"),
                "svg" => ("image", "image/svg+xml"),
                _ => ("image", "image/png"),
            };
            let uri = format!("file://{}", dst_path.to_string_lossy());
            let item = json!({
                "id": id,
                "title": title,
                "kind": kind,
                "format": ext.to_ascii_uppercase(),
                "mimeType": mime_type,
                "filePath": dst_path.to_string_lossy(),
                "previewUri": uri,
                "thumbUri": if kind == "image" { uri.clone() } else { String::new() },
                "sourceUrl": "",
                "width": 0,
                "height": 0,
                "sizeBytes": size_bytes,
                "sha256": sha256,
                "tags": args["tags"].as_array().cloned().unwrap_or_default(),
                "suggestedTags": [],
                "folderIds": args["folderIds"].as_array().cloned().unwrap_or_default(),
                "suggestedFolder": "",
                "rating": 0,
                "favorite": false,
                "note": args["note"].as_str().unwrap_or(""),
                "summary": "",
                "colors": [],
                "addedAt": iso_now_utc(),
                "reviewStatus": "pending",
                "importMode": "copy",
                "versions": []
            });
            if let Some(arr) = state["items"].as_array_mut() {
                arr.insert(0, item.clone());
            } else {
                state["items"] = json!([item.clone()]);
            }
            let ok = save_state(&state).is_ok();
            json!({ "ok": ok, "item": item })
        }
        "curio_update" => {
            let id = args["id"].as_str().unwrap_or("");
            let mut updated: Option<Value> = None;
            if let Some(arr) = state["items"].as_array_mut() {
                if let Some(it) = arr.iter_mut().find(|x| x["id"].as_str() == Some(id)) {
                    for key in ["title", "note", "summary", "reviewStatus"] {
                        if let Some(v) = args.get(key).and_then(|v| v.as_str()) {
                            it[key] = json!(v);
                        }
                    }
                    for key in ["tags", "folderIds"] {
                        if let Some(v) = args.get(key).and_then(|v| v.as_array()) {
                            it[key] = json!(v);
                        }
                    }
                    if let Some(r) = args.get("rating").and_then(|v| v.as_u64()) {
                        it["rating"] = json!(r.min(5));
                    }
                    if let Some(fav) = args.get("favorite").and_then(|v| v.as_bool()) {
                        it["favorite"] = json!(fav);
                    }
                    updated = Some(it.clone());
                }
            }
            if updated.is_some() {
                let ok = save_state(&state).is_ok();
                json!({ "ok": ok, "item": updated })
            } else {
                json!({ "ok": false, "error": format!("item not found: {id}") })
            }
        }
        _ => json!({ "error": format!("unknown tool: {name}") }),
    }
}

fn sha256_file(path: &Path) -> io::Result<String> {
    let mut f = fs::File::open(path)?;
    let mut hasher = Sha256::new();
    let mut buf = [0u8; 64 * 1024];
    loop {
        let n = f.read(&mut buf)?;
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

fn chrono_stamp() -> u128 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis())
        .unwrap_or(0)
}

fn iso_now_utc() -> String {
    let millis = chrono_stamp();
    let secs = (millis / 1000) as i64;
    let ms = (millis % 1000) as u32;
    let days = secs.div_euclid(86_400);
    let rem = secs.rem_euclid(86_400);
    let hh = rem / 3600;
    let mm = (rem % 3600) / 60;
    let ss = rem % 60;
    // Civil date from Unix epoch days (Howard Hinnant algorithm).
    let z = days + 719_468;
    let era = if z >= 0 { z } else { z - 146_096 } / 146_097;
    let doe = (z - era * 146_097) as u64;
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let y = (yoe as i64) + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    let year = if m <= 2 { y + 1 } else { y };
    format!("{year:04}-{m:02}-{d:02}T{hh:02}:{mm:02}:{ss:02}.{ms:03}Z")
}

fn run_mcp_stdio() {
    let stdin = io::stdin();
    let mut stdout = io::stdout();
    for line in stdin.lock().lines().map_while(Result::ok) {
        if line.trim().is_empty() {
            continue;
        }
        let Ok(req) = serde_json::from_str::<Value>(&line) else {
            continue;
        };
        let id = req.get("id").cloned().unwrap_or(Value::Null);
        let method = req["method"].as_str().unwrap_or("");
        let resp = match method {
            "initialize" => json!({
                "jsonrpc": "2.0",
                "id": id,
                "result": {
                    "protocolVersion": "2024-11-05",
                    "serverInfo": { "name": "curio-mcp", "version": "0.2.0" },
                    "capabilities": { "tools": {} }
                }
            }),
            "tools/list" => json!({
                "jsonrpc": "2.0",
                "id": id,
                "result": {
                    "tools": [
                        { "name": "curio_stats", "description": "Get Curio library statistics", "inputSchema": { "type": "object", "properties": {} } },
                        { "name": "curio_list", "description": "List reference assets", "inputSchema": { "type": "object", "properties": { "query": { "type": "string" } } } },
                        { "name": "curio_search", "description": "Search reference assets", "inputSchema": { "type": "object", "properties": { "query": { "type": "string" } } } },
                        { "name": "curio_get", "description": "Get a single asset by ID", "inputSchema": { "type": "object", "properties": { "id": { "type": "string" } }, "required": ["id"] } },
                        { "name": "curio_folders", "description": "List folders", "inputSchema": { "type": "object", "properties": {} } },
                        { "name": "curio_folder_create", "description": "Create a folder", "inputSchema": { "type": "object", "properties": { "name": { "type": "string" } }, "required": ["name"] } },
                        { "name": "curio_folder_delete", "description": "Delete a folder", "inputSchema": { "type": "object", "properties": { "id": { "type": "string" } }, "required": ["id"] } },
                        { "name": "curio_tags", "description": "List tags with counts", "inputSchema": { "type": "object", "properties": {} } },
                        { "name": "curio_import", "description": "Import a local file into the Curio library", "inputSchema": { "type": "object", "properties": { "path": { "type": "string" }, "title": { "type": "string" }, "tags": { "type": "array", "items": { "type": "string" } }, "folderIds": { "type": "array", "items": { "type": "string" } }, "note": { "type": "string" } }, "required": ["path"] } },
                        { "name": "curio_update", "description": "Update metadata of an existing item", "inputSchema": { "type": "object", "properties": { "id": { "type": "string" }, "title": { "type": "string" }, "tags": { "type": "array", "items": { "type": "string" } }, "folderIds": { "type": "array", "items": { "type": "string" } }, "note": { "type": "string" }, "summary": { "type": "string" }, "rating": { "type": "integer" }, "favorite": { "type": "boolean" }, "reviewStatus": { "type": "string" } }, "required": ["id"] } },
                        { "name": "curio_delete", "description": "Delete an item by ID", "inputSchema": { "type": "object", "properties": { "id": { "type": "string" } }, "required": ["id"] } }
                    ]
                }
            }),
            "tools/call" => {
                let tool = req["params"]["name"].as_str().unwrap_or("");
                let args = &req["params"]["arguments"];
                let out = handle_tool_call(tool, args);
                json!({
                    "jsonrpc": "2.0",
                    "id": id,
                    "result": {
                        "content": [{ "type": "text", "text": serde_json::to_string_pretty(&out).unwrap_or_default() }]
                    }
                })
            }
            _ if method.starts_with("notifications/") || id.is_null() => continue,
            _ => json!({
                "jsonrpc": "2.0",
                "id": id,
                "error": { "code": -32601, "message": format!("Method not found: {method}") }
            }),
        };
        let _ = writeln!(stdout, "{}", resp);
        let _ = stdout.flush();
    }
}

fn main() {
    let args: Vec<String> = std::env::args().collect();
    let cmd = args.get(1).map(|s| s.as_str()).unwrap_or("help");
    match cmd {
        "mcp" => run_mcp_stdio(),
        "stats" => println!("{}", serde_json::to_string_pretty(&cmd_stats(&load_state())).unwrap()),
        "list" | "search" => {
            let q = args.get(2).map(|s| s.as_str()).unwrap_or("");
            println!(
                "{}",
                serde_json::to_string_pretty(&json!({ "items": filter_items(&load_state(), q) })).unwrap()
            );
        }
        "get" => {
            let id = args.get(2).map(|s| s.as_str()).unwrap_or("");
            println!("{}", serde_json::to_string_pretty(&handle_tool_call("curio_get", &json!({ "id": id }))).unwrap());
        }
        "folders" => println!("{}", serde_json::to_string_pretty(&handle_tool_call("curio_folders", &json!({}))).unwrap()),
        "folder-create" => {
            let name = args.get(2).map(|s| s.as_str()).unwrap_or("New Folder");
            println!("{}", serde_json::to_string_pretty(&handle_tool_call("curio_folder_create", &json!({ "name": name }))).unwrap());
        }
        "folder-delete" => {
            let id = args.get(2).map(|s| s.as_str()).unwrap_or("");
            println!("{}", serde_json::to_string_pretty(&handle_tool_call("curio_folder_delete", &json!({ "id": id }))).unwrap());
        }
        "tags" => println!("{}", serde_json::to_string_pretty(&handle_tool_call("curio_tags", &json!({}))).unwrap()),
        "import" => {
            let path = args.get(2).map(|s| s.as_str()).unwrap_or("");
            println!("{}", serde_json::to_string_pretty(&handle_tool_call("curio_import", &json!({ "path": path }))).unwrap());
        }
        "update" => {
            let id = args.get(2).map(|s| s.as_str()).unwrap_or("");
            let patch_raw = args.get(3).map(|s| s.as_str()).unwrap_or("{}");
            let mut patch = serde_json::from_str::<Value>(patch_raw).unwrap_or_else(|_| json!({}));
            if let Some(obj) = patch.as_object_mut() {
                obj.insert("id".to_owned(), json!(id));
            }
            println!("{}", serde_json::to_string_pretty(&handle_tool_call("curio_update", &patch)).unwrap());
        }
        "delete" => {
            let id = args.get(2).map(|s| s.as_str()).unwrap_or("");
            println!("{}", serde_json::to_string_pretty(&handle_tool_call("curio_delete", &json!({ "id": id }))).unwrap());
        }
        "mcp-config" => {
            let exe = std::env::current_exe()
                .map(|p| p.to_string_lossy().into_owned())
                .unwrap_or_else(|_| "curio-cli".to_owned());
            println!(
                "{}",
                serde_json::to_string_pretty(&json!({
                    "mcpServers": {
                        "curio": {
                            "command": exe,
                            "args": ["mcp"]
                        }
                    }
                }))
                .unwrap()
            );
        }
        _ => {
            println!("curio-cli <mcp|stats|list|search|get|folders|folder-create|folder-delete|tags|import|update|delete|mcp-config>");
        }
    }
}

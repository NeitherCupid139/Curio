// [INPUT]: 依赖 rusqlite (bundled SQLite + FTS5)、serde/serde_json 与标准库文件系统
// [OUTPUT]: 导出 CurioDb（WAL + FTS5 trigram 索引库引擎、library.json 自动无损迁移、增量 upsert/delete/meta、分页查询、统计聚合、JSON 快照导出与合成压测库生成）
// [POS]: ext/curio-native 的持久化存储核心，供 lib.rs（桌面端 NSH 模块）与 bin/curio-cli.rs（独立 MCP/CLI）共享。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md

use std::collections::{BTreeMap, HashMap, HashSet};
use std::fs;
use std::path::{Path, PathBuf};

use rusqlite::{Connection, OptionalExtension, Transaction, params};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};

pub const DB_FILENAME: &str = "library.db";
pub const LEGACY_JSON_FILENAME: &str = "library.json";

#[derive(Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct QueryRequest {
    pub nav: Option<String>,
    pub search: Option<String>,
    pub format: Option<String>,
    pub aspect: Option<String>,
    pub min_rating: Option<i64>,
    pub tag: Option<String>,
    pub color_hex: Option<String>,
    pub sort_by: Option<String>,
    pub limit: Option<usize>,
    pub offset: Option<usize>,
}

#[derive(Debug, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NavStats {
    pub total: usize,
    pub uncategorized: usize,
    pub untagged: usize,
    pub pending: usize,
    pub duplicates: usize,
    pub folder_counts: HashMap<String, usize>,
    pub all_tags: Vec<String>,
}

pub fn db_path(root_dir: &Path) -> PathBuf {
    root_dir.join(DB_FILENAME)
}

pub fn legacy_json_path(root_dir: &Path) -> PathBuf {
    root_dir.join(LEGACY_JSON_FILENAME)
}

fn open_connection(root_dir: &Path) -> Result<Connection, String> {
    fs::create_dir_all(root_dir).map_err(|e| e.to_string())?;
    let path = db_path(root_dir);
    let conn = Connection::open(&path).map_err(|e| e.to_string())?;
    conn.busy_timeout(std::time::Duration::from_millis(5000))
        .map_err(|e| e.to_string())?;
    conn.execute_batch(
        "
        PRAGMA journal_mode = WAL;
        PRAGMA synchronous = NORMAL;
        PRAGMA temp_store = MEMORY;
        PRAGMA mmap_size = 4194304;
        PRAGMA cache_size = -2000;
        PRAGMA foreign_keys = OFF;
        ",
    )
    .map_err(|e| e.to_string())?;
    init_schema(&conn)?;
    Ok(conn)
}

fn init_schema(conn: &Connection) -> Result<(), String> {
    conn.execute_batch(
        "
        CREATE TABLE IF NOT EXISTS meta (
            key TEXT PRIMARY KEY,
            value TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS folders (
            id TEXT PRIMARY KEY,
            sort_order INTEGER NOT NULL DEFAULT 0,
            name TEXT NOT NULL,
            icon TEXT NOT NULL DEFAULT 'folder',
            color TEXT NOT NULL DEFAULT '#5393FF',
            source TEXT NOT NULL DEFAULT 'user'
        );

        CREATE TABLE IF NOT EXISTS items (
            id TEXT PRIMARY KEY,
            title TEXT NOT NULL DEFAULT '',
            kind TEXT NOT NULL DEFAULT 'image',
            format TEXT NOT NULL DEFAULT '',
            mime_type TEXT NOT NULL DEFAULT '',
            file_path TEXT NOT NULL DEFAULT '',
            preview_uri TEXT NOT NULL DEFAULT '',
            thumb_uri TEXT NOT NULL DEFAULT '',
            thumb_small_uri TEXT NOT NULL DEFAULT '',
            source_url TEXT NOT NULL DEFAULT '',
            width INTEGER NOT NULL DEFAULT 0,
            height INTEGER NOT NULL DEFAULT 0,
            size_bytes INTEGER NOT NULL DEFAULT 0,
            sha256 TEXT NOT NULL DEFAULT '',
            suggested_folder TEXT NOT NULL DEFAULT '',
            rating INTEGER NOT NULL DEFAULT 0,
            favorite INTEGER NOT NULL DEFAULT 0,
            note TEXT NOT NULL DEFAULT '',
            summary TEXT NOT NULL DEFAULT '',
            added_at TEXT NOT NULL DEFAULT '',
            review_status TEXT NOT NULL DEFAULT 'none',
            import_mode TEXT NOT NULL DEFAULT 'copy',
            tags_json TEXT NOT NULL DEFAULT '[]',
            suggested_tags_json TEXT NOT NULL DEFAULT '[]',
            folder_ids_json TEXT NOT NULL DEFAULT '[]',
            colors_json TEXT NOT NULL DEFAULT '[]',
            versions_json TEXT NOT NULL DEFAULT '[]'
        );

        CREATE INDEX IF NOT EXISTS idx_items_fav_added ON items(favorite DESC, added_at DESC);
        CREATE INDEX IF NOT EXISTS idx_items_sha256 ON items(sha256);
        CREATE INDEX IF NOT EXISTS idx_items_review ON items(review_status);
        CREATE INDEX IF NOT EXISTS idx_items_format ON items(format);
        CREATE INDEX IF NOT EXISTS idx_items_rating ON items(rating);

        CREATE TABLE IF NOT EXISTS item_folders (
            item_id TEXT NOT NULL,
            folder_id TEXT NOT NULL,
            PRIMARY KEY (item_id, folder_id)
        );
        CREATE INDEX IF NOT EXISTS idx_item_folders_folder ON item_folders(folder_id);

        CREATE TABLE IF NOT EXISTS item_tags (
            item_id TEXT NOT NULL,
            tag TEXT NOT NULL,
            PRIMARY KEY (item_id, tag)
        );
        CREATE INDEX IF NOT EXISTS idx_item_tags_tag ON item_tags(tag);

        CREATE VIRTUAL TABLE IF NOT EXISTS items_fts USING fts5(
            id UNINDEXED,
            title,
            summary,
            note,
            tags,
            suggested_tags,
            suggested_folder,
            format,
            kind,
            folder_names,
            tokenize='trigram'
        );
        ",
    )
    .map_err(|e| e.to_string())?;
    Ok(())
}

/// Opens `library.db` and automatically performs one-shot lossless migration from legacy `library.json`
/// when `library.db` has not been initialized yet.
pub fn open_or_migrate(root_dir: &Path) -> Result<Connection, String> {
    let mut conn = open_connection(root_dir)?;
    let initialized: Option<String> = conn
        .query_row("SELECT value FROM meta WHERE key = 'db_initialized'", [], |r| r.get(0))
        .optional()
        .map_err(|e| e.to_string())?;

    if initialized.is_none() {
        let json_path = legacy_json_path(root_dir);
        if json_path.exists() {
            if let Ok(raw) = fs::read_to_string(&json_path) {
                if let Ok(state) = serde_json::from_str::<Value>(&raw) {
                    replace_full_state_conn(&mut conn, &state)?;
                }
            }
        }
        conn.execute(
            "INSERT OR REPLACE INTO meta (key, value) VALUES ('db_initialized', '1')",
            [],
        )
        .map_err(|e| e.to_string())?;
    }
    Ok(conn)
}

fn bump_data_version(tx: &Transaction<'_>) -> Result<u64, String> {
    let cur: u64 = tx
        .query_row("SELECT value FROM meta WHERE key = 'data_version'", [], |r| {
            let s: String = r.get(0)?;
            Ok(s.parse::<u64>().unwrap_or(0))
        })
        .optional()
        .map_err(|e| e.to_string())?
        .unwrap_or(0);
    let next = cur.saturating_add(1);
    tx.execute(
        "INSERT OR REPLACE INTO meta (key, value) VALUES ('data_version', ?1)",
        params![next.to_string()],
    )
    .map_err(|e| e.to_string())?;
    Ok(next)
}

pub fn read_data_version(root_dir: &Path) -> u64 {
    let path = db_path(root_dir);
    if !path.exists() {
        return 0;
    }
    let Ok(conn) = Connection::open_with_flags(
        &path,
        rusqlite::OpenFlags::SQLITE_OPEN_READ_ONLY | rusqlite::OpenFlags::SQLITE_OPEN_NO_MUTEX,
    ) else {
        return 0;
    };
    let _ = conn.busy_timeout(std::time::Duration::from_millis(500));
    conn.query_row("SELECT value FROM meta WHERE key = 'data_version'", [], |r| {
        let s: String = r.get(0)?;
        Ok(s.parse::<u64>().unwrap_or(0))
    })
    .optional()
    .ok()
    .flatten()
    .unwrap_or(0)
}

fn folder_name_map(tx: &Transaction<'_>) -> HashMap<String, String> {
    let mut map = HashMap::new();
    if let Ok(mut stmt) = tx.prepare("SELECT id, name FROM folders") {
        if let Ok(rows) = stmt.query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?))) {
            for r in rows.flatten() {
                map.insert(r.0, r.1);
            }
        }
    }
    map
}

fn str_field<'a>(v: &'a Value, key: &str) -> &'a str {
    v.get(key).and_then(|x| x.as_str()).unwrap_or("")
}

fn i64_field(v: &Value, key: &str) -> i64 {
    v.get(key).and_then(|x| x.as_i64()).unwrap_or(0)
}

fn str_vec_field(v: &Value, key: &str) -> Vec<String> {
    v.get(key)
        .and_then(|x| x.as_array())
        .map(|arr| {
            arr.iter()
                .filter_map(|e| e.as_str().map(|s| s.to_owned()))
                .collect()
        })
        .unwrap_or_default()
}

fn upsert_item_tx(
    tx: &Transaction<'_>,
    item: &Value,
    folder_names: &HashMap<String, String>,
) -> Result<(), String> {
    let id = str_field(item, "id");
    if id.is_empty() {
        return Ok(());
    }
    let title = str_field(item, "title");
    let kind = {
        let k = str_field(item, "kind");
        if k.is_empty() { "image" } else { k }
    };
    let format = str_field(item, "format");
    let mime_type = str_field(item, "mimeType");
    let file_path = str_field(item, "filePath");
    let preview_uri = str_field(item, "previewUri");
    let thumb_uri = str_field(item, "thumbUri");
    let thumb_small_uri = str_field(item, "thumbSmallUri");
    let source_url = str_field(item, "sourceUrl");
    let width = i64_field(item, "width");
    let height = i64_field(item, "height");
    let size_bytes = i64_field(item, "sizeBytes");
    let sha256 = str_field(item, "sha256");
    let suggested_folder = str_field(item, "suggestedFolder");
    let rating = i64_field(item, "rating");
    let favorite = if item.get("favorite").and_then(|x| x.as_bool()).unwrap_or(false) {
        1i64
    } else {
        0i64
    };
    let note = str_field(item, "note");
    let summary = str_field(item, "summary");
    let added_at = str_field(item, "addedAt");
    let review_status = {
        let s = str_field(item, "reviewStatus");
        if s.is_empty() { "none" } else { s }
    };
    let import_mode = {
        let s = str_field(item, "importMode");
        if s.is_empty() { "copy" } else { s }
    };

    let tags = str_vec_field(item, "tags");
    let suggested_tags = str_vec_field(item, "suggestedTags");
    let folder_ids = str_vec_field(item, "folderIds");
    let colors = str_vec_field(item, "colors");
    let versions_json = item
        .get("versions")
        .filter(|v| v.is_array())
        .map(|v| v.to_string())
        .unwrap_or_else(|| "[]".to_owned());

    let tags_json = serde_json::to_string(&tags).unwrap_or_else(|_| "[]".to_owned());
    let suggested_tags_json =
        serde_json::to_string(&suggested_tags).unwrap_or_else(|_| "[]".to_owned());
    let folder_ids_json = serde_json::to_string(&folder_ids).unwrap_or_else(|_| "[]".to_owned());
    let colors_json = serde_json::to_string(&colors).unwrap_or_else(|_| "[]".to_owned());

    tx.execute(
        "
        INSERT OR REPLACE INTO items (
            id, title, kind, format, mime_type, file_path, preview_uri, thumb_uri, thumb_small_uri,
            source_url, width, height, size_bytes, sha256, suggested_folder, rating, favorite,
            note, summary, added_at, review_status, import_mode,
            tags_json, suggested_tags_json, folder_ids_json, colors_json, versions_json
        ) VALUES (
            ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9,
            ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17,
            ?18, ?19, ?20, ?21, ?22,
            ?23, ?24, ?25, ?26, ?27
        )
        ",
        params![
            id,
            title,
            kind,
            format,
            mime_type,
            file_path,
            preview_uri,
            thumb_uri,
            thumb_small_uri,
            source_url,
            width,
            height,
            size_bytes,
            sha256,
            suggested_folder,
            rating,
            favorite,
            note,
            summary,
            added_at,
            review_status,
            import_mode,
            tags_json,
            suggested_tags_json,
            folder_ids_json,
            colors_json,
            versions_json
        ],
    )
    .map_err(|e| e.to_string())?;

    tx.execute("DELETE FROM item_folders WHERE item_id = ?1", params![id])
        .map_err(|e| e.to_string())?;
    for fid in &folder_ids {
        tx.execute(
            "INSERT OR IGNORE INTO item_folders (item_id, folder_id) VALUES (?1, ?2)",
            params![id, fid],
        )
        .map_err(|e| e.to_string())?;
    }

    tx.execute("DELETE FROM item_tags WHERE item_id = ?1", params![id])
        .map_err(|e| e.to_string())?;
    for tag in &tags {
        tx.execute(
            "INSERT OR IGNORE INTO item_tags (item_id, tag) VALUES (?1, ?2)",
            params![id, tag],
        )
        .map_err(|e| e.to_string())?;
    }

    let fnames: String = folder_ids
        .iter()
        .filter_map(|fid| folder_names.get(fid))
        .cloned()
        .collect::<Vec<_>>()
        .join(" ");

    tx.execute("DELETE FROM items_fts WHERE id = ?1", params![id])
        .map_err(|e| e.to_string())?;
    tx.execute(
        "
        INSERT INTO items_fts (
            id, title, summary, note, tags, suggested_tags, suggested_folder, format, kind, folder_names
        ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)
        ",
        params![
            id,
            title,
            summary,
            note,
            tags.join(" "),
            suggested_tags.join(" "),
            suggested_folder,
            format,
            kind,
            fnames
        ],
    )
    .map_err(|e| e.to_string())?;

    Ok(())
}

fn save_meta_and_folders_tx(tx: &Transaction<'_>, meta_obj: &Value) -> Result<(), String> {
    let kv_pairs: &[(&str, &str)] = &[
        ("schemaVersion", "schema_version"),
        ("libraryName", "library_name"),
        ("libraryRoot", "library_root"),
        ("colorScheme", "color_scheme"),
        ("themeId", "theme_id"),
        ("locale", "locale"),
        ("onboardingCompleted", "onboarding_completed"),
        ("cardMinimal", "card_minimal"),
        ("layoutMode", "layout_mode"),
        ("thumbCacheMaxMb", "thumb_cache_max_mb"),
        ("vlm", "vlm_json"),
        ("backup", "backup_json"),
    ];
    for (json_key, db_key) in kv_pairs {
        if let Some(val) = meta_obj.get(*json_key) {
            let serialized = match val {
                Value::String(s) => s.clone(),
                other => other.to_string(),
            };
            tx.execute(
                "INSERT OR REPLACE INTO meta (key, value) VALUES (?1, ?2)",
                params![db_key, serialized],
            )
            .map_err(|e| e.to_string())?;
        }
    }

    if let Some(folders) = meta_obj.get("folders").and_then(|v| v.as_array()) {
        tx.execute("DELETE FROM folders", []).map_err(|e| e.to_string())?;
        for (idx, f) in folders.iter().enumerate() {
            let id = str_field(f, "id");
            if id.is_empty() {
                continue;
            }
            let name = str_field(f, "name");
            let icon = {
                let s = str_field(f, "icon");
                if s.is_empty() { "folder" } else { s }
            };
            let color = {
                let s = str_field(f, "color");
                if s.is_empty() { "#5393FF" } else { s }
            };
            let source = {
                let s = str_field(f, "source");
                if s.is_empty() { "user" } else { s }
            };
            tx.execute(
                "INSERT OR REPLACE INTO folders (id, sort_order, name, icon, color, source) VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
                params![id, idx as i64, name, icon, color, source],
            )
            .map_err(|e| e.to_string())?;
        }
    }
    Ok(())
}

fn replace_full_state_conn(conn: &mut Connection, state: &Value) -> Result<u64, String> {
    let tx = conn.transaction().map_err(|e| e.to_string())?;
    save_meta_and_folders_tx(&tx, state)?;
    let fnames = folder_name_map(&tx);
    tx.execute_batch(
        "DELETE FROM items; DELETE FROM item_folders; DELETE FROM item_tags; DELETE FROM items_fts;",
    )
    .map_err(|e| e.to_string())?;
    if let Some(items) = state.get("items").and_then(|v| v.as_array()) {
        for item in items {
            upsert_item_tx(&tx, item, &fnames)?;
        }
    }
    tx.execute(
        "INSERT OR REPLACE INTO meta (key, value) VALUES ('db_initialized', '1')",
        [],
    )
    .map_err(|e| e.to_string())?;
    let ver = bump_data_version(&tx)?;
    tx.commit().map_err(|e| e.to_string())?;
    Ok(ver)
}

fn row_to_item(r: &rusqlite::Row<'_>) -> rusqlite::Result<Value> {
    let tags_str: String = r.get(22)?;
    let suggested_tags_str: String = r.get(23)?;
    let folder_ids_str: String = r.get(24)?;
    let colors_str: String = r.get(25)?;
    let versions_str: String = r.get(26)?;
    let thumb_uri: String = r.get(7)?;
    let thumb_small_uri: String = r.get(8)?;

    let mut obj = serde_json::Map::with_capacity(28);
    obj.insert("id".into(), Value::String(r.get(0)?));
    obj.insert("title".into(), Value::String(r.get(1)?));
    obj.insert("kind".into(), Value::String(r.get(2)?));
    obj.insert("format".into(), Value::String(r.get(3)?));
    obj.insert("mimeType".into(), Value::String(r.get(4)?));
    obj.insert("filePath".into(), Value::String(r.get(5)?));
    obj.insert("previewUri".into(), Value::String(r.get(6)?));
    if !thumb_uri.is_empty() {
        obj.insert("thumbUri".into(), Value::String(thumb_uri));
    }
    if !thumb_small_uri.is_empty() {
        obj.insert("thumbSmallUri".into(), Value::String(thumb_small_uri));
    }
    obj.insert("sourceUrl".into(), Value::String(r.get(9)?));
    obj.insert("width".into(), Value::from(r.get::<_, i64>(10)?));
    obj.insert("height".into(), Value::from(r.get::<_, i64>(11)?));
    obj.insert("sizeBytes".into(), Value::from(r.get::<_, i64>(12)?));
    obj.insert("sha256".into(), Value::String(r.get(13)?));
    obj.insert("suggestedFolder".into(), Value::String(r.get(14)?));
    obj.insert("rating".into(), Value::from(r.get::<_, i64>(15)?));
    obj.insert("favorite".into(), Value::Bool(r.get::<_, i64>(16)? != 0));
    obj.insert("note".into(), Value::String(r.get(17)?));
    obj.insert("summary".into(), Value::String(r.get(18)?));
    obj.insert("addedAt".into(), Value::String(r.get(19)?));
    obj.insert("reviewStatus".into(), Value::String(r.get(20)?));
    obj.insert("importMode".into(), Value::String(r.get(21)?));
    obj.insert(
        "tags".into(),
        serde_json::from_str(&tags_str).unwrap_or_else(|_| Value::Array(Vec::new())),
    );
    obj.insert(
        "suggestedTags".into(),
        serde_json::from_str(&suggested_tags_str).unwrap_or_else(|_| Value::Array(Vec::new())),
    );
    obj.insert(
        "folderIds".into(),
        serde_json::from_str(&folder_ids_str).unwrap_or_else(|_| Value::Array(Vec::new())),
    );
    obj.insert(
        "colors".into(),
        serde_json::from_str(&colors_str).unwrap_or_else(|_| Value::Array(Vec::new())),
    );
    obj.insert(
        "versions".into(),
        serde_json::from_str(&versions_str).unwrap_or_else(|_| Value::Array(Vec::new())),
    );
    Ok(Value::Object(obj))
}

const ITEM_SELECT_COLS: &str = "
    i.id, i.title, i.kind, i.format, i.mime_type, i.file_path, i.preview_uri, i.thumb_uri, i.thumb_small_uri,
    i.source_url, i.width, i.height, i.size_bytes, i.sha256, i.suggested_folder, i.rating, i.favorite,
    i.note, i.summary, i.added_at, i.review_status, i.import_mode,
    i.tags_json, i.suggested_tags_json, i.folder_ids_json, i.colors_json, i.versions_json
";

fn read_meta_object(conn: &Connection) -> Result<serde_json::Map<String, Value>, String> {
    let mut kv: HashMap<String, String> = HashMap::new();
    let mut stmt = conn
        .prepare("SELECT key, value FROM meta")
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))
        .map_err(|e| e.to_string())?;
    for r in rows.flatten() {
        kv.insert(r.0, r.1);
    }

    let mut out = serde_json::Map::new();
    let schema_ver = kv
        .get("schema_version")
        .and_then(|s| s.parse::<i64>().ok())
        .unwrap_or(1);
    out.insert("schemaVersion".into(), Value::from(schema_ver));
    if let Some(v) = kv.get("library_name") {
        out.insert("libraryName".into(), Value::String(v.clone()));
    }
    if let Some(v) = kv.get("library_root") {
        out.insert("libraryRoot".into(), Value::String(v.clone()));
    }
    if let Some(v) = kv.get("color_scheme") {
        out.insert("colorScheme".into(), Value::String(v.clone()));
    }
    if let Some(v) = kv.get("theme_id") {
        out.insert("themeId".into(), Value::String(v.clone()));
    }
    if let Some(v) = kv.get("locale") {
        out.insert("locale".into(), Value::String(v.clone()));
    }
    if let Some(v) = kv.get("onboarding_completed") {
        out.insert("onboardingCompleted".into(), Value::Bool(v == "true" || v == "1"));
    }
    if let Some(v) = kv.get("card_minimal") {
        out.insert("cardMinimal".into(), Value::Bool(v == "true" || v == "1"));
    }
    if let Some(v) = kv.get("layout_mode") {
        out.insert("layoutMode".into(), Value::String(v.clone()));
    }
    if let Some(v) = kv.get("thumb_cache_max_mb") {
        if let Ok(mb) = v.parse::<i64>() {
            out.insert("thumbCacheMaxMb".into(), Value::from(mb));
        }
    }
    if let Some(v) = kv.get("vlm_json") {
        if let Ok(parsed) = serde_json::from_str::<Value>(v) {
            out.insert("vlm".into(), parsed);
        }
    }
    if let Some(v) = kv.get("backup_json") {
        if let Ok(parsed) = serde_json::from_str::<Value>(v) {
            out.insert("backup".into(), parsed);
        }
    }

    let mut folders = Vec::new();
    let mut fstmt = conn
        .prepare("SELECT id, name, icon, color, source FROM folders ORDER BY sort_order ASC, rowid ASC")
        .map_err(|e| e.to_string())?;
    let frows = fstmt
        .query_map([], |r| {
            Ok(json!({
                "id": r.get::<_, String>(0)?,
                "name": r.get::<_, String>(1)?,
                "icon": r.get::<_, String>(2)?,
                "color": r.get::<_, String>(3)?,
                "source": r.get::<_, String>(4)?,
            }))
        })
        .map_err(|e| e.to_string())?;
    for f in frows.flatten() {
        folders.push(f);
    }
    out.insert("folders".into(), Value::Array(folders));
    Ok(out)
}

pub fn load_stats_conn(conn: &Connection) -> Result<NavStats, String> {
    let total: usize = conn
        .query_row("SELECT COUNT(*) FROM items", [], |r| r.get::<_, i64>(0))
        .map_err(|e| e.to_string())? as usize;
    let uncategorized: usize = conn
        .query_row(
            "SELECT COUNT(*) FROM items i WHERE NOT EXISTS (SELECT 1 FROM item_folders f WHERE f.item_id = i.id)",
            [],
            |r| r.get::<_, i64>(0),
        )
        .map_err(|e| e.to_string())? as usize;
    let untagged: usize = conn
        .query_row(
            "SELECT COUNT(*) FROM items i WHERE NOT EXISTS (SELECT 1 FROM item_tags t WHERE t.item_id = i.id)",
            [],
            |r| r.get::<_, i64>(0),
        )
        .map_err(|e| e.to_string())? as usize;
    let pending: usize = conn
        .query_row(
            "SELECT COUNT(*) FROM items WHERE review_status = 'pending'",
            [],
            |r| r.get::<_, i64>(0),
        )
        .map_err(|e| e.to_string())? as usize;
    let duplicates: usize = conn
        .query_row(
            "SELECT COALESCE(SUM(c), 0) FROM (SELECT COUNT(*) AS c FROM items WHERE sha256 != '' GROUP BY sha256 HAVING c > 1)",
            [],
            |r| r.get::<_, i64>(0),
        )
        .map_err(|e| e.to_string())? as usize;

    let mut folder_counts = HashMap::new();
    let mut fstmt = conn
        .prepare("SELECT folder_id, COUNT(*) FROM item_folders GROUP BY folder_id")
        .map_err(|e| e.to_string())?;
    let frows = fstmt
        .query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, i64>(1)? as usize)))
        .map_err(|e| e.to_string())?;
    for r in frows.flatten() {
        folder_counts.insert(r.0, r.1);
    }

    let mut all_tags = Vec::new();
    let mut tstmt = conn
        .prepare("SELECT DISTINCT tag FROM item_tags ORDER BY tag ASC")
        .map_err(|e| e.to_string())?;
    let trows = tstmt
        .query_map([], |r| r.get::<_, String>(0))
        .map_err(|e| e.to_string())?;
    for t in trows.flatten() {
        all_tags.push(t);
    }

    Ok(NavStats {
        total,
        uncategorized,
        untagged,
        pending,
        duplicates,
        folder_counts,
        all_tags,
    })
}

pub fn load_full_state(root_dir: &Path) -> Result<Value, String> {
    let conn = open_or_migrate(root_dir)?;
    let has_meta: bool = conn
        .query_row(
            "SELECT EXISTS(SELECT 1 FROM meta WHERE key IN ('library_name', 'vlm_json', 'onboarding_completed'))",
            [],
            |r| r.get::<_, i64>(0),
        )
        .map_err(|e| e.to_string())?
        != 0;
    let item_count: i64 = conn
        .query_row("SELECT COUNT(*) FROM items", [], |r| r.get(0))
        .map_err(|e| e.to_string())?;
    let folder_count: i64 = conn
        .query_row("SELECT COUNT(*) FROM folders", [], |r| r.get(0))
        .map_err(|e| e.to_string())?;

    if !has_meta && item_count == 0 && folder_count == 0 {
        return Ok(json!({ "exists": false, "state": Value::Null }));
    }

    let mut state = read_meta_object(&conn)?;
    let mut items = Vec::with_capacity(item_count as usize);
    let sql = format!("SELECT {ITEM_SELECT_COLS} FROM items i ORDER BY i.added_at DESC, i.rowid ASC");
    let mut stmt = conn.prepare(&sql).map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map([], row_to_item)
        .map_err(|e| e.to_string())?;
    for it in rows.flatten() {
        items.push(it);
    }
    state.insert("items".into(), Value::Array(items));
    Ok(json!({ "exists": true, "state": Value::Object(state) }))
}

pub fn load_bootstrap_meta(root_dir: &Path) -> Result<Value, String> {
    let conn = open_or_migrate(root_dir)?;
    let stats = load_stats_conn(&conn)?;
    let has_meta: bool = conn
        .query_row(
            "SELECT EXISTS(SELECT 1 FROM meta WHERE key IN ('library_name', 'vlm_json', 'onboarding_completed'))",
            [],
            |r| r.get::<_, i64>(0),
        )
        .map_err(|e| e.to_string())?
        != 0;
    let folder_count: i64 = conn
        .query_row("SELECT COUNT(*) FROM folders", [], |r| r.get(0))
        .map_err(|e| e.to_string())?;

    if !has_meta && stats.total == 0 && folder_count == 0 {
        return Ok(json!({ "exists": false, "meta": Value::Null, "stats": stats }));
    }
    let meta = read_meta_object(&conn)?;
    Ok(json!({ "exists": true, "meta": Value::Object(meta), "stats": stats }))
}

pub fn replace_full_state(root_dir: &Path, state_json: &str) -> Result<u64, String> {
    let state: Value = serde_json::from_str(state_json).map_err(|e| e.to_string())?;
    let mut conn = open_or_migrate(root_dir)?;
    replace_full_state_conn(&mut conn, &state)
}

pub fn save_meta(root_dir: &Path, meta_json: &str) -> Result<u64, String> {
    let meta_obj: Value = serde_json::from_str(meta_json).map_err(|e| e.to_string())?;
    let mut conn = open_or_migrate(root_dir)?;
    let tx = conn.transaction().map_err(|e| e.to_string())?;
    save_meta_and_folders_tx(&tx, &meta_obj)?;
    let ver = bump_data_version(&tx)?;
    tx.commit().map_err(|e| e.to_string())?;
    Ok(ver)
}

pub fn upsert_items(root_dir: &Path, items_json: &str) -> Result<u64, String> {
    let items: Vec<Value> = serde_json::from_str(items_json).map_err(|e| e.to_string())?;
    if items.is_empty() {
        return Ok(read_data_version(root_dir));
    }
    let mut conn = open_or_migrate(root_dir)?;
    let tx = conn.transaction().map_err(|e| e.to_string())?;
    let fnames = folder_name_map(&tx);
    for item in &items {
        upsert_item_tx(&tx, item, &fnames)?;
    }
    let ver = bump_data_version(&tx)?;
    tx.commit().map_err(|e| e.to_string())?;
    Ok(ver)
}

pub fn delete_items(root_dir: &Path, ids_json: &str) -> Result<u64, String> {
    let ids: Vec<String> = serde_json::from_str(ids_json).map_err(|e| e.to_string())?;
    if ids.is_empty() {
        return Ok(read_data_version(root_dir));
    }
    let mut conn = open_or_migrate(root_dir)?;
    let tx = conn.transaction().map_err(|e| e.to_string())?;
    for id in &ids {
        tx.execute("DELETE FROM items WHERE id = ?1", params![id])
            .map_err(|e| e.to_string())?;
        tx.execute("DELETE FROM item_folders WHERE item_id = ?1", params![id])
            .map_err(|e| e.to_string())?;
        tx.execute("DELETE FROM item_tags WHERE item_id = ?1", params![id])
            .map_err(|e| e.to_string())?;
        tx.execute("DELETE FROM items_fts WHERE id = ?1", params![id])
            .map_err(|e| e.to_string())?;
    }
    let ver = bump_data_version(&tx)?;
    tx.commit().map_err(|e| e.to_string())?;
    Ok(ver)
}

/// FTS5 trigram search (for >=3-char terms) with seamless LIKE fallback for 1-2 char CJK/ASCII terms.
pub fn search_ids(root_dir: &Path, query: &str) -> Result<Vec<String>, String> {
    let terms: Vec<&str> = query.split_whitespace().filter(|s| !s.is_empty()).collect();
    if terms.is_empty() {
        return Ok(Vec::new());
    }
    let conn = open_or_migrate(root_dir)?;
    let mut fts_terms = Vec::new();
    let mut short_terms = Vec::new();
    for term in terms {
        if term.chars().count() >= 3 {
            let escaped = term.replace('"', "\"\"");
            fts_terms.push(format!("\"{escaped}\""));
        } else {
            short_terms.push(term.to_lowercase());
        }
    }

    let mut candidate_set: Option<HashSet<String>> = None;
    if !fts_terms.is_empty() {
        let match_expr = fts_terms.join(" AND ");
        let mut stmt = conn
            .prepare("SELECT id FROM items_fts WHERE items_fts MATCH ?1")
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map(params![match_expr], |r| r.get::<_, String>(0))
            .map_err(|e| e.to_string())?;
        let mut set = HashSet::new();
        for id in rows.flatten() {
            set.insert(id);
        }
        candidate_set = Some(set);
    }

    for short in short_terms {
        let like_pat = format!("%{}%", short.replace('%', "\\%").replace('_', "\\_"));
        let mut stmt = conn
            .prepare(
                "
                SELECT id FROM items_fts
                WHERE lower(title) LIKE ?1 ESCAPE '\\'
                   OR lower(summary) LIKE ?1 ESCAPE '\\'
                   OR lower(note) LIKE ?1 ESCAPE '\\'
                   OR lower(tags) LIKE ?1 ESCAPE '\\'
                   OR lower(suggested_tags) LIKE ?1 ESCAPE '\\'
                   OR lower(suggested_folder) LIKE ?1 ESCAPE '\\'
                   OR lower(format) LIKE ?1 ESCAPE '\\'
                   OR lower(folder_names) LIKE ?1 ESCAPE '\\'
                ",
            )
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map(params![like_pat], |r| r.get::<_, String>(0))
            .map_err(|e| e.to_string())?;
        let mut matched = HashSet::new();
        for id in rows.flatten() {
            matched.insert(id);
        }
        candidate_set = Some(match candidate_set {
            Some(prev) => prev.intersection(&matched).cloned().collect(),
            None => matched,
        });
    }

    Ok(candidate_set.unwrap_or_default().into_iter().collect())
}

fn parse_hex_rgb(hex: &str) -> Option<(f32, f32, f32)> {
    let s = hex.trim().trim_start_matches('#');
    if s.len() != 6 || !s.is_ascii() {
        return None;
    }
    let r = u8::from_str_radix(&s[0..2], 16).ok()? as f32;
    let g = u8::from_str_radix(&s[2..4], 16).ok()? as f32;
    let b = u8::from_str_radix(&s[4..6], 16).ok()? as f32;
    Some((r, g, b))
}

fn color_dist_sq(a: (f32, f32, f32), b: (f32, f32, f32)) -> f32 {
    let rmean = (a.0 + b.0) * 0.5;
    let dr = a.0 - b.0;
    let dg = a.1 - b.1;
    let db = a.2 - b.2;
    (2.0 + rmean / 256.0) * dr * dr + 4.0 * dg * dg + (2.0 + (255.0 - rmean) / 256.0) * db * db
}

pub fn query_items(root_dir: &Path, req: &QueryRequest) -> Result<Value, String> {
    let conn = open_or_migrate(root_dir)?;
    let nav = req.nav.as_deref().unwrap_or("sys:all");
    let mut clauses: Vec<String> = Vec::new();
    let mut bind_strings: Vec<String> = Vec::new();

    if nav == "sys:uncategorized" {
        clauses.push("NOT EXISTS (SELECT 1 FROM item_folders f WHERE f.item_id = i.id)".into());
    } else if nav == "sys:untagged" {
        clauses.push("NOT EXISTS (SELECT 1 FROM item_tags t WHERE t.item_id = i.id)".into());
    } else if nav == "sys:to_review" {
        clauses.push("i.review_status = 'pending'".into());
    } else if nav == "sys:duplicates" {
        clauses.push("i.sha256 != '' AND i.sha256 IN (SELECT sha256 FROM items WHERE sha256 != '' GROUP BY sha256 HAVING COUNT(*) > 1)".into());
    } else if let Some(fid) = nav.strip_prefix("folder:") {
        bind_strings.push(fid.to_owned());
        clauses.push(format!(
            "EXISTS (SELECT 1 FROM item_folders f WHERE f.item_id = i.id AND f.folder_id = ?{})",
            bind_strings.len()
        ));
    }

    if let Some(fmt) = req.format.as_deref().filter(|f| !f.is_empty() && *f != "all") {
        bind_strings.push(fmt.to_ascii_uppercase());
        clauses.push(format!("UPPER(i.format) = ?{}", bind_strings.len()));
    }

    if let Some(aspect) = req.aspect.as_deref().filter(|a| !a.is_empty() && *a != "all") {
        match aspect {
            "square" => clauses.push("i.width > 0 AND i.height > 0 AND (CAST(i.width AS REAL) / i.height) BETWEEN 0.88 AND 1.12".into()),
            "landscape" => clauses.push("i.width > 0 AND i.height > 0 AND (CAST(i.width AS REAL) / i.height) > 1.12".into()),
            _ => clauses.push("i.width > 0 AND i.height > 0 AND (CAST(i.width AS REAL) / i.height) < 0.88".into()),
        }
    }

    if let Some(min_r) = req.min_rating.filter(|&r| r > 0) {
        clauses.push(format!("i.rating >= {min_r}"));
    }

    if let Some(tag) = req.tag.as_deref().filter(|t| !t.is_empty()) {
        bind_strings.push(tag.to_owned());
        clauses.push(format!(
            "EXISTS (SELECT 1 FROM item_tags t WHERE t.item_id = i.id AND t.tag = ?{})",
            bind_strings.len()
        ));
    }

    let search_filter: Option<HashSet<String>> = match req.search.as_deref().map(str::trim) {
        Some(q) if !q.is_empty() => Some(search_ids(root_dir, q)?.into_iter().collect()),
        _ => None,
    };

    if let Some(ref ids) = search_filter {
        if ids.is_empty() {
            return Ok(json!({ "total": 0, "items": [] }));
        }
    }

    let where_sql = if clauses.is_empty() {
        String::new()
    } else {
        format!("WHERE {}", clauses.join(" AND "))
    };

    let order_sql = match req.sort_by.as_deref().unwrap_or("newest") {
        "rating" => "ORDER BY i.favorite DESC, i.rating DESC, i.added_at DESC",
        "title" => "ORDER BY i.favorite DESC, i.title COLLATE NOCASE ASC",
        "size" => "ORDER BY i.favorite DESC, i.size_bytes DESC",
        _ => "ORDER BY i.favorite DESC, i.added_at DESC",
    };

    let color_rgb = req.color_hex.as_deref().and_then(parse_hex_rgb);
    let color_threshold_sq = 165.0_f32 * 165.0_f32;
    let limit = req.limit.unwrap_or(200).clamp(1, 5000);
    let offset = req.offset.unwrap_or(0);
    let recent_cap = nav == "sys:recent";

    let mut sql = format!("SELECT {ITEM_SELECT_COLS} FROM items i {where_sql} {order_sql}");
    let can_sql_paginate = search_filter.is_none() && color_rgb.is_none() && !recent_cap;
    if can_sql_paginate {
        sql.push_str(&format!(" LIMIT {limit} OFFSET {offset}"));
    } else if recent_cap {
        sql.push_str(" LIMIT 24");
    }

    let param_refs: Vec<&dyn rusqlite::ToSql> = bind_strings
        .iter()
        .map(|s| s as &dyn rusqlite::ToSql)
        .collect();

    let mut stmt = conn.prepare(&sql).map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map(param_refs.as_slice(), row_to_item)
        .map_err(|e| e.to_string())?;

    let mut matched: Vec<Value> = Vec::new();
    for item in rows.flatten() {
        if let Some(ref ids) = search_filter {
            let id = str_field(&item, "id");
            if !ids.contains(id) {
                continue;
            }
        }
        if let Some(target_rgb) = color_rgb {
            let colors = str_vec_field(&item, "colors");
            let hit = colors
                .iter()
                .filter_map(|c| parse_hex_rgb(c))
                .any(|rgb| color_dist_sq(rgb, target_rgb) < color_threshold_sq);
            if !hit {
                continue;
            }
        }
        matched.push(item);
    }

    if can_sql_paginate {
        let count_sql = format!("SELECT COUNT(*) FROM items i {where_sql}");
        let total: usize = conn
            .query_row(&count_sql, param_refs.as_slice(), |r| r.get::<_, i64>(0))
            .map_err(|e| e.to_string())? as usize;
        return Ok(json!({ "total": total, "items": matched }));
    }

    let total = matched.len();
    let page: Vec<Value> = matched.into_iter().skip(offset).take(limit).collect();
    Ok(json!({ "total": total, "items": page }))
}

pub fn get_item_by_id(root_dir: &Path, id: &str) -> Result<Option<Value>, String> {
    let conn = open_or_migrate(root_dir)?;
    let sql = format!("SELECT {ITEM_SELECT_COLS} FROM items i WHERE i.id = ?1");
    conn.query_row(&sql, params![id], row_to_item)
        .optional()
        .map_err(|e| e.to_string())
}

pub fn tag_counts(root_dir: &Path) -> Result<BTreeMap<String, usize>, String> {
    let conn = open_or_migrate(root_dir)?;
    let mut map = BTreeMap::new();
    let mut stmt = conn
        .prepare("SELECT tag, COUNT(*) FROM item_tags GROUP BY tag ORDER BY tag ASC")
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, i64>(1)? as usize)))
        .map_err(|e| e.to_string())?;
    for r in rows.flatten() {
        map.insert(r.0, r.1);
    }
    Ok(map)
}

pub fn checkpoint_and_export_json(root_dir: &Path, dst_json: &Path) -> Result<usize, String> {
    let conn = open_or_migrate(root_dir)?;
    let _ = conn.execute_batch("PRAGMA wal_checkpoint(TRUNCATE);");
    let full = load_full_state(root_dir)?;
    let state = full.get("state").cloned().unwrap_or_else(|| json!({}));
    let count = state
        .get("items")
        .and_then(|v| v.as_array())
        .map(|a| a.len())
        .unwrap_or(0);
    if let Some(parent) = dst_json.parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    let raw = serde_json::to_string_pretty(&state).unwrap_or_else(|_| "{}".to_owned());
    fs::write(dst_json, raw).map_err(|e| e.to_string())?;
    Ok(count)
}

/// Seeds a synthetic SQLite + FTS5 library of `count` items using the bundled SQLite engine
/// (no host `sqlite3` CLI or host FTS5 module required). Used by `curio-cli seed-synthetic` & CI perf-gate.
pub fn seed_synthetic_library(root_dir: &Path, count: usize) -> Result<(), String> {
    let conn = open_connection(root_dir)?;
    let sql = format!(
        "
        BEGIN;
        DELETE FROM meta;
        DELETE FROM folders;
        DELETE FROM items;
        DELETE FROM item_folders;
        DELETE FROM item_tags;
        DELETE FROM items_fts;
        INSERT INTO meta (key, value) VALUES
            ('db_initialized', '1'),
            ('schema_version', '1'),
            ('library_name', 'PerfGate {count}'),
            ('onboarding_completed', 'true'),
            ('data_version', '1');
        INSERT INTO folders (id, sort_order, name, icon, color, source) VALUES
            ('f_ui', 0, 'UI Design', 'palette', '#5393FF', 'user'),
            ('f_3d', 1, '3D Render', 'box', '#10B981', 'user');
        WITH RECURSIVE cnt(x) AS (SELECT 1 UNION ALL SELECT x + 1 FROM cnt WHERE x < {count})
        INSERT INTO items (
            id, title, kind, format, mime_type, file_path, preview_uri, thumb_uri, thumb_small_uri,
            width, height, size_bytes, sha256, rating, favorite, note, summary, added_at,
            review_status, import_mode, tags_json, folder_ids_json, colors_json
        )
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
            printf('[\"tag_%d\",\"ui\"]', x % 20),
            CASE WHEN x % 2 = 0 THEN '[\"f_ui\"]' ELSE '[]' END,
            '[\"#5393ff\",\"#10b981\"]'
        FROM cnt;
        WITH RECURSIVE cnt(x) AS (SELECT 1 UNION ALL SELECT x + 1 FROM cnt WHERE x < {count})
        INSERT INTO item_folders (item_id, folder_id)
        SELECT printf('ref_%05d', x), 'f_ui' FROM cnt WHERE x % 2 = 0;
        WITH RECURSIVE cnt(x) AS (SELECT 1 UNION ALL SELECT x + 1 FROM cnt WHERE x < {count})
        INSERT INTO item_tags (item_id, tag)
        SELECT printf('ref_%05d', x), printf('tag_%d', x % 20) FROM cnt;
        INSERT INTO items_fts (id, title, summary, note, tags, suggested_tags, suggested_folder, format, kind, folder_names)
        SELECT id, title, summary, note, tags_json, '', '', format, kind,
               CASE WHEN folder_ids_json != '[]' THEN 'UI Design' ELSE '' END
        FROM items;
        COMMIT;
        PRAGMA wal_checkpoint(TRUNCATE);
        "
    );
    conn.execute_batch(&sql).map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::Instant;

    #[test]
    fn sqlite_migrates_legacy_json_and_supports_fts5_cjk_and_incremental_ops() {
        let dir = std::env::temp_dir().join(format!("curio_db_test_{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();

        let legacy = json!({
            "schemaVersion": 1,
            "libraryName": "Curio Test",
            "folders": [
                { "id": "f1", "name": "插画灵感", "icon": "palette", "color": "#5393FF", "source": "user" }
            ],
            "items": [
                {
                    "id": "it1",
                    "title": "草帽夏日儿童蜡笔插画",
                    "kind": "image",
                    "format": "PNG",
                    "mimeType": "image/png",
                    "filePath": "/tmp/a.png",
                    "previewUri": "file:///tmp/a.png",
                    "thumbUri": "file:///tmp/thumbs/it1.jpg",
                    "thumbSmallUri": "file:///tmp/thumbs/sm/it1.jpg",
                    "width": 1600,
                    "height": 1200,
                    "sizeBytes": 500000,
                    "sha256": "aaa",
                    "tags": ["蜡笔", "夏日"],
                    "suggestedTags": [],
                    "folderIds": ["f1"],
                    "suggestedFolder": "",
                    "rating": 5,
                    "favorite": true,
                    "note": "warm pastel palette",
                    "summary": "childhood summer illustration",
                    "colors": ["#f59e0b"],
                    "addedAt": "2026-12-25T10:00:00Z",
                    "reviewStatus": "reviewed",
                    "importMode": "copy",
                    "versions": []
                }
            ]
        });
        fs::write(legacy_json_path(&dir), legacy.to_string()).unwrap();

        // Auto-migrate from legacy library.json
        let full = load_full_state(&dir).unwrap();
        assert_eq!(full["exists"], true);
        assert_eq!(full["state"]["items"].as_array().unwrap().len(), 1);
        assert!(db_path(&dir).exists());

        // CJK trigram & short CJK search
        let cjk3 = search_ids(&dir, "蜡笔插画").unwrap();
        assert_eq!(cjk3, vec!["it1".to_owned()]);
        let cjk2 = search_ids(&dir, "草帽").unwrap();
        assert_eq!(cjk2, vec!["it1".to_owned()]);
        let en = search_ids(&dir, "pastel").unwrap();
        assert_eq!(en, vec!["it1".to_owned()]);

        // Incremental upsert + delete
        let item2 = json!([{
            "id": "it2",
            "title": "Cyberpunk Neon Poster",
            "kind": "image",
            "format": "WEBP",
            "addedAt": "2026-12-26T10:00:00Z",
            "reviewStatus": "pending",
            "tags": ["neon"],
            "folderIds": [],
            "colors": ["#3b82f6"]
        }]);
        upsert_items(&dir, &item2.to_string()).unwrap();
        let res = query_items(
            &dir,
            &QueryRequest {
                nav: Some("sys:to_review".into()),
                ..Default::default()
            },
        )
        .unwrap();
        assert_eq!(res["total"], 1);
        assert_eq!(res["items"][0]["id"], "it2");

        delete_items(&dir, r#"["it2"]"#).unwrap();
        let after = load_bootstrap_meta(&dir).unwrap();
        assert_eq!(after["stats"]["total"], 1);

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn sqlite_fts5_10k_items_windowed_query_benchmark() {
        let dir = std::env::temp_dir().join(format!("curio_db_10k_{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();

        let mut items = Vec::with_capacity(10_000);
        for i in 0..10_000 {
            let title = if i == 7777 {
                "赛博朋克赛博霓虹建筑参考图".to_owned()
            } else {
                format!("Design Reference Asset #{i:05} UI Kit")
            };
            items.push(json!({
                "id": format!("ref_{i:05}"),
                "title": title,
                "kind": "image",
                "format": if i % 3 == 0 { "PNG" } else { "JPG" },
                "width": 1200,
                "height": 900,
                "sizeBytes": 120_000 + i,
                "sha256": format!("hash_{i:05}"),
                "tags": [format!("tag_{}", i % 25)],
                "folderIds": if i % 4 == 0 { json!(["f_ui"]) } else { json!([]) },
                "favorite": i % 100 == 0,
                "rating": (i % 6),
                "addedAt": format!("2026-12-26T00:{:02}:{:02}Z", (i / 60) % 60, i % 60),
                "reviewStatus": if i % 10 == 0 { "pending" } else { "reviewed" },
                "colors": ["#5393ff"]
            }));
        }
        let state = json!({
            "schemaVersion": 1,
            "libraryName": "10K Bench",
            "folders": [{ "id": "f_ui", "name": "UI", "icon": "folder", "color": "#5393FF", "source": "user" }],
            "items": items
        });

        let t0 = Instant::now();
        replace_full_state(&dir, &state.to_string()).unwrap();
        let insert_ms = t0.elapsed().as_millis();

        let t1 = Instant::now();
        let page = query_items(
            &dir,
            &QueryRequest {
                nav: Some("sys:all".into()),
                limit: Some(60),
                offset: Some(0),
                ..Default::default()
            },
        )
        .unwrap();
        let page_ms = t1.elapsed().as_millis();
        assert_eq!(page["total"], 10_000);
        assert_eq!(page["items"].as_array().unwrap().len(), 60);

        let t2 = Instant::now();
        let hits = search_ids(&dir, "赛博霓虹").unwrap();
        let fts_ms = t2.elapsed().as_millis();
        assert_eq!(hits, vec!["ref_07777".to_owned()]);

        assert!(
            page_ms < 250,
            "10k windowed page query too slow: {page_ms}ms (bulk insert {insert_ms}ms)"
        );
        assert!(fts_ms < 250, "10k FTS5 CJK search too slow: {fts_ms}ms");

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn seed_synthetic_library_populates_items_and_fts5() {
        let dir = std::env::temp_dir().join(format!("curio-seed-test-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);

        seed_synthetic_library(&dir, 250).unwrap();

        let meta = load_bootstrap_meta(&dir).unwrap();
        assert_eq!(meta["stats"]["total"], 250);
        assert_eq!(meta["meta"]["onboardingCompleted"], true);

        let hits = search_ids(&dir, "视觉灵感").unwrap();
        assert_eq!(hits.len(), 250);

        let page = query_items(
            &dir,
            &QueryRequest {
                nav: Some("sys:all".into()),
                limit: Some(50),
                offset: Some(0),
                ..Default::default()
            },
        )
        .unwrap();
        assert_eq!(page["total"], 250);
        assert_eq!(page["items"].as_array().unwrap().len(), 50);

        let _ = fs::remove_dir_all(&dir);
    }
}

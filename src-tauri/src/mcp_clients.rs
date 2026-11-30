//! Conectar `strand-mcp` con clientes de IA (Claude Desktop, Claude Code,
//! Codex CLI, Gemini CLI) editando el archivo de configuración de cada uno.
//!
//! A propósito, nunca se ejecuta `claude`/`codex`/`gemini` como subproceso:
//! leer/mezclar/escribir el archivo directamente evita pedir permiso de
//! ejecución de shell (que esta app no tiene y no debería necesitar) y
//! funciona aunque el binario de esa CLI no esté en el PATH. Los 3 formatos
//! JSON se mezclan como `serde_json::Value` genérico (conserva cualquier
//! clave que no sea `mcpServers.strand`); el TOML de Codex usa `toml_edit`,
//! que preserva formato y comentarios del resto del archivo.

use std::path::{Path, PathBuf};
use std::str::FromStr;

use serde_json::{json, Value};
use toml_edit::{DocumentMut, Item, Table};

use crate::attachments::write_atomic;
use crate::error::{AppError, AppResult};

/// Clave bajo la que `strand-mcp` se registra en cada config.
const KEY: &str = "strand";

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum McpClient {
    ClaudeDesktop,
    ClaudeCode,
    Codex,
    Gemini,
}

impl McpClient {
    pub const ALL: [McpClient; 4] = [McpClient::ClaudeDesktop, McpClient::ClaudeCode, McpClient::Codex, McpClient::Gemini];

    pub fn id(&self) -> &'static str {
        match self {
            McpClient::ClaudeDesktop => "claude-desktop",
            McpClient::ClaudeCode => "claude-code",
            McpClient::Codex => "codex",
            McpClient::Gemini => "gemini",
        }
    }

    pub fn display_name(&self) -> &'static str {
        match self {
            McpClient::ClaudeDesktop => "Claude Desktop",
            McpClient::ClaudeCode => "Claude Code",
            McpClient::Codex => "Codex CLI",
            McpClient::Gemini => "Gemini CLI",
        }
    }

    pub fn from_id(id: &str) -> AppResult<McpClient> {
        Self::ALL.into_iter().find(|c| c.id() == id).ok_or_else(|| AppError::validation(format!("Cliente desconocido: {id}")))
    }

    /// Nombre del binario de línea de comandos, para la detección por `$PATH`.
    fn binary_name(&self) -> Option<&'static str> {
        match self {
            McpClient::ClaudeDesktop => None, // es una app de escritorio, no una CLI
            McpClient::ClaudeCode => Some("claude"),
            McpClient::Codex => Some("codex"),
            McpClient::Gemini => Some("gemini"),
        }
    }

    fn format(&self) -> ConfigFormat {
        match self {
            McpClient::Codex => ConfigFormat::Toml,
            _ => ConfigFormat::Json,
        }
    }

    /// Ruta real del archivo de config en esta máquina. `None` si no se pudo
    /// resolver el directorio base (home/config no disponible).
    pub fn config_path(&self) -> Option<PathBuf> {
        match self {
            McpClient::ClaudeDesktop => Some(dirs::config_dir()?.join("Claude").join("claude_desktop_config.json")),
            McpClient::ClaudeCode => Some(dirs::home_dir()?.join(".claude.json")),
            McpClient::Codex => Some(dirs::home_dir()?.join(".codex").join("config.toml")),
            McpClient::Gemini => Some(dirs::home_dir()?.join(".gemini").join("settings.json")),
        }
    }
}

enum ConfigFormat {
    Json,
    Toml,
}

/// ¿Hay alguna señal de que el cliente está instalado? No es 100% confiable
/// (p. ej. Codex instalado pero nunca ejecutado no tiene `~/.codex/` todavía),
/// pero es la mejor señal posible sin ejecutar nada.
pub fn is_installed(client: McpClient, path: Option<&Path>) -> bool {
    path.is_some_and(|p| p.exists() || p.parent().is_some_and(Path::exists)) || client.binary_name().is_some_and(binary_in_path)
}

pub fn is_connected(client: McpClient, path: &Path) -> bool {
    match client.format() {
        ConfigFormat::Json => is_connected_json(path),
        ConfigFormat::Toml => is_connected_toml(path),
    }
}

pub fn connect(client: McpClient, path: &Path, binary: &str) -> AppResult<()> {
    match client.format() {
        ConfigFormat::Json => upsert_json(path, binary),
        ConfigFormat::Toml => upsert_toml(path, binary),
    }
}

pub fn disconnect(client: McpClient, path: &Path) -> AppResult<()> {
    match client.format() {
        ConfigFormat::Json => remove_json(path),
        ConfigFormat::Toml => remove_toml(path),
    }
}

/// Busca `name` como ejecutable en cada directorio de `$PATH`.
fn binary_in_path(name: &str) -> bool {
    let Ok(path_var) = std::env::var("PATH") else { return false };
    std::env::split_paths(&path_var).any(|dir| {
        let candidate = dir.join(name);
        candidate.is_file() || candidate.with_extension("exe").is_file()
    })
}

/// Ruta del binario `strand-mcp`, hermano del ejecutable actual (`strand`).
/// Solo funciona para builds hechas con `cargo build`/`cargo tauri dev`; una
/// build empaquetada (.deb/AppImage/Flatpak) no lleva `strand-mcp` adentro a
/// menos que se configure como sidecar de Tauri (fuera de alcance por ahora).
pub fn strand_mcp_binary_path() -> AppResult<PathBuf> {
    let exe = std::env::current_exe().map_err(|e| AppError::Internal(format!("No se pudo resolver el ejecutable actual: {e}")))?;
    let dir = exe.parent().ok_or_else(|| AppError::Internal("El ejecutable actual no tiene carpeta contenedora".into()))?;
    let name = if cfg!(windows) { "strand-mcp.exe" } else { "strand-mcp" };
    let candidate = dir.join(name);
    if !candidate.is_file() {
        return Err(AppError::validation(
            "No se encontró strand-mcp junto al ejecutable. Compilalo primero con: cargo build --release --bin strand-mcp (dentro de src-tauri/)",
        ));
    }
    Ok(candidate)
}

// ---------- JSON: Claude Desktop, Claude Code, Gemini CLI ----------

fn read_json(path: &Path) -> AppResult<Value> {
    if !path.exists() {
        return Ok(json!({}));
    }
    let text = std::fs::read_to_string(path)?;
    if text.trim().is_empty() {
        return Ok(json!({}));
    }
    serde_json::from_str(&text).map_err(|e| AppError::validation(format!("El archivo de configuración no es JSON válido: {e}")))
}

fn write_json(path: &Path, value: &Value) -> AppResult<()> {
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent)?;
    }
    let text = serde_json::to_string_pretty(value).map_err(|e| AppError::Internal(e.to_string()))?;
    write_atomic(path, text.as_bytes())
}

fn is_connected_json(path: &Path) -> bool {
    read_json(path).ok().is_some_and(|root| root.get("mcpServers").and_then(|s| s.get(KEY)).is_some())
}

fn upsert_json(path: &Path, binary: &str) -> AppResult<()> {
    let mut root = read_json(path)?;
    let obj = root.as_object_mut().ok_or_else(|| AppError::validation("El archivo de configuración no es un objeto JSON"))?;
    if !obj.get("mcpServers").is_some_and(Value::is_object) {
        obj.insert("mcpServers".into(), json!({}));
    }
    obj.get_mut("mcpServers").unwrap().as_object_mut().unwrap().insert(KEY.into(), json!({ "command": binary }));
    write_json(path, &root)
}

fn remove_json(path: &Path) -> AppResult<()> {
    let mut root = read_json(path)?;
    if let Some(servers) = root.get_mut("mcpServers").and_then(Value::as_object_mut) {
        servers.remove(KEY);
    }
    write_json(path, &root)
}

// ---------- TOML: Codex CLI ----------

fn read_toml(path: &Path) -> AppResult<DocumentMut> {
    if !path.exists() {
        return Ok(DocumentMut::new());
    }
    let text = std::fs::read_to_string(path)?;
    if text.trim().is_empty() {
        return Ok(DocumentMut::new());
    }
    DocumentMut::from_str(&text).map_err(|e| AppError::validation(format!("El archivo de configuración no es TOML válido: {e}")))
}

fn write_toml(path: &Path, doc: &DocumentMut) -> AppResult<()> {
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent)?;
    }
    write_atomic(path, doc.to_string().as_bytes())
}

fn ensure_table<'a>(parent: &'a mut Table, key: &str) -> AppResult<&'a mut Table> {
    if !parent.contains_key(key) {
        parent.insert(key, Item::Table(Table::new()));
    }
    parent.get_mut(key).and_then(Item::as_table_mut).ok_or_else(|| AppError::validation(format!("«{key}» no es una tabla TOML válida")))
}

fn is_connected_toml(path: &Path) -> bool {
    read_toml(path)
        .ok()
        .is_some_and(|doc| doc.as_table().get("mcp_servers").and_then(Item::as_table).is_some_and(|t| t.contains_key(KEY)))
}

fn upsert_toml(path: &Path, binary: &str) -> AppResult<()> {
    let mut doc = read_toml(path)?;
    let servers = ensure_table(doc.as_table_mut(), "mcp_servers")?;
    let mut entry = Table::new();
    entry.insert("command", toml_edit::value(binary));
    servers.insert(KEY, Item::Table(entry));
    write_toml(path, &doc)
}

fn remove_toml(path: &Path) -> AppResult<()> {
    let mut doc = read_toml(path)?;
    if let Some(servers) = doc.as_table_mut().get_mut("mcp_servers").and_then(Item::as_table_mut) {
        servers.remove(KEY);
    }
    write_toml(path, &doc)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn json_upsert_creates_file_and_preserves_other_keys() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("sub").join("config.json");
        upsert_json(&path, "/usr/bin/strand-mcp").unwrap();
        assert!(is_connected_json(&path));

        // Una clave y un servidor que ya existían no deben desaparecer.
        let mut root = read_json(&path).unwrap();
        root["otherSetting"] = json!(true);
        root["mcpServers"]["otro"] = json!({ "command": "otro-bin" });
        write_json(&path, &root).unwrap();

        upsert_json(&path, "/usr/bin/strand-mcp-v2").unwrap();
        let root = read_json(&path).unwrap();
        assert_eq!(root["otherSetting"], json!(true));
        assert_eq!(root["mcpServers"]["otro"]["command"], json!("otro-bin"));
        assert_eq!(root["mcpServers"]["strand"]["command"], json!("/usr/bin/strand-mcp-v2"));
    }

    #[test]
    fn json_remove_is_idempotent_and_keeps_other_servers() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("config.json");
        upsert_json(&path, "/bin/strand-mcp").unwrap();
        remove_json(&path).unwrap();
        assert!(!is_connected_json(&path));
        remove_json(&path).unwrap(); // no falla si ya no está

        upsert_json(&path, "/bin/strand-mcp").unwrap();
        let mut root = read_json(&path).unwrap();
        root["mcpServers"]["otro"] = json!({ "command": "otro" });
        write_json(&path, &root).unwrap();
        remove_json(&path).unwrap();
        let root = read_json(&path).unwrap();
        assert!(root["mcpServers"].get("strand").is_none());
        assert_eq!(root["mcpServers"]["otro"]["command"], json!("otro"));
    }

    #[test]
    fn toml_upsert_preserves_comments_and_other_tables() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("config.toml");
        std::fs::write(
            &path,
            "# comentario del usuario\nmodel = \"gpt\"\n\n[mcp_servers.context7]\ncommand = \"npx\"\nargs = [\"-y\", \"@upstash/context7-mcp\"]\n",
        )
        .unwrap();

        upsert_toml(&path, "/usr/bin/strand-mcp").unwrap();
        assert!(is_connected_toml(&path));

        let text = std::fs::read_to_string(&path).unwrap();
        assert!(text.contains("# comentario del usuario"));
        assert!(text.contains("model = \"gpt\""));
        assert!(text.contains("[mcp_servers.context7]"));
        assert!(text.contains("@upstash/context7-mcp"));
        assert!(text.contains("strand"));
    }

    #[test]
    fn toml_remove_is_idempotent() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("config.toml");
        upsert_toml(&path, "/bin/strand-mcp").unwrap();
        remove_toml(&path).unwrap();
        assert!(!is_connected_toml(&path));
        remove_toml(&path).unwrap();
    }

    #[test]
    fn empty_or_missing_files_are_treated_as_empty_config() {
        let dir = tempfile::tempdir().unwrap();
        assert!(!is_connected_json(&dir.path().join("no-existe.json")));
        assert!(!is_connected_toml(&dir.path().join("no-existe.toml")));

        let empty = dir.path().join("empty.json");
        std::fs::write(&empty, "").unwrap();
        assert!(!is_connected_json(&empty));
    }

    #[test]
    fn client_ids_roundtrip() {
        for client in McpClient::ALL {
            assert_eq!(McpClient::from_id(client.id()).unwrap(), client);
        }
        assert!(McpClient::from_id("no-existe").is_err());
    }
}

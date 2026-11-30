//! Servidor MCP local de Strand.
//!
//! Expone las notas/carpetas/tags de Strand a clientes MCP (Claude Desktop,
//! Claude Code) vía stdio. Reusa directamente `strand_lib::repo` — ninguna
//! regla de negocio (versionado optimista, snapshot de historial, sync de
//! `[[wikilinks]]`, normalización de tags) se reimplementa aquí; este
//! binario solo traduce llamadas MCP a las mismas funciones que ya usan los
//! comandos de Tauri en `commands.rs`.
//!
//! Abre su propia conexión al mismo `notas.db` que la app de escritorio.
//! SQLite en modo WAL (ver `db::configure`) soporta múltiples procesos
//! escribiendo a la vez, así que correr este servidor con Strand abierto es
//! seguro.

use std::path::PathBuf;
use std::sync::{Arc, Mutex};

use rmcp::handler::server::wrapper::Parameters;
use rmcp::model::{CallToolResult, ContentBlock};
use rmcp::{ErrorData as McpError, ServerHandler, ServiceExt, schemars, tool, tool_handler, tool_router};
use rusqlite::Connection;

use strand_lib::error::AppError;
use strand_lib::models::{CreateNote, UpdateNote};
use strand_lib::{db, repo};

/// Mismo identifier que `tauri.conf.json`: determina dónde Tauri resuelve
/// `app_data_dir()` en Linux (`$XDG_DATA_HOME/<identifier>` o
/// `~/.local/share/<identifier>`).
const APP_IDENTIFIER: &str = "io.github.cgm98.strand";

fn resolve_db_path() -> PathBuf {
    if let Ok(custom) = std::env::var("STRAND_DB_PATH") {
        return PathBuf::from(custom);
    }
    let data_home = std::env::var("XDG_DATA_HOME").map(PathBuf::from).unwrap_or_else(|_| {
        let home = std::env::var("HOME").expect("HOME no está definido");
        PathBuf::from(home).join(".local/share")
    });
    data_home.join(APP_IDENTIFIER).join("notas.db")
}

fn ok_json<T: serde::Serialize>(value: &T) -> Result<CallToolResult, McpError> {
    Ok(CallToolResult::success(vec![ContentBlock::json(value)?]))
}

/// Los errores de negocio (NOT_FOUND, VALIDATION, CONFLICT) son resultado de
/// tool, no error de protocolo: el mensaje debe llegar al modelo para que
/// pueda reintentar o explicarle al usuario qué pasó.
fn app_error_result(err: AppError) -> Result<CallToolResult, McpError> {
    Ok(CallToolResult::error(vec![ContentBlock::text(format!("{}: {}", err.code(), err))]))
}

#[derive(Debug, serde::Deserialize, schemars::JsonSchema)]
struct ListNotesParams {
    /// Id de tag para filtrar; omitir para listar todas las notas vivas.
    tag_id: Option<String>,
}

#[derive(Debug, serde::Deserialize, schemars::JsonSchema)]
struct GetNoteParams {
    id: String,
}

#[derive(Debug, serde::Deserialize, schemars::JsonSchema)]
struct SearchNotesParams {
    query: String,
    /// 1-200, por defecto 20.
    limit: Option<u32>,
}

#[derive(Debug, serde::Deserialize, schemars::JsonSchema)]
struct CreateNoteParams {
    title: String,
    #[serde(default)]
    body: String,
    folder_id: Option<String>,
}

#[derive(Debug, serde::Deserialize, schemars::JsonSchema)]
struct UpdateNoteParams {
    id: String,
    /// Omitir para no tocar el título actual.
    title: Option<String>,
    /// Omitir para no tocar el cuerpo actual.
    body: Option<String>,
    /// Debe coincidir con la versión devuelta por get_note/search_notes o
    /// falla con CONFLICT (volver a leer la nota y reintentar).
    expected_version: i64,
}

#[derive(Debug, serde::Deserialize, schemars::JsonSchema)]
struct CreateFolderParams {
    name: String,
    parent_id: Option<String>,
}

#[derive(Debug, serde::Deserialize, schemars::JsonSchema)]
struct SetNoteTagsParams {
    id: String,
    /// Reemplaza todos los tags de la nota por esta lista; los que no
    /// existan se crean.
    names: Vec<String>,
}

#[derive(Clone)]
struct StrandMcp {
    db: Arc<Mutex<Connection>>,
}

impl StrandMcp {
    fn conn(&self) -> std::sync::MutexGuard<'_, Connection> {
        self.db.lock().expect("mutex de la conexión envenenado")
    }
}

#[tool_router]
impl StrandMcp {
    #[tool(description = "Lista notas vivas (no borradas), opcionalmente filtradas por tag_id.")]
    fn list_notes(&self, Parameters(ListNotesParams { tag_id }): Parameters<ListNotesParams>) -> Result<CallToolResult, McpError> {
        let conn = self.conn();
        let result = match tag_id {
            Some(tag_id) => repo::notes::list_by_tag(&conn, &tag_id),
            None => repo::notes::list(&conn),
        };
        match result {
            Ok(notes) => ok_json(&notes),
            Err(e) => app_error_result(e),
        }
    }

    #[tool(description = "Obtiene una nota completa (título y cuerpo en Markdown) por id.")]
    fn get_note(&self, Parameters(GetNoteParams { id }): Parameters<GetNoteParams>) -> Result<CallToolResult, McpError> {
        match repo::notes::get(&self.conn(), &id) {
            Ok(note) => ok_json(&note),
            Err(e) => app_error_result(e),
        }
    }

    #[tool(description = "Busca notas por texto completo (FTS5: título pesa 5x más que el cuerpo). Devuelve título, fragmento resaltado y rank.")]
    fn search_notes(&self, Parameters(SearchNotesParams { query, limit }): Parameters<SearchNotesParams>) -> Result<CallToolResult, McpError> {
        match repo::search::search(&self.conn(), &query, limit.unwrap_or(20)) {
            Ok(hits) => ok_json(&hits),
            Err(e) => app_error_result(e),
        }
    }

    #[tool(description = "Crea una nota nueva. El título vacío se rechaza con VALIDATION.")]
    fn create_note(
        &self,
        Parameters(CreateNoteParams { title, body, folder_id }): Parameters<CreateNoteParams>,
    ) -> Result<CallToolResult, McpError> {
        let input = CreateNote { title, body, folder_id };
        match repo::notes::create(&self.conn(), &input) {
            Ok(note) => ok_json(&note),
            Err(e) => app_error_result(e),
        }
    }

    #[tool(
        description = "Edita título y/o cuerpo de una nota existente (control de concurrencia optimista vía expected_version)."
    )]
    fn update_note(
        &self,
        Parameters(UpdateNoteParams { id, title, body, expected_version }): Parameters<UpdateNoteParams>,
    ) -> Result<CallToolResult, McpError> {
        let input = UpdateNote { title, body, expected_version };
        match repo::notes::update(&self.conn(), &id, &input) {
            Ok(note) => ok_json(&note),
            Err(e) => app_error_result(e),
        }
    }

    #[tool(description = "Lista todas las carpetas (plano, sin jerarquía).")]
    fn list_folders(&self) -> Result<CallToolResult, McpError> {
        match repo::folders::list(&self.conn()) {
            Ok(folders) => ok_json(&folders),
            Err(e) => app_error_result(e),
        }
    }

    #[tool(description = "Árbol de carpetas anidado, con conteo de notas vivas por carpeta.")]
    fn folder_tree(&self) -> Result<CallToolResult, McpError> {
        match repo::folders::tree(&self.conn()) {
            Ok(tree) => ok_json(&tree),
            Err(e) => app_error_result(e),
        }
    }

    #[tool(description = "Crea una carpeta nueva, opcionalmente dentro de otra (parent_id).")]
    fn create_folder(
        &self,
        Parameters(CreateFolderParams { name, parent_id }): Parameters<CreateFolderParams>,
    ) -> Result<CallToolResult, McpError> {
        match repo::folders::create(&self.conn(), &name, parent_id.as_deref()) {
            Ok(folder) => ok_json(&folder),
            Err(e) => app_error_result(e),
        }
    }

    #[tool(description = "Lista todos los tags existentes con su conteo de notas.")]
    fn list_tags(&self) -> Result<CallToolResult, McpError> {
        match repo::tags::list(&self.conn()) {
            Ok(tags) => ok_json(&tags),
            Err(e) => app_error_result(e),
        }
    }

    #[tool(
        description = "Reemplaza todos los tags de una nota por la lista dada (crea los tags que no existan todavía)."
    )]
    fn set_note_tags(
        &self,
        Parameters(SetNoteTagsParams { id, names }): Parameters<SetNoteTagsParams>,
    ) -> Result<CallToolResult, McpError> {
        match repo::tags::set_for_note(&self.conn(), &id, &names) {
            Ok(tags) => ok_json(&tags),
            Err(e) => app_error_result(e),
        }
    }
}

#[tool_handler(
    name = "strand-notes",
    version = "0.1.0",
    instructions = "Operaciones sobre las notas de Strand: crear, leer, editar, buscar (FTS5), carpetas y tags. Los cambios se escriben de inmediato en el mismo notas.db que usa la app de escritorio."
)]
impl ServerHandler for StrandMcp {}

#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    let db_path = resolve_db_path();
    let conn = db::open(&db_path)?;
    let server = StrandMcp { db: Arc::new(Mutex::new(conn)) };
    let service = server.serve(rmcp::transport::stdio()).await?;
    service.waiting().await?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::Value;

    // `db::open_in_memory` es `#[cfg(test)]` dentro de `strand_lib`, así que
    // no se compila cuando este binario depende de esa librería como crate
    // externo (incluso en modo test). Un archivo temporal real con
    // `db::open` cumple el mismo propósito para estos tests.
    fn server() -> (StrandMcp, tempfile::TempPath) {
        let path = tempfile::NamedTempFile::new().unwrap().into_temp_path();
        let conn = db::open(&path).unwrap();
        (StrandMcp { db: Arc::new(Mutex::new(conn)) }, path)
    }

    fn json_of(result: &CallToolResult) -> Value {
        match &result.content[0] {
            ContentBlock::Text(t) => serde_json::from_str(&t.text).unwrap(),
            other => panic!("se esperaba contenido de texto, llegó {other:?}"),
        }
    }

    fn text_of(result: &CallToolResult) -> &str {
        match &result.content[0] {
            ContentBlock::Text(t) => &t.text,
            other => panic!("se esperaba contenido de texto, llegó {other:?}"),
        }
    }

    #[test]
    fn create_then_get_note_roundtrip() {
        let (srv, _tmp) = server();
        let created = srv
            .create_note(Parameters(CreateNoteParams { title: "Hola".into(), body: "cuerpo".into(), folder_id: None }))
            .unwrap();
        assert_eq!(created.is_error, Some(false));
        let note = json_of(&created);
        assert_eq!(note["title"], "Hola");
        let id = note["id"].as_str().unwrap().to_string();

        let fetched = srv.get_note(Parameters(GetNoteParams { id: id.clone() })).unwrap();
        let fetched_note = json_of(&fetched);
        assert_eq!(fetched_note["id"], id);
        assert_eq!(fetched_note["body"], "cuerpo");
    }

    #[test]
    fn create_note_rejects_empty_title_as_tool_error() {
        let (srv, _tmp) = server();
        let result = srv
            .create_note(Parameters(CreateNoteParams { title: "".into(), body: String::new(), folder_id: None }))
            .unwrap();
        assert_eq!(result.is_error, Some(true));
        assert!(text_of(&result).starts_with("VALIDATION"));
    }

    #[test]
    fn update_note_conflict_surfaces_as_tool_error() {
        let (srv, _tmp) = server();
        let created = srv
            .create_note(Parameters(CreateNoteParams { title: "V1".into(), body: String::new(), folder_id: None }))
            .unwrap();
        let note = json_of(&created);
        let id = note["id"].as_str().unwrap().to_string();
        let version = note["version"].as_i64().unwrap();

        let result = srv
            .update_note(Parameters(UpdateNoteParams {
                id,
                title: Some("V2".into()),
                body: None,
                expected_version: version + 1,
            }))
            .unwrap();
        assert_eq!(result.is_error, Some(true));
        assert!(text_of(&result).starts_with("CONFLICT"));
    }

    #[test]
    fn get_note_not_found_surfaces_as_tool_error() {
        let (srv, _tmp) = server();
        let result = srv.get_note(Parameters(GetNoteParams { id: "no-existe".into() })).unwrap();
        assert_eq!(result.is_error, Some(true));
        assert!(text_of(&result).starts_with("NOT_FOUND"));
    }

    #[test]
    fn folder_and_tag_roundtrip() {
        let (srv, _tmp) = server();
        let folder_result =
            srv.create_folder(Parameters(CreateFolderParams { name: "Proyectos".into(), parent_id: None })).unwrap();
        assert_eq!(folder_result.is_error, Some(false));

        let note = srv
            .create_note(Parameters(CreateNoteParams { title: "Con tags".into(), body: String::new(), folder_id: None }))
            .unwrap();
        let id = json_of(&note)["id"].as_str().unwrap().to_string();

        let tags_result =
            srv.set_note_tags(Parameters(SetNoteTagsParams { id, names: vec!["rust".into(), "mcp".into()] })).unwrap();
        assert_eq!(tags_result.is_error, Some(false));
        let tags = json_of(&tags_result);
        assert_eq!(tags.as_array().unwrap().len(), 2);
    }
}

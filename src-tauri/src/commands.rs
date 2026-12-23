//! Capa IPC: comandos delgados que validan entrada, toman la conexión y
//! delegan en `repo`/`vault`. Toda la lógica vive fuera de aquí.
//!
//! Los comandos son `async` para no bloquear el hilo principal (la UI); las
//! operaciones largas (importar/exportar) corren además en `spawn_blocking`.

use std::path::PathBuf;
use std::sync::{Arc, Mutex, MutexGuard};

use base64::{engine::general_purpose::STANDARD as BASE64, Engine as _};
use rusqlite::Connection;
use tauri::AppHandle;

use crate::error::{AppError, AppResult};
use crate::mcp_clients::McpClient;
use crate::models::*;
use crate::repo::{folders, notes, search, tags, trash};
use crate::{appearance, attachments, mcp_clients, vault};

#[derive(Clone)]
pub struct AppState {
    pub db: Arc<Mutex<Connection>>,
    pub data_dir: PathBuf,
    pub db_path: PathBuf,
    pub attachments_dir: PathBuf,
}

// Cada comando conserva la conexión y las rutas del mismo espacio hasta terminar.
impl<'de, R: tauri::Runtime> tauri::ipc::CommandArg<'de, R> for AppState {
    fn from_command(item: tauri::ipc::CommandItem<'de, R>) -> Result<Self, tauri::ipc::InvokeError> {
        let current = tauri::State::<Mutex<AppState>>::from_command(item)?;
        let state = current.lock().map_err(|_| "Estado de espacio inconsistente")?;
        Ok(state.clone())
    }
}

impl AppState {
    pub fn open(data_dir: PathBuf) -> AppResult<Self> {
        let attachments_dir = data_dir.join("attachments");
        std::fs::create_dir_all(&attachments_dir)?;
        let db_path = data_dir.join("notas.db");
        let db = Arc::new(Mutex::new(crate::db::open(&db_path)?));
        Ok(Self { db, data_dir, db_path, attachments_dir })
    }

    fn conn(&self) -> AppResult<MutexGuard<'_, Connection>> {
        self.db.lock().map_err(|_| AppError::Internal("La conexión a la base de datos quedó inconsistente".into()))
    }
}

/// Ejecuta trabajo pesado de BD fuera del runtime async.
pub(crate) async fn blocking<T, F>(state: &AppState, f: F) -> AppResult<T>
where
    T: Send + 'static,
    F: FnOnce(&Connection, &std::path::Path) -> AppResult<T> + Send + 'static,
{
    let db = Arc::clone(&state.db);
    let att = state.attachments_dir.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let conn = db.lock().map_err(|_| AppError::Internal("Conexión inconsistente".into()))?;
        f(&conn, &att)
    })
    .await
    .map_err(|e| AppError::Internal(e.to_string()))?
}

// ---------- App ----------

#[tauri::command]
pub async fn get_app_info(app: AppHandle, state: AppState) -> AppResult<AppInfo> {
    let pkg = app.package_info();
    Ok(AppInfo {
        name: pkg.name.clone(),
        version: pkg.version.to_string(),
        data_dir: state.data_dir.display().to_string(),
        db_path: state.db_path.display().to_string(),
    })
}

// ---------- Carpetas ----------

#[tauri::command]
pub async fn list_folders(state: AppState) -> AppResult<Vec<Folder>> {
    folders::list(&*state.conn()?)
}

#[tauri::command]
pub async fn folder_tree(state: AppState) -> AppResult<Vec<FolderNode>> {
    folders::tree(&*state.conn()?)
}

#[tauri::command]
pub async fn create_folder(state: AppState, name: String, parent_id: Option<String>) -> AppResult<Folder> {
    folders::create(&*state.conn()?, &name, parent_id.as_deref())
}

#[tauri::command]
pub async fn rename_folder(state: AppState, id: String, name: String) -> AppResult<Folder> {
    folders::rename(&*state.conn()?, &id, &name)
}

#[tauri::command]
pub async fn move_folder(
    state: AppState,
    id: String,
    target_parent_id: Option<String>,
    expected_version: i64,
) -> AppResult<Folder> {
    folders::move_to(&*state.conn()?, &id, target_parent_id.as_deref(), expected_version)
}

#[tauri::command]
pub async fn trash_folder(state: AppState, id: String) -> AppResult<TrashResult> {
    trash::trash_folder(&*state.conn()?, &id)
}

// ---------- Notas ----------

#[tauri::command]
pub async fn list_notes(state: AppState, tag_id: Option<String>) -> AppResult<Vec<NoteSummary>> {
    let conn = state.conn()?;
    match tag_id {
        Some(t) => notes::list_by_tag(&conn, &t),
        None => notes::list(&conn),
    }
}

#[tauri::command]
pub async fn get_note(state: AppState, id: String) -> AppResult<Note> {
    notes::get(&*state.conn()?, &id)
}

#[tauri::command]
pub async fn create_note(state: AppState, input: CreateNote) -> AppResult<Note> {
    notes::create(&*state.conn()?, &input)
}

#[tauri::command]
pub async fn update_note(state: AppState, id: String, input: UpdateNote) -> AppResult<Note> {
    notes::update(&*state.conn()?, &id, &input)
}

#[tauri::command]
pub async fn move_note(state: AppState, id: String, folder_id: Option<String>) -> AppResult<Note> {
    notes::move_to(&*state.conn()?, &id, folder_id.as_deref())
}

#[tauri::command]
pub async fn trash_note(state: AppState, id: String) -> AppResult<()> {
    trash::trash_note(&*state.conn()?, &id)
}

#[tauri::command]
pub async fn list_note_versions(state: AppState, id: String) -> AppResult<Vec<NoteVersionSummary>> {
    notes::list_versions(&*state.conn()?, &id)
}

#[tauri::command]
pub async fn get_note_version(state: AppState, id: String, version_id: String) -> AppResult<NoteVersion> {
    notes::get_version(&*state.conn()?, &id, &version_id)
}

#[tauri::command]
pub async fn restore_note_version(state: AppState, id: String, version_id: String) -> AppResult<Note> {
    notes::restore_version(&*state.conn()?, &id, &version_id)
}

// ---------- Enlaces ----------

#[tauri::command]
pub async fn resolve_link(state: AppState, title: String) -> AppResult<Option<NoteSummary>> {
    notes::resolve_title(&*state.conn()?, &title)
}

#[tauri::command]
pub async fn outgoing_links(state: AppState, id: String) -> AppResult<Vec<OutgoingLink>> {
    notes::outgoing_links(&*state.conn()?, &id)
}

#[tauri::command]
pub async fn backlinks(state: AppState, id: String) -> AppResult<Vec<NoteSummary>> {
    notes::backlinks(&*state.conn()?, &id)
}

// ---------- Etiquetas ----------

#[tauri::command]
pub async fn list_tags(state: AppState) -> AppResult<Vec<Tag>> {
    tags::list(&*state.conn()?)
}

#[tauri::command]
pub async fn create_tag(state: AppState, name: String, color: Option<String>) -> AppResult<Tag> {
    tags::create(&*state.conn()?, &name, color.as_deref())
}

#[tauri::command]
pub async fn delete_tag(state: AppState, id: String) -> AppResult<()> {
    tags::delete(&*state.conn()?, &id)
}

#[tauri::command]
pub async fn note_tags(state: AppState, id: String) -> AppResult<Vec<Tag>> {
    tags::for_note(&*state.conn()?, &id)
}

#[tauri::command]
pub async fn set_note_tags(state: AppState, id: String, names: Vec<String>) -> AppResult<Vec<Tag>> {
    tags::set_for_note(&*state.conn()?, &id, &names)
}

// ---------- Búsqueda ----------

#[tauri::command]
pub async fn search_notes(state: AppState, query: String, limit: Option<u32>) -> AppResult<Vec<SearchHit>> {
    search::search(&*state.conn()?, &query, limit.unwrap_or(50))
}

// ---------- Papelera ----------

#[tauri::command]
pub async fn list_trash(state: AppState) -> AppResult<TrashContents> {
    trash::list(&*state.conn()?)
}

#[tauri::command]
pub async fn restore_note(state: AppState, id: String) -> AppResult<()> {
    trash::restore_note(&*state.conn()?, &id)
}

#[tauri::command]
pub async fn purge_note(state: AppState, id: String) -> AppResult<()> {
    trash::purge_note(&*state.conn()?, &id)
}

#[tauri::command]
pub async fn restore_trash_batch(state: AppState, batch_id: String) -> AppResult<RestoreResult> {
    trash::restore_batch(&*state.conn()?, &batch_id)
}

#[tauri::command]
pub async fn purge_trash_batch(state: AppState, batch_id: String) -> AppResult<()> {
    trash::purge_batch(&*state.conn()?, &batch_id)
}

#[tauri::command]
pub async fn empty_trash(state: AppState) -> AppResult<()> {
    trash::empty(&*state.conn()?)
}

// ---------- Adjuntos ----------

/// `bytes_base64`: la imagen codificada en base64 desde el frontend.
///
/// No se usa el body binario crudo de Tauri (`tauri::ipc::Request` /
/// `InvokeBody::Raw`) porque en Windows el puente de WebView2 hace el IPC
/// por `postMessage`, que solo transmite datos serializables a JSON — no hay
/// forma de que el body llegue como `Raw` ahí, a diferencia de Linux/macOS
/// (WebKitGTK/WKWebView), que sí pasan por un request tipo HTTP con
/// `Content-Type` real. base64 como `String` es un argumento JSON normal:
/// funciona igual en las tres plataformas.
///
/// Devuelve el nombre; en la nota se referencia como `attachments/<nombre>`.
#[tauri::command]
pub async fn save_attachment(state: AppState, bytes_base64: String) -> AppResult<String> {
    let bytes = BASE64
        .decode(bytes_base64)
        .map_err(|_| AppError::validation("No se pudo decodificar la imagen"))?;
    attachments::save(&state.attachments_dir, &bytes)
}

/// Borra los archivos de `attachments/` que ninguna nota (viva, en la
/// papelera) ni versión referencia. Irreversible: el frontend debe confirmar
/// antes de llamarlo.
#[tauri::command]
pub async fn prune_orphan_attachments(state: AppState) -> AppResult<OrphanReport> {
    blocking(&state, |conn, att| Ok(OrphanReport { removed: attachments::prune_orphans(conn, att)? })).await
}

// ---------- Vault ----------

#[tauri::command]
pub async fn backup_folders(app: AppHandle, state: AppState, space_id: String) -> AppResult<Vec<Folder>> {
    let root = crate::spaces::root(&app)?;
    blocking(&state, move |_, _| {
        let (conn, _) = vault::backup::open_space(&root, &space_id)?;
        folders::list(&conn)
    }).await
}

#[tauri::command]
pub async fn export_vault(
    app: AppHandle,
    state: AppState,
    dest_path: String,
    include_trash: bool,
    scope: Option<vault::backup::Scope>,
) -> AppResult<ExportReport> {
    let root = crate::spaces::root(&app)?;
    let dest = PathBuf::from(dest_path);
    blocking(&state, move |conn, att| match scope {
        Some(scope) => vault::backup::export(&root, &dest, include_trash, scope),
        None => vault::export::export_zip(conn, att, &dest, include_trash),
    }).await
}

#[tauri::command]
pub async fn import_vault(state: AppState, src_path: String) -> AppResult<ImportReport> {
    let src = PathBuf::from(src_path);
    blocking(&state, move |conn, att| vault::import_zip::import_zip(conn, att, &src)).await
}

/// Migra una base `cogni_vault.db`. `uploads_dir` es opcional: si no se da,
/// se buscan las imágenes junto a la base (`uploads/`, `../uploads/`,
/// `../backend/uploads/`).
#[tauri::command]
pub async fn import_cogni_vault_db(
    state: AppState,
    db_path: String,
    uploads_dir: Option<String>,
) -> AppResult<ImportReport> {
    let src = PathBuf::from(db_path);
    let uploads = uploads_dir.map(PathBuf::from);
    blocking(&state, move |conn, att| {
        vault::import_legacy::import_legacy_db(conn, att, &src, uploads.as_deref())
    })
    .await
}

// ---------- Apariencia (temas y fragmentos CSS) ----------

#[tauri::command]
pub async fn get_appearance(state: AppState) -> AppResult<appearance::AppearanceState> {
    appearance::ensure_dirs(&state.data_dir)?;
    appearance::state(&state.data_dir)
}

#[tauri::command]
pub async fn read_appearance_css(state: AppState, kind: appearance::CssKind, name: String) -> AppResult<String> {
    appearance::read(&state.data_dir, kind, &name)
}

#[tauri::command]
pub async fn set_appearance(state: AppState, settings: appearance::AppearanceSettings) -> AppResult<()> {
    appearance::save_settings(&state.data_dir, &settings)
}

/// Copia un tema (normalmente uno incluido) a la carpeta del usuario para editarlo.
#[tauri::command]
pub async fn create_user_theme(state: AppState, name: String, css: String) -> AppResult<String> {
    appearance::create_theme(&state.data_dir, &name, &css)
}

/// Abre la carpeta en el gestor de archivos para que el usuario añada o edite CSS.
#[tauri::command]
pub async fn open_appearance_folder(app: AppHandle, state: AppState, kind: appearance::CssKind) -> AppResult<()> {
    use tauri_plugin_opener::OpenerExt;
    appearance::ensure_dirs(&state.data_dir)?;
    let dir = kind.dir(&state.data_dir);
    app.opener()
        .open_path(dir.to_string_lossy(), None::<&str>)
        .map_err(|e| AppError::Internal(format!("No se pudo abrir la carpeta: {e}")))
}

// ---------- Conectar con IA (servidor MCP) ----------

fn mcp_status(client: McpClient) -> McpClientStatus {
    let path = client.config_path();
    let connected = path.as_deref().is_some_and(|p| mcp_clients::is_connected(client, p));
    McpClientStatus { id: client.id().into(), name: client.display_name().into(), installed: mcp_clients::is_installed(client, path.as_deref()), connected }
}

#[tauri::command]
pub async fn list_mcp_clients() -> AppResult<Vec<McpClientStatus>> {
    Ok(McpClient::ALL.into_iter().map(mcp_status).collect())
}

#[tauri::command]
pub async fn ask_ai(client: String, prompt: String) -> AppResult<String> {
    if prompt.trim().is_empty() || prompt.len() > 100_000 {
        return Err(AppError::validation("La solicitud está vacía o es demasiado larga"));
    }
    tauri::async_runtime::spawn_blocking(move || {
        use std::io::Write;
        use std::process::{Command, Stdio};
        let mut cmd = match client.as_str() {
            id if id.starts_with("ollama:") => {
                let model = &id[7..];
                if model.is_empty() || model.starts_with('-') || !model.bytes().all(|b| b.is_ascii_alphanumeric() || b".:_-".contains(&b)) {
                    return Err(AppError::validation("Nombre de modelo no válido"));
                }
                let mut c = Command::new("ollama");
                c.args(["run", model]);
                c
            }
            "codex" => { let mut c = Command::new("codex"); c.args(["exec", "--skip-git-repo-check", "--sandbox", "read-only", "-"]); c }
            "claude-code" => { let mut c = Command::new("claude"); c.args(["-p", "--tools", ""]); c }
            "gemini" => { let mut c = Command::new("gemini"); c.args(["-p", "Responde a la solicitud recibida por entrada estándar."]); c }
            _ => return Err(AppError::validation("Selecciona Codex CLI, Claude Code o Gemini CLI")),
        };
        cmd.current_dir(std::env::temp_dir()).stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::piped());
        let mut child = cmd.spawn().map_err(|e| AppError::Internal(format!("No se pudo iniciar el cliente de IA: {e}")))?;
        child.stdin.take().ok_or_else(|| AppError::Internal("No se pudo enviar la solicitud".into()))?.write_all(prompt.as_bytes())?;
        let output = child.wait_with_output()?;
        if !output.status.success() {
            return Err(AppError::Internal(format!("El cliente de IA falló: {}", String::from_utf8_lossy(&output.stderr).trim())));
        }
        let response = String::from_utf8_lossy(&output.stdout).trim().to_owned();
        if response.is_empty() { return Err(AppError::Internal("El cliente de IA no devolvió una respuesta".into())); }
        Ok(response)
    }).await.map_err(|e| AppError::Internal(format!("Error ejecutando IA: {e}")))?
}

#[tauri::command]
pub async fn connect_mcp_client(client: String) -> AppResult<McpClientStatus> {
    let client = McpClient::from_id(&client)?;
    let binary = mcp_clients::strand_mcp_binary_path()?;
    let path = client.config_path().ok_or_else(|| AppError::validation("No se pudo resolver la carpeta de configuración de este cliente"))?;
    mcp_clients::connect(client, &path, &binary.to_string_lossy())?;
    Ok(mcp_status(client))
}

#[tauri::command]
pub async fn disconnect_mcp_client(client: String) -> AppResult<McpClientStatus> {
    let client = McpClient::from_id(&client)?;
    let path = client.config_path().ok_or_else(|| AppError::validation("No se pudo resolver la carpeta de configuración de este cliente"))?;
    mcp_clients::disconnect(client, &path)?;
    Ok(mcp_status(client))
}

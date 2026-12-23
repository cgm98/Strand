// Operaciones locales de biblioteca. Las vistas no necesitan cargar los
// cuerpos completos en la caché del editor ni crear sesiones de autoguardado.
use crate::{
    attachments,
    commands::AppState,
    error::{AppError, AppResult},
    repo::notes,
};
use base64::{Engine as _, engine::general_purpose::STANDARD as BASE64};
use serde::Serialize;
use std::{fs, path::Path, process::Command};
use tauri::Manager;
use tauri_plugin_global_shortcut::{GlobalShortcutExt, ShortcutState};

#[derive(Serialize)]
pub struct Entry {
    version: i64,
    id: String,
    excerpt: String,
    tags: Vec<String>,
    linked: bool,
    done: usize,
    pending: usize,
    tasks: Vec<(usize, String)>,
    code: bool,
    files: Vec<String>,
}
fn entries(conn: &rusqlite::Connection) -> AppResult<Vec<Entry>> {
    let mut stmt=conn.prepare("SELECT n.id, n.body,
 (SELECT json_group_array(t.name) FROM note_tags nt JOIN tags t ON nt.tag_id=t.id WHERE nt.note_id=n.id),
 EXISTS(SELECT 1 FROM note_links l WHERE l.source_id=n.id) OR EXISTS(SELECT 1 FROM note_links l JOIN notes src ON l.source_id=src.id WHERE l.target_key=n.title_key AND src.deleted_at IS NULL), n.version
 FROM notes n WHERE n.deleted_at IS NULL")?;
    let mut rows = stmt.query([])?;
    let mut result = vec![];
    while let Some(row) = rows.next()? {
        let body: String = row.get(1)?;
        let mut files: Vec<_> = attachments::BODY_REF
            .captures_iter(&body)
            .map(|c| c[1].to_owned())
            .collect();
        if let Some((_, name)) = attachments::cover_ref(&body) {
            files.push(name.to_owned());
        }
        files.extend(attachments::MODEL_REF.captures_iter(&body).map(|c| c[2].to_owned()));
        files.sort();
        files.dedup();
        let mut pending = 0;
        let mut done = 0;
        let mut fence: Option<&str> = None;
        let mut code = false;
        let mut tasks = vec![];
        for (index, raw) in body.lines().enumerate() {
            let line = raw.trim_start();
            // Un cierre necesita el mismo marcador, al menos la longitud de
            // apertura y solo espacios después. Los ejemplos anidados son código.
            if let Some(marker) = fence {
                if line.strip_prefix(marker).is_some_and(|rest| {
                    rest.trim_end_matches(char::is_whitespace)
                        .bytes().all(|b| b == marker.as_bytes()[0])
                }) {
                    fence = None;
                }
                continue;
            }
            if line.starts_with("```") || line.starts_with("~~~") {
                let len = line.bytes().take_while(|&b| b == line.as_bytes()[0]).count();
                fence = Some(&line[..len]);
                code = true;
                continue;
            }
            if let Some(task) = line.strip_prefix(['-', '+', '*']).map(str::trim_start) {
                if task.starts_with("[ ]") {
                    tasks.push((index, raw.to_owned()));
                    pending += 1
                }
                if task.starts_with("[x]") || task.starts_with("[X]") {
                    tasks.push((index, raw.to_owned()));
                    done += 1
                }
            }
        }
        let tags: String = row.get(2)?;
        result.push(Entry {
            version: row.get(4)?,
            id: row.get(0)?,
            excerpt: body.chars().take(2048).collect(),
            tags: serde_json::from_str(&tags).unwrap_or_default(),
            linked: row.get(3)?,
            done,
            pending,
            tasks,
            code,
            files,
        });
    }
    Ok(result)
}
#[tauri::command]
pub async fn library_entries(state: AppState) -> AppResult<Vec<Entry>> {
    crate::commands::blocking(&state, |conn, _| entries(conn)).await
}

#[tauri::command]
pub async fn media_bytes(
    state: AppState,
    name: String,
) -> AppResult<tauri::ipc::Response> {
    let path = attachments::path_for(&state.attachments_dir, &name)?;
    if path.symlink_metadata()?.file_type().is_symlink()
        || path.metadata()?.len() > attachments::MAX_BYTES as u64
    {
        return Err(AppError::validation("Adjunto no válido"));
    }
    Ok(tauri::ipc::Response::new(fs::read(path)?))
}
#[derive(Serialize)]
pub struct Media {
    name: String,
    size: u64,
    mime: String,
}
#[tauri::command]
pub async fn list_media(state: AppState) -> AppResult<Vec<Media>> {
    let mut files = Vec::new();
    for file in fs::read_dir(&state.attachments_dir)? {
        let file = file?;
        let name = file.file_name().to_string_lossy().into_owned();
        if file.file_type()?.is_file() && attachments::is_safe_name(&name) {
            files.push(Media {
                size: file.metadata()?.len(),
                mime: attachments::mime_for(&name).to_owned(),
                name,
            });
        }
    }
    Ok(files)
}

#[tauri::command]
pub async fn media_text(
    state: AppState,
    name: String,
    lang: String,
) -> AppResult<String> {
    let path = attachments::path_for(&state.attachments_dir, &name)?;
    if !path.symlink_metadata()?.is_file() {
        return Err(AppError::validation("Adjunto no válido"));
    }
    let mime = attachments::mime_for(&name);
    if !matches!(lang.as_str(), "eng" | "spa" | "spa+eng") {
        return Err(AppError::validation("Idioma no admitido"));
    }
    tauri::async_runtime::spawn_blocking(move || {
        let out = if mime.starts_with("image/") {
            Command::new("tesseract")
                .arg(path)
                .args(["stdout", "-l", &lang])
                .output()
                .map_err(|_| {
                    AppError::validation(
                        "Instala Tesseract OCR y los idiomas elegidos para extraer texto.",
                    )
                })?
        } else {
            return Err(AppError::validation("Elige una imagen para aplicar OCR."));
        };
        if !out.status.success() {
            return Err(AppError::validation(
                "Tesseract no pudo leer la imagen. Comprueba los paquetes de idioma.",
            ));
        }
        Ok(String::from_utf8_lossy(&out.stdout).into_owned())
    })
    .await
    .map_err(|e| AppError::Internal(e.to_string()))?
}

#[tauri::command]
pub async fn open_capture(app: tauri::AppHandle) -> AppResult<()> {
    if let Some(win) = app.get_webview_window("capture") {
        win.show().map_err(internal)?;
        win.set_focus().map_err(internal)?;
    } else {
        tauri::WebviewWindowBuilder::new(
            &app,
            "capture",
            tauri::WebviewUrl::App("index.html".into()),
        )
        .title("Strand · Nota rápida")
        .inner_size(460., 330.)
        .min_inner_size(320., 230.)
        .always_on_top(true)
        .build()
        .map_err(internal)?;
    }
    Ok(())
}
fn internal(e: impl std::fmt::Display) -> AppError {
    AppError::Internal(e.to_string())
}
#[tauri::command]
pub async fn capture_shortcut(app: tauri::AppHandle, shortcut: String) -> AppResult<()> {
    let manager = app.global_shortcut();
    manager.unregister_all().map_err(internal)?;
    if !shortcut.is_empty() {
        manager
            .on_shortcut(shortcut.as_str(), |handle, _, event| {
                if event.state == ShortcutState::Pressed {
                    let app = handle.clone();
                    tauri::async_runtime::spawn(async move {
                        let _ = open_capture(app).await;
                    });
                }
            })
            .map_err(internal)?;
    }
    Ok(())
}

// Historial local y explícito por nota. Nunca se ejecuta un push desde Strand.
fn git(dir: &Path, args: &[&str]) -> AppResult<String> {
    let output = Command::new("git")
        .current_dir(dir)
        .args([
            "-c",
            "core.hooksPath=/dev/null",
            "-c",
            "commit.gpgSign=false",
            "-c",
            "user.name=Strand",
            "-c",
            "user.email=strand@localhost",
        ])
        .args(args)
        .output()
        .map_err(|_| AppError::validation("Instala Git para usar este historial."))?;
    if !output.status.success() {
        return Err(AppError::Internal(
            String::from_utf8_lossy(&output.stderr).into_owned(),
        ));
    }
    Ok(String::from_utf8_lossy(&output.stdout).into_owned())
}
pub(crate) fn version(dir: &Path, id: &str, body: &str, action: &str) -> AppResult<String> {
    let key = BASE64.encode(id).replace('/', "_").replace('+', "-");
    if key.is_empty() || key.len() > 180 {
        return Err(AppError::validation("Identificador no válido"));
    }
    let filename = format!("{key}.md");
    let root = dir.join("historial-git");
    if action == "save" {
        fs::create_dir_all(&root)?;
        if !root.join(".git").is_dir() {
            git(&root, &["init", "-q"])?;
        }
        attachments::write_atomic(&root.join(&filename), body.as_bytes())?;
        git(&root, &["add", "--", &filename])?;
        git(
            &root,
            &[
                "commit",
                "--allow-empty",
                "-m",
                "Versión local",
                "--",
                &filename,
            ],
        )?;
    }
    if !root.join(".git").is_dir() {
        return Ok(String::new());
    }
    if action == "list" || action == "save" {
        return git(&root, &["log", "-100", "--format=%H %cI", "--", &filename]);
    }
    if action.len() != 40 || !action.bytes().all(|b| b.is_ascii_hexdigit()) {
        return Err(AppError::validation("Versión no válida"));
    }
    git(&root, &["show", &format!("{action}:{filename}")])
}
#[tauri::command]
pub async fn note_git(state: AppState, id: String, action: String) -> AppResult<String> {
    let dir = state.data_dir.clone();
    crate::commands::blocking(&state, move |conn, _| {
        let note = notes::get(conn, &id)?;
        version(&dir, &id, &note.body, &action)
    })
    .await
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn git_roundtrip() {
        let dir = tempfile::tempdir().unwrap();
        let log = version(dir.path(), "a", "uno", "save").unwrap();
        let rev = log.split_whitespace().next().unwrap();
        version(dir.path(), "a", "dos", "save").unwrap();
        assert_eq!(version(dir.path(), "a", "", rev).unwrap(), "uno");
        assert!(version(dir.path(), "a", "", "../escape").is_err());
    }
    #[test]
    fn task_index_tracks_writes_and_rejects_stale_revisions() {
        use crate::models::{CreateNote, UpdateNote};
        let db = crate::db::open_in_memory().unwrap();
        let note = notes::create(
            &db,
            &CreateNote {
                title: "Proyecto".into(),
                body: "- [ ] Revisar\n- [ ] Revisar".into(),
                folder_id: None,
            },
        )
        .unwrap();
        for step in 0..100 {
            let before = entries(&db).unwrap().remove(0);
            let done = step % 2 == 0;
            let second = if done { "- [x] Revisar" } else { "- [ ] Revisar" };
            let edit = UpdateNote {
                title: None,
                body: Some(format!("- [ ] Revisar\n{second}")),
                expected_version: before.version,
            };
            let saved = notes::update(&db, &note.id, &edit).unwrap();
            let stale = UpdateNote {
                body: Some("Edición obsoleta".into()),
                ..edit
            };
            assert!(notes::update(&db, &note.id, &stale).is_err());
            let after = entries(&db).unwrap().remove(0);
            assert_eq!(after.version, saved.version);
            assert_eq!(after.done, usize::from(done));
            assert_eq!(after.pending + after.done, 2);
            assert_eq!(after.tasks[0], (0, "- [ ] Revisar".into()));
            assert_eq!(after.tasks[1], (1, second.into()));
        }
    }

    #[test]
    fn library_tasks() {
        let db = crate::db::open_in_memory().unwrap();
        notes::create(
            &db,
            &crate::models::CreateNote {
                title: "Ejemplo".into(),
                body: concat!(
                    "- [ ] Pendiente\n````markdown\n```\n- [ ] ejemplo\n```\n`````\n",
                    "~~~\n~~~texto\n- [x] ejemplo\n~~~\n- [x] Lista"
                ).into(),
                folder_id: None,
            },
        )
        .unwrap();
        let items = entries(&db).unwrap();
        assert_eq!(items[0].tasks.len(), 2);
        assert_eq!(items[0].version, 1);
        assert_eq!((items[0].pending, items[0].done), (1, 1));
    }
}

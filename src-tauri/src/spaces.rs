use crate::{
    commands::AppState,
    db,
    error::{AppError, AppResult},
};
use serde::Serialize;
use std::{
    fs,
    io::Write,
    path::{Path, PathBuf},
};
use tauri::Manager;
use uuid::Uuid;

#[derive(Serialize)]
pub struct Space {
    pub id: String,
    pub name: String,
}

pub fn dir(root: &Path, id: &str) -> AppResult<PathBuf> {
    if id == "main" {
        return Ok(root.into());
    }
    let uuid = Uuid::parse_str(id).map_err(|_| AppError::validation("Espacio no válido"))?;
    let path = root.join("spaces").join(uuid.to_string());
    if !path.symlink_metadata()?.is_dir() || !path.join("notas.db").is_file() {
        return Err(AppError::validation("No se encontró la base del espacio"));
    }
    Ok(path)
}
pub fn active(root: &Path) -> AppResult<PathBuf> {
    let path = root.join("active-space");
    if !path.try_exists()? {
        return Ok(root.into());
    }
    dir(root, &fs::read_to_string(path)?)
}
pub fn catalog(root: &Path) -> AppResult<Vec<Space>> {
    read_catalog(root, false)
}

pub(crate) fn backup_catalog(root: &Path) -> AppResult<Vec<Space>> {
    read_catalog(root, true)
}

fn read_catalog(root: &Path, strict: bool) -> AppResult<Vec<Space>> {
    let mut list = vec![Space {
        id: "main".into(),
        name: "Principal".into(),
    }];
    let base = root.join("spaces");
    fs::create_dir_all(&base)?;
    for e in fs::read_dir(base)? {
        let e = e?;
        let id = e.file_name().to_string_lossy().into_owned();
        if Uuid::parse_str(&id).is_err() {
            continue;
        }
        let name = dir(root, &id).and_then(|path| Ok(fs::read_to_string(path.join("name"))?));
        match name {
            Ok(name) => list.push(Space { id, name }),
            Err(e) if strict => return Err(AppError::validation(format!(
                "No se pudo leer el espacio {id}. Se canceló la copia completa. {e}"
            ))),
            Err(_) => continue,
        }
    }
    list[1..].sort_by(|a, b| a.name.cmp(&b.name));
    Ok(list)
}
fn create(root: &Path, name: &str) -> AppResult<Space> {
    let name = name.trim();
    if name.is_empty()
        || name.chars().count() > 48
        || name.chars().any(char::is_control)
        || catalog(root)?
            .iter()
            .any(|s| s.name.to_lowercase() == name.to_lowercase())
    {
        return Err(AppError::validation(
            "Elige un nombre único de hasta 48 caracteres.",
        ));
    }
    let id = Uuid::new_v4().to_string();
    let path = root.join("spaces").join(&id);
    fs::create_dir(&path)?;
    fs::create_dir(path.join("attachments"))?;
    db::open(&path.join("notas.db"))?;
    fs::write(path.join("name"), name)?;
    Ok(Space {
        id,
        name: name.into(),
    })
}
pub(crate) fn root(app: &tauri::AppHandle) -> AppResult<PathBuf> {
    app.path()
        .app_data_dir()
        .map_err(|e| AppError::Internal(e.to_string()))
}
#[tauri::command]
pub fn spaces(
    app: tauri::AppHandle,
    state: AppState,
) -> AppResult<(String, Vec<Space>)> {
    let base = root(&app)?;
    let id = if state.data_dir == base {
        "main".into()
    } else {
        state
            .data_dir
            .file_name()
            .unwrap_or_default()
            .to_string_lossy()
            .into_owned()
    };
    Ok((id, catalog(&base)?))
}
#[tauri::command]
pub fn create_space(app: tauri::AppHandle, name: String) -> AppResult<Space> {
    create(&root(&app)?, &name)
}
#[tauri::command]
pub async fn switch_space(app: tauri::AppHandle, id: String) -> AppResult<()> {
    if app.get_webview_window("capture").is_some() {
        return Err(AppError::validation(
            "Cierra la ventana de nota rápida antes de cambiar de espacio.",
        ));
    }
    let base = root(&app)?;
    activate(&base, &id, &app.state::<std::sync::Mutex<AppState>>())
}

fn activate(base: &Path, id: &str, current: &std::sync::Mutex<AppState>) -> AppResult<()> {
    let target = dir(base, id)?;
    let next = AppState::open(target)?;
    let mut state = current.lock().map_err(|_| AppError::Internal("Estado de espacio inconsistente".into()))?;
    let mut tmp = tempfile::NamedTempFile::new_in(base)?;
    tmp.write_all(id.as_bytes())?;
    tmp.persist(base.join("active-space"))
        .map_err(|e| e.error)?;
    *state = next;
    Ok(())
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn switch_keeps_in_flight_commands_isolated() {
        let tmp = tempfile::tempdir().unwrap();
        let root = tmp.path();
        let original = AppState::open(root.into()).unwrap();
        let current = std::sync::Mutex::new(original.clone());
        let other = create(root, "Casa").unwrap();
        activate(root, &other.id, &current).unwrap();
        let next = current.lock().unwrap().clone();
        assert_eq!(next.data_dir, active(root).unwrap());
        assert_ne!(original.attachments_dir, next.attachments_dir);
        assert!(!std::sync::Arc::ptr_eq(&original.db, &next.db));
        assert!(activate(root, "invalid", &current).is_err());
        assert_eq!(current.lock().unwrap().data_dir, next.data_dir);
        assert_eq!(active(root).unwrap(), next.data_dir);
        activate(root, "main", &current).unwrap();
        assert_eq!(current.lock().unwrap().data_dir, root);
        assert_eq!(active(root).unwrap(), root);
    }

    #[test]
    fn isolated_spaces() {
        let tmp = tempfile::tempdir().unwrap();
        let root = tmp.path();
        assert_eq!(active(root).unwrap(), root);
        let original = db::open(&root.join("notas.db")).unwrap();
        crate::repo::notes::create(
            &original,
            &crate::models::CreateNote {
                title: "Personal".into(),
                body: "contenido".into(),
                folder_id: None,
            },
        )
        .unwrap();
        let first = create(root, "Casa").unwrap();
        assert!(create(root, " casa ").is_err());
        assert!(dir(root, "../../foo").is_err());
        fs::write(root.join("active-space"), first.id).unwrap();
        assert_ne!(active(root).unwrap(), root);
        assert!(active(root).unwrap().join("attachments").is_dir());
        let second = db::open(&active(root).unwrap().join("notas.db")).unwrap();
        assert!(crate::repo::notes::list(&second).unwrap().is_empty());
        assert_eq!(crate::repo::notes::list(&original).unwrap().len(), 1);
        assert_eq!(catalog(root).unwrap().len(), 2);
    }
}

// Mantener únicamente copias propias con nombre de fecha válido.
fn backup(
    conn: &rusqlite::Connection,
    attachments: &Path,
    folder: &Path,
    today: chrono::NaiveDate,
) -> AppResult<String> {
    fs::create_dir_all(folder)?;
    let target = folder.join(format!("strand-{today}.zip"));
    if !target.try_exists()? {
        crate::vault::export::export_zip(conn, attachments, &target, true)?;
        let mut files = vec![];
        for entry in fs::read_dir(folder)? {
            let entry = entry?;
            let name = entry.file_name();
            let name = name.to_string_lossy();
            if entry.file_type()?.is_file()
                && let Some(date) = name
                    .strip_prefix("strand-")
                    .and_then(|s| s.strip_suffix(".zip"))
                && date.len() == 10
                && let Ok(date) = chrono::NaiveDate::parse_from_str(date, "%Y-%m-%d")
                && date <= today
            {
                files.push((date, entry.path()))
            }
        }
        files.sort();
        for (_, path) in files.into_iter().rev().skip(7) {
            fs::remove_file(path)?
        }
    }
    Ok(target.display().to_string())
}
#[tauri::command]
pub async fn daily_backup(state: AppState) -> AppResult<String> {
    let folder = state.data_dir.join("daily-backups");
    crate::commands::blocking(&state, move |conn, attachments| {
        backup(
            conn,
            attachments,
            &folder,
            chrono::Local::now().date_naive(),
        )
    })
    .await
}
#[cfg(test)]
mod backup_tests {
    use super::*;
    #[test]
    fn rotates_own_backups() {
        let temp = tempfile::tempdir().unwrap();
        let dir = temp.path();
        let db = db::open_in_memory().unwrap();
        fs::write(dir.join("manual.zip"), "manual").unwrap();
        for day in 1..=9 {
            let date = chrono::NaiveDate::from_ymd_opt(2026, 1, day).unwrap();
            backup(&db, dir, dir, date).unwrap();
        }
        assert!(dir.join("manual.zip").exists());
        assert!(!dir.join("strand-2026-01-02.zip").exists());
        assert_eq!(fs::read_dir(dir).unwrap().count(), 8);
    }
}

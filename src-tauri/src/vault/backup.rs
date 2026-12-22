use super::{export::export_selection, sanitize_segment};
use crate::{
    error::{AppError, AppResult},
    models::ExportReport,
    spaces,
};
use rusqlite::{Connection, OpenFlags};
use std::io::Write;
use std::path::{Path, PathBuf};
use zip::{CompressionMethod, ZipWriter, write::SimpleFileOptions};

#[derive(serde::Deserialize)]
#[serde(
    tag = "kind",
    rename_all = "camelCase",
    rename_all_fields = "camelCase"
)]
pub enum Scope {
    Folder { space_id: String, folder_id: String },
    Workspace { space_id: String },
    All,
}

// Las bases ajenas se leen sin ejecutar migraciones ni cambiar el espacio activo.
pub fn open_space(root: &Path, id: &str) -> AppResult<(Connection, PathBuf)> {
    let dir = spaces::dir(root, id)?;
    let conn = Connection::open_with_flags(dir.join("notas.db"), OpenFlags::SQLITE_OPEN_READ_ONLY)?;
    Ok((conn, dir.join("attachments")))
}

fn single(
    root: &Path,
    id: &str,
    folder: Option<&str>,
    dest: &Path,
    trash: bool,
) -> AppResult<ExportReport> {
    let (conn, attachments) = open_space(root, id)?;
    export_selection(&conn, &attachments, dest, trash, folder)
}

pub fn export(root: &Path, dest: &Path, trash: bool, scope: Scope) -> AppResult<ExportReport> {
    if !dest
        .extension()
        .is_some_and(|ext| ext.eq_ignore_ascii_case("zip"))
    {
        return Err(AppError::validation("Guarda la copia con extensión .zip"));
    }
    match scope {
        Scope::Folder {
            space_id,
            folder_id,
        } => single(root, &space_id, Some(&folder_id), dest, trash),
        Scope::Workspace { space_id } => single(root, &space_id, None, dest, trash),
        Scope::All => all(root, dest, trash),
    }
}

pub const MANIFEST: &str = "strand-workspaces.json";

fn all(root: &Path, dest: &Path, trash: bool) -> AppResult<ExportReport> {
    let spaces = spaces::backup_catalog(root)?;
    let parent = dest
        .parent()
        .filter(|p| !p.as_os_str().is_empty())
        .unwrap_or(Path::new("."));
    let mut tmp = tempfile::NamedTempFile::new_in(parent)?;
    let mut zip = ZipWriter::new(tmp.as_file_mut());
    let scratch = tempfile::tempdir_in(parent)?;
    let inner = scratch.path().join("workspace.zip");
    let mut report = ExportReport {
        path: dest.display().to_string(),
        ..Default::default()
    };
    let mut manifest = Vec::new();
    for (index, space) in spaces.iter().enumerate() {
        let result = single(root, &space.id, None, &inner, trash)
            .map_err(|e| AppError::validation(format!("Espacio «{}». {e}", space.name)))?;
        report.notes += result.notes;
        report.folders += result.folders;
        report.attachments += result.attachments;
        let file = format!(
            "{:03} - {}.zip",
            index + 1,
            sanitize_segment(&space.name, "Espacio")
        );
        manifest.push(serde_json::json!({"id":space.id, "name":space.name, "file":file}));
        let mut input = std::fs::File::open(&inner)?;
        let opts = SimpleFileOptions::default()
            .compression_method(CompressionMethod::Stored)
            .large_file(input.metadata()?.len() >= u32::MAX as u64);
        zip.start_file(file, opts)?;
        std::io::copy(&mut input, &mut zip)?;
        drop(input);
        std::fs::remove_file(&inner)?;
    }
    zip.start_file(MANIFEST, SimpleFileOptions::default())?;
    let metadata = serde_json::json!({"version":1,"includeTrash":trash,"workspaces":manifest});
    zip.write_all(metadata.to_string().as_bytes())?;
    zip.finish()?.sync_all()?;
    tmp.persist(dest).map_err(|e| e.error)?;
    Ok(report)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{
        attachments, db,
        models::CreateNote,
        repo::{folders, notes, trash},
        vault::import_zip::import_zip,
    };
    use std::fs;
    use zip::ZipArchive;

    fn note(db: &Connection, title: &str, folder: Option<&str>, body: &str) -> String {
        notes::create(
            db,
            &CreateNote {
                title: title.into(),
                body: body.into(),
                folder_id: folder.map(str::to_owned),
            },
        )
        .unwrap()
        .id
    }

    fn other(root: &Path) -> (String, Connection) {
        let id = uuid::Uuid::new_v4().to_string();
        let dir = root.join("spaces").join(&id);
        fs::create_dir_all(&dir).unwrap();
        fs::write(dir.join("name"), "Equipo Demo").unwrap();
        (id, db::open(&dir.join("notas.db")).unwrap())
    }

    #[test]
    fn all_fails_if_a_registered_space_is_unreadable() {
        let tmp = tempfile::tempdir().unwrap();
        let root = tmp.path();
        let _main = db::open(&root.join("notas.db")).unwrap();
        let broken = root.join("spaces").join(uuid::Uuid::new_v4().to_string());
        fs::create_dir_all(&broken).unwrap();
        fs::write(broken.join("name"), "Incompleto").unwrap();
        let dest = root.join("backup.zip");
        assert!(export(root, &dest, false, Scope::All).is_err());
        assert!(!dest.exists());
        assert!(!broken.join("notas.db").exists());
    }

    #[test]
    fn folder_preserves_only_selected_branch_and_its_attachments() {
        let tmp = tempfile::tempdir().unwrap();
        let root = tmp.path();
        let (id, db) = other(root);
        let outer = folders::create(&db, "Privada", None).unwrap();
        let selected = folders::create(&db, "Proyecto", Some(&outer.id)).unwrap();
        let child = folders::create(&db, "Informes", Some(&selected.id)).unwrap();
        folders::create(&db, "Vacía", Some(&child.id)).unwrap();
        let att = root.join("spaces").join(&id).join("attachments");
        let name = attachments::save(&att, b"v 0 0 0\nv 1 0 0\nv 0 1 0\nf 1 2 3").unwrap();
        note(
            &db,
            "Archivo",
            Some(&child.id),
            &format!("[Adjunto](attachments/{name})"),
        );
        note(&db, "Raíz", None, "No copiar");
        note(
            &db,
            "Fuera",
            Some(&outer.id),
            "![Falta](attachments/ausente.png)",
        );
        let deleted = note(&db, "Borrada", Some(&selected.id), "");
        trash::trash_note(&db, &deleted).unwrap();
        let dest = root.join("folder.zip");
        let scope = || Scope::Folder {
            space_id: id.clone(),
            folder_id: selected.id.clone(),
        };
        let report = export(root, &dest, false, scope()).unwrap();
        assert_eq!(
            (report.folders, report.notes, report.attachments),
            (3, 1, 1)
        );
        let restored = db::open_in_memory().unwrap();
        let imported = import_zip(&restored, &root.join("restored"), &dest).unwrap();
        assert_eq!(
            (imported.notes_created, imported.attachments_imported),
            (1, 1)
        );
        let dirs = folders::list(&restored).unwrap();
        assert_eq!(dirs.len(), 3);
        assert!(
            dirs.iter()
                .any(|d| d.name == "Proyecto" && d.parent_id.is_none())
        );
        assert!(dirs.iter().any(|d| d.name == "Vacía"));
        assert_eq!(export(root, &dest, true, scope()).unwrap().notes, 2);
        let previous = fs::read(&dest).unwrap();
        trash::trash_folder(&db, &selected.id).unwrap();
        assert!(export(root, &dest, true, scope()).is_err());
        assert_eq!(fs::read(&dest).unwrap(), previous);
    }

    #[test]
    fn workspace_and_bundle_restore_independently_without_switching() {
        let tmp = tempfile::tempdir().unwrap();
        let root = tmp.path();
        let main = db::open(&root.join("notas.db")).unwrap();
        let (id, other) = other(root);
        fs::write(root.join("active-space"), "main").unwrap();
        let first = note(&main, "Mismo título", None, "Personal");
        let second = note(&other, "Mismo título", None, "Empresa");
        let dest = root.join("copia.zip");
        let scope: Scope =
            serde_json::from_value(serde_json::json!({"kind":"workspace","spaceId":id})).unwrap();
        assert_eq!(export(root, &dest, false, scope).unwrap().notes, 1);
        let restored = db::open_in_memory().unwrap();
        import_zip(&restored, &root.join("restored"), &dest).unwrap();
        assert_eq!(notes::get(&restored, &second).unwrap().body, "Empresa");
        assert!(notes::get(&restored, &first).is_err());
        assert_eq!(export(root, &dest, false, Scope::All).unwrap().notes, 2);
        assert!(
            import_zip(&restored, &root.join("restored"), &dest)
                .unwrap_err()
                .to_string()
                .contains("Extrae")
        );
        let mut bundle = ZipArchive::new(fs::File::open(&dest).unwrap()).unwrap();
        let manifest: serde_json::Value =
            serde_json::from_reader(bundle.by_name(MANIFEST).unwrap()).unwrap();
        let workspaces = manifest["workspaces"].as_array().unwrap();
        assert_eq!(workspaces.len(), 2);
        for item in workspaces {
            let file = item["file"].as_str().unwrap();
            let inner = root.join(file);
            std::io::copy(
                &mut bundle.by_name(file).unwrap(),
                &mut fs::File::create(&inner).unwrap(),
            )
            .unwrap();
            let restored = db::open_in_memory().unwrap();
            let imported = import_zip(&restored, &root.join("restored"), &inner).unwrap();
            assert_eq!(imported.notes_created, 1);
            let expected = if item["id"] == "main" {
                &first
            } else {
                &second
            };
            assert!(notes::get(&restored, expected).is_ok());
        }
        assert_eq!(
            fs::read_to_string(root.join("active-space")).unwrap(),
            "main"
        );
        drop(bundle);
        let before = fs::read(&dest).unwrap();
        note(&other, "Rota", None, "![Falta](attachments/ausente.png)");
        assert!(export(root, &dest, false, Scope::All).is_err());
        assert_eq!(fs::read(&dest).unwrap(), before);
    }
}

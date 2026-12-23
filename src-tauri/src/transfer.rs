use crate::{
    attachments,
    commands::{AppState, blocking},
    db,
    error::{AppError, AppResult},
    repo::folders,
    spaces,
};
use rusqlite::{Connection, Transaction, TransactionBehavior, params};
use std::{collections::HashSet, fs, path::Path};

#[derive(serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Kind {
    Folder,
    Note,
}

#[tauri::command]
pub async fn move_to_space(
    app: tauri::AppHandle,
    state: AppState,
    kind: Kind,
    id: String,
    space_id: String,
    folder_id: Option<String>,
) -> AppResult<()> {
    let target = spaces::dir(&spaces::root(&app)?, &space_id)?;
    let source = state.data_dir.clone();
    blocking(&state, move |conn, _| {
        transfer(conn, &source, &target, kind, &id, folder_id.as_deref())
    })
    .await
}

fn transfer(
    conn: &Connection,
    source: &Path,
    target: &Path,
    kind: Kind,
    id: &str,
    parent: Option<&str>,
) -> AppResult<()> {
    if source == target {
        return Err(AppError::validation("Elige otro espacio de trabajo."));
    }
    // En WAL, confirmar dos bases adjuntas a la vez no garantiza atomicidad
    // ante un corte. Bloquear el origen y confirmar primero el destino.
    let src = Transaction::new_unchecked(conn, TransactionBehavior::Immediate)?;
    let mut dst = db::open(&target.join("notas.db"))?;
    dst.execute_batch("PRAGMA synchronous = FULL;")?;
    dst.execute(
        "ATTACH DATABASE ?1 AS origin",
        [source
            .join("notas.db")
            .to_str()
            .ok_or_else(|| AppError::validation("Ruta de origen no válida"))?],
    )?;
    let tx = dst.transaction()?;
    folders::ensure_live(&tx, parent)?;
    tx.execute_batch(
        "CREATE TEMP TABLE branch(id TEXT PRIMARY KEY);
                      CREATE TEMP TABLE selected(id TEXT PRIMARY KEY);",
    )?;
    match kind {
        Kind::Folder => {
            let folder = folders::get(&src, id)?;
            if folders::unique_name(&tx, parent, &folder.name, id)? != folder.name {
                return Err(AppError::conflict(
                    "Ya existe una carpeta con ese nombre. Elige otra ubicación.",
                ));
            }
            tx.execute("INSERT INTO branch WITH RECURSIVE tree(id) AS (
                SELECT id FROM origin.folders WHERE id=?1 AND deleted_at IS NULL
                UNION SELECT f.id FROM origin.folders f JOIN tree ON f.parent_id=tree.id WHERE f.deleted_at IS NULL
            ) SELECT id FROM tree", [id])?;
            tx.execute("INSERT INTO selected SELECT id FROM origin.notes WHERE folder_id IN branch AND deleted_at IS NULL", [])?;
            tx.execute("INSERT INTO main.folders(id,parent_id,name,sort_order,version,created_at,updated_at)
                SELECT id,CASE WHEN id=?1 THEN ?2 ELSE parent_id END,name,sort_order,version,created_at,updated_at
                FROM origin.folders WHERE id IN branch", params![id,parent])?;
        }
        Kind::Note => {
            if tx.execute("INSERT INTO selected SELECT id FROM origin.notes WHERE id=?1 AND deleted_at IS NULL", [id])? == 0 {
                return Err(AppError::not_found("La nota ya no está disponible."));
            }
        }
    }
    tx.execute("INSERT INTO main.notes(id,folder_id,title,title_key,body,version,created_at,updated_at)
        SELECT id,CASE WHEN folder_id IN branch THEN folder_id ELSE ?1 END,title,title_key,body,version,created_at,updated_at
        FROM origin.notes WHERE id IN selected", [parent])?;
    tx.execute_batch(
        "INSERT INTO main.note_versions(id,note_id,title,body,created_at)
        SELECT id,note_id,title,body,created_at FROM origin.note_versions WHERE note_id IN selected;
        INSERT INTO main.note_links(source_id,target_key,target_title)
        SELECT source_id,target_key,target_title FROM origin.note_links WHERE source_id IN selected;
        INSERT INTO main.tags(id,name,color,created_at)
        SELECT id,name,color,created_at FROM origin.tags
        WHERE id IN (SELECT tag_id FROM origin.note_tags WHERE note_id IN selected)
        ON CONFLICT(name) DO NOTHING;
        INSERT INTO main.note_tags(note_id,tag_id,created_at)
        SELECT nt.note_id,t.id,nt.created_at FROM origin.note_tags nt
        JOIN origin.tags old ON old.id=nt.tag_id JOIN main.tags t ON t.name=old.name
        WHERE nt.note_id IN selected;",
    )?;

    let mut files = HashSet::new();
    let mut stmt = tx.prepare(
        "SELECT body FROM main.notes WHERE id IN selected UNION ALL
                               SELECT body FROM main.note_versions WHERE note_id IN selected",
    )?;
    for body in stmt.query_map([], |r| r.get::<_, String>(0))? {
        attachments::collect_refs(&body?, &mut files);
    }
    drop(stmt);
    // Preparar la retirada de los mismos identificadores sin confirmar aún.
    // Si falla un adjunto o el destino, se revierte también el origen.
    src.execute_batch("CREATE TEMP TABLE moving_folders(id TEXT PRIMARY KEY);")?;
    {
        let mut ids = tx.prepare("SELECT id FROM branch")?;
        let mut insert = src.prepare("INSERT INTO moving_folders VALUES (?1)")?;
        for row in ids.query_map([], |row| row.get::<_, String>(0))? {
            insert.execute([row?])?;
        }
    }
    let removed = match kind {
        Kind::Note => src.execute("DELETE FROM notes WHERE id=?1 AND deleted_at IS NULL", [id])?,
        Kind::Folder => src.execute(
            "DELETE FROM notes WHERE folder_id IN moving_folders AND deleted_at IS NULL",
            [],
        )?,
    };
    let copied: i64 = tx.query_row("SELECT count(*) FROM selected", [], |row| row.get(0))?;
    if removed as i64 != copied {
        return Err(AppError::conflict("El origen cambió durante el traslado."));
    }
    src.execute_batch("UPDATE folders SET parent_id=NULL WHERE parent_id IN moving_folders AND deleted_at IS NOT NULL;
        DELETE FROM folders WHERE id IN moving_folders;
        DROP TABLE moving_folders;")?;

    let dir = target.join("attachments");
    fs::create_dir_all(&dir)?;
    let mut created = Vec::new();
    let result = (|| -> AppResult<()> {
        for name in files {
            let from = attachments::path_for(&source.join("attachments"), &name)?;
            let to = attachments::path_for(&dir, &name)?;
            if !from.symlink_metadata().is_ok_and(|m| m.is_file()) {
                return Err(AppError::validation(format!(
                    "Falta el adjunto {name} en el origen."
                )));
            }
            if to.try_exists()? {
                if !to.symlink_metadata()?.is_file() || fs::read(from)? != fs::read(to)? {
                    return Err(AppError::conflict(format!(
                        "Ya existe otro adjunto llamado {name}."
                    )));
                }
                continue;
            }
            let mut tmp = tempfile::NamedTempFile::new_in(&dir)?;
            std::io::copy(&mut fs::File::open(from)?, &mut tmp)?;
            tmp.as_file().sync_all()?;
            tmp.persist_noclobber(&to).map_err(|e| e.error)?;
            created.push(to);
        }
        tx.commit()?;
        Ok(())
    })();
    if let Err(error) = result {
        for path in created {
            let _ = fs::remove_file(path);
        }
        return Err(error);
    }
    src.commit().map_err(|e| AppError::Internal(format!(
        "El contenido se guardó en el destino, pero no se pudo confirmar su retirada del origen. Revisa ambos espacios. {e}"
    )))?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{
        models::{CreateNote, UpdateNote},
        repo::{notes, tags, trash},
    };

    #[test]
    fn moves_tree_and_returns_single_note() {
        let a = tempfile::tempdir().unwrap();
        let b = tempfile::tempdir().unwrap();
        let src = db::open(&a.path().join("notas.db")).unwrap();
        let dst = db::open(&b.path().join("notas.db")).unwrap();
        let root = folders::create(&src, "Proyecto", None).unwrap();
        let sub = folders::create(&src, "Docs", Some(&root.id)).unwrap();
        let parent = folders::create(&dst, "Equipo", None).unwrap();
        let old = folders::create(&src, "Anterior", Some(&root.id)).unwrap();
        trash::trash_folder(&src, &old.id).unwrap();
        let note = notes::create(
            &src,
            &CreateNote {
                title: "Informe".into(),
                body: "![foto](attachments/a.png)".into(),
                folder_id: Some(sub.id.clone()),
            },
        )
        .unwrap();
        tags::set_for_note(&src, &note.id, &["contrato".into()]).unwrap();
        tags::create(&dst, "contrato", None).unwrap();
        notes::update(
            &src,
            &note.id,
            &UpdateNote {
                body: Some("[[Otra]]".into()),
                title: None,
                expected_version: 1,
            },
        )
        .unwrap();
        let run = || {
            transfer(
                &src,
                a.path(),
                b.path(),
                Kind::Folder,
                &root.id,
                Some(&parent.id),
            )
        };
        assert!(run().is_err());
        assert_eq!(notes::list(&src).unwrap().len(), 1);
        assert!(notes::list(&dst).unwrap().is_empty());
        fs::create_dir(a.path().join("attachments")).unwrap();
        fs::write(a.path().join("attachments/a.png"), b"foto").unwrap();
        fs::write(b.path().join("attachments/a.png"), b"otra foto").unwrap();
        assert!(run().is_err());
        assert_eq!(
            fs::read(b.path().join("attachments/a.png")).unwrap(),
            b"otra foto"
        );
        assert_eq!(notes::list(&src).unwrap().len(), 1);
        fs::remove_file(b.path().join("attachments/a.png")).unwrap();
        run().unwrap();
        assert!(notes::list(&src).unwrap().is_empty());
        assert!(folders::list(&src).unwrap().is_empty());
        assert!(
            folders::find(&src, &old.id)
                .unwrap()
                .unwrap()
                .deleted_at
                .is_some()
        );
        assert_eq!(
            folders::get(&dst, &root.id).unwrap().parent_id,
            Some(parent.id)
        );
        assert_eq!(notes::get(&dst, &note.id).unwrap().folder_id, Some(sub.id));
        assert_eq!(notes::list_versions(&dst, &note.id).unwrap().len(), 1);
        assert_eq!(notes::outgoing_links(&dst, &note.id).unwrap().len(), 1);
        assert_eq!(tags::for_note(&dst, &note.id).unwrap().len(), 1);
        assert_eq!(
            fs::read(b.path().join("attachments/a.png")).unwrap(),
            b"foto"
        );
        transfer(&dst, b.path(), a.path(), Kind::Note, &note.id, None).unwrap();
        assert!(notes::list(&dst).unwrap().is_empty());
        assert_eq!(notes::get(&src, &note.id).unwrap().folder_id, None);
    }

    #[test]
    fn rejects_invalid_destinations_without_removing_source() {
        let a = tempfile::tempdir().unwrap();
        let b = tempfile::tempdir().unwrap();
        let src = db::open(&a.path().join("notas.db")).unwrap();
        let dst = db::open(&b.path().join("notas.db")).unwrap();
        let f = folders::create(&src, "Proyecto", None).unwrap();
        folders::create(&dst, "Proyecto", None).unwrap();
        for (dir, parent) in [
            (a.path(), None),
            (b.path(), Some("missing")),
            (b.path(), None),
        ] {
            assert!(transfer(&src, a.path(), dir, Kind::Folder, &f.id, parent).is_err());
        }
        assert!(folders::get(&src, &f.id).is_ok());
        assert_eq!(folders::list(&dst).unwrap().len(), 1);
    }
}

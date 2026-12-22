use std::collections::{HashMap, HashSet};
use std::fs;
use std::io::Read;
use std::path::Path;
use std::sync::LazyLock;

use regex::{Captures, Regex};
use rusqlite::Connection;
use zip::ZipArchive;

use crate::attachments;
use crate::error::{AppError, AppResult};
use crate::models::{ImportReport, Note};
use crate::repo::{notes, tags};
use crate::util::{new_id, validate_title};
use crate::vault::{
    MAX_NOTE_BYTES, basename, dedupe_tags, normalize_ts, note_exists, note_id_exists, parse_frontmatter, rewrite_image_refs, FolderPaths,
};

const IMAGE_EXTS: &[&str] = &["png", "jpg", "jpeg", "gif", "webp", "svg", "pdf", "ogg", "webm", "wav", "m4a", "mp3", "mp4", "glb", "gltf", "obj", "stl", "fbx", "ply"];

/// Sección de relaciones del export de cogni-vault cuando no tenía ninguna.
static EMPTY_CONNECTIONS: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"\n*## Conexiones\s*\n+No hay conexiones directas\.\s*$").unwrap());

// Inversa de BODY_REF. No interpretar otras partes de una nota de Strand
// como enlaces de Obsidian ni eliminar sus títulos o espacios finales.
static ARCHIVE_REF: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r#"\]\((?:\.\./)*_attachments/([A-Za-z0-9][A-Za-z0-9._-]*)((?:\s+"[^"\n]*")?\))"#).unwrap()
});

struct MdEntry {
    dirs: Vec<String>,
    stem: String,
    index: usize,
}

fn split_path(name: &str) -> Vec<String> {
    name.split(['/', '\\']).filter(|s| !s.is_empty() && *s != ".").map(str::to_string).collect()
}

fn hidden(parts: &[String]) -> bool {
    parts.iter().any(|p| p.starts_with('.') || p == "__MACOSX" || p == "..")
}

/// Importa un zip de Markdown (export de esta app, de cogni-vault u
/// Obsidian). La estructura de carpetas del zip se recrea tal cual. Las notas
/// que ya existen (mismo id o copia idéntica sin id) se omiten,
/// así que importar dos veces el mismo zip no duplica nada.
pub fn import_zip(conn: &Connection, attachments_dir: &Path, src: &Path) -> AppResult<ImportReport> {
    let mut archive = ZipArchive::new(fs::File::open(src)?)?;
    if archive.file_names().any(|name| name.is_ok_and(|n| n == super::backup::MANIFEST)) {
        return Err(AppError::validation("Esta copia contiene varios espacios. Extrae el ZIP del espacio que quieras recuperar e impórtalo en el espacio de destino."));
    }
    let mut report = ImportReport::default();
    let mut images: HashMap<String, String> = HashMap::new();
    let mut missing = HashSet::new();
    // Primero resolver imágenes y guardar solo índices y rutas. El orden
    // del ZIP no garantiza que la imagen llegue antes que su nota.
    let mut md: Vec<MdEntry> = Vec::new();
    let mut dirs: Vec<Vec<String>> = Vec::new();

    for i in 0..archive.len() {
        let mut entry = archive.by_index(i)?;
        let entry_name = entry.name()?.into_owned();
        let parts = split_path(&entry_name);
        if parts.is_empty() || hidden(&parts) {
            continue;
        }
        if entry.is_dir() {
            if parts[0] != super::export::ATTACHMENTS_DIR {
                dirs.push(parts);
            }
            continue;
        }
        let file_name = parts.last().unwrap().clone();
        let ext = file_name.rsplit_once('.').map(|(_, e)| e.to_ascii_lowercase()).unwrap_or_default();
        if ext == "md" {
            if entry.size() > MAX_NOTE_BYTES {
                return Err(AppError::validation(format!("«{file_name}» supera el límite de 10 MiB")));
            }
            let stem = file_name[..file_name.len() - 3].to_string();
            md.push(MdEntry {
                dirs: parts[..parts.len() - 1].to_vec(),
                stem,
                index: i,
            });
        } else if IMAGE_EXTS.contains(&ext.as_str()) {
            if entry.size() > attachments::MAX_BYTES as u64 {
                missing.insert(file_name);
                continue;
            }
            let mut buf = Vec::new();
            entry.by_ref().take(attachments::MAX_BYTES as u64 + 1).read_to_end(&mut buf)?;
            match attachments::save_named(attachments_dir, &file_name, &buf) {
                Ok((stored, created)) => {
                    report.attachments_imported += usize::from(created);
                    images.insert(file_name, stored);
                }
                Err(AppError::Validation(_)) => { missing.insert(file_name); }
                Err(e) => return Err(e),
            }
        }
    }

    if md.is_empty() && dirs.is_empty() {
        return Err(AppError::validation("El zip no contiene notas Markdown"));
    }

    let tx = conn.unchecked_transaction()?;
    let mut paths = FolderPaths::new();
    for d in &dirs {
        paths.ensure(&tx, d)?;
    }

    for entry in md {
        let file = archive.by_index(entry.index)?;
        let mut content = String::new();
        file.take(MAX_NOTE_BYTES + 1).read_to_string(&mut content)?;
        if content.len() as u64 > MAX_NOTE_BYTES {
            return Err(AppError::validation(format!("«{}» supera el límite de 10 MiB", entry.stem)));
        }
        let (fm, body) = parse_frontmatter(&content);
        drop(content);
        let given_id = fm.get("id").filter(|id| id.len() <= 100);
        if let Some(id) = given_id
            && note_id_exists(&tx, id)?
        {
            report.notes_skipped += 1;
            continue;
        }
        let native = fm.get("strand_format") == Some("1");
        let mut dirs = entry.dirs;
        let deleted_at = fm.get("deleted").or(fm.get("deleted_at")).map(|d| normalize_ts(Some(d)));
        // Un nombre de carpeta por sí solo nunca elimina una nota.
        if deleted_at.is_some() && dirs.first().is_some_and(|d| {
            d == super::export::TRASH_DIR || (!native && d.eq_ignore_ascii_case("papelera"))
        }) {
            dirs.remove(0);
        }

        let folder_id = paths.ensure(&tx, &dirs)?;
        let raw_title = fm.get("original_title").or(fm.get("title")).unwrap_or(&entry.stem);
        let title = validate_title(raw_title)
            .or_else(|_| validate_title(&entry.stem))
            .unwrap_or_else(|_| "Sin título".to_string());

        let mut resolve = |name: &str| {
            let stored = images.get(name);
            if stored.is_none() {
                missing.insert(name.to_string());
            }
            stored.cloned()
        };
        let body = if native {
            let mut body = body;
            if let Some((range, name)) = attachments::cover_ref(&body) {
                let stored = resolve(name).unwrap_or_else(|| name.to_owned());
                body.replace_range(range, &format!("{}{stored}", attachments::BODY_PREFIX));
            }
            let body = attachments::MODEL_REF.replace_all(&body, |c: &Captures| {
                let name = resolve(&c[2]).unwrap_or_else(|| c[2].to_owned());
                format!("{}{}{name}{}", &c[1], attachments::BODY_PREFIX, &c[3])
            });
            ARCHIVE_REF.replace_all(&body, |c: &Captures| {
                let name = resolve(&c[1]).unwrap_or_else(|| c[1].to_owned());
                format!("]({}{name}{}", attachments::BODY_PREFIX, &c[2])
            }).into_owned()
        } else {
            let rewritten = rewrite_image_refs(&body, |r| {
                if r.starts_with("http://") || r.starts_with("https://") || r.starts_with("data:") {
                    return None;
                }
                let name = basename(r);
                let (_, ext) = name.rsplit_once('.')?;
                if !IMAGE_EXTS.contains(&ext.to_ascii_lowercase().as_str()) {
                    return None;
                }
                resolve(name)
            });
            EMPTY_CONNECTIONS.replace(&rewritten, "").trim_end().to_string()
        };
        if given_id.is_none() && note_exists(&tx, folder_id.as_deref(), &title, &body, deleted_at.is_some())? {
            report.notes_skipped += 1;
            continue;
        }

        let created_at = normalize_ts(fm.get("created").or(fm.get("date")));
        let note = Note {
            id: given_id.map(str::to_owned).unwrap_or_else(new_id),
            folder_id,
            title,
            body,
            version: 1,
            updated_at: fm.get("updated").map(|u| normalize_ts(Some(u))).unwrap_or_else(|| created_at.clone()),
            created_at,
            deleted_at: deleted_at.clone(),
        };
        notes::insert_raw(&tx, &note)?;
        let note_tags = if native { fm.tags } else { dedupe_tags(&fm.tags) };
        for tag in note_tags {
            let tag_id = match tags::find_or_create(&tx, &tag) {
                Err(AppError::Validation(_)) if !native => continue,
                other => other?,
            };
            tags::attach(&tx, &note.id, &tag_id)?;
            report.tags_attached += 1;
        }
        report.notes_created += 1;
        if deleted_at.is_some() {
            report.notes_trashed += 1;
        }
    }

    report.attachments_missing = missing.len();
    report.folders_created = paths.created;
    tx.commit()?;
    Ok(report)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::open_in_memory;
    use crate::models::CreateNote;
    use crate::repo::{folders, trash};
    use std::io::Write;
    use zip::write::SimpleFileOptions;

    const PNG: &[u8] = b"\x89PNG\r\n\x1a\nDATA";

    #[test]
    fn export_then_import_roundtrip() {
        let tmp = tempfile::tempdir().unwrap();
        let att = tmp.path().join("att");
        let src = open_in_memory().unwrap();
        let img = attachments::save(&att, PNG).unwrap();
        let cover = attachments::save(&att, PNG).unwrap();

        let a = folders::create(&src, "Proyectos", None).unwrap();
        let b = folders::create(&src, "Rust", Some(&a.id)).unwrap();
        folders::create(&src, "Vacía", None).unwrap();
        let n = notes::create(&src, &CreateNote {
            title: "Ownership: \"borrow\"".into(),
            body: format!("---\ncover: attachments/{cover}\n---\nVer [[Lifetimes]]\n\n![diagrama](attachments/{img} \"Título\")"),
            folder_id: Some(b.id.clone()),
        }).unwrap();
        tags::set_for_note(&src, &n.id, &["rust".into()]).unwrap();
        let gone = notes::create(&src, &CreateNote { title: "Borrada".into(), body: "x".into(), folder_id: None }).unwrap();
        trash::trash_note(&src, &gone.id).unwrap();

        let zip_path = tmp.path().join("vault.zip");
        let rep = crate::vault::export::export_zip(&src, &att, &zip_path, true).unwrap();
        assert_eq!((rep.notes, rep.attachments), (2, 2));

        let dst = open_in_memory().unwrap();
        let att2 = tmp.path().join("att2");
        let imp = import_zip(&dst, &att2, &zip_path).unwrap();
        assert_eq!(imp.notes_created, 2);
        assert_eq!(imp.notes_trashed, 1);
        assert_eq!(imp.attachments_imported, 2);
        assert!(folders::list(&dst).unwrap().iter().any(|f| f.name == "Vacía"));

        let got = notes::get(&dst, &n.id).unwrap();
        assert_eq!(got.title, n.title);
        assert_eq!(got.body, n.body, "las rutas de imagen vuelven a attachments/");
        assert_eq!(got.created_at, n.created_at);
        let parent = folders::get(&dst, got.folder_id.as_deref().unwrap()).unwrap();
        assert_eq!(parent.name, "Rust");
        assert_eq!(tags::for_note(&dst, &n.id).unwrap()[0].name, "rust");
        assert!(notes::get(&dst, &gone.id).unwrap().deleted_at.is_some());
        assert!(att2.join(&img).exists());

        // Importar de nuevo no duplica.
        let again = import_zip(&dst, &att2, &zip_path).unwrap();
        assert_eq!((again.notes_created, again.notes_skipped), (0, 2));
    }

    #[test]
    fn imports_cogni_vault_export_layout() {
        let tmp = tempfile::tempdir().unwrap();
        let zip_path = tmp.path().join("cv.zip");
        {
            let mut z = zip::ZipWriter::new(fs::File::create(&zip_path).unwrap());
            let o = SimpleFileOptions::default();
            z.start_file("Ciencia/Física/DomainCore.md", o).unwrap();
            z.write_all(
                b"---\ntitle: \"DomainCore\"\noriginal_title: \"Domain Core\"\ntags:\n  - Nota\n  - Fisica\ndate: 2025-03-01\n---\nTexto ![img](/api/v1/images/a.png)\n\n## Conexiones\nNo hay conexiones directas.\n",
            ).unwrap();
            z.start_file("Papelera/Ciencia/Vieja.md", o).unwrap();
            z.write_all(b"---\ntitle: \"Vieja\"\ndeleted_at: \"2025-04-01T10:00:00.000Z\"\n---\nx").unwrap();
            z.start_file("_attachments/a.png", o).unwrap();
            z.write_all(PNG).unwrap();
            z.finish().unwrap();
        }
        let conn = open_in_memory().unwrap();
        let rep = import_zip(&conn, &tmp.path().join("att"), &zip_path).unwrap();
        assert_eq!((rep.notes_created, rep.notes_trashed, rep.folders_created), (2, 1, 2));
        let live = notes::list(&conn).unwrap();
        assert_eq!(live.len(), 1);
        let n = notes::get(&conn, &live[0].id).unwrap();
        assert_eq!(n.title, "Domain Core");
        assert_eq!(n.body, "Texto ![img](attachments/a.png)");
        assert_eq!(n.created_at, "2025-03-01T00:00:00.000Z");
        let t: Vec<_> = tags::for_note(&conn, &n.id).unwrap().into_iter().map(|t| t.name).collect();
        assert_eq!(t, ["fisica"]);
    }

    #[test]
    fn roundtrip_preserves_distinct_ids_live_trash_names_and_whitespace() {
        let tmp = tempfile::tempdir().unwrap();
        let att = tmp.path().join("att");
        let zip = tmp.path().join("strand.zip");
        let src = open_in_memory().unwrap();
        let f = folders::create(&src, "Papelera", None).unwrap();
        let mut originals = Vec::new();
        for (i, title) in ["C", "C++", "A", "A", "Tarea"].iter().enumerate() {
            let n = notes::create(&src, &CreateNote {
                title: title.to_string(),
                body: format!("\nTexto {i}  \n\n"),
                folder_id: (i == 4).then(|| f.id.clone()),
            }).unwrap();
            tags::set_for_note(&src, &n.id, &["nota".into(), "papelera".into()]).unwrap();
            originals.push(n);
        }
        crate::vault::export::export_zip(&src, &att, &zip, false).unwrap();
        let dst = open_in_memory().unwrap();
        let rep = import_zip(&dst, &att, &zip).unwrap();
        assert_eq!((rep.notes_created, rep.notes_skipped, rep.notes_trashed), (5, 0, 0));
        for n in originals {
            let restored = notes::get(&dst, &n.id).unwrap();
            assert_eq!(restored.title, n.title);
            assert_eq!(restored.body, n.body);
            assert_eq!(tags::for_note(&dst, &n.id).unwrap().len(), 2);
            if n.folder_id.is_some() {
                let parent = folders::get(&dst, restored.folder_id.as_deref().unwrap()).unwrap();
                assert_eq!(parent.name, "Papelera");
            }
        }
        let again = import_zip(&dst, &att, &zip).unwrap();
        assert_eq!((again.notes_created, again.notes_skipped), (0, 5));
    }

    #[test]
    fn query_and_reference_preserve_origin_after_zip_restore() {
        let tmp = tempfile::tempdir().unwrap();
        let zip = tmp.path().join("references.zip");
        let src = open_in_memory().unwrap();
        let body = "```strand-decision\nblockId: choice\nstatus: Pendiente\nquestion: q\nchoice: a\nreasons: b\nconsequences: c\n```";
        let origin = notes::create(&src, &CreateNote {
            title: "Origen".into(), body: body.into(), folder_id: None,
        }).unwrap();
        let linked = format!("```strand-referencia\nspace: main\nnote: {}\nblock: choice\n```\n\n```strand-consulta\nversion: 1\nsource: notes\nview: table\nfilter: {{}}\n```", origin.id);
        let note = notes::create(&src, &CreateNote {
            title: "Proyecto".into(), body: linked.clone(), folder_id: None,
        }).unwrap();
        crate::vault::export::export_zip(&src, &tmp.path().join("source"), &zip, false).unwrap();
        let dst = open_in_memory().unwrap();
        import_zip(&dst, &tmp.path().join("restored"), &zip).unwrap();
        assert_eq!(notes::get(&dst, &origin.id).unwrap().body, body);
        assert_eq!(notes::get(&dst, &note.id).unwrap().body, linked);
    }

    #[test]
    fn visual_block_survives_export_import_and_cleanup() {
        let tmp = tempfile::tempdir().unwrap();
        let att = tmp.path().join("source");
        let restored = tmp.path().join("restored");
        let zip = tmp.path().join("visual.zip");
        let src = open_in_memory().unwrap();
        let bytes = b"v 0 0 0\nv 1 0 0\nv 0 1 0\nf 1 2 3";
        let name = attachments::save(&att, bytes).unwrap();
        let other = attachments::save(&att, bytes).unwrap();
        let body = format!("```strand-3d\nmodel: attachments/{other}\n```\n\n```strand-3d\nfile: '[Modelo](attachments/{name})'\n```");
        let note = notes::create(&src, &CreateNote {title:"3D".into(), body:body.clone(), folder_id:None}).unwrap();
        crate::vault::export::export_zip(&src, &att, &zip, false).unwrap();
        let dst = open_in_memory().unwrap();
        import_zip(&dst, &restored, &zip).unwrap();
        assert_eq!(notes::get(&dst, &note.id).unwrap().body, body);
        assert!(attachments::prune_orphans(&dst,&restored).unwrap().is_empty());
        assert_eq!(std::fs::read(restored.join(name)).unwrap(), bytes);
        assert_eq!(std::fs::read(restored.join(other)).unwrap(), bytes);
    }

    #[test]
    fn missing_attachment_preserves_the_previous_backup() {
        let tmp = tempfile::tempdir().unwrap();
        let dest = tmp.path().join("backup.zip");
        fs::write(&dest, b"anterior").unwrap();
        let src = open_in_memory().unwrap();
        notes::create(&src, &CreateNote {
            title: "Foto".into(), body: "![x](attachments/foto.png)".into(), folder_id: None,
        }).unwrap();
        let err = crate::vault::export::export_zip(&src, tmp.path(), &dest, false).unwrap_err();
        assert!(err.to_string().contains("foto.png"));
        assert_eq!(fs::read(dest).unwrap(), b"anterior");
        assert_eq!(fs::read_dir(tmp.path()).unwrap().count(), 1);
    }

    #[test]
    fn external_notes_without_ids_are_deduplicated_by_content() {
        let tmp = tempfile::tempdir().unwrap();
        let path = tmp.path().join("external.zip");
        let mut zip = zip::ZipWriter::new(fs::File::create(&path).unwrap());
        for (name, title, body) in [
            ("a", "C", "uno"), ("b", "C++", "uno"), ("c", "C", "dos ![](missing.png)"),
        ] {
            zip.start_file(format!("Papelera/{name}.md"), SimpleFileOptions::default()).unwrap();
            write!(zip, "---\ntitle: {title}\n---\n{body}").unwrap();
        }
        zip.finish().unwrap();
        let conn = open_in_memory().unwrap();
        let rep = import_zip(&conn, tmp.path(), &path).unwrap();
        assert_eq!((rep.notes_created, rep.notes_trashed, rep.attachments_missing), (3, 0, 1));
        assert_eq!(import_zip(&conn, tmp.path(), &path).unwrap().notes_skipped, 3);
    }

    #[cfg(target_os = "linux")]
    #[test]
    #[ignore = "medición manual de memoria, ejecutar en un proceso independiente con --ignored --nocapture"]
    fn memory_roundtrip_32_mib() {
        fn memory() -> String {
            fs::read_to_string("/proc/self/status").unwrap().lines()
                .filter(|line| line.starts_with("VmHWM") || line.starts_with("VmRSS"))
                .collect::<Vec<_>>().join(" ")
        }
        let tmp = tempfile::tempdir().unwrap();
        let zip = tmp.path().join("test.zip");
        let src = crate::db::open(&tmp.path().join("src.db")).unwrap();
        for i in 0..32 {
            notes::create(&src, &CreateNote {
                title: format!("Nota {i}"), body: "Texto de prueba ".repeat(65536), folder_id: None,
            }).unwrap();
        }
        println!("Antes de exportar {}", memory());
        crate::vault::export::export_zip(&src, tmp.path(), &zip, false).unwrap();
        println!("Tras exportar {}", memory());
        drop(src);
        let dst = crate::db::open(&tmp.path().join("dst.db")).unwrap();
        assert_eq!(import_zip(&dst, tmp.path(), &zip).unwrap().notes_created, 32);
        println!("Tras importar {}", memory());
    }
}

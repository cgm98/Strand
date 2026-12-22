use crate::{
    attachments,
    commands::AppState,
    error::{AppError, AppResult},
    models::Note,
    repo::notes,
};
use age::secrecy::SecretString;
use base64::{Engine as _, engine::general_purpose::STANDARD};
use rusqlite::Connection;
use tauri::State;
const PREFIX: &str = "STRAND-AGE-1\n";
fn encrypt(body: &str, password: &str) -> AppResult<String> {
    if password.chars().count() < 12 {
        return Err(AppError::validation("Usa al menos 12 caracteres."));
    }
    let recipient = age::scrypt::Recipient::new(SecretString::from(password.to_owned()));
    let cipher = age::encrypt(&recipient, body.as_bytes())
        .map_err(|_| AppError::Internal("No se pudo cifrar".into()))?;
    let mut encoded = format!("{PREFIX}{}", STANDARD.encode(cipher));
    // Conservar exclusivamente referencias de archivos para limpieza y ZIP.
    let mut names: Vec<_> = attachments::BODY_REF
        .captures_iter(body)
        .map(|c| c[1].to_owned())
        .collect();
    names.extend(attachments::MODEL_REF.captures_iter(body).map(|c| c[2].to_owned()));
    if let Some((_, cover)) = attachments::cover_ref(body) {
        names.push(cover.to_owned())
    }
    names.sort();
    names.dedup();
    for name in names {
        encoded.push_str(&format!("\n[](attachments/{name})"));
    }
    Ok(encoded)
}
fn decrypt(body: &str, password: &str) -> AppResult<String> {
    let err = || AppError::validation("Contraseña incorrecta o contenido dañado.");
    let cipher = body
        .strip_prefix(PREFIX)
        .and_then(|s| s.lines().next())
        .ok_or_else(err)?;
    let identity = age::scrypt::Identity::new(SecretString::from(password.to_owned()));
    let plain =
        age::decrypt(&identity, &STANDARD.decode(cipher).map_err(|_| err())?).map_err(|_| err())?;
    String::from_utf8(plain).map_err(|_| err())
}

fn store(
    conn: &Connection,
    id: &str,
    version: i64,
    password: &str,
    content: Option<String>,
) -> AppResult<Note> {
    let current = notes::get(conn, id)?;
    if current.version != version || current.deleted_at.is_some() {
        return Err(AppError::conflict("La nota cambió. Vuelve a abrirla."));
    }
    let locked = current.body.starts_with(PREFIX);
    if locked {
        decrypt(&current.body, password)?;
    } else if content.is_some() {
        return Err(AppError::validation("Primero protege la nota."));
    }
    let cipher = encrypt(content.as_deref().unwrap_or(&current.body), password)?;
    let mut history = Vec::new();
    if !locked {
        let mut stmt = conn.prepare("SELECT id,body FROM note_versions WHERE note_id=?1")?;
        let mut rows = stmt.query([id])?;
        while let Some(row) = rows.next()? {
            let old: String = row.get(1)?;
            if !old.starts_with(PREFIX) {
                history.push((row.get::<_, String>(0)?, encrypt(&old, password)?));
            }
        }
    }
    let tx = conn.unchecked_transaction()?;
    for (key, value) in history {
        tx.execute(
            "UPDATE note_versions SET body=?1 WHERE id=?2 AND note_id=?3",
            (&value, &key, id),
        )?;
    }
    if locked {
        tx.execute(
            "INSERT INTO note_versions(id,note_id,title,body,created_at) VALUES(?1,?2,?3,?4,?5)",
            (
                crate::util::new_id(),
                id,
                current.title,
                current.body,
                crate::util::now(),
            ),
        )?;
    }
    if tx.execute("UPDATE notes SET body=?1,version=version+1,updated_at=?2 WHERE id=?3 AND version=?4 AND deleted_at IS NULL",(&cipher,crate::util::now(),id,version))?!=1{return Err(AppError::conflict("La nota cambió durante el cifrado."))}
    notes::sync_links(&tx, id, "")?;
    tx.commit()?;
    notes::get(conn, id)
}
#[tauri::command]
pub async fn protected_save(
    state: State<'_, AppState>,
    id: String,
    version: i64,
    password: String,
    content: Option<String>,
) -> AppResult<Note> {
    crate::commands::blocking(&state, move |conn, _| {
        store(conn, &id, version, &password, content)
    })
    .await
}
#[tauri::command]
pub async fn protected_read(
    state: State<'_, AppState>,
    id: String,
    password: String,
) -> AppResult<String> {
    crate::commands::blocking(&state, move |conn, _| {
        decrypt(&notes::get(conn, &id)?.body, &password)
    })
    .await
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn protects_history() {
        let db = crate::db::open_in_memory().unwrap();
        let note = notes::create(
            &db,
            &crate::models::CreateNote {
                title: "Prueba".into(),
                body: "anterior".into(),
                folder_id: None,
            },
        )
        .unwrap();
        let changed = notes::update(
            &db,
            &note.id,
            &crate::models::UpdateNote {
                body: Some("privado".into()),
                title: None,
                expected_version: note.version,
            },
        )
        .unwrap();
        let pass = "ejemplo de una frase para pruebas";
        let saved = store(&db, &note.id, changed.version, pass, None).unwrap();
        assert!(!saved.body.contains("privado"));
        assert_eq!(decrypt(&saved.body, pass).unwrap(), "privado");
        assert!(decrypt(&saved.body, "incorrecta").is_err());
        let old = notes::list_versions(&db, &note.id).unwrap();
        assert!(
            notes::get_version(&db, &note.id, &old[0].id)
                .unwrap()
                .body
                .starts_with(PREFIX)
        );
    }
}

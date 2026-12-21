use crate::{
    commands::AppState,
    error::{AppError, AppResult},
    library::version,
    repo::notes,
};
use base64::{
    Engine as _,
    engine::general_purpose::{STANDARD, URL_SAFE_NO_PAD},
};
use serde::Serialize;
use serde_json::{Value, json};
use std::{
    io::Write,
    process::{Command, Stdio},
};
use tauri::State;

fn request(endpoint: &str, payload: Option<Value>) -> AppResult<Value> {
    let mut cmd = Command::new("gh");
    cmd.env("GH_PROMPT_DISABLED", "1")
        .args(["api", "--hostname", "github.com", endpoint])
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .stdin(Stdio::null());
    if payload.is_some() {
        cmd.args(["--method", "PUT", "--input", "-"])
            .stdin(Stdio::piped());
    }
    let mut child = cmd.spawn().map_err(|_| {
        AppError::validation("No se pudo ejecutar GitHub CLI (gh). Instálalo y reinicia Strand.")
    })?;
    if let Some(data) = &payload {
        let result = child
            .stdin
            .take()
            .unwrap()
            .write_all(data.to_string().as_bytes());
        if result.is_err() {
            let _ = child.wait();
            return Err(AppError::validation("GitHub CLI no recibió la versión."));
        }
    }
    let out = child.wait_with_output()?;
    if !out.status.success() {
        return Err(AppError::validation(if endpoint == "user" {
            "Comprueba la conexión e inicia sesión con gh auth login --hostname github.com --web."
        } else if payload.is_some() {
            "No se confirmó la subida. Comprueba si la versión ya existe, los permisos y las reglas de la rama."
        } else {
            "Repositorio inaccesible. Comprueba el nombre y los permisos."
        }));
    }
    serde_json::from_slice(&out.stdout)
        .map_err(|_| AppError::validation("Respuesta inesperada de GitHub."))
}
fn repository(input: &str) -> AppResult<&str> {
    let name = input.trim().trim_end_matches('/');
    let name = name.strip_prefix("https://github.com/").unwrap_or(name);
    if name.split('/').count() != 2
        || name.split('/').any(|s| {
            s.is_empty()
                || s == "."
                || s == ".."
                || !s
                    .bytes()
                    .all(|c| c.is_ascii_alphanumeric() || b"._-".contains(&c))
        })
    {
        return Err(AppError::validation(
            "Usa propietario/repositorio o su URL de GitHub.",
        ));
    }
    Ok(name)
}
#[derive(Serialize, serde::Deserialize, PartialEq, Debug)]
pub struct Destination {
    account: String,
    repo: String,
    branch: String,
    number: u64,
}
fn verify(input: &str) -> AppResult<Destination> {
    let repo = repository(input)?;
    let user = request("user", None)?;
    let info = request(&format!("repos/{repo}"), None)?;
    destination(&user, &info)
}
fn destination(user: &Value, info: &Value) -> AppResult<Destination> {
    if info["visibility"] != "private"
        || info["permissions"]["push"] != true
        || info["archived"] != false
    {
        return Err(AppError::validation(
            "Elige un repositorio privado, activo y con permiso de escritura.",
        ));
    }
    let invalid = || AppError::validation("Faltan datos de la cuenta o del repositorio.");
    Ok(Destination {
        account: user["login"].as_str().ok_or_else(invalid)?.into(),
        repo: repository(info["full_name"].as_str().ok_or_else(invalid)?)?.into(),
        branch: info["default_branch"].as_str().ok_or_else(invalid)?.into(),
        number: info["id"].as_u64().ok_or_else(invalid)?,
    })
}
#[tauri::command]
pub async fn github_verify(repo: String) -> AppResult<Destination> {
    tauri::async_runtime::spawn_blocking(move || verify(&repo))
        .await
        .map_err(|_| AppError::Internal("No se pudo comprobar GitHub.".into()))?
}
#[tauri::command]
pub async fn github_publish(
    state: State<'_, AppState>,
    target: Destination,
    id: String,
    revision: String,
) -> AppResult<String> {
    if revision.len() != 40 || !revision.bytes().all(|c| c.is_ascii_hexdigit()) {
        return Err(AppError::validation("Versión inválida."));
    }
    let dir = state.data_dir.clone();
    let path = format!("strand/{}/{}.md", URL_SAFE_NO_PAD.encode(&id), revision);
    let body = crate::commands::blocking(&state, move |conn, _| {
        let note = notes::get(conn, &id)?;
        if note.deleted_at.is_some() || note.body.starts_with("STRAND-AGE-1\n") {
            return Err(AppError::validation(
                "No se publican notas eliminadas o protegidas.",
            ));
        }
        if !dir.join("historial-git/.git").is_dir() {
            return Err(AppError::validation("No hay historial local."));
        }
        version(&dir, &id, "", &revision)
    })
    .await?;
    tauri::async_runtime::spawn_blocking(move||{
 if verify(&target.repo)?!=target{return Err(AppError::validation("Cambió la cuenta, el repositorio o la rama. Vuelve a vincular el destino."))}
 let result=request(&format!("repos/{}/contents/{path}",target.repo),Some(json!({"branch":target.branch,"message":"Strand · versión de nota","content":STANDARD.encode(body)})))?;
 let sha=result["commit"]["sha"].as_str().filter(|s|s.len()==40&&s.bytes().all(|c|c.is_ascii_hexdigit())).ok_or_else(||AppError::validation("No se pudo confirmar el commit."))?;
 Ok(format!("https://github.com/{}/blob/{sha}/{path}",target.repo))
 }).await.map_err(|_|AppError::Internal("Error al subir la versión.".into()))?
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn strict_repo() {
        assert_eq!(
            repository("https://github.com/person/notes/").unwrap(),
            "person/notes"
        );
        for name in ["../x", "a/b?c", "a/b/c", "https://else.com/a/b", "a/"] {
            assert!(repository(name).is_err())
        }
    }
    #[test]
    fn private_write_only() {
        let user = json!({"login":"person"});
        let mut info = json!({"visibility":"private","archived":false,"permissions":{"push":true},"full_name":"person/notes","default_branch":"main","id":12});
        assert_eq!(destination(&user, &info).unwrap().branch, "main");
        info["visibility"] = json!("public");
        assert!(destination(&user, &info).is_err());
        info["visibility"] = json!("private");
        info["permissions"]["push"] = json!(false);
        assert!(destination(&user, &info).is_err());
    }
}

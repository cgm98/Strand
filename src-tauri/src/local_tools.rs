use crate::{
    attachments,
    commands::AppState,
    error::{AppError, AppResult},
    models::SearchHit,
};
use std::{
    collections::HashMap,
    fs,
    io::Write,
    path::Path,
    process::{Command, Stdio},
    sync::{LazyLock, Mutex},
};
use tauri::State;

#[tauri::command]
pub async fn transcribe(
    state: State<'_, AppState>,
    name: String,
    model: String,
    lang: String,
) -> AppResult<String> {
    let path = attachments::path_for(&state.attachments_dir, &name)?;
    let meta = path.symlink_metadata()?;
    if !attachments::mime_for(&name).starts_with("audio/")
        || !meta.is_file()
        || meta.len() > attachments::MAX_BYTES as u64
        || !matches!(lang.as_str(), "auto" | "es" | "en")
    {
        return Err(AppError::validation("Elige un audio y un idioma válidos."));
    }
    tauri::async_runtime::spawn_blocking(move || {
        recognize(
            &path,
            Path::new(&model),
            &lang,
            Command::new("ffmpeg"),
            Command::new("whisper-cli"),
        )
    })
    .await
    .map_err(|e| AppError::Internal(e.to_string()))?
}

fn recognize(
    path: &Path,
    model: &Path,
    lang: &str,
    mut ffmpeg: Command,
    mut whisper: Command,
) -> AppResult<String> {
    if !model.is_absolute() || !model.is_file() || model.extension().is_none_or(|e| e != "bin") {
        return Err(AppError::validation(
            "Selecciona un modelo local .bin de whisper.cpp en Preferencias.",
        ));
    }
    let dir = tempfile::tempdir()?;
    let wav = dir.path().join("voice.wav");
    let output = dir.path().join("result");
    let convert = ffmpeg
        .args([
            "-nostdin",
            "-loglevel",
            "error",
            "-protocol_whitelist",
            "file",
            "-i",
        ])
        .arg(path)
        .args(["-vn", "-ac", "1", "-ar", "16000", "-c:a", "pcm_s16le"])
        .arg(&wav)
        .output()
        .map_err(|_| AppError::validation("Instala FFmpeg para preparar el audio."))?;
    if !convert.status.success() {
        return Err(AppError::validation("FFmpeg no pudo decodificar el audio."));
    }
    let result = whisper
        .arg("-m")
        .arg(model)
        .args(["-l", lang, "-otxt", "-of"])
        .arg(&output)
        .arg("-f")
        .arg(wav)
        .output()
        .map_err(|_| {
            AppError::validation("Instala whisper-cli de whisper.cpp y comprueba el PATH.")
        })?;
    if !result.status.success() {
        return Err(AppError::validation(
            "Whisper no pudo transcribir el audio. Revisa el modelo y el idioma.",
        ));
    }
    let text = fs::read_to_string(output.with_extension("txt"))?;
    if text.trim().is_empty() {
        return Err(AppError::validation("No se detectó voz."));
    }
    Ok(text.trim().to_owned())
}

fn normalize(mut vector: Vec<f32>) -> AppResult<Vec<f32>> {
    let length = vector.iter().map(|x| x * x).sum::<f32>().sqrt();
    if !length.is_finite() || length == 0. {
        return Err(AppError::validation("Vector de búsqueda inválido."));
    }
    vector.iter_mut().for_each(|x| *x /= length);
    Ok(vector)
}
fn embed(input: &[String]) -> AppResult<Vec<Vec<f32>>> {
    let mut child = Command::new("curl")
        .args([
            "-q",
            "--noproxy",
            "*",
            "--fail",
            "--silent",
            "--max-time",
            "120",
            "-H",
            "Content-Type: application/json",
            "--data-binary",
            "@-",
            "http://127.0.0.1:11434/api/embed",
        ])
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .spawn()
        .map_err(|_| AppError::validation("Instala curl para acceder a Ollama local."))?;
    let body = serde_json::json!({"model":"embeddinggemma","input":input,"keep_alive":"5m"});
    let sent = child
        .stdin
        .take()
        .unwrap()
        .write_all(body.to_string().as_bytes());
    let result = child.wait_with_output()?;
    #[derive(serde::Deserialize)]
    struct Response {
        embeddings: Vec<Vec<f32>>,
    }
    if sent.is_ok()
        && result.status.success()
        && let Ok(response) = serde_json::from_slice::<Response>(&result.stdout)
        && response.embeddings.len() == input.len()
    {
        return response.embeddings.into_iter().map(normalize).collect();
    }
    Err(AppError::validation(
        "Inicia Ollama local e instala el modelo con «ollama pull embeddinggemma».",
    ))
}
type Index = HashMap<(String, i64), Vec<Vec<f32>>>;
static INDEX: LazyLock<Mutex<Index>> = LazyLock::new(Default::default);

fn similarity(query: &[f32], vector: &[f32]) -> f64 {
    if vector.len() != query.len() {
        return -1.;
    }
    vector.iter().zip(query).map(|(a, b)| a * b).sum::<f32>() as f64
}
#[tauri::command]
pub async fn semantic_search(
    state: State<'_, AppState>,
    query: String,
) -> AppResult<Vec<SearchHit>> {
    if query.trim().is_empty() || query.len() > 4096 {
        return Err(AppError::validation("Escribe una consulta breve."));
    }
    let db = state.db.clone();
    tauri::async_runtime::spawn_blocking(move || search(&db, &query, embed))
        .await
        .map_err(|e| AppError::Internal(e.to_string()))?
}
fn versions(conn: &rusqlite::Connection) -> AppResult<HashMap<String, i64>> {
    let mut stmt=conn.prepare("SELECT id,version FROM notes WHERE deleted_at IS NULL AND substr(body,1,13) != ('STRAND-AGE-1'||char(10))")?;
    Ok(stmt
        .query_map([], |row| Ok((row.get(0)?, row.get(1)?)))?
        .collect::<Result<_, _>>()?)
}

fn search(
    db: &Mutex<rusqlite::Connection>,
    query: &str,
    embed: impl Fn(&[String]) -> AppResult<Vec<Vec<f32>>>,
) -> AppResult<Vec<SearchHit>> {
    let mut index = INDEX
        .try_lock()
        .map_err(|_| AppError::validation("Hay una búsqueda semántica en curso."))?;
    let q = embed(&[query.to_owned()])?.remove(0);
    let mut hits = vec![];
    let lock = || {
        db.lock()
            .map_err(|_| AppError::Internal("Base ocupada".into()))
    };
    let current = versions(&*lock()?)?;
    index.retain(|(id, v), _| current.get(id) == Some(v));
    for (id, version) in current {
        let note = {
            let conn = lock()?;
            crate::repo::notes::find(&conn, &id)?
        };
        let Some(note) = note else { continue };
        if note.version != version
            || note.deleted_at.is_some()
            || note.body.starts_with("STRAND-AGE-1\n")
        {
            continue;
        }
        let vectors = match index.entry((id.clone(), version)) {
            std::collections::hash_map::Entry::Occupied(e) => e.into_mut(),
            std::collections::hash_map::Entry::Vacant(e) => {
                let mut chars = note.body.chars();
                let mut vectors = vec![];
                loop {
                    let mut batch = vec![];
                    for _ in 0..8 {
                        let chunk: String = chars.by_ref().take(1400).collect();
                        if chunk.is_empty() && (!batch.is_empty() || !vectors.is_empty()) {
                            break;
                        }
                        batch.push(format!("{}\n{}", note.title, chunk));
                    }
                    if batch.is_empty() {
                        break;
                    }
                    vectors.extend(embed(&batch)?);
                }
                e.insert(vectors)
            }
        };
        let best = vectors
            .iter()
            .enumerate()
            .max_by(|(_, a), (_, b)| similarity(&q, a).total_cmp(&similarity(&q, b)));
        if let Some((chunk, vector)) = best {
            hits.push((
                version,
                SearchHit {
                    id,
                    folder_id: note.folder_id,
                    title: note.title,
                    updated_at: note.updated_at,
                    snippet: note.body.chars().skip(chunk * 1400).take(220).collect(),
                    rank: similarity(&q, vector),
                },
            ));
        }
    }
    let latest = versions(&*lock()?)?;
    hits.retain(|(v, h)| latest.get(&h.id) == Some(v));
    hits.sort_by(|a, b| b.1.rank.total_cmp(&a.1.rank));
    Ok(hits.into_iter().take(50).map(|(_, h)| h).collect())
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn normalized_score() {
        let q = normalize(vec![3., 4.]).unwrap();
        assert!(similarity(&q, &q) > 0.999);
        assert!(normalize(vec![0.]).is_err());
    }

    #[test]
    fn ranks_chunks_without_protected_notes() {
        let conn = crate::db::open_in_memory().unwrap();
        for (title, body) in [
            ("Viajes", "x".repeat(1400) + "montaña"),
            ("Compras", "arroz".into()),
            ("Secreto", "STRAND-AGE-1\nprivado".into()),
        ] {
            crate::repo::notes::create(
                &conn,
                &crate::models::CreateNote {
                    title: title.into(),
                    body,
                    folder_id: None,
                },
            )
            .unwrap();
        }
        let hits = search(&Mutex::new(conn), "paisaje", |inputs| {
            Ok(inputs
                .iter()
                .map(|x| {
                    assert!(!x.contains("Secreto"));
                    if x.contains("montaña") || x == "paisaje" {
                        vec![1., 0.]
                    } else {
                        vec![0., 1.]
                    }
                })
                .collect())
        })
        .unwrap();
        assert_eq!(hits.len(), 2);
        assert_eq!(hits[0].snippet, "montaña");
    }

    #[cfg(unix)]
    #[test]
    fn audio_pipeline_checks_tools_and_reads_temporary_result() {
        let tmp = tempfile::tempdir().unwrap();
        let model = tmp.path().join("modelo local.bin");
        let audio = tmp.path().join("voz.wav");
        fs::write(&model, []).unwrap();
        fs::write(&audio, []).unwrap();
        let script = |code: &str| {
            let mut command = Command::new("sh");
            command.args(["-c", code, "test"]);
            command
        };
        let convert = script(r#"for last do :; done; printf wav > "$last""#);
        let whisper = script(
            r#"test "$1" = "-m" && test -f "$2" && test "$4" = es && test "$6" = "-of" && test -s "$9" && printf 'mi nota' > "$7.txt""#,
        );
        assert_eq!(
            recognize(&audio, &model, "es", convert, whisper).unwrap(),
            "mi nota"
        );
        assert!(recognize(&audio, &model, "es", script("exit 1"), script("exit 0")).is_err());
    }
}

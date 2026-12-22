use crate::error::{AppError, AppResult};
use base64::{Engine as _, engine::general_purpose::STANDARD};
use tauri_plugin_dialog::DialogExt;

pub fn model_format(bytes: &[u8]) -> Option<&'static str> {
    if bytes.starts_with(b"glTF") {
        let header = bytes.get(4..12)?;
        if header[..4] != 2u32.to_le_bytes()
            || header[4..] != (bytes.len() as u32).to_le_bytes()
            || bytes.get(16..20) != Some(b"JSON")
        {
            return None;
        }
        return Some("glb");
    }
    if bytes.starts_with(b"Kaydara FBX Binary  \0\x1a\0") {
        return Some("fbx");
    }
    if let Some(count) = bytes.get(80..84) {
        let n = u32::from_le_bytes(count.try_into().ok()?) as u64;
        if n > 0 && 84 + n * 50 == bytes.len() as u64 {
            return Some("stl");
        }
    }
    if bytes.starts_with(b"ply\n") || bytes.starts_with(b"ply\r\n") {
        return bytes[..bytes.len().min(65536)]
            .windows(10)
            .any(|w| w == b"end_header")
            .then_some("ply");
    }
    let head = std::str::from_utf8(&bytes[..bytes.len().min(65536)])
        .ok()?
        .trim_start_matches('\u{feff}')
        .trim_start();

    if head.starts_with("solid") && head.contains("facet normal") && head.contains("vertex ") {
        return Some("stl");
    }
    if head.starts_with("; FBX") && head.contains("FBXHeaderExtension") {
        return Some("fbx");
    }
    if head.starts_with('{')
        && let Ok(json) = serde_json::from_slice::<serde_json::Value>(bytes)
        && json["asset"]["version"] == "2.0"
        && json["meshes"].is_array()
    {
        return Some("gltf");
    }
    if head.lines().any(|s| {
        s.trim_start().starts_with("v ")
            && s.split_whitespace()
                .skip(1)
                .take(3)
                .filter(|v| v.parse::<f32>().is_ok())
                .count()
                == 3
    }) && std::str::from_utf8(bytes)
        .ok()?
        .lines()
        .any(|s| s.trim_start().starts_with("f "))
    {
        return Some("obj");
    }
    None
}

// El destino siempre lo elige el usuario en el diálogo nativo.
#[tauri::command]
pub async fn export_visual(app: tauri::AppHandle, format: String, data: String) -> AppResult<bool> {
    if !matches!(format.as_str(), "png" | "svg" | "pdf" | "wav") || data.len() > 64 * 1024 * 1024 {
        return Err(AppError::validation(
            "Formato o tamaño de exportación no admitido.",
        ));
    }
    let bytes = STANDARD
        .decode(data)
        .map_err(|_| AppError::validation("Datos inválidos"))?;
    let valid = match format.as_str() {
        "png" => bytes.starts_with(b"\x89PNG\r\n\x1a\n"),
        "pdf" => bytes.starts_with(b"%PDF-"),
        "svg" => bytes.starts_with(b"<svg"),
        _ => bytes.starts_with(b"RIFF") && bytes.get(8..12) == Some(b"WAVE"),
    };
    if !valid {
        return Err(AppError::validation("Contenido no válido."));
    }
    let Some(file) = app
        .dialog()
        .file()
        .add_filter("Exportar", &[&format])
        .set_file_name(format!("strand.{format}"))
        .blocking_save_file()
    else {
        return Ok(false);
    };
    let path = file
        .into_path()
        .map_err(|e| AppError::validation(e.to_string()))?;
    if path.extension().is_none_or(|ext| ext != format.as_str()) {
        return Err(AppError::validation(format!("Usa la extensión .{format}")));
    }
    crate::attachments::write_atomic(&path, &bytes)?;
    Ok(true)
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn model_signatures() {
        assert_eq!(model_format(b"glTF"), None);
        assert_eq!(model_format(b"v 0.0 0.1 0.2\nf 1 2 3"), Some("obj"));
        assert_eq!(
            model_format(br#"{"asset":{"version":"2.0"},"meshes":[]}"#),
            Some("gltf")
        );
        assert_eq!(
            model_format(b"solid mesh\nfacet normal 1 0 0\nvertex 0 0 1"),
            Some("stl")
        );
        assert_eq!(model_format(b"console.log('hello')"), None);
    }
}

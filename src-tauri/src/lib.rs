mod appearance;
mod attachments;
mod commands;
pub mod db;
pub mod error;
mod mcp_clients;
mod library;
mod spaces;
pub use spaces::{Space, active as active_space, catalog as space_catalog, dir as space_dir};
mod local_tools;
mod github;
mod protection;
pub mod models;
pub mod repo;
mod util;
mod vault;
mod visual;

use std::sync::{Arc, Mutex};

use tauri::Manager;

use commands::AppState;

/// Esquema del protocolo de imágenes: `attachment://localhost/<nombre>`.
pub const ATTACHMENT_SCHEME: &str = "attachment";

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .setup(|app| {
            // ~/.local/share/io.github.cgm98.strand (o la ruta del sandbox en Flatpak)
            let data_dir = spaces::active(&app.path().app_data_dir()?)?;
            let attachments_dir = data_dir.join("attachments");
            std::fs::create_dir_all(&attachments_dir)?;
            let db_path = data_dir.join("notas.db");
            let conn = db::open(&db_path)?;
            app.manage(AppState { db: Arc::new(Mutex::new(conn)), data_dir, db_path, attachments_dir });
            Ok(())
        })
        .register_uri_scheme_protocol(ATTACHMENT_SCHEME, |ctx, request| {
            let state = ctx.app_handle().state::<AppState>();
            attachments::serve(&state.attachments_dir, request.uri().path())
        })
        .invoke_handler(tauri::generate_handler![
            spaces::daily_backup, spaces::spaces, spaces::create_space, spaces::switch_space,
            local_tools::semantic_search, local_tools::transcribe,
            library::library_entries,library::media_bytes,library::list_media,library::media_text,
            library::open_capture,library::capture_shortcut,library::note_git,
            github::github_verify,github::github_publish,
            protection::protected_save,protection::protected_read,
            commands::get_app_info,
            commands::list_folders,
            commands::folder_tree,
            commands::create_folder,
            commands::rename_folder,
            commands::move_folder,
            commands::trash_folder,
            commands::list_notes,
            commands::get_note,
            commands::create_note,
            commands::update_note,
            commands::move_note,
            commands::trash_note,
            commands::list_note_versions,
            commands::get_note_version,
            commands::restore_note_version,
            commands::resolve_link,
            commands::outgoing_links,
            commands::backlinks,
            commands::list_tags,
            commands::create_tag,
            commands::delete_tag,
            commands::note_tags,
            commands::set_note_tags,
            commands::search_notes,
            commands::list_trash,
            commands::restore_note,
            commands::purge_note,
            commands::restore_trash_batch,
            commands::purge_trash_batch,
            commands::empty_trash,
            commands::save_attachment,
            visual::export_visual,
            commands::prune_orphan_attachments,
            commands::backup_folders,
            commands::export_vault,
            commands::import_vault,
            commands::import_cogni_vault_db,
            commands::get_appearance,
            commands::read_appearance_css,
            commands::set_appearance,
            commands::create_user_theme,
            commands::open_appearance_folder,
            commands::list_mcp_clients,
            commands::ask_ai,
            commands::connect_mcp_client,
            commands::disconnect_mcp_client,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

<p align="center">
  <img src="public/strand-icon.svg" width="96" height="96" alt="Strand logo">
</p>

<h1 align="center">Strand</h1>

Strand is a local-first Markdown notebook for Linux and macOS. Keep separate workspaces for personal notes and projects, sketch ideas on an infinite canvas, and explore 3D models, charts and media directly in your notes.

[Guía en español](BIBLIOTECA.md) · [Interactive blocks](#interactive-blocks) · [Installation](#installation)

## Features

- **Live Markdown editor**: no Edit/Read modes, floating toolbar on text selection, `/` menu for blocks, tables, [Mermaid](https://mermaid.js.org/), and [KaTeX](https://katex.org/).
- **Workspaces** keep separate databases, attachments and Git histories. Your existing library stays in **Principal**.
- **Writing tools** include split editing, focus mode, templates, daily notes and optional tab restoration.
- **Mis tareas** collects Markdown checkboxes across the workspace. Set due dates and daily or weekly repeats. Reminders appear while Strand is open.
- **Infinite canvas** lets you arrange notes and ideas on a zoomable board. Use `/pizarra` for a drawing that travels with a single note.
- **Folder organization** with drag and drop, inline renaming, and unique names among siblings.
- **`[[note]]` links** with backlinks and wikilink/embed detection.
- **Full-text search** (FTS5 + BM25, title weighted higher, accent-insensitive).
- **Tags**, normalized and independent from folders.
- **Media library** expands for browsing galleries, listening to recordings and previewing files. Crop or rotate a photo and save a copy. Select a waveform range to link an excerpt or export a WAV.
- **Extensions** add commands to **Ctrl + P** through local JSON files. Review and enable imported commands before using them to create or append to notes.
- **Note protection** encrypts the body and its saved versions. Titles, tags and attachments remain visible.
- **Trash** for notes and folders, with restore or purge.
- **Version history** with automatic snapshots.
- **Zip export/import**: custom format, compatible with [Obsidian](https://obsidian.md/).
- **Appearance**: light/dark/system mode, built-in themes (Midnight, Mocha, Sage, Lavender, High Contrast), and user-defined CSS themes/snippets.
- **Optimistic concurrency** (OCC): warns if a note changed elsewhere before overwriting.

## Interactive blocks

Type `/` in a note and choose a block. Use the pencil icon to edit its settings. Strand stores the configuration as YAML inside a Markdown code fence.

| Command       | What you can do                                                                                                                     |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `/modelo`     | Orbit a 3D model, inspect its wireframe and export a PNG. Import a self-contained GLB, glTF, OBJ, FBX, STL or PLY file up to 20 MB. |
| `/funcion`    | Plot curves, surfaces and vector fields or simulate a pendulum.                                                                     |
| `/grafico`    | Compare data in bar, line, doughnut or scatter charts.                                                                              |
| `/panel`      | Group notes by a property and count them or sum a numeric field. Protected notes are excluded.                                      |
| `/mapa`       | Place markers and routes on an offline world map. Enter points as name, longitude, latitude.                                        |
| `/tiempo`     | Sort events by date and expand individual descriptions.                                                                             |
| `/pizarra`    | Draw, connect shapes, add sticky notes and images, then export the view as PNG, SVG or PDF.                                         |
| `/multimedia` | Embed images, audio, video or PDF pages.                                                                                            |

Try this rotating shape by pasting the entire block into a note. It works without a model file.

````markdown
```strand-3d
shape: torus
autorotate: true
environment: studio
height: 420
```
````

## Tech stack

| Layer              | Technology                                                                                       |
| ------------------ | ------------------------------------------------------------------------------------------------ |
| Desktop shell      | [Tauri 2](https://tauri.app/)                                                                    |
| Backend            | Rust (2024 edition), [rusqlite](https://github.com/rusqlite/rusqlite) with embedded SQLite (WAL) |
| Frontend           | [Vue 3](https://vuejs.org/) + TypeScript + [Pinia](https://pinia.vuejs.org/)                     |
| Editor             | [CodeMirror 6](https://codemirror.net/)                                                          |
| Interactive blocks | Three.js, Apache ECharts, Konva and WaveSurfer.js                                                |
| Frontend build     | [Vite](https://vitejs.dev/)                                                                      |
| Package manager    | [bun](https://bun.sh/)                                                                           |

Linux: distributed as Flatpak and `.deb`. macOS: `.dmg`.

## Prerequisites

- **Rust** (2024 edition) via [rustup](https://rustup.rs/).
- **bun** ≥ 1.4.
- System dependencies for Tauri 2: WebKitGTK and build tools on Linux; Xcode Command Line Tools on macOS. See the [official Tauri prerequisites guide](https://tauri.app/start/prerequisites/).

## Installation

Ready-to-use binaries (`.deb` for Linux, `.dmg` for macOS) are available under the repository's [Releases](https://github.com/cgm98/Strand/releases) section.

> On macOS, since the app isn't signed with an Apple Developer certificate, Gatekeeper may flag it as "from an unidentified developer". To open it: right-click the app → Open.

### Build from source

```bash
git clone https://github.com/cgm98/Strand.git
cd Strand
bun install
```

## Usage

### Development mode (desktop app)

```bash
bun run tauri dev
```

Starts Vite on `http://localhost:1420` and opens the Tauri window with hot reload. The webview console is forwarded to this same terminal.

### Frontend only, in the browser

```bash
bun run dev
```

Useful for fast UI iteration, but without access to Tauri commands (Rust backend).

### Build for production

```bash
bun run tauri build
```

Generates binaries/installers for the host system (`.deb`/`AppImage` on Linux, `.dmg`/`.app` on macOS) in `src-tauri/target/release/bundle/`.

### Optional local tools

- **Transcription** requires FFmpeg and `whisper-cli` from whisper.cpp. Choose a multilingual GGML `.bin` model in **Preferencias → Modelos locales**, open a recording and select **Transcribir**.
- **Semantic search** requires curl and Ollama running locally on port 11434. Run `ollama pull embeddinggemma`, then choose **Ctrl + K → Por significado**. Protected notes are excluded.
- **Image text recognition** uses Tesseract with the appropriate language data installed.

The current Flatpak lacks the transcription tools and cannot reach Ollama on the host.

### MCP server (optional, for AI assistants)

Strand ships a local [MCP](https://modelcontextprotocol.io) server (`strand-mcp`) that lets an AI assistant read and edit your notes directly — list/search/create/update notes, folders and tags. It reuses the same validated logic as the desktop app (optimistic versioning, link syncing, tag normalization) and opens the same `notas.db` (SQLite's WAL mode supports this safely even while the app is open).

```bash
cd src-tauri
cargo build --release --bin strand-mcp
```

Then open **Preferencias → Conectar con IA** inside Strand: it detects Claude Desktop, Claude Code, Codex CLI and Gemini CLI and can add/remove the `strand-mcp` entry in each one's own config file with one click (never by shelling out to their CLIs — it edits `claude_desktop_config.json` / `~/.claude.json` / `~/.codex/config.toml` / `~/.gemini/settings.json` directly, touching only the `strand` key).

This only works for a from-source build today (it looks for `strand-mcp` next to the running `strand` executable, which isn't true yet for a packaged `.deb`/AppImage/Flatpak release — that needs `strand-mcp` bundled as a Tauri sidecar, not done yet). For a packaged build, or a client not listed above, add the entry yourself:

```json
{
  "mcpServers": {
    "strand": {
      "command": "/absolute/path/to/notas/src-tauri/target/release/strand-mcp"
    }
  }
}
```

By default it opens `$XDG_DATA_HOME/io.github.cgm98.strand/notas.db` (or `~/.local/share/io.github.cgm98.strand/notas.db`), the database for **Principal**. Switching workspaces in Strand leaves the MCP server on its configured database. Set `STRAND_DB_PATH` to point it at a different file (useful for testing against a copy of your notes first).

### ZIP backups

Enable **Preferencias → Respaldos** to keep the last seven daily ZIPs for the workspace. Store them somewhere private. The archives are unencrypted and the standalone canvas stays local.

Use **Más → Copia de seguridad** to export the saved notes and their referenced attachments. Select the trash option to include deleted notes. The ZIP contains Markdown and metadata. Version history and application preferences stay in the local database.

If a referenced attachment cannot be copied, Strand leaves the previous backup in place. The ZIP format accepts up to 10 MiB per Markdown file including metadata and 20 MiB per attachment.

Use **Más → Importar notas → Archivo ZIP** to merge a copy into the current library. Existing note IDs are skipped, so importing an older ZIP will not overwrite current edits. Different IDs can share the same title. For Markdown entries without IDs, Strand compares the folder, title, content and trash status.

### Backend tests and lint (Rust)

```bash
cd src-tauri
cargo test --locked
cargo clippy --locked --all-targets -- -D warnings
```

Linux CI also runs the Rust library and MCP tests under Valgrind and AddressSanitizer. To measure the memory used by a 32 MiB ZIP round trip on Linux, run the following in `src-tauri`. The test creates temporary databases and reports the process peak and resident memory.

```bash
cargo test --locked --lib memory_roundtrip_32_mib -- --ignored --nocapture
```

To check both Linux release binaries from `src-tauri`, run `cargo build --locked --release --bins` and then `bash ../scripts/check-linux-hardening.sh target/release/strand target/release/strand-mcp`.

### Frontend tests and lint

```bash
bun test             # bun test + jsdom
bun run lint          # ESLint
bun run format:check  # Prettier (check only; use `bun run format` to rewrite)
```

## Project structure

```
Strand/
├── src/                  # Frontend: Vue 3 + TypeScript
│   ├── components/       # Editor, sidebar, dialogs, menus
│   ├── composables/      # Reusable logic (autosave, preferences, etc.)
│   ├── stores/           # Global state (Pinia)
│   ├── lib/              # Markdown, sanitization, Tauri API client
│   ├── themes/           # Appearance themes
│   └── test/             # jsdom environment for `bun test` (see bunfig.toml)
├── src-tauri/            # Backend: Rust
│   ├── src/
│   │   ├── commands.rs   # Commands invokable from the frontend
│   │   ├── db.rs         # SQLite setup, migrations
│   │   ├── repo/         # Data access (notes, folders, tags, search, trash)
│   │   ├── vault/        # Export/import and Obsidian integration
│   │   └── attachments.rs
│   ├── capabilities/     # Tauri permissions
│   └── packaging/        # .desktop and metainfo.xml (for the Flatpak manifest)
├── .github/workflows/    # CI: cargo test/clippy + bun test/lint/format
└── scripts/              # Color theme generation and auditing
```

## License

[MIT](./LICENSE)

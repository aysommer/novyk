# novyk

An Electron application for a local Markdown knowledge base. Open a folder as a project or open a standalone Markdown file. The editor provides reading, visual editing, and source modes.

## Run and verify

Use Node.js 24 or later for development.

```sh
npm ci
npm run typecheck
npm test
npm run build
npm start
```

After building, `npm run test:electron` opens a temporary workspace, edits a Markdown file through the app, and verifies the resulting file on disk. A graphical or virtual display is required. The cloud Linux test runs with `--no-sandbox` because that environment cannot launch the Chromium sandbox. The application configuration enables sandboxing and context isolation.

`npm run package:win` builds an NSIS installer for Windows x64 under `release/`. Cross-building on Linux requires Wine. The cloud Wine runtime failed while creating the NSIS uninstaller, so verification there used a portable ZIP:

```sh
npm run build
npx electron-builder --win zip --x64 -c.directories.output=release/portable
```

The prototype ZIP passed integrity checks. Native file dialogs, trash behavior, installation, and execution on Windows 11 remain to be verified on that platform.

## Workspaces and files

- Use **Open folder** for an existing project or **Create project** to choose a parent directory and create a named folder. Leaving the name empty registers an existing empty folder. **Open Markdown file** gives the application access to one file.
- Use **Projects** to switch, rename a project label, show its folder, recover an unavailable path, or remove the registry entry. Project settings and session state live in the Electron application data directory. Each project restores its last document, expanded folders, and reading position.
- Select a directory or a document in the file tree to create, move, rename, or delete entries. File creation uses `.md` by default. Deletion uses the operating system trash when available and asks before falling back to permanent deletion.
- Save with **Save** or Ctrl/Cmd+S. The application checks whether the file changed on disk and offers to reload, save a copy, or overwrite the observed disk version. Switching away from a dirty editor prompts for a decision.

## Markdown fidelity

Reading uses remark with GFM and YAML frontmatter. Source mode uses CodeMirror. The Tiptap prototype edits one simple paragraph, replaces only its source range, and checks that adjacent block structures are unchanged. More complex edits use Source mode.

Tests compare all bytes outside the edited paragraph, covering YAML, comments, a GFM table and task list, a link, unsupported syntax, a BOM, and CRLF line endings.

The prototype uses Vite + React. The Astro static build with an interactive React component produced paths such as `/./_astro/…` even with `base: './'`. Vite produces relative asset links suitable for Electron's `file:` renderer.

## Local model smoke test

This script runs separately from Electron. Prepare a local [Xenova/multilingual-e5-small model directory](https://huggingface.co/Xenova/multilingual-e5-small/tree/761b726dd34fb83930e26aab4e9ac3899aa1fa78) containing `config.json`, `tokenizer.json`, `tokenizer_config.json`, `special_tokens_map.json`, and `onnx/model_quantized.onnx`, then run:

```sh
npm run test:model -- models/multilingual-e5-small
```

The script uses Transformers.js and ONNX Runtime on CPU with remote model access disabled. It checks embedding dimensions and confirms that the relevant passage ranks above a control by cosine similarity. This small English smoke test checks local inference.

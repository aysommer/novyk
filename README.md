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

After building, `npm run test:electron` opens two temporary workspaces, edits a Markdown file through the app, and verifies the resulting file on disk. It checks outline navigation, block insertion and undo, theme switching, and Source mode. It also checks dialog focus restoration, keyboard navigation against a project with 1,250 generated notes, and restoration of the document and tree scroll position after a project switch. A graphical or virtual display is required. The cloud Linux test runs with `--no-sandbox` because that environment cannot launch the Chromium sandbox. The application configuration enables sandboxing and context isolation.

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

## Editor and appearance

- **Read** includes an outline, heading navigation, syntax-highlighted code, sanitized embedded HTML, and workspace links. Local raster images render on demand. External links open in the system browser when selected. Supported local attachments open in their registered system viewer.
- **Visual** edits one block at a time. Use the edit control next to a block or double-click its preview. Use **Add block** or press `/` at the start of an editor block to insert paragraphs, headings, lists, tasks, quotes, code, tables, images, or dividers. Format selections in the editing toolbar. Undo and redo are available for typing and applied block changes.
- **Source** edits the entire Markdown file in CodeMirror. Edit frontmatter, comments, unknown extensions, and constructs that cannot be round-tripped safely here.
- **Settings** on the workspace rail controls the light, dark, or system theme, reading width, and text size. The sidebar and outline can be collapsed. Ctrl/Cmd+K finds files by name or path inside the active project.

Visual edits replace the selected source range and verify the resulting structure against adjacent Markdown. Unchanged text is preserved, including frontmatter, comments, unsupported syntax, and the original line endings outside edited ranges. If a block changes meaning during a Tiptap round trip or an edit would change neighboring syntax, the app offers Source mode. Tests compare the bytes outside edits and verify block insertion and deletion with surrounding content.

The prototype uses Vite + React. The Astro static build with an interactive React component produced paths such as `/./_astro/…` even with `base: './'`. Vite produces relative asset links suitable for Electron's `file:` renderer.

## Renderer architecture

- Each React component has its own file under `src/components`. The app-owned controls in `components/ui` wrap Base UI primitives.
- The Zustand store holds workspace and editor state shared across views, along with appearance preferences and scroll positions. Forms, editor selections, and dialogs keep local UI state. The workspace controller serializes operations and rejects stale watcher results before they can overwrite a draft or a different project.
- TanStack Virtual bounds mounted rows in the file tree and quick-open results to the viewport plus overscan and the active keyboard row.
- Electron main owns file access and persisted project sessions. Shared classes under `src/shared` handle paths, file operations, error messages, and list navigation. The Markdown classes preserve source ranges and validate link destinations.

## Local model smoke test

This script runs separately from Electron. Prepare a local [Xenova/multilingual-e5-small model directory](https://huggingface.co/Xenova/multilingual-e5-small/tree/761b726dd34fb83930e26aab4e9ac3899aa1fa78) containing `config.json`, `tokenizer.json`, `tokenizer_config.json`, `special_tokens_map.json`, and `onnx/model_quantized.onnx`, then run:

```sh
npm run test:model -- models/multilingual-e5-small
```

The script uses Transformers.js and ONNX Runtime on CPU with remote model access disabled. It checks embedding dimensions and confirms that the relevant passage ranks above a control by cosine similarity. This small English smoke test checks local inference.

# novyk

novyk opens local Markdown files in Electron. Open a single file or register a folder as a project.

## Run locally

Use Node.js 24 or later.

```sh
npm ci
npm run build
npm start
```

## Use the editor

- Choose **Open folder** to register an existing directory. **Create project** makes a folder under the directory you select. Leave the name blank to register an empty directory.
- Use the **Projects** view to reopen projects. Open a project's actions menu to rename its label, show its folder, locate a missing folder, or remove it from the list. Removing a project from the list leaves its files on disk.
- Press Ctrl/Cmd+K to find a file by name or path. The file tree supports creating, moving, renaming, and deleting entries. Deletion uses the system trash when available. Permanent deletion requires confirmation.
- Use **Read** for the rendered document and its outline. In **Visual**, double-click a block to edit it or press `/` at the start of a block to insert one. Use **Source** for frontmatter, comments, and syntax the visual editor cannot preserve.
- Press Ctrl/Cmd+S to save. If the file changed on disk, reload it, save a copy of your draft, or choose to overwrite the version shown in the conflict notice.
- Open **Settings** from the workspace rail to change the theme, reading width, or text size.

## Checks and packaging

```sh
npm run typecheck
npm test
npm run build
npm run test:electron
```

The Electron test needs a graphical display. It creates two temporary projects, opens and edits a Markdown file, and checks its contents on disk. One project contains 1,250 generated notes for testing keyboard navigation and scroll restoration.

Run `npm run package:win` to build the Windows x64 NSIS installer in `release/`. Cross-building on Linux requires Wine. To build a Windows ZIP instead, run:

```sh
npm run build
npx electron-builder --win zip --x64 -c.directories.output=release/portable
```

The ZIP passed integrity checks. Installation and native dialogs have not been tested on Windows 11.

## Code layout

- `src/main.ts` creates the Electron window. `src/workspace.ts` owns filesystem access and writes session state outside the project folder.
- `src/state` holds the Zustand store and workspace controller. Watcher events carry a session token so a delayed result cannot replace the document from another project.
- `src/components` contains the renderer. The file tree and quick-open results use TanStack Virtual.
- `src/controls` contains shared UI and styles. Import controls by name from their folders, such as `controls/button`, `controls/input`, or `controls/card`. Base UI imports live in this module.
- `src/markdown.ts` identifies the source range for each editable block. A visual edit replaces that range and checks whether surrounding blocks still parse the same way.

## Test local embeddings

The model test runs separately from Electron on the CPU. Download `config.json`, `tokenizer.json`, `tokenizer_config.json`, `special_tokens_map.json`, and `onnx/model_quantized.onnx` from the pinned [multilingual-e5-small model](https://huggingface.co/Xenova/multilingual-e5-small/tree/761b726dd34fb83930e26aab4e9ac3899aa1fa78), keeping the directory layout.

```sh
npm run test:model -- models/multilingual-e5-small
```

The test disables remote model access. It checks the vector dimensions and whether cosine similarity ranks a relevant English passage above a control passage.

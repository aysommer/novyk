# novyk

novyk opens local Markdown files in Electron. Open a single file or register a folder as a project.

## Run locally

Use Node.js 24 or later.

```sh
npm ci
npm run build
npm start
```

## Install on macOS

On the Mac where you want to install novyk, use Node.js 24 or later for your Mac's architecture. To run novyk from the checkout, follow [Run locally](#run-locally). To install it in Applications, clone the repository and build a disk image.

```sh
git clone https://github.com/aysommer/novyk.git
cd novyk
npm ci
```

Run the command for your Mac.

| Mac | Command |
| --- | --- |
| Apple silicon | `npm run package:mac -- --arm64` |
| Intel | `npm run package:mac -- --x64` |

Open the `.dmg` in `release/`, drag **novyk** into **Applications**, and launch it from there. Eject the disk image after copying the app.

The disk image contains an ad hoc signed app for local installation. For distribution to other Macs, sign the app with a Developer ID Application certificate and notarize the build with Apple.

## Use the editor

- Choose **Open folder** to register an existing directory. In **Create project**, enter a name to create a subfolder in the location you choose. Leave the name blank to select or create an empty project folder in the folder picker.
- Use the **Projects** view to reopen projects. Open a project's actions menu to rename its label, show its folder, locate a missing folder, or remove it from the list. Removing a project from the list leaves its files on disk.
- Open **Search project** in the toolbar or press Ctrl/Cmd+K. **File names** finds files by name or path. **Contents** searches saved Markdown for all the words in the query, ignoring case in English and Russian. Results show readable titles and excerpts with highlighted words. Selecting a result opens its matching section when one is available.
- Use the icons beside a file or folder to move, rename, or trash it. Right-click a row or press Shift+F10 on the focused row to open its actions menu. Deletion uses the system trash when available. Permanent deletion requires confirmation.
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

## Search by meaning

Download `config.json`, `tokenizer.json`, `tokenizer_config.json`, `special_tokens_map.json`, and `onnx/model_quantized.onnx` from the pinned [multilingual-e5-small model](https://huggingface.co/Xenova/multilingual-e5-small/tree/761b726dd34fb83930e26aab4e9ac3899aa1fa78), keeping the directory layout. In **Search project**, use **Choose model folder** to select the local copy. When running from source, novyk also checks `models/multilingual-e5-small` in the checkout.

Choose **Start AI** to load the model and build or refresh the current project's vector index. **Semantic** finds passages by meaning in English and Russian. **Hybrid** combines those results with word matches. Both modes show passages from your files. Search and indexing run on the device.

**Stop AI** cancels the work and unloads the model. Switching projects also stops it. The saved vector index can be reused on the next start. **Rebuild index** recomputes it and **Clear index** removes it from application storage.

Use **Import synonyms** to add equivalent words, phrases, or abbreviations for hybrid search in this project. The JSON file contains groups such as `[["SSO", "single sign-on"], ["offboarding", "account closure"]]`. Import an empty array to clear the glossary.

### Verify the local model

Run the model check with either backend. The WebAssembly check exercises the fallback used on Intel Macs.

```sh
npm run test:model -- models/multilingual-e5-small
npm run test:model -- models/multilingual-e5-small --wasm
npm run test:ai
```

The model check compares a relevant English passage with a control passage for English and Russian queries. The Electron AI test uses the model in the checkout and needs a graphical display.

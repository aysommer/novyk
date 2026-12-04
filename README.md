# novyk

An Electron prototype for a local Markdown knowledge base. It reads a bundled fixture through a typed preload bridge and provides reading, visual editing, and source modes. Edits last for the current session.

## Run and verify

Use Node.js 24 or later for development.

```sh
npm ci
npm run typecheck
npm test
npm run build
npm start
```

After building, `npm run test:electron` checks that the fixture loads through IPC, can be edited visually, opens in Source mode, and remains unchanged on disk. A graphical or virtual display is required. The cloud Linux test ran with `--no-sandbox` because that environment could not launch the Chromium sandbox. The application configuration enables sandboxing and context isolation.

`npm run package:win` builds an NSIS installer for Windows x64 under `release/`. Cross-building on Linux requires Wine. The cloud Wine runtime failed while creating the NSIS uninstaller, so verification there used a portable ZIP:

```sh
npm run build
npx electron-builder --win zip --x64 -c.directories.output=release/portable
```

The ZIP passed integrity checks. Installation and execution on Windows 11 remain to be verified.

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

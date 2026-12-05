import { build } from 'esbuild'

await build({
  entryPoints: {
    main: 'src/main.ts',
    preload: 'src/preload.ts',
    'ai-worker': 'src/search/ai-worker.ts',
  },
  outdir: 'dist',
  outExtension: { '.js': '.cjs' },
  bundle: true,
  platform: 'node',
  target: 'node22',
  external: ['electron', '@huggingface/tokenizers', 'onnxruntime-node', 'onnxruntime-web'],
})

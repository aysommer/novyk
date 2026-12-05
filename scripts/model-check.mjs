import assert from 'node:assert/strict'
import { resolve } from 'node:path'
import { performance } from 'node:perf_hooks'
import { LocalE5, dimensions } from '../src/search/LocalE5.ts'

const modelPath = process.argv[2]
if (!modelPath) {
  console.error('Provide a local model directory containing onnx/model_quantized.onnx.')
  process.exit(1)
}

process.env.ORT_DISABLE_TELEMETRY = '1'
const before = performance.now()
const model = await LocalE5.load(resolve(modelPath), process.argv.includes('--wasm') ? true : undefined)
const loaded = performance.now()
try {
  const inputs = [
    'query: How can I sign in again if I forgot my password?',
    'query: \u041a\u0430\u043a \u0432\u043e\u0441\u0441\u0442\u0430\u043d\u043e\u0432\u0438\u0442\u044c \u0434\u043e\u0441\u0442\u0443\u043f \u043a \u0443\u0447\u0435\u0442\u043d\u043e\u0439 \u0437\u0430\u043f\u0438\u0441\u0438?',
    'passage: Use the password reset feature to regain access.',
    'passage: The accounting office is open from nine to six.',
  ]
  const output = await model.embed(inputs)
  const finished = performance.now()
  assert.equal(output.length, inputs.length * dimensions)
  assert.ok(output.every(Number.isFinite))
  const vectors = inputs.map((_, index) => output.subarray(index * dimensions, (index + 1) * dimensions))
  for (const vector of vectors) assert.ok(Math.abs(Math.hypot(...vector) - 1) < 0.0001)
  const [english, russian, relevant, unrelated] = vectors
  const cosine = (query, other) => query.reduce((sum, value, index) => sum + value * other[index], 0)
  const scores = [english, russian].map((query) => ({ relevant: cosine(query, relevant), unrelated: cosine(query, unrelated) }))
  for (const score of scores) assert.ok(score.relevant > score.unrelated, JSON.stringify(score))
  console.log(JSON.stringify({
    loadMs: Math.round(loaded - before),
    batchMs: Math.round(finished - loaded),
    rssMiB: Math.round(process.memoryUsage.rss() / 1024 ** 2),
    english: scores[0],
    russian: scores[1],
  }, null, 2))
} finally {
  await model.dispose()
}

import assert from 'node:assert/strict'
import { resolve } from 'node:path'
import { performance } from 'node:perf_hooks'
import { env, pipeline } from '@huggingface/transformers'

const modelPath = process.argv[2]
if (!modelPath) {
  console.error('Provide a local model directory containing onnx/model_quantized.onnx.')
  process.exit(1)
}

env.allowRemoteModels = false
env.useFSCache = false
const before = performance.now()
const embed = await pipeline('feature-extraction', resolve(modelPath), { device: 'cpu', dtype: 'q8' })
const loaded = performance.now()

try {
  const inputs = [
    'query: How can I sign in again if I forgot my password?',
    'passage: Use the password reset feature to regain access.',
    'passage: The accounting office is open from nine to six.',
  ]
  const vectors = (await embed(inputs, { pooling: 'mean', normalize: true })).tolist()
  const finished = performance.now()
  assert.equal(vectors.length, 3)
  for (const vector of vectors) {
    assert.equal(vector.length, 384)
    assert.ok(vector.every(Number.isFinite))
  }
  const [query, relevant, unrelated] = vectors
  const cosine = (other) => query.reduce((sum, value, index) => sum + value * other[index], 0)
  assert.ok(cosine(relevant) > cosine(unrelated), 'The relevant passage must have greater cosine similarity')
  console.log(JSON.stringify({
    loadMs: Math.round(loaded - before),
    batchMs: Math.round(finished - loaded),
    rssMiB: Math.round(process.memoryUsage.rss() / 1024 ** 2),
    relevant: cosine(relevant),
    unrelated: cosine(unrelated),
  }, null, 2))
} finally {
  await embed.dispose()
}

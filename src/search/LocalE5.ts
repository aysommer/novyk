import { Tokenizer } from '@huggingface/tokenizers'
import type { InferenceSession, Tensor } from 'onnxruntime-node'
import { readFile } from 'node:fs/promises'
import path from 'node:path'

export const dimensions = 384
export const tokenLimit = 512

/**
 * Runs the quantized E5 model against local tokenizer and ONNX files.
 */
export class LocalE5 {
  private readonly tokenizer: Tokenizer
  private readonly session: InferenceSession
  private readonly tensor: typeof Tensor

  /**
   * Binds the tokenizer and execution provider for this model instance.
   */
  private constructor(tokenizer: Tokenizer, session: InferenceSession, tensor: typeof Tensor) {
    this.tokenizer = tokenizer
    this.session = session
    this.tensor = tensor
  }

  /**
   * Uses the native CPU runtime where available and local WebAssembly on Intel Macs.
   */
  static async load(folder: string, useWasm = process.platform === 'darwin' && process.arch === 'x64') {
    const [json, config] = await Promise.all(['tokenizer.json', 'tokenizer_config.json'].map(async (name) =>
      JSON.parse(await readFile(path.join(folder, name), 'utf8')) as object,
    ))
    const runtime = useWasm ? await import('onnxruntime-web') : await import('onnxruntime-node')
    if (useWasm) runtime.env.wasm.numThreads = 1
    const model = path.join(folder, 'onnx', 'model_quantized.onnx')
    const session = await runtime.InferenceSession.create(model, {
      executionProviders: [useWasm ? 'wasm' : 'cpu'],
      intraOpNumThreads: 2,
      interOpNumThreads: 1,
    })
    return new LocalE5(new Tokenizer(json, config), session, runtime.Tensor)
  }

  /**
   * Counts encoded tokens, including the model's special tokens.
   */
  count(text: string) { return this.tokenizer.encode(text).ids.length }

  /**
   * Computes attention-mask mean pooling followed by L2 normalization.
   */
  async embed(inputs: string[]): Promise<Float32Array> {
    const ids = inputs.map((input) => {
      const encoded = this.tokenizer.encode(input).ids
      return encoded.length > tokenLimit ? [...encoded.slice(0, tokenLimit - 1), encoded.at(-1)!] : encoded
    })
    const width = Math.max(...ids.map((row) => row.length))
    const shape = [inputs.length, width]
    const tokens = new BigInt64Array(inputs.length * width).fill(1n)
    const attention = new BigInt64Array(tokens.length)
    for (const [row, values] of ids.entries()) {
      for (const [column, token] of values.entries()) {
        tokens[row * width + column] = BigInt(token)
        attention[row * width + column] = 1n
      }
    }
    const result = await this.session.run({
      input_ids: new this.tensor('int64', tokens, shape),
      attention_mask: new this.tensor('int64', attention, shape),
      token_type_ids: new this.tensor('int64', new BigInt64Array(tokens.length), shape),
    })
    const hidden = result.last_hidden_state
    if (!(hidden?.data instanceof Float32Array) || hidden.data.length !== tokens.length * dimensions) {
      throw new Error('The local model returned an invalid embedding.')
    }
    const vectors = new Float32Array(inputs.length * dimensions)
    for (const [row, values] of ids.entries()) {
      const start = row * dimensions
      for (let token = 0; token < values.length; token++) {
        const offset = (row * width + token) * dimensions
        for (let column = 0; column < dimensions; column++) vectors[start + column] += hidden.data[offset + column]
      }
      const norm = Math.hypot(...vectors.subarray(start, start + dimensions))
      if (!Number.isFinite(norm) || norm === 0) throw new Error('The local model returned an invalid embedding.')
      for (let column = 0; column < dimensions; column++) vectors[start + column] /= norm
    }
    return vectors
  }

  /**
   * Releases the inference session after a standalone model check.
   */
  async dispose() { await this.session.release() }
}

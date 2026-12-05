import type { DocumentData } from '../workspace'
import type { SearchHit } from './types'

export const modelFiles = [
  'config.json',
  'tokenizer.json',
  'tokenizer_config.json',
  'special_tokens_map.json',
  'onnx/model_quantized.onnx',
] as const

/**
 * Commands exchanged only between Electron main and the AI utility process.
 */
export type AiOperations = {
  load: { args: [modelDirectory: string, indexFile: string]; result: void }
  begin: { args: [rebuild: boolean]; result: void }
  add: { args: [documents: DocumentData[]]; result: void }
  commit: { args: []; result: void }
  find: { args: [query: string]; result: SearchHit[] }
}

/**
 * Name of a command implemented by the model process.
 */
export type AiOperation = keyof AiOperations

/**
 * Correlates a worker request with its response.
 */
export type AiRequest<K extends AiOperation = AiOperation> = K extends AiOperation
  ? { id: number; operation: K; args: AiOperations[K]['args'] }
  : never

/**
 * Worker reply with a result or a message about a failed operation.
 */
export type AiReply = { id: number; result: unknown } | { id: number; error: string }

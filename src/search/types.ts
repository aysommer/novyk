import type { Entry } from '../workspace'

/**
 * Maximum query length accepted by the finder and desktop command.
 */
export const searchQueryLimit = 256

/**
 * A matching Markdown file and an excerpt near a matched term.
 */
export type SearchHit = {
  /**
   * File entry accepted by the workspace's normal open action.
   */
  entry: Entry
  /**
   * Document title extracted from its first heading.
   */
  title?: string
  /**
   * Plain text around a matching word.
   */
  excerpt: string
  /**
   * Reader anchor and label for the matching section, when available.
   */
  anchor?: string
  section?: string
}

/**
 * Ranking modes that require the project AI process.
 */
export type AiSearchMode = 'semantic' | 'hybrid'

/**
 * Status of the model and vector index for a particular workspace session.
 */
export type AiStatus = {
  token?: string
  phase: 'off' | 'starting' | 'indexing' | 'ready' | 'stopping' | 'error'
  done?: number
  total?: number
  elapsedMs?: number
  skipped?: number
  message?: string
}

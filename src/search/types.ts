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
   * Plain text around a matching word.
   */
  excerpt: string
}

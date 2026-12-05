import { constants } from 'node:fs'
import { lstat, open, realpath } from 'node:fs/promises'
import { Navigation } from '../shared/Navigation.ts'
import { WorkspaceFiles } from '../shared/WorkspaceFiles.ts'
import type { Entry } from '../workspace'

import type { SearchHit } from './types'

/**
 * First occurrence and frequency of a normalized word.
 */
type Term = { offset: number; count: number }

/**
 * Search data cached for one verified version of a file.
 */
type IndexedFile = {
  entry: Entry
  stamp: string
  source: string
  terms: Map<string, Term>
}

const word = /[\p{L}\p{N}][\p{L}\p{N}\p{M}]*/gu
const decode = new TextDecoder('utf-8', { fatal: true })
const flags = process.platform === 'win32'
  ? constants.O_RDONLY
  : constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK

/**
 * Maintains an in-memory term index for one workspace session.
 */
export class ProjectSearchIndex {
  private files = new Map<string, IndexedFile>()
  private postings = new Map<string, Map<string, Term>>()
  private generation = 0
  private indexed = -1
  private pending?: Promise<void>
  private readonly list: () => Promise<Entry[]>
  private readonly resolve: (relative: string) => Promise<string>

  /**
   * Uses the workspace's Markdown tree and path resolver for all index reads.
   */
  constructor(
    list: () => Promise<Entry[]>,
    resolve: (relative: string) => Promise<string>,
  ) {
    this.list = list
    this.resolve = resolve
  }

  /**
   * Marks the cached file versions for revalidation.
   */
  invalidate() {
    this.generation++
  }

  /**
   * Finds files containing every query word and ranks them by term frequency.
   */
  async search(query: string): Promise<SearchHit[]> {
    const terms = [...new Set([...query.matchAll(word)].map(([text]) => ProjectSearchIndex.normalize(text)))]
    if (!terms.length) return []

    while (this.indexed !== this.generation) {
      this.pending ??= this.refresh().finally(() => { this.pending = undefined })
      await this.pending
    }

    const lists = terms.map((term) => this.postings.get(term) ?? new Map<string, Term>())
      .sort((a, b) => a.size - b.size)
    const matches = []
    for (const [relative, first] of lists[0]) {
      let score = first.count
      let offset = first.offset
      for (let index = 1; index < lists.length; index++) {
        const match = lists[index].get(relative)
        if (!match) {
          score = 0
          break
        }
        score += match.count
        offset = Math.min(offset, match.offset)
      }
      if (score) matches.push({ relative, score, offset })
    }

    return matches.sort((a, b) => b.score - a.score || a.relative.localeCompare(b.relative, undefined, { numeric: true }))
      .map(({ relative, offset }) => {
        const file = this.files.get(relative)!
        return { entry: file.entry, excerpt: ProjectSearchIndex.excerpt(file.source, offset) }
      })
  }

  /**
   * Reuses unchanged file versions and rebuilds postings only when the file set changes.
   */
  private async refresh() {
    const generation = this.generation
    const entries = Navigation.rows(await this.list()).map(({ entry }) => entry).filter((entry) => entry.kind === 'file')
    const next = new Map<string, IndexedFile>()
    const batchSize = 16
    for (let index = 0; index < entries.length; index += batchSize) {
      const files = await Promise.all(entries.slice(index, index + batchSize).map((entry) => this.read(entry)))
      for (const file of files) {
        if (file) next.set(file.entry.path, file)
      }
    }
    const changed = next.size !== this.files.size || [...next.values()].some((file) => file !== this.files.get(file.entry.path))
    if (changed) {
      const postings = new Map<string, Map<string, Term>>()
      for (const file of next.values()) {
        for (const [word, term] of file.terms) {
          let matches = postings.get(word)
          if (!matches) {
            matches = new Map()
            postings.set(word, matches)
          }
          matches.set(file.entry.path, term)
        }
      }
      this.postings = postings
      this.files = next
    }
    this.indexed = generation
  }

  /**
   * Opens a verified regular file and skips files that disappear or cannot be read as UTF-8.
   */
  private async read(entry: Entry): Promise<IndexedFile | null> {
    try {
      const file = await this.resolve(entry.path)
      const stats = await lstat(file, { bigint: true })
      if (!stats.isFile()) return null
      const stamp = [stats.dev, stats.ino, stats.size, stats.mtimeNs, stats.ctimeNs].join(':')
      const previous = this.files.get(entry.path)
      if (previous?.stamp === stamp) return previous

      const handle = await open(file, flags)
      try {
        const opened = await handle.stat({ bigint: true })
        if (!opened.isFile() || opened.ino !== stats.ino || opened.dev !== stats.dev ||
            !WorkspaceFiles.samePath(file, await realpath(file))) return null
        const source = decode.decode(await handle.readFile())
        const terms = new Map<string, Term>()
        for (const match of source.matchAll(word)) {
          const key = ProjectSearchIndex.normalize(match[0])
          const term = terms.get(key)
          if (term) term.count++
          else terms.set(key, { offset: match.index, count: 1 })
        }
        return { entry, stamp, source, terms }
      } finally {
        await handle.close()
      }
    } catch {
      return null
    }
  }

  /**
   * Folds case and accepts both forms of the Russian letter yo.
   */
  private static normalize(value: string) {
    return value.normalize('NFC').toLowerCase().replaceAll('\u0451', '\u0435')
  }

  /**
   * Returns a bounded plain-text excerpt centered near the match.
   */
  private static excerpt(source: string, offset: number) {
    const start = Math.max(0, offset - 36)
    const end = Math.min(source.length, offset + 116)
    const text = source.slice(start, end).replace(/\s+/gu, ' ').trim()
    return (start > 0 ? '…' : '') + text + (end < source.length ? '…' : '')
  }
}

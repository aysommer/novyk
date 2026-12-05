import { Navigation } from '../shared/Navigation.ts'
import { SearchDocuments } from './SearchDocuments.ts'
import { SearchText } from './SearchText.ts'
import { MarkdownDocument, type SearchSection } from '../markdown.ts'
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
  sections?: SearchSection[]
}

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
    const terms = [...new Set([...SearchText.words(query)].map(([text]) => SearchText.normalize(text)))]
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
        file.sections ??= MarkdownDocument.searchSections(file.source)
        const title = file.sections.find((section) => section.title)?.title
        const nextSection = file.sections.findIndex((section) => section.offset > offset)
        const section = nextSection === 0 ? undefined : file.sections.at(nextSection < 0 ? -1 : nextSection - 1)
        const text = section?.text || section?.title || ''
        const match = [...SearchText.words(text)].find(([word]) => terms.includes(SearchText.normalize(word)))
        return {
          entry: file.entry, title, section: section?.title || undefined, anchor: section?.anchor,
          excerpt: ProjectSearchIndex.excerpt(text, match?.index ?? 0),
        }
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
      const previous = this.files.get(entry.path)
      const document = await SearchDocuments.read(file, previous?.stamp)
      if (!document) return null
      if (document.cached) return previous ?? null
      const { source, stamp } = document
      const terms = new Map<string, Term>()
      for (const match of SearchText.words(source)) {
        const key = SearchText.normalize(match[0])
        const term = terms.get(key)
        if (term) term.count++
        else terms.set(key, { offset: match.index, count: 1 })
      }
      return { entry, stamp, source, terms }
    } catch {
      return null
    }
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

import { SearchText } from './SearchText.ts'

/**
 * A project glossary storing equivalent words, abbreviations, and phrases.
 */
export class SearchDictionary {
  private readonly groups: string[][]

  /**
   * Validates imported glossary data before it is saved.
   */
  constructor(value: unknown = []) {
    if (!Array.isArray(value) || value.length > 200 || value.some((group) => !Array.isArray(group) ||
      group.length < 2 || group.length > 12 || group.some((word: unknown) =>
        typeof word !== 'string' || word.length > 96 || ![...SearchText.words(word.trim())].length))) {
      throw new Error('Use a JSON array of synonym groups. Each group must contain at least two words or phrases.')
    }
    this.groups = value.map((group: string[]) => group.map((word) => word.trim()))
  }

  /**
   * Returns validated groups for serialization to the project settings directory.
   */
  toJSON() { return this.groups }

  /**
   * Replaces matching whole-word phrases while retaining the rest of the original query.
   */
  expand(query: string, limit: number) {
    const matches = [...SearchText.words(query)]
    const words = matches.map(([word]) => SearchText.normalize(word))
    const expanded = new Set<string>()
    for (const group of this.groups) {
      for (const phrase of group) {
        const parts = [...SearchText.words(phrase)].map(([word]) => SearchText.normalize(word))
        const index = words.findIndex((_, offset) => parts.every((word, part) => word === words[offset + part]))
        if (index < 0) continue
        const first = matches[index]
        const last = matches[index + parts.length - 1]
        for (const alternative of group) {
          if (alternative === phrase) continue
          const next = query.slice(0, first.index) + alternative + query.slice(last.index + last[0].length)
          if (next.length <= limit && next !== query) expanded.add(next)
          if (expanded.size >= 8) return [...expanded]
        }
      }
    }
    return [...expanded]
  }
}

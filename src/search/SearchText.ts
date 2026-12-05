/**
 * Normalizes words and formats document labels consistently across the finder and both indexes.
 */
export class SearchText {
  /**
   * Returns Unicode word matches with offsets into the original text.
   */
  static words(value: string) {
    return value.matchAll(/[\p{L}\p{N}][\p{L}\p{N}\p{M}]*/gu)
  }

  /**
   * Folds case and accepts both forms of the Russian letter yo.
   */
  static normalize(value: string) {
    return value.normalize('NFC').toLowerCase().replaceAll('\u0451', '\u0435')
  }

  /**
   * Uses a filename stem when a document has no readable title.
   */
  static stem(name: string) {
    return name.replace(/\.(?:md|markdown)$/i, '') || name
  }
}

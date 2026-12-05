import { Fragment } from 'react'
import { SearchText } from '../../search/SearchText'

/**
 * Text and query words shown in one search result field.
 */
type SearchHighlightProps = {
  /**
   * Plain document title, section title, or excerpt.
   */
  text: string
  /**
   * User query used to mark visible word matches.
   */
  query: string
  /**
   * Matches a substring for file name and path results.
   */
  literal?: boolean
}

/**
 * Highlights literal matches in plain text without inserting HTML.
 */
export function SearchHighlight({
  text,
  query,
  literal = false,
}: SearchHighlightProps) {
  const words = new Set([...SearchText.words(query)].map(([word]) => SearchText.normalize(word)))
  const marks = literal && query
    ? [...text.matchAll(new RegExp(query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'giu'))]
    : [...SearchText.words(text)].filter(([word]) => words.has(SearchText.normalize(word)))
  let offset = 0

  return (
    <>
      {marks.map((match) => {
        const before = text.slice(offset, match.index)
        offset = match.index + match[0].length
        return (
          <Fragment
            key={match.index}
          >
            {before}<mark>{match[0]}</mark>
          </Fragment>
        )
      })}
      {text.slice(offset)}
    </>
  )
}

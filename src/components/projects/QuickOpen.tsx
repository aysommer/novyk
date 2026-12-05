import { Input } from '../../controls/input'
import { Button } from '../../controls/button'
import { ChoiceGroup } from '../../controls/choice-group'
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { useVirtualizer } from '@tanstack/react-virtual'
import { FileText, Search, X } from 'lucide-react'
import { ListNavigation } from '../../shared/ListNavigation'
import { DesktopErrors } from '../../shared/DesktopErrors'
import { desktop } from '../../renderer-desktop'
import { searchQueryLimit, type SearchHit } from '../../search/types'
import type { Entry } from '../../workspace'
import { Modal } from '../../controls/dialog'

const modes = [
  { value: 'files', content: 'File names' },
  { value: 'contents', content: 'Contents' },
] as const

/**
 * Search mode within the active project's finder.
 */
type SearchMode = (typeof modes)[number]['value']

/**
 * Versioned query for a specific file tree and workspace session.
 */
type SearchRequest = { token: string; query: string; entries: Entry[] }

/**
 * Search outcome associated with the exact request that produced it.
 */
type SearchResponse = {
  request: SearchRequest
  hits: SearchHit[]
  error?: string
}

/**
 * File tree and selection callbacks for the quick-open dialog.
 */
type QuickOpenProps = {
  /**
   * Token identifying the active project session.
   */
  token: string
  /**
   * File and folder entries searched by the finder.
   */
  entries: Entry[]
  /**
   * Opens the selected file.
   */
  onOpen: (entry: Entry) => void
  /**
   * Closes the dialog.
   */
  onClose: () => void
}

/**
 * Finds files by path or contents and virtualizes both result lists.
 */
export function QuickOpen({
  token,
  entries,
  onOpen,
  onClose,
}: QuickOpenProps) {
  const input = useRef<HTMLInputElement>(null)
  const [viewport, setViewport] = useState<HTMLDivElement | null>(null)
  const id = useId()
  const [mode, setMode] = useState<SearchMode>('files')
  const [query, setQuery] = useState('')
  const [index, setIndex] = useState(0)
  const [response, setResponse] = useState<SearchResponse>()
  const term = query.trim()
  const contents = mode === 'contents'
  const request = useMemo((): SearchRequest | null => contents && term ? { token, query: term, entries } : null,
    [contents, token, term, entries])
  const currentResponse = response?.request === request ? response : undefined
  const files = useMemo(() => {
    if (contents) return []
    const pathTerm = term.toLocaleLowerCase()
    return entries.filter((entry) => entry.kind === 'file' && entry.path.toLocaleLowerCase().includes(pathTerm))
      .map((entry) => ({ entry, excerpt: '' }))
  }, [entries, contents, term])
  const results = contents ? currentResponse?.hits ?? [] : files
  const rowHeight = contents ? 65 : 47
  const status = contents && !term ? 'Enter words to search saved Markdown.'
    : request && !currentResponse ? 'Searching project…'
      : currentResponse?.error || (results.length === 0 ? 'No matching files.' : '')

  useEffect(() => {
    if (!request) return
    let active = true
    const timer = setTimeout(() => {
      void desktop.call('searchProject', request.token, request.query).then((hits) => {
        if (active) setResponse({ request, hits })
      }, (error) => {
        if (active) setResponse({ request, hits: [], error: DesktopErrors.message(error) })
      })
    }, 140)
    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [request])

  const active = Math.min(index, results.length - 1)
  const virtual = useVirtualizer({
    count: results.length,
    getScrollElement: () => viewport,
    estimateSize: () => rowHeight,
    getItemKey: (row) => results[row].entry.path,
    overscan: 5,
    rangeExtractor: (range) => ListNavigation.range(range, active),
  })

  /**
   * Resets the active row and viewport for a new query or search mode.
   */
  function resetResults() {
    setIndex(0)
    if (viewport) viewport.scrollTop = 0
  }

  /**
   * Keeps focus in the search field while moving the active result.
   */
  function navigate(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
    const next = ListNavigation.move(event.key, active, results.length)
    if (next === undefined) return
    event.preventDefault()
    setIndex(next)
    virtual.scrollToIndex(next, { align: 'auto' })
  }

  return (
    <Modal
      label="Find a file"
      className="quick-open"
      initialFocus={input}
      onClose={onClose}
    >
      <ChoiceGroup
        label="Search mode"
        className="choice-group search-mode"
        value={mode}
        items={modes}
        onChange={(value) => {
          setMode(value)
          if (value === 'contents') setQuery((text) => text.slice(0, searchQueryLimit))
          resetResults()
        }}
      />
      <form
        onSubmit={(event) => {
          event.preventDefault()
          if (results[active]) onOpen(results[active].entry)
        }}
      >
        <label>
          <Search />
          <Input
            ref={input}
            role="combobox"
            aria-expanded="true"
            aria-controls={id}
            aria-activedescendant={active >= 0 ? id + '-' + active : undefined}
            aria-autocomplete="list"
            aria-label={contents ? 'Search project contents' : 'File name or path'}
            placeholder={contents ? 'Search saved Markdown' : 'Find a file by name or path'}
            maxLength={contents ? searchQueryLimit : undefined}
            value={query}
            onKeyDown={navigate}
            onChange={(event) => {
              setQuery(event.target.value)
              resetResults()
            }}
          />
          <Button
            type="button"
            variant="icon"
            aria-label="Close file finder"
            onClick={onClose}
          >
            <X />
          </Button>
        </label>
      </form>
      {status ? (
        <p
          className="hint"
          role="status"
        >
          {status}
        </p>
      ) : null}
      <div
        ref={setViewport}
        id={id}
        role="listbox"
        aria-label="Matching files"
        className="quick-results"
      >
        <div
          role="presentation"
          style={{ height: virtual.getTotalSize(), position: 'relative' }}
        >
          {virtual.getVirtualItems().map((item) => {
            const { entry, excerpt } = results[item.index]
            return (
              <Button
                key={item.key}
                id={id + '-' + item.index}
                role="option"
                tabIndex={-1}
                aria-selected={item.index === active}
                className="virtual-row"
                onClick={() => onOpen(entry)}
                style={{ height: rowHeight, top: item.start }}
              >
                <FileText />
                <span>
                  <strong>{entry.name}</strong>
                  <small>{entry.path}</small>
                  {excerpt ? (
                    <small
                      className="search-excerpt"
                    >
                      {excerpt}
                    </small>
                  ) : null}
                </span>
              </Button>
            )
          })}
        </div>
      </div>
    </Modal>
  )
}

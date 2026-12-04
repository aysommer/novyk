import { useId, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { useVirtualizer } from '@tanstack/react-virtual'
import { FileText, Search, X } from 'lucide-react'
import { ListNavigation } from '../../shared/ListNavigation'
import type { Entry } from '../../workspace'
import { Modal } from '../ui/Modal'

const rowHeight = 47

/** Indexed project files and the actions available from the finder. */
interface QuickOpenProps {
  entries: Entry[]
  onOpen: (entry: Entry) => void
  onClose: () => void
}

/** Filters file names and paths and exposes all matches through a virtualized combobox. */
export function QuickOpen({ entries, onOpen, onClose }: QuickOpenProps) {
  const input = useRef<HTMLInputElement>(null)
  const [viewport, setViewport] = useState<HTMLDivElement | null>(null)
  const id = useId()
  const [query, setQuery] = useState('')
  const [index, setIndex] = useState(0)
  const results = useMemo(() => {
    const term = query.trim().toLocaleLowerCase()
    return entries.filter((entry) => entry.kind === 'file' && entry.path.toLocaleLowerCase().includes(term))
  }, [entries, query])
  const active = Math.min(index, results.length - 1)
  const virtual = useVirtualizer({
    count: results.length, getScrollElement: () => viewport, estimateSize: () => rowHeight,
    getItemKey: (row) => results[row].path, overscan: 5,
    rangeExtractor: (range) => ListNavigation.range(range, active),
  })

  /** Keeps focus in the search field while moving the active result. */
  function navigate(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
    const next = ListNavigation.move(event.key, active, results.length)
    if (next === undefined) return
    event.preventDefault()
    setIndex(next)
    virtual.scrollToIndex(next, { align: 'auto' })
  }

  return <Modal label="Find a file" className="quick-open" initialFocus={input} onClose={onClose}>
    <form onSubmit={(event) => {
      event.preventDefault()
      if (results[active]) onOpen(results[active])
    }}>
      <label><Search /><input ref={input} role="combobox" aria-expanded="true" aria-controls={id}
        aria-activedescendant={active >= 0 ? id + '-' + active : undefined}
        aria-autocomplete="list" aria-label="File name or path" placeholder="Find a file by name or path"
        value={query} onKeyDown={navigate} onChange={(event) => {
          setQuery(event.target.value)
          setIndex(0)
          if (viewport) viewport.scrollTop = 0
        }} />
        <button type="button" className="icon-button" aria-label="Close file finder" onClick={onClose}><X /></button>
      </label>
    </form>
    {results.length === 0 && <p className="hint">No matching files.</p>}
    <div ref={setViewport} id={id} role="listbox" aria-label="Matching files" className="quick-results">
      <div role="presentation" style={{ height: virtual.getTotalSize(), position: 'relative' }}>
        {virtual.getVirtualItems().map((item) => {
          const entry = results[item.index]
          return <button key={item.key} id={id + '-' + item.index} role="option" tabIndex={-1}
            aria-selected={item.index === active} className="virtual-row" onClick={() => onOpen(entry)}
            style={{ height: rowHeight, top: item.start }}>
            <FileText /><span><strong>{entry.name}</strong><small>{entry.path}</small></span>
          </button>
        })}
      </div>
    </div>
  </Modal>
}

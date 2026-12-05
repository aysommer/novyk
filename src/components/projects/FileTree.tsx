import { Button } from '../../controls/button'
import { useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { useVirtualizer } from '@tanstack/react-virtual'
import { ChevronDown, ChevronRight, FileText, Folder, FolderOpen } from 'lucide-react'
import { ListNavigation } from '../../shared/ListNavigation'
import { Navigation } from '../../shared/Navigation'
import { appStore } from '../../state/app-store'
import { workspaceController } from '../../state/workspace-controller'
import type { Entry } from '../../workspace'

const rowHeight = 30

/**
 * Entries and selection state for one workspace session.
 */
type FileTreeProps = {
  /**
   * Session token used to restore the tree scroll position.
   */
  token: string
  /**
   * Root entries in the workspace tree.
   */
  entries: Entry[]
  /**
   * Relative paths of expanded folders.
   */
  expanded: string[]
  /**
   * Path of the keyboard-selected entry.
   */
  selected: string | null
  /**
   * Path of the currently open document.
   */
  activeDocument: string | null
  /**
   * Receives the entry activated by the user.
   */
  onSelect: (entry: Entry) => void
}

/**
 * Renders the visible tree rows and keeps the keyboard target mounted.
 */
export function FileTree({
  token,
  entries,
  expanded,
  selected,
  activeDocument,
  onSelect,
}: FileTreeProps) {
  const viewport = useRef<HTMLDivElement>(null)
  const id = useId()
  const openFolders = useMemo(() => new Set(expanded), [expanded])
  const rows = useMemo(() => Navigation.rows(entries, openFolders), [entries, openFolders])
  const [focused, setFocused] = useState<string | null>(null)
  const active = Math.max(
    0,
    rows.findIndex(({ entry }) => entry.path === (focused ?? selected ?? activeDocument)),
  )
  const [offset] = useState(() => appStore.getState().treeScroll)
  const virtual = useVirtualizer({
    count: rows.length,
    getScrollElement: () => viewport.current,
    estimateSize: () => rowHeight,
    getItemKey: (index) => rows[index].entry.path,
    overscan: 5,
    initialOffset: offset,
    rangeExtractor: (range) => ListNavigation.range(range, active),
  })
  useLayoutEffect(() => {
    if (offset > 0) virtual.scrollToOffset(offset)
  }, [offset, virtual])
  useLayoutEffect(() => {
    const element = viewport.current
    if (element) return workspaceController.bindTreeViewport(token, () => element.scrollTop)
  }, [token])

  /**
   * Scrolls the new keyboard target into view.
   */
  function focus(index: number) {
    if (!rows[index]) return
    setFocused(rows[index].entry.path)
    virtual.scrollToIndex(index, { align: 'auto' })
  }

  /**
   * Handles arrow keys, Home, End, and activation in the file tree.
   */
  function navigate(event: KeyboardEvent<HTMLDivElement>) {
    const row = rows[active]
    if (!row) return
    const next = ListNavigation.move(event.key, active, rows.length)
    if (next !== undefined) {
      event.preventDefault()
      focus(next)
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      onSelect(row.entry)
    } else if (event.key === 'ArrowRight' && row.entry.kind === 'folder') {
      event.preventDefault()
      if (!openFolders.has(row.entry.path)) onSelect(row.entry)
      else if (rows[active + 1]?.depth === row.depth + 1) focus(active + 1)
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault()
      if (row.entry.kind === 'folder' && openFolders.has(row.entry.path)) onSelect(row.entry)
      else if (row.depth)
        focus(rows.findIndex(({ entry }) => entry.path === Navigation.parent(row.entry.path)))
    }
  }

  return (
    <div
      ref={viewport}
      className="tree virtual-tree"
      role="tree"
      aria-label="Project files"
      aria-activedescendant={rows.length ? id + '-' + active : undefined}
      tabIndex={0}
      onKeyDown={navigate}
      onScroll={(event) => {
        if (appStore.getState().workspace?.active?.token === token) {
          appStore.setState({ treeScroll: event.currentTarget.scrollTop })
        }
      }}
    >
      <div
        role="presentation"
        style={{ height: virtual.getTotalSize(), position: 'relative' }}
      >
        {virtual.getVirtualItems().map((item) => {
          const { entry, depth } = rows[item.index]
          const open = openFolders.has(entry.path)
          return (
            <Button
              key={item.key}
              id={id + '-' + item.index}
              role="treeitem"
              tabIndex={-1}
              className="tree-entry virtual-row"
              aria-label={entry.name}
              aria-level={depth + 1}
              aria-expanded={entry.kind === 'folder' ? open : undefined}
              aria-selected={entry.path === selected}
              aria-current={entry.path === activeDocument ? 'page' : undefined}
              data-selected={entry.path === selected}
              data-focused={active === item.index}
              style={{ height: rowHeight, top: item.start, paddingInlineStart: 6 + depth * 14 }}
              onClick={() => {
                setFocused(entry.path)
                viewport.current?.focus({ preventScroll: true })
                onSelect(entry)
              }}
            >
              <span
                className="tree-chevron"
                aria-hidden="true"
              >
                {entry.kind === 'folder' ? open ? <ChevronDown /> : <ChevronRight /> : null}
              </span>
              {entry.kind === 'folder' ? open ? <FolderOpen /> : <Folder /> : <FileText />}
              <span
                className="tree-name"
              >
                {entry.name}
              </span>
            </Button>
          )
        })}
      </div>
    </div>
  )
}

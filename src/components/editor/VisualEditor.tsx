import { Button } from '../../controls/button'
import { useEffect, useEffectEvent, useImperativeHandle, useMemo, useRef, useState, type Ref } from 'react'
import { Pencil, Plus, Redo2, Undo2 } from 'lucide-react'
import { Reader } from './Reader'
import { BlockEditor, type BlockDraft } from './BlockEditor'
import { InsertBlockMenu } from './InsertBlockMenu'
import type { DocumentScope, VisualDraft } from './types'
import { type VisualBlock, MarkdownDocument } from '../../markdown'

const blockNames: Partial<Record<VisualBlock['type'], string>> = {
  paragraph: 'Paragraph',
  heading: 'Heading',
  blockquote: 'Quote',
  list: 'List',
  code: 'Code block',
  table: 'Table',
  thematicBreak: 'Divider',
  yaml: 'Frontmatter',
  html: 'HTML or comment',
}
/**
 * Options for the visual editor.
 */
type VisualEditorProps = {
  /**
   * Markdown source for the current document.
   */
  source: string
  /**
   * Workspace context used to resolve relative document links.
   */
  scope?: DocumentScope
  /**
   * Reports a message the application can display.
   */
  onError: (message: string) => void
  /**
   * Reports whether the editor has a pending change.
   */
  onPending: (dirty: boolean) => void
  /**
   * Exposes the current Markdown draft to the parent.
   */
  draftRef: Ref<VisualDraft>
}

/**
 * Stages block edits with undo and redo before returning the complete Markdown draft.
 */
export function VisualEditor({
  source,
  scope,
  onError,
  onPending,
  draftRef,
}: VisualEditorProps) {
  const [history, setHistory] = useState({ value: source, before: [] as string[], after: [] as string[] })
  const [editing, setEditing] = useState<number | null>(null)
  const [changed, setChanged] = useState(false)
  const [after, setAfter] = useState<number | null>(null)
  const editor = useRef<BlockDraft>(null)
  const blocks = useMemo(() => MarkdownDocument.visualBlocks(history.value), [history.value])
  const pending = useEffectEvent(onPending)
  const dirty = changed || history.value !== source
  useEffect(() => {
    pending(dirty)
  }, [dirty])

  /**
   * Combines applied edits with the current uncommitted block.
   */
  function value() {
    if (editing === null || !changed) return history.value
    if (!editor.current) throw new Error('Wait for the visual editor.')
    return MarkdownDocument.replaceVisualBlock(history.value, editing, editor.current.value())
  }
  useImperativeHandle(draftRef, () => ({ value }))

  /**
   * Commits a block change to the editor undo stack.
   */
  function updateSource(next: string) {
    if (next !== history.value) {
      setHistory({ value: next, before: [...history.before, history.value], after: [] })
    }
    setChanged(false)
  }

  /**
   * Reports a rejected Markdown transformation without mutating the draft.
   */
  function attempt(action: () => void) {
    try {
      action()
      onError('')
    } catch (reason) {
      onError(reason instanceof Error ? reason.message : String(reason))
    }
  }

  /**
   * Applies the active block and translates the next block index after the edit.
   */
  function switchBlock(index: number | null) {
    attempt(() => {
      const before = blocks[editing ?? -1]
      const target = index === null ? null : blocks[index]
      const next = value()
      updateSource(next)
      const delta = MarkdownDocument.visualBlocks(next).length - blocks.length
      setEditing(target ? target.index + (before && before.index < target.index ? delta : 0) : null)
      setAfter(null)
    })
  }

  /**
   * Inserts a block after applying the current edit.
   */
  function add(markdown: string) {
    if (after === null) return
    attempt(() => {
      const edited = value()
      const delta = MarkdownDocument.visualBlocks(edited).length - blocks.length
      const location = after + (editing !== null && editing <= after ? delta : 0)
      const next = MarkdownDocument.insertVisualBlock(edited, location, markdown)
      updateSource(next)
      setAfter(null)
      setEditing(location + 1)
    })
  }

  /**
   * Moves between whole-document revisions in the visual editing history.
   */
  function historyStep(undo: boolean) {
    const queue = undo ? history.before : history.after
    const next = queue[queue.length - 1]
    if (next === undefined || changed) return
    setEditing(null)
    setAfter(null)
    setHistory(
      undo
        ? { value: next, before: queue.slice(0, -1), after: [...history.after, history.value] }
        : { value: next, before: [...history.before, history.value], after: queue.slice(0, -1) },
    )
  }

  return (
    <div
      className="visual-editor"
      onKeyDown={(event) => {
        if (event.key === 'Escape' && after !== null) {
          event.stopPropagation()
          setAfter(null)
        } else if (event.key === '/' && event.target instanceof HTMLButtonElement) {
          event.preventDefault()
          setAfter(editing ?? blocks.length - 1)
        }
      }}
    >
      <div
        className="visual-controls"
      >
        <Button
          aria-label="Add block"
          onClick={() => setAfter(editing ?? blocks.length - 1)}
        >
          <Plus /> Add block <kbd>/</kbd>
        </Button>
        <Button
          aria-label="Undo block change"
          title="Undo block change"
          disabled={!history.before.length || changed}
          onClick={() => historyStep(true)}
        >
          <Undo2 />
        </Button>
        <Button
          aria-label="Redo block change"
          title="Redo block change"
          disabled={!history.after.length || changed}
          onClick={() => historyStep(false)}
        >
          <Redo2 />
        </Button>
      </div>
      {after === -1 ? (
        <InsertBlockMenu
          add={add}
          onClose={() => setAfter(null)}
          onError={onError}
        />
      ) : null}
      {blocks.map((block) => (
        <div
          key={block.index + ':' + block.text}
          className="visual-group"
        >
          {editing === block.index ? (
            <BlockEditor
              block={block}
              draftRef={editor}
              onChange={setChanged}
              openMenu={() => setAfter(block.index)}
              onError={onError}
              onApply={() => switchBlock(null)}
              onCancel={() => {
                setEditing(null)
                setChanged(false)
                onError('')
              }}
              onRemove={() =>
                attempt(() => {
                  updateSource(MarkdownDocument.replaceVisualBlock(history.value, block.index, ''))
                  setEditing(null)
                  setAfter(null)
                })
              }
            />
          ) : block.editable ? (
            <div
              className="visual-block"
            >
              <Button
                className="edit-block"
                title={`Edit ${blockNames[block.type] ?? 'block'}`}
                aria-label={`Edit ${blockNames[block.type] ?? 'block'} ${block.index + 1}`}
                onClick={() => switchBlock(block.index)}
              >
                <Pencil />
              </Button>
              <div
                className="block-preview"
                onDoubleClick={() => switchBlock(block.index)}
              >
                <Reader
                  source={block.text}
                  scope={scope}
                  preview
                />
              </div>
              <Button
                className="insert-after"
                aria-label={`Insert after block ${block.index + 1}`}
                title="Insert after this block"
                onClick={() => {
                  setAfter(block.index)
                }}
              >
                <Plus />
              </Button>
            </div>
          ) : (
            <details
              className="visual-fallback"
            >
              <summary>{blockNames[block.type] ?? 'Source-only block'}</summary>
              <pre>{block.text}</pre>
            </details>
          )}
          {after === block.index ? (
            <InsertBlockMenu
              add={add}
              onClose={() => setAfter(null)}
              onError={onError}
            />
          ) : null}
        </div>
      ))}
    </div>
  )
}

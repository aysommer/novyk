import {
  useEffect, useEffectEvent, useImperativeHandle, useMemo, useRef, useState, type FormEvent, type Ref,
} from 'react'
import { EditorContent, useEditor } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import { Markdown as TiptapMarkdown } from '@tiptap/markdown'
import { TableKit } from '@tiptap/extension-table'
import { TaskItem, TaskList } from '@tiptap/extension-list'
import Image from '@tiptap/extension-image'
import {
  Bold, Braces, Code2, Heading, Image as ImageIcon, Italic, Link2, List, ListChecks, ListOrdered,
  Minus, Pencil, Plus, Quote, Redo2, Strikethrough, Table2, Trash2, Type, Undo2,
} from 'lucide-react'
import { Reader, type DocumentScope } from './editor'
import { insertVisualBlock, outline, replaceVisualBlock, sameMarkdown, visualBlocks, type VisualBlock } from './markdown'

const VisualImage = Image.extend({
  renderHTML({ node }) {
    const alt = String(node.attrs.alt || 'Image')
    return ['figure', { class: 'editor-image', 'aria-label': alt }, alt]
  },
})
const extensions = [
  StarterKit.configure({
    underline: false,
    link: { openOnClick: false, autolink: false, linkOnPaste: false },
  }),
  TaskList,
  TaskItem.configure({ nested: true }),
  TableKit.configure({ table: { resizable: false } }),
  VisualImage,
  TiptapMarkdown.configure({ markedOptions: { gfm: true } }),
]

const blockChoices = [
  { title: 'Text', icon: Type, markdown: 'New paragraph' },
  { title: 'Heading', icon: Heading, markdown: '## New heading' },
  { title: 'Bulleted list', icon: List, markdown: '- List item' },
  { title: 'Numbered list', icon: ListOrdered, markdown: '1. List item' },
  { title: 'Task list', icon: ListChecks, markdown: '- [ ] New task' },
  { title: 'Quote', icon: Quote, markdown: '> New quote' },
  { title: 'Code block', icon: Braces, markdown: '```text\nCode\n```' },
  { title: 'Table', icon: Table2, markdown: '| Column 1 | Column 2 |\n| --- | --- |\n| Value | Value |' },
  { title: 'Divider', icon: Minus, markdown: '---' },
  { title: 'Image', icon: ImageIcon, markdown: '' },
]

const blockNames: Partial<Record<VisualBlock['type'], string>> = {
  paragraph: 'Paragraph', heading: 'Heading', blockquote: 'Quote', list: 'List', code: 'Code block',
  table: 'Table', thematicBreak: 'Divider', yaml: 'Frontmatter', html: 'HTML or comment',
}
const headingLevels = [1, 2, 3, 4, 5, 6] as const

interface BlockDraft {
  value(): string
}

function BlockEditor({ block, draftRef, onChange, openMenu, onError, onApply, onCancel, onRemove }: {
  block: VisualBlock
  draftRef: Ref<BlockDraft>
  onChange: (dirty: boolean) => void
  openMenu: () => void
  onError: (message: string) => void
  onApply: () => void
  onCancel: () => void
  onRemove: () => void
}) {
  const [original, setOriginal] = useState<string | null>(null)
  const [editingLink, setEditingLink] = useState(false)
  const [url, setUrl] = useState('')
  const editor = useEditor({
    extensions,
    content: block.text,
    contentType: 'markdown',
    editorProps: {
      attributes: { class: 'rich-content', 'aria-label': 'Visual block editor' },
      handleKeyDown(view, event) {
        if (event.key === '/' && view.state.selection.empty && view.state.selection.$from.parentOffset === 0) {
          openMenu()
          return true
        }
        return false
      },
    },
    onUpdate({ editor: view }) { onChange(view.getMarkdown() !== original) },
  })

  useEffect(() => {
    if (editor) setOriginal(editor.getMarkdown())
  }, [editor])

  const safe = original === null || sameMarkdown(block.text, original)
  useImperativeHandle(draftRef, () => ({
    value() {
      if (!editor || original === null || !safe) return block.text
      const markdown = editor.getMarkdown()
      return markdown === original ? block.text : markdown
    },
  }))

  function applyLink(event: FormEvent) {
    event.preventDefault()
    if (!editor) return
    const value = url.trim()
    if (value && (/^[a-z][a-z0-9+.-]*:/i.test(value) && !/^(https?:|mailto:)/i.test(value) || /[\p{Cc}]/u.test(value))) {
      onError('Enter an HTTP, HTTPS, email, or relative Markdown link.')
      return
    }
    const chain = editor.chain().focus().extendMarkRange('link')
    if (value) chain.setLink({ href: value }).run()
    else chain.unsetLink().run()
    setEditingLink(false)
  }

  if (!safe) return <div className="visual-fallback">
    <strong>Source-only block</strong>
    <p>This block cannot be converted without changing its Markdown structure.</p>
    <pre>{block.text}</pre>
    <button onClick={onCancel}>Done</button>
  </div>

  return <div className="block-editor">
    <div className="format-bar" aria-label="Block formatting">
      {(block.type === 'heading' || block.type === 'paragraph') && <select aria-label="Block style"
        defaultValue={block.type === 'heading' ? outline(block.text)[0]?.depth ?? 2 : 0} onChange={(event) => {
          const level = headingLevels.find((value) => value === Number(event.target.value))
          if (level) editor?.chain().focus().setHeading({ level }).run()
          else editor?.chain().focus().setParagraph().run()
        }}>
        <option value={0}>Paragraph</option>
        {headingLevels.map((level) => <option key={level} value={level}>Heading {level}</option>)}
      </select>}
      <button title="Bold" aria-label="Bold" onMouseDown={(e) => e.preventDefault()} onClick={() => editor?.chain().focus().toggleBold().run()}><Bold /></button>
      <button title="Italic" aria-label="Italic" onMouseDown={(e) => e.preventDefault()} onClick={() => editor?.chain().focus().toggleItalic().run()}><Italic /></button>
      <button title="Strikethrough" aria-label="Strikethrough" onMouseDown={(e) => e.preventDefault()} onClick={() => editor?.chain().focus().toggleStrike().run()}><Strikethrough /></button>
      <button title="Inline code" aria-label="Inline code" onMouseDown={(e) => e.preventDefault()} onClick={() => editor?.chain().focus().toggleCode().run()}><Code2 /></button>
      <button title="Edit link" aria-label="Edit link" onMouseDown={(e) => e.preventDefault()} onClick={() => {
        setUrl(editor?.getAttributes('link').href ?? '')
        setEditingLink(!editingLink)
      }}><Link2 /></button>
      <span className="format-divider" />
      <button title="Undo typing" aria-label="Undo typing" onClick={() => editor?.chain().focus().undo().run()}><Undo2 /></button>
      <button title="Redo typing" aria-label="Redo typing" onClick={() => editor?.chain().focus().redo().run()}><Redo2 /></button>
    </div>
    {editingLink && <form className="inline-form" onSubmit={applyLink}>
      <input autoFocus aria-label="Link destination" placeholder="Link destination" value={url} onChange={(e) => setUrl(e.target.value)} />
      <button>Apply link</button>
      <button type="button" onClick={() => setEditingLink(false)}>Cancel</button>
    </form>}
    <EditorContent editor={editor} />
    {block.type === 'table' && <div className="block-actions">
      <button onClick={() => editor?.chain().focus().addRowAfter().run()}>Add row</button>
      <button onClick={() => editor?.chain().focus().addColumnAfter().run()}>Add column</button>
      <button onClick={() => editor?.chain().focus().deleteRow().run()}>Delete row</button>
      <button onClick={() => editor?.chain().focus().deleteColumn().run()}>Delete column</button>
    </div>}
    <div className="block-actions">
      <button className="apply" onClick={onApply}>Apply block</button>
      <button onClick={onCancel}>Cancel block edit</button>
      <button className="remove-block" title="Remove block" aria-label="Remove block" onClick={onRemove}><Trash2 /></button>
    </div>
  </div>
}

export interface VisualDraft { value(): string }

export function VisualEditor({ source, scope, onError, onPending, draftRef }: {
  source: string
  scope?: DocumentScope
  onError: (message: string) => void
  onPending: (dirty: boolean) => void
  draftRef: Ref<VisualDraft>
}) {
  const [history, setHistory] = useState({ value: source, before: [] as string[], after: [] as string[] })
  const [editing, setEditing] = useState<number | null>(null)
  const [changed, setChanged] = useState(false)
  const [after, setAfter] = useState<number | null>(null)
  const [image, setImage] = useState(false)
  const [imagePath, setImagePath] = useState('')
  const [altText, setAltText] = useState('')
  const editor = useRef<BlockDraft>(null)
  const blocks = useMemo(() => visualBlocks(history.value), [history.value])
  const pending = useEffectEvent(onPending)
  const dirty = changed || history.value !== source
  useEffect(() => { pending(dirty) }, [dirty])

  function value() {
    if (editing === null || !changed) return history.value
    if (!editor.current) throw new Error('Wait for the visual editor.')
    return replaceVisualBlock(history.value, editing, editor.current.value())
  }
  useImperativeHandle(draftRef, () => ({ value }))

  function updateSource(next: string) {
    if (next !== history.value) {
      setHistory({ value: next, before: [...history.before, history.value], after: [] })
    }
    setChanged(false)
  }

  function attempt(action: () => void) {
    try {
      action()
      onError('')
    } catch (reason) { onError(reason instanceof Error ? reason.message : String(reason)) }
  }

  function switchBlock(index: number | null) {
    attempt(() => {
      const before = blocks[editing ?? -1]
      const target = index === null ? null : blocks[index]
      const next = value()
      updateSource(next)
      const delta = visualBlocks(next).length - blocks.length
      setEditing(target ? target.index + (before && before.index < target.index ? delta : 0) : null)
      setAfter(null)
      setImage(false)
    })
  }

  function add(markdown: string) {
    if (after === null) return
    attempt(() => {
      const edited = value()
      const delta = visualBlocks(edited).length - blocks.length
      const location = after + (editing !== null && editing <= after ? delta : 0)
      const next = insertVisualBlock(edited, location, markdown)
      updateSource(next)
      setAfter(null)
      setImage(false)
      setEditing(location + 1)
    })
  }

  function historyStep(undo: boolean) {
    const queue = undo ? history.before : history.after
    const next = queue[queue.length - 1]
    if (next === undefined || changed) return
    setEditing(null)
    setAfter(null)
    setImage(false)
    setHistory(undo ? { value: next, before: queue.slice(0, -1), after: [...history.after, history.value] } :
      { value: next, before: [...history.before, history.value], after: queue.slice(0, -1) })
  }

  function insertMenu(index: number) {
    return <div className="slash-menu">
      {image ? <form className="inline-form" onSubmit={(event) => {
        event.preventDefault()
        const path = imagePath.trim()
        if (!path || /^[a-z][a-z0-9+.-]*:|^[/\\]|[<>\p{Cc}]/iu.test(path)) {
          onError('Enter a relative path to an image in this project.')
          return
        }
        const label = altText.replace(/[\\[\]]/g, '\\$&')
        add('![' + label + '](<' + path + '>)')
      }}>
        <input autoFocus aria-label="Image path" placeholder="attachments/image.png" required value={imagePath} onChange={(event) => setImagePath(event.target.value)} />
        <input aria-label="Image description" placeholder="Image description" value={altText} onChange={(event) => setAltText(event.target.value)} />
        <button className="apply">Insert image</button>
        <button type="button" onClick={() => setImage(false)}>Back</button>
      </form> : <div className="slash-grid" role="group" aria-label="Insert a block">{blockChoices.map(({ title, icon: Icon, markdown }) =>
        <button key={title} autoFocus={title === 'Text'} onClick={() => {
          if (markdown) add(markdown)
          else { setImagePath(''); setAltText(''); setImage(true) }
        }}><Icon />{title}</button>)}</div>}
      <button className="text-button" onClick={() => { setAfter(after === index ? null : index); setImage(false) }}>Close menu</button>
    </div>
  }

  return <div className="visual-editor" onKeyDown={(event) => {
    if (event.key === 'Escape' && after !== null) {
      event.stopPropagation()
      setAfter(null)
      setImage(false)
    } else if (event.key === '/' && event.target instanceof HTMLButtonElement) {
      event.preventDefault()
      setAfter(editing ?? blocks.length - 1)
    }
  }}>
    <div className="visual-controls">
      <button aria-label="Add block" onClick={() => setAfter(editing ?? blocks.length - 1)}><Plus /> Add block <kbd>/</kbd></button>
      <button aria-label="Undo block change" title="Undo block change" disabled={!history.before.length || changed} onClick={() => historyStep(true)}><Undo2 /></button>
      <button aria-label="Redo block change" title="Redo block change" disabled={!history.after.length || changed} onClick={() => historyStep(false)}><Redo2 /></button>
    </div>
    {after === -1 && insertMenu(-1)}
    {blocks.map((block) => <div key={block.index + ':' + block.text} className="visual-group">
      {editing === block.index ? <BlockEditor block={block} draftRef={editor} onChange={setChanged}
        openMenu={() => setAfter(block.index)} onError={onError} onApply={() => switchBlock(null)}
        onCancel={() => { setEditing(null); setChanged(false); onError('') }}
        onRemove={() => attempt(() => {
          updateSource(replaceVisualBlock(history.value, block.index, ''))
          setEditing(null)
          setAfter(null)
        })} /> :
        block.editable ? <div className="visual-block">
          <button className="edit-block" title={`Edit ${blockNames[block.type] ?? 'block'}`}
            aria-label={`Edit ${blockNames[block.type] ?? 'block'} ${block.index + 1}`}
            onClick={() => switchBlock(block.index)}><Pencil /></button>
          <div className="block-preview" onDoubleClick={() => switchBlock(block.index)}>
            <Reader source={block.text} scope={scope} preview />
          </div>
          <button className="insert-after" aria-label={`Insert after block ${block.index + 1}`}
            title="Insert after this block" onClick={() => { setAfter(block.index); setImage(false) }}><Plus /></button>
        </div> :
        <details className="visual-fallback"><summary>{blockNames[block.type] ?? 'Source-only block'}</summary>
          <pre>{block.text}</pre>
        </details>}
      {after === block.index && insertMenu(block.index)}
    </div>)}
  </div>
}

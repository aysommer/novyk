import { Dropdown } from '../../controls/select'
import { Input } from '../../controls/input'
import { Button } from '../../controls/button'
import { useEffect, useImperativeHandle, useState, type FormEvent, type Ref } from 'react'
import { EditorContent, useEditor } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import { Markdown as TiptapMarkdown } from '@tiptap/markdown'
import { TableKit } from '@tiptap/extension-table'
import { TaskItem, TaskList } from '@tiptap/extension-list'
import Image from '@tiptap/extension-image'
import { Bold, Code2, Italic, Link2, Redo2, Strikethrough, Trash2, Undo2 } from 'lucide-react'
import { type VisualBlock, MarkdownDocument } from '../../markdown'

const VisualImage = Image.extend({
  /**
   * Uses an inert label while editing an image node.
   */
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

const headingLevels = [1, 2, 3, 4, 5, 6] as const
const blockStyles = [
  { value: 0, label: 'Paragraph' },
  ...headingLevels.map((value) => ({ value, label: 'Heading ' + value })),
]

/**
 * Reads the Markdown for an individual block editor.
 */
export type BlockDraft = {
  /**
   * Returns the edited block, or its original source when unchanged.
   */
  value(): string
}

/**
 * Options for the block editor.
 */
type BlockEditorProps = {
  /**
   * Markdown block to edit.
   */
  block: VisualBlock
  /**
   * Exposes the current block draft to the parent.
   */
  draftRef: Ref<BlockDraft>
  /**
   * Reports whether the current block has changed.
   */
  onChange: (dirty: boolean) => void
  /**
   * Opens the menu for inserting another block.
   */
  openMenu: () => void
  /**
   * Reports a message the application can display.
   */
  onError: (message: string) => void
  /**
   * Applies the current block edit.
   */
  onApply: () => void
  /**
   * Discards the current block edit.
   */
  onCancel: () => void
  /**
   * Removes the block from the document.
   */
  onRemove: () => void
}

/**
 * Edits one Markdown block and refuses a conversion that changes its initial meaning.
 */
export function BlockEditor({
  block,
  draftRef,
  onChange,
  openMenu,
  onError,
  onApply,
  onCancel,
  onRemove,
}: BlockEditorProps) {
  const [original, setOriginal] = useState<string | null>(null)
  const [editingLink, setEditingLink] = useState(false)
  const [url, setUrl] = useState('')
  const editor = useEditor({
    extensions,
    content: block.text,
    contentType: 'markdown',
    editorProps: {
      attributes: { class: 'rich-content', 'aria-label': 'Visual block editor' },
      /**
       * Opens the block menu when slash is pressed at the start of a block.
       */
      handleKeyDown(view, event) {
        if (
          event.key === '/' &&
          view.state.selection.empty &&
          view.state.selection.$from.parentOffset === 0
        ) {
          openMenu()
          return true
        }
        return false
      },
    },
    /**
     * Reports whether the current block differs from the original serialization.
     */
    onUpdate({ editor: view }) {
      onChange(view.getMarkdown() !== original)
    },
  })

  useEffect(() => {
    if (editor) setOriginal(editor.getMarkdown())
  }, [editor])

  const safe = original === null || MarkdownDocument.sameMarkdown(block.text, original)
  useImperativeHandle(draftRef, () => ({
    /**
     * Emits Markdown only if the original block can be represented safely.
     */
    value() {
      if (!editor || original === null || !safe) return block.text
      const markdown = editor.getMarkdown()
      return markdown === original ? block.text : markdown
    },
  }))

  /**
   * Applies a validated URL to the current text selection.
   */
  function applyLink(event: FormEvent) {
    event.preventDefault()
    if (!editor) return
    const value = url.trim()
    if (
      value &&
      ((/^[a-z][a-z0-9+.-]*:/i.test(value) && !/^(https?:|mailto:)/i.test(value)) || /[\p{Cc}]/u.test(value))
    ) {
      onError('Enter an HTTP, HTTPS, email, or relative Markdown link.')
      return
    }
    const chain = editor.chain().focus().extendMarkRange('link')
    if (value) chain.setLink({ href: value }).run()
    else chain.unsetLink().run()
    setEditingLink(false)
  }

  return (
    !safe ? (
      <div
        className="visual-fallback"
      >
        <strong>Source-only block</strong>
        <p>This block cannot be converted without changing its Markdown structure.</p>
        <pre>{block.text}</pre>
        <Button
          onClick={onCancel}
        >
          Done
        </Button>
      </div>
    ) : (
      <div
        className="block-editor"
      >
        <div
          className="format-bar"
          aria-label="Block formatting"
        >
          {block.type === 'heading' || block.type === 'paragraph' ? (
            <Dropdown
              label="Block style"
              options={blockStyles}
              defaultValue={
                block.type === 'heading' ? (MarkdownDocument.outline(block.text)[0]?.depth ?? 2) : 0
              }
              onChange={(value) => {
                const level = headingLevels.find((level) => level === value)
                if (level) editor?.chain().focus().setHeading({ level }).run()
                else editor?.chain().focus().setParagraph().run()
              }}
            />
          ) : null}
          <Button
            title="Bold"
            aria-label="Bold"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => editor?.chain().focus().toggleBold().run()}
          >
            <Bold />
          </Button>
          <Button
            title="Italic"
            aria-label="Italic"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => editor?.chain().focus().toggleItalic().run()}
          >
            <Italic />
          </Button>
          <Button
            title="Strikethrough"
            aria-label="Strikethrough"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => editor?.chain().focus().toggleStrike().run()}
          >
            <Strikethrough />
          </Button>
          <Button
            title="Inline code"
            aria-label="Inline code"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => editor?.chain().focus().toggleCode().run()}
          >
            <Code2 />
          </Button>
          <Button
            title="Edit link"
            aria-label="Edit link"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              setUrl(editor?.getAttributes('link').href ?? '')
              setEditingLink(!editingLink)
            }}
          >
            <Link2 />
          </Button>
          <span
            className="format-divider"
          />
          <Button
            title="Undo typing"
            aria-label="Undo typing"
            onClick={() => editor?.chain().focus().undo().run()}
          >
            <Undo2 />
          </Button>
          <Button
            title="Redo typing"
            aria-label="Redo typing"
            onClick={() => editor?.chain().focus().redo().run()}
          >
            <Redo2 />
          </Button>
        </div>
        {editingLink ? (
          <form
            className="inline-form"
            onSubmit={applyLink}
          >
            <Input
              autoFocus
              aria-label="Link destination"
              placeholder="Link destination"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
            />
            <Button
              type="submit"
            >
              Apply link
            </Button>
            <Button
              type="button"
              onClick={() => setEditingLink(false)}
            >
              Cancel
            </Button>
          </form>
        ) : null}
        <EditorContent
          editor={editor}
        />
        {block.type === 'table' ? (
          <div
            className="block-actions"
          >
            <Button
              onClick={() => editor?.chain().focus().addRowAfter().run()}
            >
              Add row
            </Button>
            <Button
              onClick={() => editor?.chain().focus().addColumnAfter().run()}
            >
              Add column
            </Button>
            <Button
              onClick={() => editor?.chain().focus().deleteRow().run()}
            >
              Delete row
            </Button>
            <Button
              onClick={() => editor?.chain().focus().deleteColumn().run()}
            >
              Delete column
            </Button>
          </div>
        ) : null}
        <div
          className="block-actions"
        >
          <Button
            variant="primary"
            onClick={onApply}
          >
            Apply block
          </Button>
          <Button
            onClick={onCancel}
          >
            Cancel block edit
          </Button>
          <Button
            className="remove-block"
            title="Remove block"
            aria-label="Remove block"
            onClick={onRemove}
          >
            <Trash2 />
          </Button>
        </div>
      </div>
    )
  )
}

import { useImperativeHandle, type Ref } from 'react'
import Markdown from 'react-markdown'
import CodeMirror from '@uiw/react-codemirror'
import { markdown } from '@codemirror/lang-markdown'
import { useEditor, EditorContent } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import { Markdown as TiptapMarkdown } from '@tiptap/markdown'
import { editableParagraph, markdownPlugins, replaceParagraph } from './markdown'

export type Mode = 'read' | 'visual' | 'source'

export const modes: Record<Mode, string> = {
  read: 'Read',
  visual: 'Visual',
  source: 'Source',
}

export interface VisualDraft { value(): string }

export function VisualEditor({ source, onApply, onError, onPending, draftRef }: {
  source: string
  onApply: (value: string) => void
  onError: (message: string) => void
  onPending: (dirty: boolean) => void
  draftRef: Ref<VisualDraft>
}) {
  const paragraph = editableParagraph(source)
  const initialContent = {
    type: 'doc',
    content: [{
      type: 'paragraph',
      content: paragraph ? [{ type: 'text', text: paragraph.text }] : [],
    }],
  }
  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        blockquote: false, bulletList: false, code: false, codeBlock: false,
        heading: false, horizontalRule: false, link: false, listItem: false,
        orderedList: false, strike: false, underline: false,
      }),
      TiptapMarkdown,
    ],
    content: initialContent,
    onUpdate({ editor: view }) {
      onPending(!view.state.doc.eq(view.schema.nodeFromJSON(initialContent)))
    },
  })

  function value() {
    if (!editor || editor.state.doc.eq(editor.schema.nodeFromJSON(initialContent))) return source
    return replaceParagraph(source, editor.getMarkdown())
  }

  useImperativeHandle(draftRef, () => ({ value }))

  if (!paragraph) return <p>Open Source mode to edit this document.</p>

  function apply() {
    if (!editor) return
    try {
      onApply(value())
    } catch (error) {
      onError(error instanceof Error ? error.message : String(error))
    }
  }

  return <>
    <p className="hint">Edit a simple paragraph here. Use Source mode for other changes.</p>
    <div className="tools">
      <button onClick={() => editor?.chain().focus().toggleBold().run()}>Bold</button>
      <button onClick={() => editor?.chain().focus().toggleItalic().run()}>Italic</button>
    </div>
    <EditorContent editor={editor} />
    <div className="tools">
      <button className="apply" onClick={apply}>Apply to document</button>
      <button onClick={() => editor?.commands.setContent(initialContent)}>Reset paragraph</button>
    </div>
  </>
}

const sourceExtensions = [markdown()]

export function SourceEditor({ source, onChange }: { source: string; onChange: (value: string) => void }) {
  const crlf = source.includes('\r\n') && !source.replaceAll('\r\n', '').includes('\n')
  return <CodeMirror value={source.replaceAll('\r\n', '\n')} extensions={sourceExtensions}
    onChange={(value) => onChange(crlf ? value.replaceAll('\n', '\r\n') : value)} />
}

export function Reader({ source }: { source: string }) {
  return <Markdown remarkPlugins={markdownPlugins} skipHtml
    components={{ img: ({ alt }) => <span>{alt}</span>, a: ({ children }) => <span>{children}</span> }}>
    {source}
  </Markdown>
}

import React, { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import Markdown from 'react-markdown'
import CodeMirror from '@uiw/react-codemirror'
import { markdown } from '@codemirror/lang-markdown'
import { useEditor, EditorContent } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import { Markdown as TiptapMarkdown } from '@tiptap/markdown'
import { editableParagraph, markdownPlugins, replaceParagraph } from './markdown'
import './style.css'

type Mode = 'read' | 'visual' | 'source'

const modes: Record<Mode, string> = {
  read: 'Read',
  visual: 'Visual',
  source: 'Source',
}

function VisualEditor({ source, onApply, onError }: {
  source: string
  onApply: (value: string) => void
  onError: (message: string) => void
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
  })

  if (!paragraph) return <p>Open Source mode to edit this document.</p>

  function apply() {
    if (!editor) return
    try {
      const unchanged = editor.state.doc.eq(editor.schema.nodeFromJSON(initialContent))
      onApply(unchanged ? source : replaceParagraph(source, editor.getMarkdown()))
    } catch (error) {
      onError(error instanceof Error ? error.message : String(error))
    }
  }

  return <>
    <p className="hint">Edit one sample paragraph. Changes last for this session.</p>
    <div className="tools">
      <button onClick={() => editor?.chain().focus().toggleBold().run()}>Bold</button>
      <button onClick={() => editor?.chain().focus().toggleItalic().run()}>Italic</button>
    </div>
    <EditorContent editor={editor} />
    <button className="apply" onClick={apply}>Apply to document</button>
  </>
}

function App() {
  const [mode, setMode] = useState<Mode>('read')
  const [source, setSource] = useState<string | null>(null)
  const [error, setError] = useState('')
  useEffect(() => {
    window.novyk.readFixture().then(setSource).catch((reason: unknown) => setError(String(reason)))
  }, [])

  return <main>
    <header>
      <h1>novyk</h1>
      <nav aria-label="Document mode">
        {(Object.keys(modes) as Mode[]).map((value) =>
          <button key={value} aria-pressed={mode === value} disabled={source === null}
            onClick={() => { setError(''); setMode(value) }}>{modes[value]}</button>,
        )}
      </nav>
    </header>
    {error && <p role="alert">{error}</p>}
    {source !== null && <section aria-label="Document">
      {mode === 'read' && <Markdown remarkPlugins={markdownPlugins} skipHtml
        components={{ img: ({ alt }) => <span>{alt}</span>, a: ({ children }) => <span>{children}</span> }}>
        {source}
      </Markdown>}
      {mode === 'source' && <CodeMirror value={source} extensions={[markdown()]} onChange={setSource} />}
      {mode === 'visual' && <VisualEditor source={source} onError={setError}
        onApply={(value) => { setError(''); setSource(value); setMode('read') }} />}
    </section>}
  </main>
}

createRoot(document.getElementById('root')!).render(<App />)

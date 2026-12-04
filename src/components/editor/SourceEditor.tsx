import CodeMirror from '@uiw/react-codemirror'
import { markdown } from '@codemirror/lang-markdown'

const sourceExtensions = [markdown()]

/** Edits Markdown with syntax highlighting and retains CRLF line endings. */
export function SourceEditor({ source, onChange, dark }: {
  source: string
  onChange: (value: string) => void
  dark: boolean
}) {
  const crlf = source.includes('\r\n') && !source.replaceAll('\r\n', '').includes('\n')
  return <CodeMirror value={source.replaceAll('\r\n', '\n')} extensions={sourceExtensions} theme={dark ? 'dark' : 'light'}
    aria-label="Markdown source"
    onChange={(value) => onChange(crlf ? value.replaceAll('\n', '\r\n') : value)} />
}

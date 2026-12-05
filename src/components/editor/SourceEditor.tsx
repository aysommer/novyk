import CodeMirror from '@uiw/react-codemirror'
import { markdown } from '@codemirror/lang-markdown'

const sourceExtensions = [markdown()]

/**
 * Options for the source editor.
 */
type SourceEditorProps = {
  /**
   * Markdown source for the current document.
   */
  source: string
  /**
   * Receives the edited source with the original line ending style.
   */
  onChange: (value: string) => void
  /**
   * Uses the dark editor theme when true.
   */
  dark: boolean
}

/**
 * Edits Markdown with syntax highlighting and retains CRLF line endings.
 */
export function SourceEditor({
  source,
  onChange,
  dark,
}: SourceEditorProps) {
  const crlf = source.includes('\r\n') && !source.replaceAll('\r\n', '').includes('\n')
  return (
    <CodeMirror
      value={source.replaceAll('\r\n', '\n')}
      extensions={sourceExtensions}
      theme={dark ? 'dark' : 'light'}
      aria-label="Markdown source"
      onChange={(value) => onChange(crlf ? value.replaceAll('\n', '\r\n') : value)}
    />
  )
}

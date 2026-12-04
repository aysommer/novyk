import { useEffect, useMemo, useState, createElement, type MouseEvent } from 'react'
import Markdown, { type Components } from 'react-markdown'
import CodeMirror from '@uiw/react-codemirror'
import { markdown } from '@codemirror/lang-markdown'
import rehypeRaw from 'rehype-raw'
import rehypeSanitize from 'rehype-sanitize'
import rehypeHighlight from 'rehype-highlight'
import { documentLink, markdownPlugins, outline } from './markdown'

export type Mode = 'read' | 'visual' | 'source'

export const modes: Record<Mode, string> = {
  read: 'Read',
  visual: 'Visual',
  source: 'Source',
}

const sourceExtensions = [markdown()]
const rehype = [rehypeRaw, rehypeSanitize, rehypeHighlight]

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

export interface DocumentScope {
  token: string
  path: string
  project: boolean
}

interface ReaderProps {
  source: string
  scope?: DocumentScope
  preview?: boolean
  onLink?: (target: NonNullable<ReturnType<typeof documentLink>>) => void
}

function InlineImage({ src, alt, scope }: { src?: string; alt?: string; scope?: DocumentScope }) {
  const target = src && scope?.project ? documentLink(scope.path, src) : null
  const path = target?.kind === 'attachment' ? target.path : null
  const token = scope?.token
  const [image, setImage] = useState<{ path: string; token: string; data: string } | null>(null)
  useEffect(() => {
    if (!token || !path) return
    let cancelled = false
    void window.novyk.call('image', token, path).then((data) => {
      if (!cancelled && data) setImage({ path, token, data })
    }).catch(() => {})
    return () => { cancelled = true }
  }, [path, token])

  if (image && image.path === path && image.token === token) {
    return <img loading="lazy" src={image.data} alt={alt ?? ''} />
  }
  return <span className="image-placeholder" role="img" aria-label={alt || 'Image unavailable'}>
    {alt || 'Image unavailable'}
  </span>
}

export function Reader({ source, scope, preview = false, onLink }: ReaderProps) {
  const text = source.replace(/^\uFEFF/, '')
  const headings = useMemo(() => new Map(outline(text).map((heading) => [heading.offset, heading])), [text])
  const components: Components = {
    img: ({ src, alt }) => <InlineImage src={typeof src === 'string' ? src : undefined} alt={alt} scope={scope} />,
    a: ({ href, children }) => {
      const target = href && scope && documentLink(scope.path, href)
      if (preview || !target || !onLink || (!scope?.project && ['document', 'attachment'].includes(target.kind))) {
        return <span className="link-label">{children}</span>
      }
      function follow(event: MouseEvent) {
        event.preventDefault()
        if (target) onLink?.(target)
      }
      return <a href={href} onClick={follow} onAuxClick={(event) => event.preventDefault()}>{children}</a>
    },
  }
  for (const tag of ['h1', 'h2', 'h3', 'h4', 'h5', 'h6'] as const) {
    components[tag] = ({ node, children }) => {
      const offset = node?.position?.start.offset
      const heading = offset === undefined ? undefined : headings.get(offset)
      return createElement(tag, preview ? {} : { 'data-heading': heading?.slug }, children)
    }
  }

  return <Markdown remarkPlugins={markdownPlugins} rehypePlugins={rehype} components={components}>{text}</Markdown>
}

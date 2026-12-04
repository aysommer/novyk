import GithubSlugger from 'github-slugger'
import { toString } from 'mdast-util-to-string'
import { unified } from 'unified'
import remarkParse from 'remark-parse'
import remarkGfm from 'remark-gfm'
import remarkFrontmatter from 'remark-frontmatter'

export const markdownPlugins = [remarkGfm, remarkFrontmatter]
const parser = unified().use(remarkParse).use(remarkGfm).use(remarkFrontmatter)

type Root = ReturnType<typeof parser.parse>
type Node = Root['children'][number]

export interface VisualBlock {
  index: number
  start: number
  end: number
  text: string
  type: Node['type']
  editable: boolean
}

export function parseMarkdown(source: string) {
  return parser.parse(source.replace(/^\uFEFF/, ''))
}

function fingerprint(nodes: Root['children']) {
  return JSON.stringify(nodes, (key, value: unknown) => key === 'position' ? undefined : value)
}

const editableTypes = new Set([
  'paragraph', 'heading', 'blockquote', 'list', 'listItem', 'thematicBreak',
  'code', 'table', 'tableRow', 'tableCell', 'text', 'emphasis', 'strong',
  'delete', 'inlineCode', 'break', 'image', 'link',
])

function canEdit(node: { type: string; children?: readonly unknown[]; value?: unknown }): boolean {
  if (!editableTypes.has(node.type)) return false
  if (node.type === 'text' && typeof node.value === 'string' &&
    /\[\[|\[![A-Za-z][\w-]*\]|(?:^|\n)\s*:{3,}|\$[^\s$][^\n]*?\$/.test(node.value)) return false
  return !node.children || node.children.every((child) =>
    canEdit(child as Parameters<typeof canEdit>[0]),
  )
}

export function visualBlocks(source: string): VisualBlock[] {
  const offset = Number(source.startsWith('\uFEFF'))
  return parseMarkdown(source).children.flatMap((node, index) => {
    const start = node.position?.start.offset
    const end = node.position?.end.offset
    if (start === undefined || end === undefined) return []
    return [{
      index, start: start + offset, end: end + offset,
      text: source.slice(start + offset, end + offset),
      type: node.type, editable: canEdit(node),
    }]
  })
}

export function sameMarkdown(before: string, after: string) {
  return fingerprint(parseMarkdown(before).children) === fingerprint(parseMarkdown(after).children)
}

function preferredEol(source: string) {
  return source.includes('\r\n') && !source.replaceAll('\r\n', '').includes('\n') ? '\r\n' : '\n'
}

function verifyChange(next: string, expected: Root['children']) {
  if (fingerprint(parseMarkdown(next).children) !== fingerprint(expected)) {
    throw new Error('This change would alter neighboring Markdown. Use Source mode for this change.')
  }
  return next
}

export function replaceVisualBlock(source: string, index: number, markdown: string) {
  const block = visualBlocks(source)[index]
  if (!block?.editable) throw new Error('Edit this block in Source mode.')
  const replacement = markdown.replace(/(?:\r?\n)+$/, '').replace(/\r?\n/g, preferredEol(block.text.includes('\n') ? block.text : source))
  if (block.text === replacement) return source
  const nodes = parseMarkdown(replacement).children
  if (nodes.some((node) => !canEdit(node))) throw new Error('Use Source mode for this Markdown syntax.')

  const expected = parseMarkdown(source).children
  expected.splice(index, 1, ...nodes)
  return verifyChange(source.slice(0, block.start) + replacement + source.slice(block.end), expected)
}

export function insertVisualBlock(source: string, after: number, markdown: string) {
  const blocks = visualBlocks(source)
  if (after < -1 || after >= blocks.length) throw new Error('The insertion point changed.')
  const eol = preferredEol(source)
  const replacement = markdown.replace(/(?:\r?\n)+$/, '').replace(/\r?\n/g, eol)
  const additions = parseMarkdown(replacement).children
  if (additions.length !== 1 || !canEdit(additions[0])) throw new Error('Choose a supported Markdown block.')
  const point = after === -1 ? Number(source.startsWith('\uFEFF')) : blocks[after].end
  const before = source.slice(0, point)
  const rest = source.slice(point)
  const prefix = before.replace(/^\uFEFF/, '') ? eol + eol : ''
  const suffix = rest && !/^(?:\r?\n){2}/.test(rest) ? eol + eol : ''
  const expected = parseMarkdown(source).children
  expected.splice(after + 1, 0, ...additions)
  return verifyChange(before + prefix + replacement + suffix + rest, expected)
}

export interface Heading {
  slug: string
  title: string
  depth: number
  offset: number
}

export function outline(source: string): Heading[] {
  const slugger = new GithubSlugger()
  const headings: Heading[] = []
  function visit(node: Node | Root) {
    if (node.type === 'heading' && node.position?.start.offset !== undefined) {
      const title = toString(node)
      headings.push({ slug: slugger.slug(title), title, depth: node.depth, offset: node.position.start.offset })
    }
    if ('children' in node) node.children.forEach((child) => visit(child as Node))
  }
  visit(parseMarkdown(source))
  return headings
}

export function documentLink(current: string, href: string) {
  if (/^(https?:|mailto:)/i.test(href)) return { kind: 'external' as const, href }
  if (/^[/\\]|^[\w+.-]+:/.test(href)) return null
  const [target, fragment] = href.split(/#(.*)/s, 2)
  try {
    const anchor = fragment === undefined ? undefined : decodeURIComponent(fragment)
    if (!target) return anchor !== undefined ? { kind: 'heading' as const, anchor } : null
    if (target.includes('?')) return null
    const pieces = current.split('/').slice(0, -1)
    for (const part of decodeURIComponent(target).split('/')) {
      if (!part || part === '.') continue
      if (part === '..') {
        if (!pieces.length) return null
        pieces.pop()
      } else {
        if (/[\\:\p{Cc}]/u.test(part)) return null
        pieces.push(part)
      }
    }
    const path = pieces.join('/')
    if (!path) return null
    return /\.(md|markdown)$/i.test(path) ?
      { kind: 'document' as const, path, anchor } : { kind: 'attachment' as const, path }
  } catch {
    return null
  }
}

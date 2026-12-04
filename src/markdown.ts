import { unified } from 'unified'
import remarkParse from 'remark-parse'
import remarkGfm from 'remark-gfm'
import remarkFrontmatter from 'remark-frontmatter'

export const markdownPlugins = [remarkGfm, remarkFrontmatter]
const parser = unified().use(remarkParse).use(remarkGfm).use(remarkFrontmatter)

function parse(source: string) {
  return parser.parse(source.replace(/^\uFEFF/, ''))
}

function withoutPosition(key: string, value: unknown) {
  return key === 'position' ? undefined : value
}

export function editableParagraph(source: string) {
  const bomLength = Number(source.startsWith('\uFEFF'))
  const nodes = parse(source).children
  const index = nodes.findIndex((node) =>
    node.type === 'paragraph' &&
    node.position?.start.line === node.position?.end.line &&
    node.children.length === 1 &&
    node.children[0]?.type === 'text' &&
    !/[\[\]<>\\$]/.test(node.children[0].value) &&
    node.children[0].value === source.slice(
      (node.position?.start.offset ?? 0) + bomLength,
      (node.position?.end.offset ?? 0) + bomLength,
    ),
  )
  const position = nodes[index]?.position
  if (position?.start.offset === undefined || position.end.offset === undefined) return null

  const start = position.start.offset + bomLength
  const end = position.end.offset + bomLength
  return { start, end, index, text: source.slice(start, end) }
}

export function replaceParagraph(source: string, markdown: string): string {
  const paragraph = editableParagraph(source)
  if (!paragraph) throw new Error('Edit this document in Source mode.')

  const replacement = markdown.replace(/\r?\n+$/, '')
  if (replacement === paragraph.text) return source
  const replacementNodes = parse(replacement).children
  if (
    replacement.includes('\n') ||
    replacementNodes.length !== 1 ||
    replacementNodes[0]?.type !== 'paragraph' ||
    replacementNodes[0].children.some((node) => !['text', 'strong', 'emphasis'].includes(node.type))
  ) {
    throw new Error('Use Source mode for this change.')
  }

  const next = source.slice(0, paragraph.start) + replacement + source.slice(paragraph.end)
  const nextNodes = parse(next).children
  const unchanged = (value: ReturnType<typeof parse>) =>
    JSON.stringify(value.children.filter((_, index) => index !== paragraph.index), withoutPosition)
  if (
    nextNodes[paragraph.index]?.type !== 'paragraph' ||
    unchanged(parse(source)) !== unchanged(parse(next))
  ) {
    throw new Error('This change affects neighboring blocks. Use Source mode.')
  }
  return next
}

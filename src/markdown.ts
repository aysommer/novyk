import GithubSlugger from 'github-slugger'
import { toString } from 'mdast-util-to-string'
import { unified } from 'unified'
import remarkParse from 'remark-parse'
import remarkGfm from 'remark-gfm'
import remarkFrontmatter from 'remark-frontmatter'

export const markdownPlugins = [remarkGfm, remarkFrontmatter]
const parser = unified().use(remarkParse).use(remarkGfm).use(remarkFrontmatter)

/**
 * Markdown AST as returned by the configured remark parser.
 */
type Root = ReturnType<typeof parser.parse>
/**
 * A top-level Markdown AST node.
 */
type Node = Root['children'][number]

/**
 * Source range and editability of a single Markdown block.
 */
export type VisualBlock = {
  index: number
  start: number
  end: number
  text: string
  type: Node['type']
  editable: boolean
}

const editableTypes = new Set([
  'paragraph', 'heading', 'blockquote', 'list', 'listItem', 'thematicBreak',
  'code', 'table', 'tableRow', 'tableCell', 'text', 'emphasis', 'strong',
  'delete', 'inlineCode', 'break', 'image', 'link',
])

/**
 * A navigable heading and its position in the Markdown source.
 */
export type Heading = {
  slug: string
  title: string
  depth: number
  offset: number
}

/**
 * Plain text belonging to a Markdown section and its optional reader anchor.
 */
export type SearchSection = { title: string; anchor?: string; text: string; offset: number }

/**
 * Parses documents and performs source-preserving visual Markdown edits.
 */
export class MarkdownDocument {
  /**
   * Parses Markdown with frontmatter and GFM support after removing a leading BOM.
   */
  private static parseMarkdown(source: string) {
    return parser.parse(source.replace(/^\uFEFF/, ''))
  }

  /**
   * Omits byte offsets and line numbers when comparing parse trees.
   */
  private static fingerprint(nodes: Root['children']) {
    return JSON.stringify(nodes, (key, value: unknown) => key === 'position' ? undefined : value)
  }

  /**
   * Checks recursively that a block can be represented by the visual editor.
   */
  private static canEdit(node: { type: string; children?: readonly unknown[]; value?: unknown }): boolean {
    if (!editableTypes.has(node.type)) return false
    if (node.type === 'text' && typeof node.value === 'string' &&
      /\[\[|\[![A-Za-z][\w-]*\]|(?:^|\n)\s*:{3,}|\$[^\s$][^\n]*?\$/.test(node.value)) return false
    return !node.children || node.children.every((child) =>
      MarkdownDocument.canEdit(child as Parameters<typeof MarkdownDocument.canEdit>[0]),
    )
  }

  /**
   * Returns all source spans with offsets into the original string.
   */
  static visualBlocks(source: string): VisualBlock[] {
    const offset = Number(source.startsWith('\uFEFF'))
    return MarkdownDocument.parseMarkdown(source).children.flatMap((node, index) => {
      const start = node.position?.start.offset
      const end = node.position?.end.offset
      if (start === undefined || end === undefined) return []
      return [{
        index, start: start + offset, end: end + offset,
        text: source.slice(start + offset, end + offset),
        type: node.type, editable: MarkdownDocument.canEdit(node),
      }]
    })
  }

  /**
   * Checks whether two source strings parse to the same Markdown structure.
   */
  static sameMarkdown(before: string, after: string) {
    return MarkdownDocument.fingerprint(MarkdownDocument.parseMarkdown(before).children) === MarkdownDocument.fingerprint(MarkdownDocument.parseMarkdown(after).children)
  }

  /**
   * Returns CRLF only when every line break uses CRLF.
   */
  private static preferredEol(source: string) {
    return source.includes('\r\n') && !source.replaceAll('\r\n', '').includes('\n') ? '\r\n' : '\n'
  }

  /**
   * Reparses the edited document to check that adjacent blocks still match.
   */
  private static verifyChange(next: string, expected: Root['children']) {
    if (MarkdownDocument.fingerprint(MarkdownDocument.parseMarkdown(next).children) !== MarkdownDocument.fingerprint(expected)) {
      throw new Error('This change would alter neighboring Markdown. Use Source mode for this change.')
    }
    return next
  }

  /**
   * Replaces one editable source range after checking its neighbors.
   */
  static replaceVisualBlock(source: string, index: number, markdown: string) {
    const block = MarkdownDocument.visualBlocks(source)[index]
    if (!block?.editable) throw new Error('Edit this block in Source mode.')
    const replacement = markdown.replace(/(?:\r?\n)+$/, '').replace(/\r?\n/g, MarkdownDocument.preferredEol(block.text.includes('\n') ? block.text : source))
    if (block.text === replacement) return source
    const nodes = MarkdownDocument.parseMarkdown(replacement).children
    if (nodes.some((node) => !MarkdownDocument.canEdit(node))) throw new Error('Use Source mode for this Markdown syntax.')

    const expected = MarkdownDocument.parseMarkdown(source).children
    expected.splice(index, 1, ...nodes)
    return MarkdownDocument.verifyChange(source.slice(0, block.start) + replacement + source.slice(block.end), expected)
  }

  /**
   * Inserts one supported block at a verified source boundary.
   */
  static insertVisualBlock(source: string, after: number, markdown: string) {
    const blocks = MarkdownDocument.visualBlocks(source)
    if (after < -1 || after >= blocks.length) throw new Error('The insertion point changed.')
    const eol = MarkdownDocument.preferredEol(source)
    const replacement = markdown.replace(/(?:\r?\n)+$/, '').replace(/\r?\n/g, eol)
    const additions = MarkdownDocument.parseMarkdown(replacement).children
    if (additions.length !== 1 || !MarkdownDocument.canEdit(additions[0])) throw new Error('Choose a supported Markdown block.')
    const point = after === -1 ? Number(source.startsWith('\uFEFF')) : blocks[after].end
    const before = source.slice(0, point)
    const rest = source.slice(point)
    const prefix = before.replace(/^\uFEFF/, '') ? eol + eol : ''
    const suffix = rest && !/^(?:\r?\n){2}/.test(rest) ? eol + eol : ''
    const expected = MarkdownDocument.parseMarkdown(source).children
    expected.splice(after + 1, 0, ...additions)
    return MarkdownDocument.verifyChange(before + prefix + replacement + suffix + rest, expected)
  }

  /**
   * Uses GitHub-style slugs and numbers repeated headings.
   */
  static outline(source: string): Heading[] {
    const slugger = new GithubSlugger()
    const headings: Heading[] = []
    /**
     * Appends headings in source order, including nested headings.
     */
    function visit(node: Node | Root) {
      if (node.type === 'heading' && node.position?.start.offset !== undefined) {
        const title = toString(node)
        headings.push({ slug: slugger.slug(title), title, depth: node.depth, offset: node.position.start.offset })
      }
      if ('children' in node) node.children.forEach((child) => visit(child as Node))
    }
    visit(MarkdownDocument.parseMarkdown(source))
    return headings
  }

  /**
   * Extracts readable section text and uses the same anchors as the outline.
   */
  static searchSections(source: string): SearchSection[] {
    const headings = new Map(MarkdownDocument.outline(source).map((heading) => [heading.offset, heading]))
    const sections: SearchSection[] = []
    let heading: Heading | undefined
    let blocks: string[] = []
    for (const node of MarkdownDocument.parseMarkdown(source).children) {
      if (node.type === 'heading') {
        if (heading || blocks.length) sections.push({
          title: heading?.title ?? '', anchor: heading?.slug, text: blocks.join('\n\n'), offset: heading?.offset ?? 0,
        })
        heading = headings.get(node.position?.start.offset ?? -1)
        blocks = []
      } else if (node.type !== 'yaml' && node.type !== 'html') {
        const text = MarkdownDocument.searchText(node).trim()
        if (text) blocks.push(text)
      }
    }
    if (heading || blocks.length) sections.push({
      title: heading?.title ?? '', anchor: heading?.slug, text: blocks.join('\n\n'), offset: heading?.offset ?? 0,
    })
    return sections
  }

  /**
   * Preserves separation between list items, paragraphs, and table cells.
   */
  private static searchText(node: Node): string {
    if ('children' in node && ['blockquote', 'list', 'listItem', 'table', 'tableRow'].includes(node.type)) {
      return node.children.map((child) => MarkdownDocument.searchText(child as Node)).join('\n')
    }
    return toString(node, { includeHtml: false })
  }
}

/**
 * Resolves Markdown destinations without allowing paths to escape their workspace.
 */
export class MarkdownLinks {
  /**
   * Returns a safe heading, external URL, relative document, or attachment target.
   */
  static resolve(current: string, href: string) {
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
}

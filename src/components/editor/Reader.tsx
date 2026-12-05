import Markdown, { type Components } from 'react-markdown'
import rehypeRaw from 'rehype-raw'
import rehypeSanitize from 'rehype-sanitize'
import rehypeHighlight from 'rehype-highlight'
import type { Root } from 'hast'
import type { VFile } from 'vfile'
import { markdownPlugins, MarkdownDocument } from '../../markdown'
import { MarkdownImage } from './MarkdownImage'
import { MarkdownLink } from './MarkdownLink'
import { ReaderContext, type ReaderBindings } from './reader-context'

/**
 * Document contents and navigation bindings for read mode or a visual block preview.
 */
type ReaderProps = ReaderBindings & {
  /**
   * Markdown source for the current document.
   */
  source: string
}

/**
 * Attaches trusted outline slugs to sanitized headings using their source offsets.
 */
function headingAnchors() {
  /**
   * Applies slugs to headings originating in Markdown rather than user-supplied HTML attributes.
   */
  return (tree: Root, file: VFile) => {
    const headings = new Map(
      MarkdownDocument.outline(String(file.value)).map((heading) => [heading.offset, heading]),
    )

    /**
     * Visits output elements, matching each heading back to its Markdown position.
     */
    function visit(node: Root | Root['children'][number]) {
      if (node.type === 'element' && /^h[1-6]$/.test(node.tagName)) {
        const heading = headings.get(node.position?.start.offset ?? -1)
        if (heading) node.properties.dataHeading = heading.slug
      }
      if ('children' in node) node.children.forEach(visit)
    }

    visit(tree)
  }
}

const components: Components = { a: MarkdownLink, img: MarkdownImage }
const previewPlugins = [rehypeRaw, rehypeSanitize, rehypeHighlight]
const readerPlugins = [...previewPlugins, headingAnchors]

/**
 * Renders sanitized Markdown with local image and link handlers.
 */
export function Reader({
  source,
  scope,
  preview = false,
  onLink,
}: ReaderProps) {
  return (
    <ReaderContext.Provider
      value={{ scope, preview, onLink }}
    >
      <Markdown
        remarkPlugins={markdownPlugins}
        rehypePlugins={preview ? previewPlugins : readerPlugins}
        components={components}
      >
        {source.replace(/^\uFEFF/, '')}
      </Markdown>
    </ReaderContext.Provider>
  )
}

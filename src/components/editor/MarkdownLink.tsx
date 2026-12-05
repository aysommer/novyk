import { useContext, type ComponentProps, type MouseEvent } from 'react'
import { MarkdownLinks } from '../../markdown'
import { ReaderContext } from './reader-context'

/**
 * Anchor properties used by the Markdown renderer.
 */
type MarkdownLinkProps = ComponentProps<'a'> & {
  /**
   * Markdown link destination before validation.
   */
  href?: string
  /**
   * Visible link content.
   */
  children?: ComponentProps<'a'>['children']
}

/**
 * Renders a validated document link or an inert label when navigation is unavailable.
 */
export function MarkdownLink({
  href,
  children,
}: MarkdownLinkProps) {
  const { scope, preview, onLink } = useContext(ReaderContext)
  const target = href && scope && MarkdownLinks.resolve(scope.path, href)
  const inert =
    preview || !target || !onLink || (!scope?.project && ['document', 'attachment'].includes(target.kind))

  /**
   * Sends link navigation to the application rather than the renderer window.
   */
  function follow(event: MouseEvent) {
    event.preventDefault()
    if (target) onLink?.(target)
  }

  return (
    inert ? (
      <span
        className="link-label"
      >
        {children}
      </span>
    ) : (
      <a
        href={href}
        onClick={follow}
        onAuxClick={(event) => event.preventDefault()}
      >
        {children}
      </a>
    )
  )
}

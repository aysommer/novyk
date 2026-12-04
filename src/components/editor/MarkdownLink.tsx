import { useContext, type ComponentProps, type MouseEvent } from 'react'
import { MarkdownLinks } from '../../markdown'
import { ReaderContext } from './reader-context'

/** Renders a validated document link or an inert label when navigation is unavailable. */
export function MarkdownLink({ href, children }: ComponentProps<'a'>) {
  const { scope, preview, onLink } = useContext(ReaderContext)
  const target = href && scope && MarkdownLinks.resolve(scope.path, href)
  if (preview || !target || !onLink || (!scope?.project && ['document', 'attachment'].includes(target.kind))) {
    return <span className="link-label">{children}</span>
  }

  /** Sends link navigation to the application rather than the renderer window. */
  function follow(event: MouseEvent) {
    event.preventDefault()
    if (target) onLink?.(target)
  }

  return <a href={href} onClick={follow} onAuxClick={(event) => event.preventDefault()}>{children}</a>
}

import { desktop } from '../../renderer-desktop'
import { useContext, useEffect, useState, type ComponentProps } from 'react'
import { MarkdownLinks } from '../../markdown'
import { ReaderContext } from './reader-context'

/**
 * Image properties used by the Markdown renderer.
 */
type MarkdownImageProps = ComponentProps<'img'> & {
  /**
   * Markdown image destination to resolve in the workspace.
   */
  src?: string
  /**
   * Alternative text shown when the image is unavailable.
   */
  alt?: string
}

/**
 * Resolves a local image only within the active project's allowed scope.
 */
export function MarkdownImage({
  src,
  alt,
}: MarkdownImageProps) {
  const { scope } = useContext(ReaderContext)
  const target = typeof src === 'string' && scope?.project ? MarkdownLinks.resolve(scope.path, src) : null
  const path = target?.kind === 'attachment' ? target.path : null
  const token = scope?.token
  const [image, setImage] = useState<{ path: string; token: string; data: string } | null>(null)
  useEffect(() => {
    if (!token || !path) return
    let cancelled = false
    void desktop
      .call('image', token, path)
      .then((data) => {
        if (!cancelled && data) setImage({ path, token, data })
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [path, token])

  return (
    image && image.path === path && image.token === token ? (
      <img
        loading="lazy"
        src={image.data}
        alt={alt ?? ''}
      />
    ) : (
      <span
        className="image-placeholder"
        role="img"
        aria-label={alt || 'Image unavailable'}
      >
        {alt || 'Image unavailable'}
      </span>
    )
  )
}

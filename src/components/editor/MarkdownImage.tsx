import { useContext, useEffect, useState, type ComponentProps } from 'react'
import { MarkdownLinks } from '../../markdown'
import { ReaderContext } from './reader-context'

/** Resolves a local image only within the active project's allowed scope. */
export function MarkdownImage({ src, alt }: ComponentProps<'img'>) {
  const { scope } = useContext(ReaderContext)
  const target = typeof src === 'string' && scope?.project ? MarkdownLinks.resolve(scope.path, src) : null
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

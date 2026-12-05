import type { ComponentProps } from 'react'

/**
 * An article with a theme surface and an optional selected state.
 */
type CardProps = ComponentProps<'article'> & {
  /**
   * Applies the selected surface treatment when true.
   */
  selected?: boolean
}

/**
 * Groups a self-contained item without making the whole surface a button.
 */
export function Card({
  selected = false,
  className = '',
  ...props
}: CardProps) {
  return (
    <article
      {...props}
      className={('control-card ' + className).trim()}
      data-active={selected}
    />
  )
}

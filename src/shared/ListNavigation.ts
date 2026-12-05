import { defaultRangeExtractor, type Range } from '@tanstack/react-virtual'

/**
 * Supplies row ranges and keyboard movements for virtualized lists.
 */
export class ListNavigation {
  /**
   * Mounts the active row even when pointer scrolling takes it outside the viewport.
   */
  static range(range: Range, active: number): number[] {
    const visible = defaultRangeExtractor(range)
    if (active < 0 || active >= range.count || visible.includes(active)) return visible
    return [...visible, active].sort((a, b) => a - b)
  }

  /**
   * Computes the next row for standard vertical navigation keys.
   */
  static move(key: string, active: number, count: number): number | undefined {
    if (!count) return
    if (key === 'ArrowDown') return Math.min(active + 1, count - 1)
    if (key === 'ArrowUp') return Math.max(active - 1, 0)
    if (key === 'Home') return 0
    if (key === 'End') return count - 1
  }
}

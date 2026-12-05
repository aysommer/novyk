import type { Entry } from '../workspace'

/**
 * One visible row in an expanded file tree, with its zero-based nesting depth.
 */
export type TreeRow = {
  entry: Entry
  depth: number
}

/**
 * Resolves root-relative document paths and prepares workspace trees for navigation.
 */
export class Navigation {
  /**
   * Returns the parent path, with an empty string representing the workspace root.
   */
  static parent(relative: string): string {
    return relative.split('/').slice(0, -1).join('/')
  }

  /**
   * Tests whether a path equals or descends from a workspace entry.
   */
  static contains(relative: string, parent: string): boolean {
    return relative === parent || relative.startsWith(parent + '/')
  }

  /**
   * Visits the entire tree in display order, or only expanded branches when provided.
   */
  static rows(entries: Entry[], expanded?: ReadonlySet<string>): TreeRow[] {
    const rows: TreeRow[] = []

    /**
     * Appends each child after its parent, visiting folders only when expanded.
     */
    function visit(children: Entry[], depth: number) {
      for (const entry of children) {
        rows.push({ entry, depth })
        if (entry.children && (!expanded || expanded.has(entry.path))) visit(entry.children, depth + 1)
      }
    }

    visit(entries, 0)
    return rows
  }
}

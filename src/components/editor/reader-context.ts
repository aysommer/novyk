import { createContext } from 'react'
import type { MarkdownLinks } from '../../markdown'
import type { DocumentScope } from './types'

/** Document link target after validating its protocol and workspace-relative path. */
export type LinkTarget = NonNullable<ReturnType<typeof MarkdownLinks.resolve>>

/** Bindings for link and image renderers used by React Markdown. */
export interface ReaderBindings {
  scope?: DocumentScope
  preview?: boolean
  onLink?: (target: LinkTarget) => void
}

export const ReaderContext = createContext<ReaderBindings>({})

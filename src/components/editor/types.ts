/** Available renderers for an open Markdown document. */
export type Mode = 'read' | 'visual' | 'source'

export const modes: Record<Mode, string> = { read: 'Read', visual: 'Visual', source: 'Source' }

/** Session and path used to resolve links and attachments. */
export interface DocumentScope {
  token: string
  path: string
  project: boolean
}

/** Gives the shell the current visual draft before saving or changing mode. */
export interface VisualDraft {
  /** Serializes the edited document with unchanged Markdown kept intact. */
  value(): string
}

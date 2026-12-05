import { Button } from '../../controls/button'
import { useLayoutEffect, useMemo, useRef } from 'react'
import { ListTree } from 'lucide-react'
import { appStore, useApp } from '../../state/app-store'
import { workspaceController } from '../../state/workspace-controller'
import { MarkdownDocument } from '../../markdown'
import { Reader } from './Reader'
import { SourceEditor } from './SourceEditor'
import { VisualEditor } from './VisualEditor'
import type { LinkTarget } from './reader-context'

/**
 * Selects the editor color scheme based on the resolved application theme.
 */
type DocumentPaneProps = {
  /**
   * Uses the dark editor theme when true.
   */
  dark: boolean
}

/**
 * Displays the active document, restores its scroll position, and handles document navigation.
 */
export function DocumentPane({
  dark,
}: DocumentPaneProps) {
  const pane = useRef<HTMLElement>(null)
  const document = useApp((state) => state.document)
  const active = useApp((state) => state.workspace?.active)
  const source = useApp((state) => state.source)
  const mode = useApp((state) => state.mode)
  const busy = useApp((state) => state.busy)
  const manager = useApp((state) => state.manager)
  const showOutline = useApp((state) => state.settings.outline)
  const scrollRequest = useApp((state) => state.documentScrollRequest)
  const targetHeading = useApp((state) => state.targetHeading)
  const headings = useMemo(() => (mode === 'read' ? MarkdownDocument.outline(source) : []), [source, mode])
  const scope = useMemo(
    () =>
      active && document
        ? { token: active.token, path: document.path, project: Boolean(active.projectId) }
        : undefined,
    [active, document?.path],
  )

  useLayoutEffect(() => {
    if (pane.current && !manager) pane.current.scrollTop = appStore.getState().documentScroll
  }, [scrollRequest, manager])

  useLayoutEffect(() => {
    if (targetHeading === null || mode !== 'read' || manager || busy) return
    const heading = Array.from(pane.current?.querySelectorAll<HTMLElement>('[data-heading]') ?? []).find(
      (element) => element.dataset.heading === targetHeading,
    )
    if (heading) {
      heading.tabIndex = -1
      heading.scrollIntoView({ block: 'start' })
      heading.focus({ preventScroll: true })
      appStore.setState({ targetHeading: null })
    } else {
      appStore.setState({ targetHeading: null, note: targetHeading ? 'This heading was not found.' : '' })
    }
  }, [targetHeading, mode, manager, busy, document?.path])

  /**
   * Routes allowed document, external, and attachment links to the correct handler.
   */
  function followLink(target: LinkTarget) {
    if (target.kind === 'heading') appStore.setState({ targetHeading: target.anchor })
    else if (target.kind === 'document')
      void workspaceController.open(
        {
          kind: 'file',
          name: target.path.split('/').at(-1) ?? target.path,
          path: target.path,
        },
        target.anchor,
      )
    else void workspaceController.openLink(target)
  }

  return (
    document ? (
      <div
        className="document-shell"
        hidden={manager}
      >
        <section
          ref={pane}
          className="document"
          aria-label="Document"
          inert={busy || manager}
          onScroll={(event) => {
            if (!manager) appStore.setState({ documentScroll: event.currentTarget.scrollTop })
          }}
        >
          <div
            key={mode}
            className="document-inner"
          >
            {mode === 'read' ? (
              <Reader
                source={source}
                scope={scope}
                onLink={followLink}
              />
            ) : mode === 'source' ? (
              <SourceEditor
                key={document.path}
                source={source}
                dark={dark}
                onChange={(value) => workspaceController.updateSource(value)}
              />
            ) : mode === 'visual' ? (
              <VisualEditor
                key={document.path + ':' + document.revision}
                source={source}
                scope={scope}
                draftRef={workspaceController.visual}
                onPending={(dirty) => workspaceController.setVisualPending(dirty)}
                onError={(error) => workspaceController.error(error)}
              />
            ) : null}
          </div>
        </section>
        {showOutline && headings.length > 0 ? (
          <aside
            className="outline"
            aria-label="Document outline"
          >
            <h2>
              <ListTree />
              On this page
            </h2>
            {headings.map((heading) => (
              <Button
                key={heading.offset}
                data-depth={heading.depth}
                onClick={() => appStore.setState({ targetHeading: heading.slug })}
              >
                {heading.title || 'Untitled heading'}
              </Button>
            ))}
          </aside>
        ) : null}
      </div>
    ) : null
  )
}

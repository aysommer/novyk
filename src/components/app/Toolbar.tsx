import { Button } from '../../controls/button'
import {
  BookOpen,
  Check,
  ChevronRight,
  Code2,
  ListTree,
  PanelLeft,
  PencilLine,
  Save,
  Search,
  Settings2,
} from 'lucide-react'
import { useMemo } from 'react'
import { MarkdownDocument } from '../../markdown'
import { appStore, hasUnsavedChanges, useApp } from '../../state/app-store'
import { workspaceController } from '../../state/workspace-controller'
import { modes, type Mode } from '../editor/types'
import { ChoiceGroup } from '../../controls/choice-group'

const modeIcons = { read: BookOpen, visual: PencilLine, source: Code2 }
const modeChoices = (Object.keys(modes) as Mode[]).map((value) => {
  const Icon = modeIcons[value]
  return {
    value,
    content: (
      <>
        <Icon
          aria-hidden="true"
        />
        {modes[value]}
      </>
    ),
  }
})

/**
 * Opens settings from the toolbar when the sidebar is collapsed.
 */
type ToolbarProps = {
  /**
   * Opens application settings.
   */
  onAppearance: () => void
  /**
   * Opens the shared project search from any workspace view.
   */
  onSearch: () => void
}

/**
 * Contains the document path, editor mode, and save controls.
 */
export function Toolbar({
  onAppearance,
  onSearch,
}: ToolbarProps) {
  const active = useApp((state) => state.workspace?.active)
  const path = useApp((state) => state.document?.path)
  const mode = useApp((state) => state.mode)
  const manager = useApp((state) => state.manager)
  const busy = useApp((state) => state.busy)
  const dirty = useApp(hasUnsavedChanges)
  const settings = useApp((state) => state.settings)
  const readerSource = useApp((state) => (state.mode === 'read' ? state.source : ''))
  const haveOutline = useMemo(() => MarkdownDocument.outline(readerSource).length > 0, [readerSource])
  const projectScreen = !active || manager
  return (
    !projectScreen || !settings.sidebar || active?.projectId ? (
      <header
        className={projectScreen ? 'toolbar toolbar-compact' : 'toolbar'}
      >
        {!settings.sidebar ? (
          <Button
            variant="icon"
            aria-label="Expand sidebar"
            title="Expand sidebar"
            onClick={() => appStore.setState({ settings: { ...settings, sidebar: true } })}
          >
            <PanelLeft />
          </Button>
        ) : null}
        {!projectScreen ? (
          <div
            className="breadcrumb"
            aria-label="Document path"
          >
            {active ? (
              <Button
                className="breadcrumb-project"
                disabled={busy}
                onClick={() => appStore.setState({ manager: !manager })}
              >
                {active.title}
              </Button>
            ) : null}
            {path ? path.split('/').map((part, index, parts) => (
              <span
                key={index}
                className={index === parts.length - 1 ? 'current' : ''}
              >
                <ChevronRight
                  aria-hidden="true"
                />
                {part}
              </span>
            )) : null}
          </div>
        ) : null}
        {path && !manager ? (
          <>
            <ChoiceGroup
              label="Document mode"
              className="mode-tabs"
              value={mode}
              items={modeChoices}
              disabled={busy}
              onChange={(value) => workspaceController.selectMode(value)}
            />
            <span
              className="save-status"
              role="status"
            >
              {dirty ? (
                <span
                  className="unsaved-dot"
                />
              ) : (
                <Check
                  aria-hidden="true"
                />
              )}
              <span>{dirty ? 'Unsaved changes' : 'Saved'}</span>
            </span>
            <Button
              variant="primary"
              className="save-button"
              disabled={!dirty || busy}
              onClick={() => {
                void workspaceController.save()
              }}
            >
              <Save
                aria-hidden="true"
              />
              Save
            </Button>
            {mode === 'read' && haveOutline ? (
              <Button
                variant="icon"
                aria-label="Toggle outline"
                aria-pressed={settings.outline}
                title="Toggle outline"
                onClick={() => appStore.setState({ settings: { ...settings, outline: !settings.outline } })}
              >
                <ListTree />
              </Button>
            ) : null}
          </>
        ) : null}
        {active?.projectId ? (
          <Button
            variant="icon"
            className="global-search"
            aria-label="Search project"
            aria-keyshortcuts="Control+K Meta+K"
            title="Search project"
            disabled={busy}
            onClick={onSearch}
          >
            <Search />
          </Button>
        ) : null}
        {!settings.sidebar ? (
          <Button
            variant="icon"
            aria-label="Settings"
            title="Settings"
            onClick={onAppearance}
          >
            <Settings2 />
          </Button>
        ) : null}
      </header>
    ) : null
  )
}

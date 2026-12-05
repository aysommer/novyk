import { Button } from '../../controls/button'
import {
  ChevronDown,
  FilePlus2,
  FileText,
  FolderOpen,
  FolderPlus,
  BookOpen,
  Folders,
  PanelLeft,
  RefreshCw,
  Search,
  Settings2,
  X,
} from 'lucide-react'
import { useMemo } from 'react'
import { appStore, useApp, type PanelForm } from '../../state/app-store'
import { workspaceController } from '../../state/workspace-controller'
import { Navigation } from '../../shared/Navigation'
import { FileTree } from './FileTree'
import { FileActionsMenu } from './FileActionsMenu'

/**
 * Dialog actions that belong to the shell rather than the sidebar.
 */
type SidebarProps = {
  /**
   * Opens application settings.
   */
  onAppearance: () => void
  /**
   * Opens the file finder.
   */
  onQuickOpen: () => void
  /**
   * Opens the editor dialog for the requested operation.
   */
  onForm: (form: PanelForm) => void
}

/**
 * Provides scoped project navigation, file actions, and a collapsible tree.
 */
export function Sidebar({
  onAppearance,
  onQuickOpen,
  onForm,
}: SidebarProps) {
  const workspace = useApp((state) => state.workspace)
  const manager = useApp((state) => state.manager)
  const busy = useApp((state) => state.busy)
  const expanded = useApp((state) => state.expanded)
  const selected = useApp((state) => state.selected)
  const activeDocument = useApp((state) => state.document?.path ?? null)
  const active = workspace?.active
  const entries = workspace?.entries
  const allEntries = useMemo(() => Navigation.rows(entries ?? []), [entries])
  const selectedEntry = allEntries.find(({ entry }) => entry.path === selected)?.entry
  const parent =
    selectedEntry?.kind === 'folder' ? selectedEntry.path : Navigation.parent(selectedEntry?.path ?? '')

  return (
    <>
      <nav
        className="workspace-rail"
        aria-label="Workspace views"
      >
        <Button
          variant="icon"
          aria-label="Workspace"
          title="Workspace"
          disabled={!active || busy}
          aria-pressed={Boolean(active) && !manager}
          onClick={() => appStore.setState({ manager: false })}
        >
          <BookOpen />
        </Button>
        <Button
          variant="icon"
          aria-label="Projects"
          title="Projects"
          disabled={!active || busy}
          aria-pressed={!active || manager}
          onClick={() => appStore.setState({ manager: true })}
        >
          <Folders />
        </Button>
        <Button
          variant="icon"
          className="rail-collapse"
          title="Collapse sidebar"
          aria-label="Collapse sidebar"
          onClick={() => appStore.setState((state) => ({ settings: { ...state.settings, sidebar: false } }))}
        >
          <PanelLeft />
        </Button>
        <Button
          variant="icon"
          aria-label="Settings"
          title="Settings"
          onClick={onAppearance}
        >
          <Settings2 />
        </Button>
      </nav>
      <aside
        className="sidebar"
      >
        {active ? (
          <Button
            className="project-switch"
            title={active.title}
            aria-pressed={manager}
            onClick={() => appStore.setState({ manager: !manager })}
          >
            <span
              className="project-mark"
            >
              <FolderOpen />
            </span>
            <span
              className="project-name"
            >
              {active.title}
            </span>
            <ChevronDown
              className="project-chevron"
            />
          </Button>
        ) : null}
        <div
          className="side-actions"
        >
          <Button
            disabled={busy}
            onClick={() => {
              void workspaceController.workspaceAction('openFolder')
            }}
          >
            <FolderOpen />
            Open folder
          </Button>
          <Button
            disabled={busy}
            onClick={() => onForm({ kind: 'new-project' })}
          >
            <FolderPlus />
            Create project
          </Button>
          <Button
            disabled={busy}
            onClick={() => {
              void workspaceController.workspaceAction('openFile')
            }}
          >
            <FileText />
            Open Markdown file
          </Button>
          {active ? (
            <Button
              disabled={busy}
              onClick={() => {
                void workspaceController.workspaceAction('closeProject')
              }}
            >
              <X />
              {active.projectId ? 'Close project' : 'Close file'}
            </Button>
          ) : null}
        </div>
        {active?.projectId ? (
          <div
            className="sidebar-tree"
          >
            <Button
              className="quick-link"
              onClick={onQuickOpen}
            >
              <Search />
              Find a file<kbd>Ctrl K</kbd>
            </Button>
            <div
              className="tree-toolbar"
            >
              <span>Files</span>
              <Button
                variant="icon"
                title="Refresh files"
                aria-label="Refresh files"
                disabled={busy}
                onClick={() => {
                  void workspaceController.refresh(active.token)
                }}
              >
                <RefreshCw />
              </Button>
              <Button
                variant="icon"
                title="New file"
                aria-label="New file"
                disabled={busy}
                onClick={() => onForm({ kind: 'new-entry', entryKind: 'file', parent })}
              >
                <FilePlus2 />
              </Button>
              <Button
                variant="icon"
                title="New folder"
                aria-label="New folder"
                disabled={busy}
                onClick={() => onForm({ kind: 'new-entry', entryKind: 'folder', parent })}
              >
                <FolderPlus />
              </Button>
            </div>
            {entries?.length ? (
              <div
                aria-busy={busy}
              >
                <FileTree
                  key={active.token}
                  token={active.token}
                  entries={entries}
                  expanded={expanded}
                  selected={selected}
                  activeDocument={activeDocument}
                  onSelect={(entry) => {
                    void workspaceController.open(entry)
                  }}
                />
              </div>
            ) : (
              <p
                className="hint"
              >
                No Markdown files found.
              </p>
            )}
            {selectedEntry ? (
              <FileActionsMenu
                disabled={busy}
                onMove={() => onForm({ kind: 'move-entry', entry: selectedEntry })}
                onDelete={() => {
                  void workspaceController.removeEntry(selectedEntry)
                }}
              />
            ) : null}
          </div>
        ) : null}
      </aside>
    </>
  )
}

import { ChevronDown, FilePlus2, FileText, FolderOpen, FolderPlus, BookOpen, Folders, PanelLeft, RefreshCw, Search, Settings2, X } from 'lucide-react'
import { useMemo } from 'react'
import { appStore, useApp, type PanelForm } from '../../state/app-store'
import { workspaceController } from '../../state/workspace-controller'
import { Navigation } from '../../shared/Navigation'
import { FileTree } from './FileTree'
import { FileActionsMenu } from '../ui/FileActionsMenu'

/** Dialog actions that belong to the shell rather than the sidebar. */
interface SidebarProps {
  onAppearance: () => void
  onQuickOpen: () => void
  onForm: (form: PanelForm) => void
}

/** Provides scoped project navigation, file actions, and a collapsible tree. */
export function Sidebar({ onAppearance, onQuickOpen, onForm }: SidebarProps) {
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
  const parent = selectedEntry?.kind === 'folder' ? selectedEntry.path : Navigation.parent(selectedEntry?.path ?? '')

  return <>
    <nav className="workspace-rail" aria-label="Workspace views">
      <button className="icon-button" aria-label="Workspace" title="Workspace" disabled={!active || busy}
        aria-pressed={Boolean(active) && !manager} onClick={() => appStore.setState({ manager: false })}><BookOpen /></button>
      <button className="icon-button" aria-label="Projects" title="Projects" disabled={!active || busy}
        aria-pressed={!active || manager} onClick={() => appStore.setState({ manager: true })}><Folders /></button>
      <button className="icon-button rail-collapse" title="Collapse sidebar" aria-label="Collapse sidebar"
        onClick={() => appStore.setState((state) => ({ settings: { ...state.settings, sidebar: false } }))}><PanelLeft /></button>
      <button className="icon-button" aria-label="Settings" title="Settings" onClick={onAppearance}><Settings2 /></button>
    </nav>
    <aside className="sidebar">
      {active ? <button className="project-switch" title={active.title} aria-pressed={manager}
        onClick={() => appStore.setState({ manager: !manager })}>
        <span className="project-mark"><FolderOpen /></span><span className="project-name">{active.title}</span><ChevronDown className="project-chevron" />
      </button> : null}
      <div className="side-actions">
        <button disabled={busy} onClick={() => { void workspaceController.workspaceAction('openFolder') }}><FolderOpen />Open folder</button>
        <button disabled={busy} onClick={() => onForm({ kind: 'new-project' })}><FolderPlus />Create project</button>
        <button disabled={busy} onClick={() => { void workspaceController.workspaceAction('openFile') }}><FileText />Open Markdown file</button>
        {active && <button disabled={busy} onClick={() => { void workspaceController.workspaceAction('closeProject') }}>
          <X />{active.projectId ? 'Close project' : 'Close file'}
        </button>}
      </div>
      {active?.projectId && <div className="sidebar-tree">
        <button className="quick-link" onClick={onQuickOpen}><Search />Find a file<kbd>Ctrl K</kbd></button>
        <div className="tree-toolbar">
          <span>Files</span>
          <button className="icon-button" title="Refresh files" aria-label="Refresh files" disabled={busy}
            onClick={() => { void workspaceController.refresh(active.token) }}><RefreshCw /></button>
          <button className="icon-button" title="New file" aria-label="New file" disabled={busy}
            onClick={() => onForm({ kind: 'new-entry', entryKind: 'file', parent })}><FilePlus2 /></button>
          <button className="icon-button" title="New folder" aria-label="New folder" disabled={busy}
            onClick={() => onForm({ kind: 'new-entry', entryKind: 'folder', parent })}><FolderPlus /></button>
        </div>
        {entries?.length ? <div aria-busy={busy}><FileTree key={active.token} token={active.token} entries={entries} expanded={expanded}
          selected={selected} activeDocument={activeDocument} onSelect={(entry) => { void workspaceController.open(entry) }} /></div>
          : <p className="hint">No Markdown files found.</p>}
        {selectedEntry && <FileActionsMenu disabled={busy}
          onMove={() => onForm({ kind: 'move-entry', entry: selectedEntry })}
          onDelete={() => { void workspaceController.removeEntry(selectedEntry) }} />}
      </div>}
    </aside>
  </>
}

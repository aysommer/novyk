import { Button } from '../../controls/button'
import { BookOpen, FilePlus2, Search } from 'lucide-react'
import { useApp, type PanelForm } from '../../state/app-store'
import { workspaceController } from '../../state/workspace-controller'
import { ProjectList } from './ProjectList'
import { Navigation } from '../../shared/Navigation'

/** Opens the finder or an editor dialog from the start screens. */
interface WelcomePanelProps {
  onForm: (form: PanelForm) => void
  onQuickOpen: () => void
}

/** Shows Projects or the empty document view. */
export function WelcomePanel({ onForm, onQuickOpen }: WelcomePanelProps) {
  const active = useApp((state) => state.workspace?.active)
  const document = useApp((state) => state.document)
  const manager = useApp((state) => state.manager)
  const busy = useApp((state) => state.busy)
  const entries = useApp((state) => state.workspace?.entries)
  const selected = useApp((state) => state.selected)
  if (!active || manager) return <div className="welcome projects-page">
    <div className="projects-header">
      <h1>Projects</h1>
      <div className="welcome-actions">
        <Button disabled={busy} onClick={() => onForm({ kind: 'new-project' })}>Create project</Button>
        <Button variant="primary" disabled={busy}
          onClick={() => { void workspaceController.workspaceAction('openFolder') }}>Open folder</Button>
      </div>
    </div>
    <p className="welcome-copy">Your local folders and recently opened workspaces.</p>
    <h2>Recent projects</h2>
    <ProjectList onForm={onForm} />
  </div>

  if (document) return null
  const selectedEntry = Navigation.rows(entries ?? []).find(({ entry }) => entry.path === selected)?.entry
  const parent = selectedEntry?.kind === 'folder' ? selectedEntry.path : Navigation.parent(selectedEntry?.path ?? '')
  return <div className="welcome">
    <div className="welcome-mark"><BookOpen aria-hidden="true" /></div>
    <h1>{active.title}</h1>
    <p className="welcome-copy">Open a Markdown file from the sidebar or create a new one.</p>
    {active.projectId && <div className="welcome-actions">
      <Button variant="primary" onClick={onQuickOpen}><Search />Find a file</Button>
      <Button onClick={() => onForm({ kind: 'new-entry', entryKind: 'file', parent })}><FilePlus2 />New file</Button>
    </div>}
  </div>
}

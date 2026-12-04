import { Checkbox } from '@base-ui/react/checkbox'
import { Check } from 'lucide-react'
import { useApp, type PanelForm } from '../../state/app-store'
import { workspaceController } from '../../state/workspace-controller'

/** Opens project editing dialogs from the recent-project list. */
interface ProjectListProps { onForm: (form: PanelForm) => void }

/** Lists project availability and offers management actions without touching project files. */
export function ProjectList({ onForm }: ProjectListProps) {
  const workspace = useApp((state) => state.workspace)
  const busy = useApp((state) => state.busy)
  return <div className="projects">
    {workspace?.projects.length === 0 && <p className="hint">No recent projects.</p>}
    {workspace?.projects.map((project) => <article key={project.id} className="project-card">
      <div>
        <strong>{project.name}</strong>
        <div className="path">{project.root}</div>
        {!project.available && <span className="hint">Folder unavailable</span>}
      </div>
      <div className="tools">
        <button disabled={busy || !project.available || workspace.active?.projectId === project.id}
          onClick={() => { void workspaceController.activate(project.id) }}>Open</button>
        <button disabled={busy} onClick={() => onForm({ kind: 'rename-project', project })}>Rename label</button>
        <button disabled={busy || !project.available}
          onClick={() => { void workspaceController.projectAction('revealProject', project) }}>Show folder</button>
        {!project.available && <button disabled={busy || workspace.active?.projectId === project.id}
          onClick={() => { void workspaceController.projectAction('locateProject', project) }}>Locate</button>}
        <button disabled={busy} onClick={() => { void workspaceController.projectAction('removeProject', project) }}>Remove</button>
      </div>
    </article>)}
    <label className="setting">
      <Checkbox.Root className="restore-checkbox" aria-label="Restore the last project at startup" checked={workspace?.restore ?? false}
        disabled={busy || !workspace} onCheckedChange={(value) => { void workspaceController.setRestore(value) }}>
        <Checkbox.Indicator><Check size={12} /></Checkbox.Indicator>
      </Checkbox.Root> Restore the last project at startup
    </label>
  </div>
}

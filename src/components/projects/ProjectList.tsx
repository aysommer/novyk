import { Checkbox } from '@base-ui/react/checkbox'
import { Check, ChevronRight, Folder } from 'lucide-react'
import { appStore, useApp, type PanelForm } from '../../state/app-store'
import { workspaceController } from '../../state/workspace-controller'
import { ProjectActions } from './ProjectActions'

const openedDate = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' })

/** Opens project editing dialogs from the recent-project list. */
interface ProjectListProps { onForm: (form: PanelForm) => void }

/** Lists project availability and offers management actions without touching project files. */
export function ProjectList({ onForm }: ProjectListProps) {
  const workspace = useApp((state) => state.workspace)
  const busy = useApp((state) => state.busy)
  return <div className="projects">
    {workspace?.projects.length === 0 && <p className="hint">No recent projects.</p>}
    {Boolean(workspace?.projects.length) && <div className="project-registry">
      <div className="project-list-header" aria-hidden="true"><span>Project</span><span>Folder</span><span>Last opened</span></div>
      {workspace?.projects.map((project) => {
        const active = workspace.active?.projectId === project.id
        return <article key={project.id} className="project-card" data-active={active}>
          <div className="project-identity"><span className="project-mark"><Folder /></span><strong>{project.name}</strong></div>
          <div className="path" title={project.root}>{project.root}</div>
          <span className="project-date">{project.available ? openedDate.format(project.openedAt) : 'Unavailable'}</span>
          <div className="project-controls">
            <button className="icon-button" aria-label={'Open ' + project.name} title="Open project" disabled={busy || !project.available}
              onClick={() => {
                if (active) appStore.setState({ manager: false })
                else void workspaceController.activate(project.id)
              }}><ChevronRight /></button>
            <ProjectActions project={project} active={active} busy={busy} onForm={onForm} />
          </div>
        </article>
      })}
    </div>}
    <label className="setting">
      <Checkbox.Root className="restore-checkbox" aria-label="Restore the last project at startup" checked={workspace?.restore ?? false}
        disabled={busy || !workspace} onCheckedChange={(value) => { void workspaceController.setRestore(value) }}>
        <Checkbox.Indicator><Check size={12} /></Checkbox.Indicator>
      </Checkbox.Root> Restore the last project at startup
    </label>
  </div>
}

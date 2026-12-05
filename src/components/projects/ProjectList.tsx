import { Button } from '../../controls/button'
import { Checkbox } from '../../controls/checkbox'
import { Card } from '../../controls/card'
import { ChevronRight, Folder } from 'lucide-react'
import { appStore, useApp, type PanelForm } from '../../state/app-store'
import { workspaceController } from '../../state/workspace-controller'
import { ProjectActions } from './ProjectActions'

const openedDate = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' })

/**
 * Opens project editing dialogs from the recent-project list.
 */
type ProjectListProps = {
  /**
   * Opens the editor dialog for the requested operation.
   */
  onForm: (form: PanelForm) => void
}

/**
 * Lists project availability and offers management actions without touching project files.
 */
export function ProjectList({
  onForm,
}: ProjectListProps) {
  const workspace = useApp((state) => state.workspace)
  const busy = useApp((state) => state.busy)
  return (
    <div
      className="projects"
    >
      {workspace?.projects.length === 0 ? (
        <p
          className="hint"
        >
          No recent projects.
        </p>
      ) : null}
      {workspace && workspace.projects.length > 0 ? (
        <div
          className="project-registry"
        >
          <div
            className="project-list-header"
            aria-hidden="true"
          >
            <span>Project</span>
            <span>Folder</span>
            <span>Last opened</span>
          </div>
          {workspace.projects.map((project) => {
            const active = workspace.active?.projectId === project.id
            return (
              <Card
                key={project.id}
                className="project-card"
                selected={active}
              >
                <div
                  className="project-identity"
                >
                  <span
                    className="project-mark"
                  >
                    <Folder />
                  </span>
                  <strong>{project.name}</strong>
                </div>
                <div
                  className="path"
                  title={project.root}
                >
                  {project.root}
                </div>
                <span
                  className="project-date"
                >
                  {project.available ? openedDate.format(project.openedAt) : 'Unavailable'}
                </span>
                <div
                  className="project-controls"
                >
                  <Button
                    variant="icon"
                    aria-label={'Open ' + project.name}
                    title="Open project"
                    disabled={busy || !project.available}
                    onClick={() => {
                      if (active) appStore.setState({ manager: false })
                      else void workspaceController.activate(project.id)
                    }}
                  >
                    <ChevronRight />
                  </Button>
                  <ProjectActions
                    project={project}
                    active={active}
                    busy={busy}
                    onForm={onForm}
                  />
                </div>
              </Card>
            )
          })}
        </div>
      ) : null}
      <label
        className="setting"
      >
        <Checkbox
          aria-label="Restore the last project at startup"
          checked={workspace?.restore ?? false}
          disabled={busy || !workspace}
          onCheckedChange={(value) => {
            void workspaceController.setRestore(value)
          }}
        />{' '}
        Restore the last project at startup
      </label>
    </div>
  )
}

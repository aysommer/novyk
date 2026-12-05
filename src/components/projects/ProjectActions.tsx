import { Menu } from '@base-ui/react/menu'
import { Ellipsis } from 'lucide-react'
import type { PanelForm, Project } from '../../state/app-store'
import { workspaceController } from '../../state/workspace-controller'

/** Workspace maintenance commands available independently of opening the project. */
interface ProjectActionsProps {
  project: Project
  active: boolean
  busy: boolean
  onForm: (form: PanelForm) => void
}

/** Shows project maintenance choices in a Base UI menu. */
export function ProjectActions({ project, active, busy, onForm }: ProjectActionsProps) {
  return <Menu.Root>
    <Menu.Trigger className="icon-button" aria-label={'Actions for ' + project.name} disabled={busy}><Ellipsis /></Menu.Trigger>
    <Menu.Portal>
      <Menu.Positioner className="select-positioner" sideOffset={4} align="end">
        <Menu.Popup className="select-popup">
          <Menu.Item className="select-option" onClick={() => onForm({ kind: 'rename-project', project })}>Rename label</Menu.Item>
          <Menu.Item className="select-option" disabled={!project.available}
            onClick={() => { void workspaceController.projectAction('revealProject', project) }}>Show folder</Menu.Item>
          {!project.available && <Menu.Item className="select-option" disabled={active}
            onClick={() => { void workspaceController.projectAction('locateProject', project) }}>Locate</Menu.Item>}
          <Menu.Item className="select-option"
            onClick={() => { void workspaceController.projectAction('removeProject', project) }}>Remove</Menu.Item>
        </Menu.Popup>
      </Menu.Positioner>
    </Menu.Portal>
  </Menu.Root>
}

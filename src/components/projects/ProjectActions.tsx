import { Menu, type MenuItem } from '../../controls/menu'
import { Ellipsis } from 'lucide-react'
import type { PanelForm, Project } from '../../state/app-store'
import { workspaceController } from '../../state/workspace-controller'

/**
 * Workspace maintenance commands available independently of opening the project.
 */
type ProjectActionsProps = {
  /**
   * Project managed by the command menu.
   */
  project: Project
  /**
   * Whether the project is currently open.
   */
  active: boolean
  /**
   * Prevents opening the menu while a workspace operation is pending.
   */
  busy: boolean
  /**
   * Opens the editor dialog for the requested operation.
   */
  onForm: (form: PanelForm) => void
}

/**
 * Opens the menu for managing one project.
 */
export function ProjectActions({
  project,
  active,
  busy,
  onForm,
}: ProjectActionsProps) {
  const items: MenuItem[] = [
    { label: 'Rename label', onSelect: () => onForm({ kind: 'rename-project', project }) },
    {
      label: 'Show folder',
      disabled: !project.available,
      onSelect: () => {
        void workspaceController.projectAction('revealProject', project)
      },
    },
  ]
  if (!project.available) {
    items.push({
      label: 'Locate',
      disabled: active,
      onSelect: () => {
        void workspaceController.projectAction('locateProject', project)
      },
    })
  }
  items.push({
    label: 'Remove',
    onSelect: () => {
      void workspaceController.projectAction('removeProject', project)
    },
  })
  return (
    <Menu
      icon
      align="end"
      label={'Actions for ' + project.name}
      disabled={busy}
      items={items}
    >
      <Ellipsis />
    </Menu>
  )
}

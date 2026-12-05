import { ChevronDown } from 'lucide-react'
import { Menu } from '../../controls/menu'

/** File operations available for the currently selected tree entry. */
interface FileActionsMenuProps {
  disabled: boolean
  onMove: () => void
  onDelete: () => void
}

/** Opens the move, rename, and delete menu for the selected entry. */
export function FileActionsMenu({ disabled, onMove, onDelete }: FileActionsMenuProps) {
  return <div className="tools file-actions">
    <Menu disabled={disabled} items={[
      { label: 'Move / rename', onSelect: onMove },
      { label: 'Delete', onSelect: onDelete },
    ]}>File actions <ChevronDown /></Menu>
  </div>
}

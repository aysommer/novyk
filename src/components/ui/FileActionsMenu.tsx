import { Menu } from '@base-ui/react/menu'
import { ChevronDown } from 'lucide-react'

/** File operations available for the currently selected tree entry. */
interface FileActionsMenuProps {
  disabled: boolean
  onMove: () => void
  onDelete: () => void
}

/** Provides keyboard-accessible file operations while keeping the main sidebar compact. */
export function FileActionsMenu({ disabled, onMove, onDelete }: FileActionsMenuProps) {
  return <div className="tools file-actions"><Menu.Root>
    <Menu.Trigger disabled={disabled}>File actions <ChevronDown /></Menu.Trigger>
    <Menu.Portal>
      <Menu.Positioner className="select-positioner" sideOffset={4} align="start">
        <Menu.Popup className="select-popup">
          <Menu.Item className="select-option" onClick={onMove}>Move / rename</Menu.Item>
          <Menu.Item className="select-option" onClick={onDelete}>Delete</Menu.Item>
        </Menu.Popup>
      </Menu.Positioner>
    </Menu.Portal>
  </Menu.Root></div>
}

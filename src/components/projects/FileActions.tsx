import { PencilLine, Trash2 } from 'lucide-react'
import { Button } from '../../controls/button'

/**
 * Direct row actions for one file or folder.
 */
type FileActionsProps = {
  /**
   * Visible name used in the controls' accessible labels.
   */
  name: string
  /**
   * Keeps the actions unavailable during a workspace operation.
   */
  disabled: boolean
  /**
   * Includes the focused row's actions in the tab order.
   */
  focused: boolean
  /**
   * Opens the move and rename dialog for this row.
   */
  onMove: () => void
  /**
   * Opens the trash confirmation for this row.
   */
  onDelete: () => void
}

/**
 * Shows icon-only actions beside the specific entry they affect.
 */
export function FileActions({
  name,
  focused,
  disabled,
  onMove,
  onDelete,
}: FileActionsProps) {
  return (
    <div
      className="file-actions"
    >
      <Button
        variant="icon"
        tabIndex={focused ? 0 : -1}
        disabled={disabled}
        aria-label={'Move or rename ' + name}
        title="Move or rename"
        onClick={onMove}
      >
        <PencilLine />
      </Button>
      <Button
        variant="icon"
        tabIndex={focused ? 0 : -1}
        disabled={disabled}
        aria-label={'Move ' + name + ' to Trash'}
        title="Move to Trash"
        onClick={onDelete}
      >
        <Trash2 />
      </Button>
    </div>
  )
}

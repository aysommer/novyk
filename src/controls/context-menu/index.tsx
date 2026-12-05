import { ContextMenu as BaseContextMenu } from '@base-ui/react/context-menu'
import type { ReactElement } from 'react'
import type { MenuItem } from '../menu'

/**
 * A surface and the commands shown when it receives a context action.
 */
type ContextMenuProps = {
  /**
   * Element that opens the menu on right-click or long press.
   */
  trigger: ReactElement
  /**
   * Accessible name identifying the target of the menu.
   */
  label: string
  /**
   * Commands in keyboard navigation order.
   */
  items: readonly MenuItem[]
  /**
   * Notifies the caller when the menu opens.
   */
  onOpen?: () => void
}

/**
 * Positions a Base UI menu at the context trigger's pointer location.
 */
export function ContextMenu({
  trigger,
  label,
  items,
  onOpen,
}: ContextMenuProps) {
  return (
    <BaseContextMenu.Root
      onOpenChange={(open) => {
        if (open) onOpen?.()
      }}
    >
      <BaseContextMenu.Trigger
        render={trigger}
      />
      <BaseContextMenu.Portal>
        <BaseContextMenu.Positioner
          className="select-positioner"
          sideOffset={4}
        >
          <BaseContextMenu.Popup
            className="select-popup file-context-menu"
            aria-label={label}
          >
            {items.map((item) => (
              <BaseContextMenu.Item
                key={item.label}
                className="select-option"
                disabled={item.disabled}
                onClick={item.onSelect}
              >
                {item.icon}
                {item.label}
              </BaseContextMenu.Item>
            ))}
          </BaseContextMenu.Popup>
        </BaseContextMenu.Positioner>
      </BaseContextMenu.Portal>
    </BaseContextMenu.Root>
  )
}

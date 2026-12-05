import { Menu as BaseMenu } from '@base-ui/react/menu'
import type { ReactNode } from 'react'

/**
 * One command in a menu, with an optional disabled state.
 */
export type MenuItem = {
  /**
   * Visible command name.
   */
  label: string
  /**
   * Optional icon displayed next to the command label.
   */
  icon?: ReactNode
  /**
   * Prevents this command from being selected.
   */
  disabled?: boolean
  /**
   * Runs when the user selects the command.
   */
  onSelect: () => void
}

/**
 * Trigger content and commands for a floating menu.
 */
type MenuProps = {
  /**
   * Content of the menu trigger.
   */
  children: ReactNode
  /**
   * Accessible name for the control.
   */
  label?: string
  /**
   * Prevents user interaction when true.
   */
  disabled?: boolean
  /**
   * Styles the trigger as an icon-only button.
   */
  icon?: boolean
  /**
   * Edge of the trigger to align the popup with.
   */
  align?: 'start' | 'end'
  /**
   * Commands in display order.
   */
  items: readonly MenuItem[]
}

/**
 * Opens a keyboard-managed menu using the shared popup styles.
 */
export function Menu({
  children,
  label,
  disabled,
  icon,
  align = 'start',
  items,
}: MenuProps) {
  return (
    <BaseMenu.Root>
      <BaseMenu.Trigger
        className={icon ? 'control-button icon-button' : 'control-button'}
        aria-label={label}
        disabled={disabled}
      >
        {children}
      </BaseMenu.Trigger>
      <BaseMenu.Portal>
        <BaseMenu.Positioner
          className="select-positioner"
          sideOffset={4}
          align={align}
        >
          <BaseMenu.Popup
            className="select-popup"
          >
            {items.map((item) => (
              <BaseMenu.Item
                key={item.label}
                className="select-option"
                disabled={item.disabled}
                onClick={item.onSelect}
              >
                {item.icon}
                {item.label}
              </BaseMenu.Item>
            ))}
          </BaseMenu.Popup>
        </BaseMenu.Positioner>
      </BaseMenu.Portal>
    </BaseMenu.Root>
  )
}

import { Menu as BaseMenu } from '@base-ui/react/menu'
import type { ReactNode } from 'react'

/** One command in a menu, with an optional disabled state. */
export interface MenuItem {
  label: string
  disabled?: boolean
  onSelect: () => void
}

/** Trigger content and commands for a floating menu. */
interface MenuProps {
  children: ReactNode
  label?: string
  disabled?: boolean
  icon?: boolean
  align?: 'start' | 'end'
  items: readonly MenuItem[]
}

/** Opens a keyboard-managed menu using the shared popup styles. */
export function Menu({ children, label, disabled, icon, align = 'start', items }: MenuProps) {
  return <BaseMenu.Root>
    <BaseMenu.Trigger className={icon ? 'control-button icon-button' : 'control-button'}
      aria-label={label} disabled={disabled}>{children}</BaseMenu.Trigger>
    <BaseMenu.Portal>
      <BaseMenu.Positioner className="select-positioner" sideOffset={4} align={align}>
        <BaseMenu.Popup className="select-popup">
          {items.map((item) => <BaseMenu.Item key={item.label} className="select-option"
            disabled={item.disabled} onClick={item.onSelect}>{item.label}</BaseMenu.Item>)}
        </BaseMenu.Popup>
      </BaseMenu.Positioner>
    </BaseMenu.Portal>
  </BaseMenu.Root>
}

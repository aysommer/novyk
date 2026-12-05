import { Toggle } from '@base-ui/react/toggle'
import { ToggleGroup } from '@base-ui/react/toggle-group'
import type { ReactNode } from 'react'

/**
 * A selectable value and the label or icon shown for it.
 */
export type Choice<Value extends string> = {
  /**
   * Value returned when this choice is selected.
   */
  value: Value
  /**
   * Label or icon shown inside the toggle.
   */
  content: ReactNode
}

/**
 * Options for a radio-like group that always retains one selected value.
 */
type ChoiceGroupProps<Value extends string> = {
  /**
   * Accessible name for the control.
   */
  label: string
  /**
   * Adds a CSS class to the control.
   */
  className: string
  /**
   * Currently selected value.
   */
  value: Value
  /**
   * Choices in display and keyboard navigation order.
   */
  items: readonly Choice<Value>[]
  /**
   * Prevents user interaction when true.
   */
  disabled?: boolean
  /**
   * Receives the value selected by the user.
   */
  onChange: (value: Value) => void
}

/**
 * Renders exclusive toggles with Base UI arrow navigation and pressed states.
 */
export function ChoiceGroup<Value extends string>({
  label,
  className,
  value,
  items,
  disabled,
  onChange,
}: ChoiceGroupProps<Value>) {
  return (
    <ToggleGroup
      aria-label={label}
      className={className}
      value={[value]}
      disabled={disabled}
      onValueChange={(selected) => {
        if (selected[0]) onChange(selected[0])
      }}
    >
      {items.map((item) => (
        <Toggle
          className="control-button"
          key={item.value}
          value={item.value}
        >
          {item.content}
        </Toggle>
      ))}
    </ToggleGroup>
  )
}

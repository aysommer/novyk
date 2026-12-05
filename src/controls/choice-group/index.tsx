import { Toggle } from '@base-ui/react/toggle'
import { ToggleGroup } from '@base-ui/react/toggle-group'
import type { ReactNode } from 'react'

/** A selectable value and the label or icon shown for it. */
export interface Choice<Value extends string> {
  value: Value
  content: ReactNode
}

/** Options for a radio-like group that always retains one selected value. */
interface ChoiceGroupProps<Value extends string> {
  label: string
  className: string
  value: Value
  items: readonly Choice<Value>[]
  disabled?: boolean
  onChange: (value: Value) => void
}

/** Renders exclusive toggles with Base UI arrow navigation and pressed states. */
export function ChoiceGroup<Value extends string>({ label, className, value, items, disabled, onChange }: ChoiceGroupProps<Value>) {
  return <ToggleGroup aria-label={label} className={className} value={[value]} disabled={disabled}
    onValueChange={(selected) => { if (selected[0]) onChange(selected[0]) }}>
    {items.map((item) => <Toggle className="control-button" key={item.value} value={item.value}>{item.content}</Toggle>)}
  </ToggleGroup>
}

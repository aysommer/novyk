import { Select } from '@base-ui/react/select'
import { Check, ChevronDown } from 'lucide-react'

/** An option with a stable application value and a visible label. */
export interface DropdownOption<Value extends string | number> {
  value: Value
  label: string
}

/** Configuration for a labeled single-select control. */
interface DropdownProps<Value extends string | number> {
  id?: string
  label: string
  value?: Value
  defaultValue?: Value
  options: readonly DropdownOption<Value>[]
  disabled?: boolean
  onChange: (value: Value) => void
}

/** Renders a styled Base UI select and preserves the supplied value type. */
export function Dropdown<Value extends string | number>({ id, label, value, defaultValue, options, disabled, onChange }: DropdownProps<Value>) {
  return <Select.Root items={options} value={value} defaultValue={defaultValue} disabled={disabled}
    onValueChange={(next) => { if (next !== null) onChange(next) }}>
    <Select.Trigger id={id} aria-label={label} className="control-button select-trigger">
      <Select.Value /><Select.Icon><ChevronDown /></Select.Icon>
    </Select.Trigger>
    <Select.Portal>
      <Select.Positioner className="select-positioner" sideOffset={4} alignItemWithTrigger={false}>
        <Select.Popup className="select-popup">
          <Select.List>
            {options.map((option) => <Select.Item key={option.value} value={option.value} className="select-option">
              <Select.ItemText>{option.label}</Select.ItemText><Select.ItemIndicator><Check size={14} /></Select.ItemIndicator>
            </Select.Item>)}
          </Select.List>
        </Select.Popup>
      </Select.Positioner>
    </Select.Portal>
  </Select.Root>
}

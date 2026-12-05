import { Select } from '@base-ui/react/select'
import { Check, ChevronDown } from 'lucide-react'

/**
 * An option with a stable application value and a visible label.
 */
export type DropdownOption<Value extends string | number> = {
  /**
   * Value returned when this option is selected.
   */
  value: Value
  /**
   * Visible text shown in the list and the trigger.
   */
  label: string
}

/**
 * Configuration for a labeled single-select control.
 */
type DropdownProps<Value extends string | number> = {
  /**
   * ID of the trigger, used to associate an external label.
   */
  id?: string
  /**
   * Accessible name for the control.
   */
  label: string
  /**
   * Current value when the parent controls the selection.
   */
  value?: Value
  /**
   * Initial value when the control manages selection.
   */
  defaultValue?: Value
  /**
   * Options in display order.
   */
  options: readonly DropdownOption<Value>[]
  /**
   * Prevents user interaction when true.
   */
  disabled?: boolean
  /**
   * Receives the selected value.
   */
  onChange: (value: Value) => void
}

/**
 * Renders a styled Base UI select and preserves the supplied value type.
 */
export function Dropdown<Value extends string | number>({
  id,
  label,
  value,
  defaultValue,
  options,
  disabled,
  onChange,
}: DropdownProps<Value>) {
  return (
    <Select.Root
      items={options}
      value={value}
      defaultValue={defaultValue}
      disabled={disabled}
      onValueChange={(next) => {
        if (next !== null) onChange(next)
      }}
    >
      <Select.Trigger
        id={id}
        aria-label={label}
        className="control-button select-trigger"
      >
        <Select.Value />
        <Select.Icon>
          <ChevronDown />
        </Select.Icon>
      </Select.Trigger>
      <Select.Portal>
        <Select.Positioner
          className="select-positioner"
          sideOffset={4}
          alignItemWithTrigger={false}
        >
          <Select.Popup
            className="select-popup"
          >
            <Select.List>
              {options.map((option) => (
                <Select.Item
                  key={option.value}
                  value={option.value}
                  className="select-option"
                >
                  <Select.ItemText>{option.label}</Select.ItemText>
                  <Select.ItemIndicator>
                    <Check
                      size={14}
                    />
                  </Select.ItemIndicator>
                </Select.Item>
              ))}
            </Select.List>
          </Select.Popup>
        </Select.Positioner>
      </Select.Portal>
    </Select.Root>
  )
}

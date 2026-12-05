import { Checkbox as BaseCheckbox } from '@base-ui/react/checkbox'
import { Check } from 'lucide-react'

/**
 * Checked state, labeling, and change handler for a settings checkbox.
 */
type CheckboxProps = Omit<BaseCheckbox.Root.Props, 'className' | 'render' | 'children'>

/**
 * Renders a themed checkbox with the standard check mark.
 */
export function Checkbox(props: CheckboxProps) {
  return (
    <BaseCheckbox.Root
      {...props}
      className="control-checkbox"
    >
      <BaseCheckbox.Indicator>
        <Check
          size={12}
        />
      </BaseCheckbox.Indicator>
    </BaseCheckbox.Root>
  )
}

import { Input as BaseInput } from '@base-ui/react/input'

/**
 * Text input props, including native labels, validation, and refs.
 */
type InputProps = Omit<BaseInput.Props, 'className' | 'render'> & {
  /**
   * Adds a CSS class to the control.
   */
  className?: string
}

/**
 * Renders the app's styled text input with native form semantics.
 */
export function Input({
  className = '',
  ...props
}: InputProps) {
  return (
    <BaseInput
      {...props}
      className={('control-input ' + className).trim()}
    />
  )
}

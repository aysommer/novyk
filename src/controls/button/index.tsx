import { Button as BaseButton } from '@base-ui/react/button'

const variants = { default: '', primary: 'apply', icon: 'icon-button', quiet: 'text-button' } as const

/**
 * Native button props and a visual treatment from the application theme.
 */
type ButtonProps = Omit<BaseButton.Props, 'className' | 'render' | 'nativeButton' | 'type'> & {
  /**
   * Adds a CSS class to the control.
   */
  className?: string
  /**
   * Visual treatment for the button.
   */
  variant?: keyof typeof variants
  /**
   * Native button behavior. Defaults to button.
   */
  type?: BaseButton.Props['type']
}

/**
 * Renders a themed button. Form submitters must set type="submit".
 */
export function Button({
  variant = 'default',
  className = '',
  type = 'button',
  ...props
}: ButtonProps) {
  return (
    <BaseButton
      {...props}
      type={type}
      className={['control-button', variants[variant], className].filter(Boolean).join(' ')}
    />
  )
}

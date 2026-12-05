import { Button as BaseButton } from '@base-ui/react/button'

const variants = { default: '', primary: 'apply', icon: 'icon-button', quiet: 'text-button' } as const

/** Native button props and a visual treatment from the application theme. */
type ButtonProps = Omit<BaseButton.Props, 'className' | 'render' | 'nativeButton'> & {
  className?: string
  variant?: keyof typeof variants
}

/** Renders a themed button. Form submitters must set type="submit". */
export function Button({ variant = 'default', className = '', type = 'button', ...props }: ButtonProps) {
  return <BaseButton {...props} type={type}
    className={['control-button', variants[variant], className].filter(Boolean).join(' ')} />
}

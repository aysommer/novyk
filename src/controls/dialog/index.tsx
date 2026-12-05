import { Dialog } from '@base-ui/react/dialog'
import { useRef, type ReactNode, type RefObject } from 'react'

/**
 * Content and focus behavior shared by application dialogs.
 */
type ModalProps = {
  /**
   * Accessible name for the control.
   */
  label: string
  /**
   * Adds a CSS class to the control.
   */
  className?: string
  /**
   * Content displayed in the dialog.
   */
  children: ReactNode
  /**
   * Element focused when the dialog opens.
   */
  initialFocus?: RefObject<HTMLElement | null>
  /**
   * Blocks dismissal while an operation is pending.
   */
  locked?: boolean
  /**
   * Receives a dismissal request when the dialog is unlocked.
   */
  onClose: () => void
}

/**
 * Opens a Base UI dialog and returns focus to the opening control.
 */
export function Modal({
  label,
  className = '',
  children,
  initialFocus,
  locked = false,
  onClose,
}: ModalProps) {
  const openingElement = useRef(document.activeElement instanceof HTMLElement ? document.activeElement : null)
  return (
    <Dialog.Root
      open
      disablePointerDismissal
      onOpenChange={(open, details) => {
        if (open) return
        if (locked) details.cancel()
        else onClose()
      }}
    >
      <Dialog.Portal>
        <Dialog.Backdrop
          className="dialog-backdrop"
        />
        <Dialog.Popup
          className={'dialog-surface ' + className}
          aria-label={label}
          initialFocus={initialFocus}
          finalFocus={openingElement}
        >
          {children}
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

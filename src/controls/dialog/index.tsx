import { Dialog } from '@base-ui/react/dialog'
import { useRef, useState, type ReactNode, type RefObject } from 'react'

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
  const [open, setOpen] = useState(true)
  return (
    <Dialog.Root
      open={open}
      disablePointerDismissal
      onOpenChange={(next, details) => {
        if (next) return
        if (locked) details.cancel()
        else setOpen(false)
      }}
      onOpenChangeComplete={(next) => {
        if (!next) onClose()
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

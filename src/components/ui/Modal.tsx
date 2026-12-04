import { Dialog } from '@base-ui/react/dialog'
import { useRef, type ReactNode, type RefObject } from 'react'

/** Content and focus behavior shared by application dialogs. */
interface ModalProps {
  label: string
  className?: string
  children: ReactNode
  initialFocus?: RefObject<HTMLElement | null>
  locked?: boolean
  onClose: () => void
}

/** Renders a modal surface with Base UI focus trapping and dismissal. */
export function Modal({ label, className = '', children, initialFocus, locked = false, onClose }: ModalProps) {
  const openingElement = useRef(document.activeElement instanceof HTMLElement ? document.activeElement : null)
  return <Dialog.Root open disablePointerDismissal onOpenChange={(open, details) => {
    if (open) return
    if (locked) details.cancel()
    else onClose()
  }}>
    <Dialog.Portal>
      <Dialog.Backdrop className="dialog-backdrop" />
      <Dialog.Popup className={'dialog-surface ' + className} aria-label={label} initialFocus={initialFocus}
        finalFocus={openingElement}>
        {children}
      </Dialog.Popup>
    </Dialog.Portal>
  </Dialog.Root>
}

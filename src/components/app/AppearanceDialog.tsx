import { Button } from '../../controls/button'
import { Laptop, Moon, Sun, X } from 'lucide-react'
import { appStore, useApp } from '../../state/app-store'
import { sizes, widths, type Appearance } from '../../state/appearance'
import { ChoiceGroup } from '../../controls/choice-group'
import { Dropdown } from '../../controls/select'
import { Modal } from '../../controls/dialog'

const themeChoices = [
  {
    value: 'system',
    content: (
      <>
        <Laptop />
        system
      </>
    ),
  },
  {
    value: 'light',
    content: (
      <>
        <Sun />
        light
      </>
    ),
  },
  {
    value: 'dark',
    content: (
      <>
        <Moon />
        dark
      </>
    ),
  },
] as const
const widthOptions = widths.map((value) => ({ value, label: value.charAt(0).toUpperCase() + value.slice(1) }))
const sizeOptions = sizes.map((value) => ({ value, label: value + ' px' }))

/**
 * Allows a parent to dismiss the appearance dialog.
 */
type AppearanceDialogProps = {
  /**
   * Closes the dialog.
   */
  onClose: () => void
}

/**
 * Changes theme, reading width, and text size in the shared renderer store.
 */
export function AppearanceDialog({
  onClose,
}: AppearanceDialogProps) {
  const settings = useApp((state) => state.settings)

  /**
   * Changes a single setting without resetting other appearance preferences.
   */
  function update(patch: Partial<Appearance>) {
    appStore.setState((state) => ({ settings: { ...state.settings, ...patch } }))
  }

  return (
    <Modal
      label="Settings"
      className="settings-dialog"
      onClose={onClose}
    >
      <div
        className="dialog-heading"
      >
        <h2>Settings</h2>
        <Button
          variant="icon"
          aria-label="Close settings"
          onClick={onClose}
        >
          <X />
        </Button>
      </div>
      <div
        className="settings-row"
      >
        <span>Theme</span>
        <ChoiceGroup
          label="Theme"
          className="choice-group"
          value={settings.theme}
          items={themeChoices}
          onChange={(theme) => update({ theme })}
        />
      </div>
      <div
        className="settings-row"
      >
        <label
          htmlFor="reading-width"
        >
          Reading width
        </label>
        <Dropdown
          id="reading-width"
          label="Reading width"
          value={settings.width}
          options={widthOptions}
          onChange={(width) => update({ width })}
        />
      </div>
      <div
        className="settings-row"
      >
        <label
          htmlFor="reading-size"
        >
          Text size
        </label>
        <Dropdown
          id="reading-size"
          label="Text size"
          value={settings.size}
          options={sizeOptions}
          onChange={(size) => update({ size })}
        />
      </div>
    </Modal>
  )
}

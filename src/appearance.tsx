import { useEffect, useRef, useState } from 'react'
import { Laptop, Moon, Sun, X } from 'lucide-react'

const themeNames = ['system', 'light', 'dark'] as const
const themeChoices = [{ theme: 'system', Icon: Laptop }, { theme: 'light', Icon: Sun }, { theme: 'dark', Icon: Moon }] as const
const widths = ['narrow', 'comfortable', 'wide'] as const
const sizes = [14, 16, 18, 20] as const

export interface Appearance {
  theme: typeof themeNames[number]
  width: typeof widths[number]
  size: typeof sizes[number]
  sidebar: boolean
  outline: boolean
}

const baseline: Appearance = { theme: 'system', width: 'comfortable', size: 16, sidebar: true, outline: true }
const storageKey = 'novyk.appearance'

export function useAppearance() {
  const [settings, setSettings] = useState<Appearance>(() => {
    try {
      const current = JSON.parse(localStorage.getItem(storageKey) ?? '{}') as Partial<Appearance>
      return {
        theme: current.theme && themeNames.includes(current.theme) ? current.theme : baseline.theme,
        width: current.width && widths.includes(current.width) ? current.width : baseline.width,
        size: current.size && sizes.includes(current.size) ? current.size : baseline.size,
        sidebar: typeof current.sidebar === 'boolean' ? current.sidebar : baseline.sidebar,
        outline: typeof current.outline === 'boolean' ? current.outline : baseline.outline,
      }
    } catch { return baseline }
  })
  const [systemDark, setSystemDark] = useState(() => matchMedia('(prefers-color-scheme: dark)').matches)
  useEffect(() => {
    const media = matchMedia('(prefers-color-scheme: dark)')
    const update = () => setSystemDark(media.matches)
    media.addEventListener('change', update)
    return () => media.removeEventListener('change', update)
  }, [])

  const dark = settings.theme === 'dark' || settings.theme === 'system' && systemDark
  useEffect(() => {
    window.document.documentElement.dataset.theme = dark ? 'dark' : 'light'
    try { localStorage.setItem(storageKey, JSON.stringify(settings)) } catch {}
  }, [dark, settings])
  return { settings, setSettings, dark }
}

export function AppearanceDialog({ settings, onChange, onClose }: {
  settings: Appearance
  onChange: (value: Appearance) => void
  onClose: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const view = dialog.current
    view?.showModal()
    return () => { view?.close() }
  }, [])

  return <dialog ref={dialog} aria-labelledby="appearance-title" className="settings-dialog"
    onCancel={(event) => { event.preventDefault(); onClose() }}>
    <div className="dialog-heading">
      <h2 id="appearance-title">Appearance</h2>
      <button className="icon-button" aria-label="Close settings" onClick={onClose}><X /></button>
    </div>
    <div className="settings-row">
      <span>Theme</span>
      <div className="choice-group">
        {themeChoices.map(({ theme, Icon }) => <button key={theme} aria-pressed={settings.theme === theme}
          onClick={() => onChange({ ...settings, theme })}><Icon />{theme}</button>)}
      </div>
    </div>
    <div className="settings-row">
      <label htmlFor="reading-width">Reading width</label>
      <select id="reading-width" value={settings.width}
        onChange={(event) => onChange({ ...settings, width: event.target.value as Appearance['width'] })}>
        {widths.map((width) => <option key={width} value={width}>{width.charAt(0).toUpperCase() + width.slice(1)}</option>)}
      </select>
    </div>
    <div className="settings-row">
      <label htmlFor="reading-size">Text size</label>
      <select id="reading-size" value={settings.size}
        onChange={(event) => onChange({ ...settings, size: Number(event.target.value) as Appearance['size'] })}>
        {sizes.map((size) => <option key={size} value={size}>{size} px</option>)}
      </select>
    </div>
  </dialog>
}

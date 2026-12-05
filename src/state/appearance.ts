export const themes = ['system', 'light', 'dark'] as const
export const widths = ['narrow', 'comfortable', 'wide'] as const
export const sizes = [14, 16, 18, 20] as const

/**
 * User preferences shared by the toolbar, sidebar, and document reader.
 */
export type Appearance = {
  theme: typeof themes[number]
  width: typeof widths[number]
  size: typeof sizes[number]
  sidebar: boolean
  outline: boolean
}

const defaults: Appearance = { theme: 'system', width: 'comfortable', size: 16, sidebar: true, outline: true }
const storageKey = 'novyk.appearance'

/**
 * Loads and persists renderer appearance preferences with defaults for missing fields.
 */
export class AppearancePreferences {
  /**
   * Reads the last valid settings, tolerating corrupt or unavailable local storage.
   */
  static load(storage?: Storage): Appearance {
    try {
      const current = JSON.parse(storage?.getItem(storageKey) ?? '{}') as Partial<Appearance>
      return {
        theme: current.theme && themes.includes(current.theme) ? current.theme : defaults.theme,
        width: current.width && widths.includes(current.width) ? current.width : defaults.width,
        size: current.size && sizes.includes(current.size) ? current.size : defaults.size,
        sidebar: typeof current.sidebar === 'boolean' ? current.sidebar : defaults.sidebar,
        outline: typeof current.outline === 'boolean' ? current.outline : defaults.outline,
      }
    } catch { return defaults }
  }

  /**
   * Saves appearance for later launches when the renderer has storage access.
   */
  static save(storage: Storage, settings: Appearance) {
    try { storage.setItem(storageKey, JSON.stringify(settings)) } catch {}
  }
}

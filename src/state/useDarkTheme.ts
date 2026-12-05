import { useEffect, useState } from 'react'
import { useApp } from './app-store'
import { AppearancePreferences } from './appearance'

/**
 * Resolves system theme changes and applies the stored appearance to the renderer.
 */
export function useDarkTheme() {
  const settings = useApp((state) => state.settings)
  const [systemDark, setSystemDark] = useState(() => matchMedia('(prefers-color-scheme: dark)').matches)

  useEffect(() => {
    const media = matchMedia('(prefers-color-scheme: dark)')
    /**
     * Syncs the operating system theme when it changes.
     */
    const update = () => setSystemDark(media.matches)
    media.addEventListener('change', update)
    return () => media.removeEventListener('change', update)
  }, [])

  const dark = settings.theme === 'dark' || settings.theme === 'system' && systemDark
  useEffect(() => {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light'
    AppearancePreferences.save(localStorage, settings)
  }, [dark, settings])
  return dark
}

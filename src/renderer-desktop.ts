import type { DesktopApi } from './contract'

/**
 * Window properties exposed by the isolated preload script.
 */
type DesktopWindow = typeof window & {
  /**
   * Bridge for commands and events shared with Electron's main process.
   */
  novyk: DesktopApi
}

/**
 * Connects the renderer to the desktop preload bridge.
 */
export const desktop = (window as DesktopWindow).novyk

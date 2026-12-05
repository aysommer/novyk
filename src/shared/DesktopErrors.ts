/**
 * Converts application errors to renderer messages without Electron transport prefixes.
 */
export class DesktopErrors {
  /**
   * Returns an error's message, removing the prefix added by ipcRenderer.invoke.
   */
  static message(error: unknown): string {
    return error instanceof Error ? error.message.replace(/^Error invoking remote method '[^']+': Error: /, '') : String(error)
  }
}

import type { DesktopCommands } from './desktop-api'

export const desktopChannel = 'novyk:desktop'
export const changedChannel = 'novyk:workspace-changed'
export const closeChannel = 'novyk:close-requested'
export const menuChannel = 'novyk:file-menu'
/** Commands sent to the renderer from the native File menu. */
export type MenuAction = 'openFolder' | 'openFile' | 'createProject' | 'manageProjects' | 'closeProject'

/** Allowlisted names of commands shared by main and the renderer. */
export type CommandName = keyof DesktopCommands
/** Validated argument tuple for a command name. */
export type CommandArgs<K extends CommandName> = Parameters<DesktopCommands[K]['run']>
/** Resolved response type for a command name. */
export type CommandResult<K extends CommandName> = Awaited<ReturnType<DesktopCommands[K]['run']>>

/** Typed context-bridge interface exposed to the renderer. */
export interface DesktopApi {
  /** Executes a desktop command and resolves its validated result. */
  call<K extends CommandName>(command: K, ...args: CommandArgs<K>): Promise<CommandResult<K>>
  /** Subscribes to file watcher notifications for workspace session tokens. */
  onChange(listener: (token: string) => void): () => void
  /** Subscribes to close requests that the renderer must approve or cancel. */
  onClose(listener: () => void): () => void
  /** Subscribes to commands selected through the native File menu. */
  onMenu(listener: (action: MenuAction) => void): () => void
}

declare global {
  /** Global renderer window with the isolated preload bridge. */
  interface Window {
    novyk: DesktopApi
  }
}

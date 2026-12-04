import type { DesktopCommands } from './desktop-api'

export const desktopChannel = 'novyk:desktop'
export const changedChannel = 'novyk:workspace-changed'
export const closeChannel = 'novyk:close-requested'
export const menuChannel = 'novyk:file-menu'
export type MenuAction = 'openFolder' | 'openFile' | 'createProject' | 'manageProjects' | 'closeProject'

export type CommandName = keyof DesktopCommands
export type CommandArgs<K extends CommandName> = Parameters<DesktopCommands[K]['run']>
export type CommandResult<K extends CommandName> = Awaited<ReturnType<DesktopCommands[K]['run']>>

export interface DesktopApi {
  call<K extends CommandName>(command: K, ...args: CommandArgs<K>): Promise<CommandResult<K>>
  onChange(listener: (token: string) => void): () => void
  onClose(listener: () => void): () => void
  onMenu(listener: (action: MenuAction) => void): () => void
}

declare global {
  interface Window {
    novyk: DesktopApi
  }
}

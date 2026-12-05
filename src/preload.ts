import { contextBridge, ipcRenderer } from 'electron'
import { aiStatusChannel, changedChannel, closeChannel, desktopChannel, menuChannel, type DesktopApi, type MenuAction } from './contract'
import type { AiStatus } from './search/types'

const api: DesktopApi = {
  /**
   * Invokes a command on the single allowlisted desktop channel.
   */
  call: (command, ...args) => ipcRenderer.invoke(desktopChannel, command, ...args),
  /**
   * Registers a workspace event listener and returns its unsubscribe function.
   */
  onChange(listener) {
    /**
     * Forwards the token without exposing Electron's privileged event object.
     */
    const receive = (_event: unknown, token: string) => listener(token)
    ipcRenderer.on(changedChannel, receive)
    return () => { ipcRenderer.removeListener(changedChannel, receive) }
  },
  /**
   * Registers a listener for native window close requests.
   */
  onClose(listener) {
    /**
     * Forwards a close request without exposing Electron internals.
     */
    const receive = () => listener()
    ipcRenderer.on(closeChannel, receive)
    return () => { ipcRenderer.removeListener(closeChannel, receive) }
  },
  /**
   * Registers a listener for commands from the native File menu.
   */
  onMenu(listener) {
    /**
     * Delivers the menu action, excluding Electron's event object.
     */
    const receive = (_event: unknown, action: MenuAction) => listener(action)
    ipcRenderer.on(menuChannel, receive)
    return () => { ipcRenderer.removeListener(menuChannel, receive) }
  },
  /**
   * Relays worker state without exposing Electron events.
   */
  onAiStatus(listener) {
    /**
     * Drops the privileged IPC event before calling the renderer listener.
     */
    const receive = (_event: unknown, state: AiStatus) => listener(state)
    ipcRenderer.on(aiStatusChannel, receive)
    return () => { ipcRenderer.removeListener(aiStatusChannel, receive) }
  },
}

contextBridge.exposeInMainWorld('novyk', api)

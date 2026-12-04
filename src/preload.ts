import { contextBridge, ipcRenderer } from 'electron'
import { changedChannel, closeChannel, desktopChannel, menuChannel, type DesktopApi, type MenuAction } from './contract'

const api: DesktopApi = {
  call: (command, ...args) => ipcRenderer.invoke(desktopChannel, command, ...args),
  onChange(listener) {
    const receive = (_event: unknown, token: string) => listener(token)
    ipcRenderer.on(changedChannel, receive)
    return () => { ipcRenderer.removeListener(changedChannel, receive) }
  },
  onClose(listener) {
    const receive = () => listener()
    ipcRenderer.on(closeChannel, receive)
    return () => { ipcRenderer.removeListener(closeChannel, receive) }
  },
  onMenu(listener) {
    const receive = (_event: unknown, action: MenuAction) => listener(action)
    ipcRenderer.on(menuChannel, receive)
    return () => { ipcRenderer.removeListener(menuChannel, receive) }
  },
}

contextBridge.exposeInMainWorld('novyk', api)

import { contextBridge, ipcRenderer } from 'electron'
import { readFixtureChannel, type PrototypeApi } from './contract'

const api: PrototypeApi = {
  readFixture: () => ipcRenderer.invoke(readFixtureChannel),
}

contextBridge.exposeInMainWorld('novyk', api)

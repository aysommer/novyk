import { appStore } from './app-store'
import { WorkspaceController } from './WorkspaceController'

export const workspaceController = new WorkspaceController(appStore, window.novyk)

import { createStore } from 'zustand/vanilla'
import { useStore } from 'zustand'
import type { CommandResult } from '../contract'
import type { DocumentData, Entry } from '../workspace'
import type { Mode } from '../components/editor/types'
import { AppearancePreferences, type Appearance } from './appearance.ts'
import type { AiStatus } from '../search/types'

/**
 * Workspace snapshot returned by the desktop process.
 */
export type Snapshot = CommandResult<'snapshot'>

/**
 * A registered project with its availability for the current desktop session.
 */
export type Project = Snapshot['projects'][number]

/**
 * Arguments for the workspace and file dialogs owned by the application shell.
 */
export type PanelForm =
  | { kind: 'new-project' }
  | { kind: 'rename-project'; project: Project }
  | { kind: 'new-entry'; entryKind: 'file' | 'folder'; parent: string }
  | { kind: 'move-entry'; entry: Entry }

/**
 * State consumed by multiple renderer components. Disk state remains in Electron main.
 */
export type AppState = {
  workspace: Snapshot | null
  document: DocumentData | null
  source: string
  mode: Mode
  expanded: string[]
  selected: string | null
  manager: boolean
  visualPending: boolean
  conflict: { current: DocumentData | null } | null
  error: string
  busy: boolean
  note: string
  targetHeading: string | null
  settings: Appearance
  documentScroll: number
  documentScrollRequest: number
  treeScroll: number
  ai: AiStatus
}

/**
 * Creates an independent renderer store, optionally restoring appearance from storage.
 */
export function createAppStore(storage?: Storage) {
  return createStore<AppState>(() => ({
    workspace: null, document: null, source: '', mode: 'read', expanded: [], selected: null,
    manager: false, visualPending: false, conflict: null, error: '', busy: false, note: '',
    targetHeading: null, settings: AppearancePreferences.load(storage), documentScroll: 0,
    documentScrollRequest: 0, treeScroll: 0,
    ai: { phase: 'off' },
  }))
}

/**
 * Vanilla store interface shared by the renderer and workspace workflow tests.
 */
export type AppStore = ReturnType<typeof createAppStore>

export const appStore = createAppStore(typeof window === 'undefined' ? undefined : window.localStorage)

/**
 * Subscribes a renderer component to the slice it renders.
 */
export function useApp<T>(selector: (state: AppState) => T): T {
  return useStore(appStore, selector)
}

/**
 * Reports whether the open document has a source or visual draft.
 */
export function hasUnsavedChanges(state: AppState): boolean {
  return Boolean(state.document && (state.source !== state.document.source || state.visualPending))
}

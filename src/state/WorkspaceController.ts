import type { DesktopApi } from '../contract'
import type { DocumentData, Entry } from '../workspace'
import type { Mode, VisualDraft } from '../components/editor/types'
import { Navigation } from '../shared/Navigation.ts'
import { DesktopErrors } from '../shared/DesktopErrors.ts'
import { hasUnsavedChanges, type AppState, type AppStore, type PanelForm, type Project, type Snapshot } from './app-store.ts'

/**
 * Runs workspace commands and applies their results to the renderer store.
 */
export class WorkspaceController {
  private refreshing = false
  private pendingRefresh: string | null = null
  private generation = 0
  private readonly store: AppStore
  private readonly desktop: DesktopApi
  private treeViewport?: { token: string; read: () => number }

  /**
   * Reads the visual draft directly from the mounted editor.
   */
  readonly visual: { current: VisualDraft | null } = { current: null }

  /**
   * Binds a renderer store and the desktop bridge used for read and write operations.
   */
  constructor(store: AppStore, desktop: DesktopApi) {
    this.store = store
    this.desktop = desktop
  }

  /**
   * Fetches the initial workspace and its saved session.
   */
  initialize() {
    return this.run(async () => this.load(await this.desktop.call('snapshot')))
  }

  /**
   * Serializes UI actions and delays watcher refreshes until active edits and switches settle.
   */
  private async run(action: () => Promise<void>, showError = true) {
    if (this.store.getState().busy) return false
    this.generation++
    this.store.setState({ busy: true, error: '', note: '' })
    try {
      await action()
      return true
    } catch (reason) {
      if (!showError) throw reason
      this.error(DesktopErrors.message(reason))
      return false
    } finally {
      this.store.setState({ busy: false })
      this.flushRefresh()
    }
  }

  /**
   * Sets the error text. Pass an empty string to clear it.
   */
  error(message: string) {
    this.store.setState({ error: message })
  }

  /**
   * Reads the tree scroll position before switching projects.
   */
  bindTreeViewport(token: string, read: () => number) {
    const viewport = { token, read }
    this.treeViewport = viewport
    return () => {
      if (this.treeViewport !== viewport) return
      this.treeViewport = undefined
      if (this.store.getState().workspace?.active?.token === token) {
        this.store.setState({ treeScroll: read() })
      }
    }
  }

  /**
   * Builds an atomic store update for a loaded document and its scroll position.
   */
  private documentUpdate(state: AppState, value: DocumentData | null, position = 0, resetMode = true): Partial<AppState> {
    return {
      document: value, source: value?.source ?? '', mode: resetMode ? 'read' : state.mode,
      visualPending: false, conflict: null, targetHeading: null,
      documentScroll: position, documentScrollRequest: state.documentScrollRequest + 1,
    }
  }

  /**
   * Replaces the open draft and invalidates reads issued before the replacement.
   */
  private setDocument(value: DocumentData | null, position = 0, resetMode = true) {
    this.generation++
    this.store.setState((state) => this.documentUpdate(state, value, position, resetMode))
  }

  /**
   * Restores the open document and expanded folders for a workspace that is already active in main.
   */
  private async load(workspace: Snapshot) {
    const active = workspace.active
    let document: DocumentData | null = null
    let expanded: string[] = []
    let documentScroll = 0
    let treeScroll = 0
    let error = ''
    if (active) {
      try {
        const session = await this.desktop.call('readSession', active.token)
        expanded = session.expanded
        documentScroll = session.scroll
        treeScroll = session.treeScroll ?? 0
        if (session.document) document = await this.desktop.call('read', active.token, session.document)
      } catch (reason) {
        error = DesktopErrors.message(reason)
      }
    }
    this.generation++
    this.store.setState((state) => ({
      ...this.documentUpdate(state, document, documentScroll), workspace, expanded,
      selected: document?.path ?? null, treeScroll, manager: false, error,
    }))
  }

  /**
   * Persists the active document, tree expansion, and scroll positions through main.
   */
  private async persist(state: AppState, document = state.document?.path ?? null, expanded = state.expanded, position = state.documentScroll) {
    const active = state.workspace?.active
    if (!active) return
    const viewport = this.treeViewport
    const treeScroll = viewport?.token === active.token ? viewport.read() : state.treeScroll
    await this.desktop.call('saveSession', active.token, document, expanded, position, treeScroll)
  }

  /**
   * Returns the active editor's complete unsaved Markdown.
   */
  private draft(state: AppState) {
    if (!state.visualPending) return state.source
    if (!this.visual.current) throw new Error('Wait for the visual editor before saving.')
    return this.visual.current.value()
  }

  /**
   * Saves against a known disk revision and keeps the draft intact if the file changed.
   */
  private async write(state: AppState, expected = state.document?.revision) {
    const active = state.workspace?.active
    if (!active || !state.document || !expected) return false
    const result = await this.desktop.call('save', active.token, state.document.path, expected, this.draft(state))
    if (!result.saved) {
      this.store.setState({ conflict: { current: result.current } })
      return false
    }
    this.setDocument(result.document, state.documentScroll, state.visualPending)
    return true
  }

  /**
   * Saves the draft using its current revision or a revision chosen for overwrite.
   */
  save(expected?: string) {
    return this.run(async () => { await this.write(this.store.getState(), expected) })
  }

  /**
   * Prompts before abandoning a draft and saves it when the user chooses Save.
   */
  private async protect(state: AppState) {
    if (!state.document || !hasUnsavedChanges(state)) return true
    const choice = await this.desktop.call('unsaved', state.document.name)
    if (choice === 'save') return this.write(state)
    return choice === 'discard'
  }

  /**
   * Saves session metadata before transferring control to the requested workspace.
   */
  private async switchSession(next: () => Promise<Snapshot | null>) {
    const state = this.store.getState()
    if (!await this.protect(state)) return
    await this.persist(state)
    const snapshot = await next()
    if (snapshot) await this.load(snapshot)
  }

  /**
   * Opens a native picker or closes the active project, protecting unsaved work.
   */
  workspaceAction(action: 'openFolder' | 'openFile' | 'closeProject') {
    return this.run(() => this.switchSession(() => this.desktop.call(action)))
  }

  /**
   * Activates a registered project and restores its session.
   */
  activate(id: string) {
    return this.run(() => this.switchSession(() => this.desktop.call('activate', id)))
  }

  /**
   * Lets the desktop close only after saving the active session and resolving drafts.
   */
  closeWindow() {
    return this.run(async () => {
      const state = this.store.getState()
      if (!await this.protect(state)) return
      await this.persist(state)
      await this.desktop.call('finishClose')
    })
  }

  /**
   * Updates the current source text and invalidates outstanding watcher reads.
   */
  updateSource(source: string) {
    if (source !== this.store.getState().source) {
      this.generation++
      this.store.setState({ source })
    }
  }

  /**
   * Tracks changes owned by the visual editor until they are applied or saved.
   */
  setVisualPending(visualPending: boolean) {
    if (visualPending !== this.store.getState().visualPending) {
      this.generation++
      this.store.setState({ visualPending })
    }
  }

  /**
   * Changes editor mode after serializing a visual draft when necessary.
   */
  selectMode(mode: Mode) {
    const state = this.store.getState()
    try {
      if (mode !== 'visual' && state.visualPending) {
        const source = this.draft(state)
        this.generation++
        this.store.setState({ source, visualPending: false, mode, error: '' })
      } else {
        this.store.setState({ mode, error: '' })
      }
    } catch (reason) { this.error(DesktopErrors.message(reason)) }
  }

  /**
   * Opens or expands a tree entry, optionally navigating to a Markdown heading.
   */
  open(entry: Entry, heading?: string) {
    return this.run(async () => {
      const state = this.store.getState()
      const active = state.workspace?.active
      if (!active) return
      if (entry.kind === 'folder') {
        const expanded = state.expanded.includes(entry.path) ? state.expanded.filter((path) => path !== entry.path) :
          [...state.expanded, entry.path]
        await this.persist(state, state.document?.path ?? null, expanded)
        this.store.setState({ selected: entry.path, expanded })
        return
      }
      if (state.document?.path === entry.path) {
        if (heading !== undefined) {
          this.selectMode('read')
          if (this.store.getState().mode === 'read') this.store.setState({ targetHeading: heading })
        }
        return
      }
      if (!await this.protect(state)) return
      const next = await this.desktop.call('read', active.token, entry.path)
      if (!next) throw new Error('This document is no longer available.')
      await this.persist(state, next.path, state.expanded, 0)
      this.setDocument(next)
      this.store.setState({ selected: entry.path, targetHeading: heading ?? null })
    })
  }

  /**
   * Defers the latest valid watcher notification until UI actions and reads settle.
   */
  private flushRefresh() {
    if (!this.pendingRefresh || this.refreshing || this.store.getState().busy) return
    const token = this.pendingRefresh
    this.pendingRefresh = null
    void this.refresh(token)
  }

  /**
   * Refreshes the active project and keeps unsaved text when the file changed on disk.
   */
  async refresh(token: string) {
    const state = this.store.getState()
    if (state.workspace?.active?.token !== token) return
    if (state.busy || this.refreshing) {
      this.pendingRefresh = token
      return
    }
    this.refreshing = true
    const generation = this.generation
    try {
      const next = await this.desktop.call('snapshot')
      const live = this.store.getState()
      if (live.workspace?.active?.token !== token || next.active?.token !== token) return
      if (live.busy || this.generation !== generation) {
        this.pendingRefresh = token
        return
      }
      const current = state.document ? await this.desktop.call('read', token, state.document.path) : null
      const latest = this.store.getState()
      if (latest.workspace?.active?.token !== token) return
      if (latest.busy || this.generation !== generation) {
        this.pendingRefresh = token
        return
      }
      this.store.setState({ workspace: next })
      if (!state.document || current?.revision === state.document.revision) {
        this.store.setState({ conflict: null })
      } else if (hasUnsavedChanges(latest)) {
        this.store.setState({ conflict: { current } })
      } else {
        this.setDocument(current, latest.documentScroll, false)
        if (!current) this.store.setState({ note: 'The open document was removed or moved outside novyk.' })
      }
    } catch (reason) {
      const latest = this.store.getState()
      if (latest.workspace?.active?.token === token && !latest.busy) this.error(DesktopErrors.message(reason))
    } finally {
      this.refreshing = false
      this.flushRefresh()
    }
  }

  /**
   * Creates, renames, or moves an item according to the active editor dialog.
   */
  async submit(form: PanelForm, name: string, folder: string) {
    let completed = false
    await this.run(async () => {
      if (form.kind === 'new-project') {
        await this.switchSession(async () => {
          const next = await this.desktop.call('createProject', name)
          completed = next !== null
          return next
        })
      } else if (form.kind === 'rename-project') {
        this.store.setState({ workspace: await this.desktop.call('renameProject', form.project.id, name) })
        completed = true
      } else {
        const state = this.store.getState()
        const active = state.workspace?.active
        if (!active?.projectId) return
        completed = form.kind === 'new-entry' ?
          await this.createEntry(state, active.token, form, name) :
          await this.moveEntry(state, active.token, form, name, folder)
      }
    }, false)
    return completed
  }

  /**
   * Creates an entry and opens a new document when no other draft is active.
   */
  private async createEntry(state: AppState, token: string, form: Extract<PanelForm, { kind: 'new-entry' }>, name: string) {
    const entryName = form.entryKind === 'file' && !/\.(md|markdown)$/i.test(name) ? name + '.md' : name
    const created = await this.desktop.call('createEntry', token, form.parent, entryName, form.entryKind)
    const workspace = await this.desktop.call('snapshot')
    const expanded = form.parent ? [...new Set([...state.expanded, form.parent])] : state.expanded
    this.store.setState({ workspace, expanded, selected: created })
    if (form.entryKind === 'file' && !hasUnsavedChanges(state)) {
      this.setDocument(await this.desktop.call('read', token, created))
      this.store.setState({ mode: 'source' })
      await this.persist(state, created, expanded, 0)
    } else {
      await this.persist(state, state.document?.path ?? null, expanded)
    }
    return true
  }

  /**
   * Remaps open paths and expansion when an entry is moved or renamed.
   */
  private async moveEntry(state: AppState, token: string, form: Extract<PanelForm, { kind: 'move-entry' }>, name: string, folder: string) {
    const document = state.document
    const movesDocument = document && Navigation.contains(document.path, form.entry.path)
    if (movesDocument && !await this.protect(state)) return false
    const relative = await this.desktop.call('moveEntry', token, form.entry.path, folder, name)
    if (!relative) return false

    /**
     * Translates a path nested under the moved entry to its destination.
     */
    const remap = (item: string) =>
      Navigation.contains(item, form.entry.path) ? relative + item.slice(form.entry.path.length) : item
    const expanded = state.expanded.map(remap)
    this.store.setState({ workspace: await this.desktop.call('snapshot'), selected: relative, expanded })
    if (movesDocument) {
      const value = await this.desktop.call('read', token, remap(document.path))
      this.setDocument(value)
      await this.persist(state, value?.path ?? null, expanded, 0)
    } else {
      await this.persist(state, state.document?.path ?? null, expanded)
    }
    return true
  }

  /**
   * Resolves any affected draft before asking Electron main to delete the entry.
   */
  removeEntry(entry: Entry) {
    return this.run(async () => {
      const state = this.store.getState()
      const active = state.workspace?.active
      if (!active?.projectId) return
      const removesDocument = state.document && Navigation.contains(state.document.path, entry.path)
      if (removesDocument && !await this.protect(state)) return
      if (!await this.desktop.call('deleteEntry', active.token, entry.path)) return
      const expanded = state.expanded.filter((item) => !Navigation.contains(item, entry.path))
      this.store.setState({ workspace: await this.desktop.call('snapshot'), expanded, selected: null })
      if (removesDocument) this.setDocument(null)
      await this.persist(state, removesDocument ? null : state.document?.path ?? null, expanded)
    })
  }

  /**
   * Runs a project action from the recent-project list. Removing the entry leaves the folder on disk.
   */
  projectAction(action: 'revealProject' | 'locateProject' | 'removeProject', project: Project) {
    return this.run(async () => {
      if (action === 'revealProject') {
        await this.desktop.call(action, project.id)
      } else if (action === 'removeProject' && this.store.getState().workspace?.active?.projectId === project.id) {
        await this.switchSession(() => this.desktop.call(action, project.id))
      } else {
        const workspace = await this.desktop.call(action, project.id)
        if (workspace) this.store.setState({ workspace })
      }
    })
  }

  /**
   * Updates whether Electron restores the last project at startup.
   */
  setRestore(value: boolean) {
    return this.run(async () => { this.store.setState({ workspace: await this.desktop.call('setRestore', value) }) })
  }

  /**
   * Loads the competing disk revision, discarding the local draft on explicit request.
   */
  reloadConflict() {
    const conflict = this.store.getState().conflict
    if (conflict) this.setDocument(conflict.current)
    this.error('')
  }

  /**
   * Writes the current draft to a user-selected file and retains the current document.
   */
  saveCopy() {
    return this.run(async () => {
      const state = this.store.getState()
      const active = state.workspace?.active
      if (active && state.document &&
        await this.desktop.call('saveCopy', active.token, state.document.name, this.draft(state))) {
        this.store.setState({ note: 'Copy saved.' })
      }
    })
  }

  /**
   * Opens an external link or workspace attachment through the desktop process.
   */
  openLink(target: { kind: 'external'; href: string } | { kind: 'attachment'; path: string }) {
    return this.run(async () => {
      const active = this.store.getState().workspace?.active
      if (!active) return
      if (target.kind === 'external') await this.desktop.call('openExternal', target.href)
      else await this.desktop.call('openAttachment', active.token, target.path)
    })
  }
}

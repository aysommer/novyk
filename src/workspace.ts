import { randomUUID } from 'node:crypto'
import { watch, type FSWatcher } from 'node:fs'
import {
  access, lstat, mkdir, readFile, readdir, realpath, rename, rm, stat, writeFile,
} from 'node:fs/promises'
import path from 'node:path'
import { WorkspaceFiles } from './shared/WorkspaceFiles.ts'
import { ProjectSearchIndex } from './search/ProjectSearchIndex.ts'
import { searchQueryLimit } from './search/types.ts'
import { SearchDocuments } from './search/SearchDocuments.ts'
import { Navigation } from './shared/Navigation.ts'

/**
 * A registered folder, its display label, and the time it was last opened.
 */
export type Project = {
  id: string
  name: string
  root: string
  openedAt: number
}

/**
 * Persisted selection, expansion, and scroll positions for a registered project.
 */
export type Session = {
  document: string | null
  expanded: string[]
  scroll: number
  treeScroll?: number
}

/**
 * Persistent project registry and startup preferences.
 */
type Registry = {
  projects: Project[]
  last: string | null
  restore: boolean
}

/**
 * One filesystem entry in the project explorer.
 */
export type Entry = {
  name: string
  path: string
  kind: 'folder' | 'file'
  children?: Entry[]
}

/**
 * Decoded Markdown and its revision from disk.
 */
export type DocumentData = {
  path: string
  name: string
  source: string
  revision: string
}

/**
 * The current filesystem scope and its unique session token.
 */
type Active = {
  token: string
  scope: { project: Project } | { file: string }
}

/**
 * Creates an empty session for projects without saved state.
 */
const blankSession = (): Session => ({ document: null, expanded: [], scroll: 0 })
const decode = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true })

/**
 * Builds a sorted Markdown tree without following symbolic links.
 */
async function scan(folder: string, relative = ''): Promise<Entry[]> {
  const contents = await readdir(folder, { withFileTypes: true })
  const entries = await Promise.all(contents.map(async (entry): Promise<Entry | null> => {
    const item = relative ? `${relative}/${entry.name}` : entry.name
    if (entry.isDirectory()) {
      try {
        const absolute = path.join(folder, entry.name)
        if (!(await lstat(absolute)).isDirectory()) return null
        return { name: entry.name, path: item, kind: 'folder', children: await scan(absolute, item) }
      } catch (error) {
        if (WorkspaceFiles.hasCode(error, 'EACCES', 'EPERM', 'ENOENT', 'ENOTDIR')) {
          return { name: entry.name, path: item, kind: 'folder', children: [] }
        }
        throw error
      }
    }
    if (entry.isFile() && WorkspaceFiles.isMarkdown(entry.name)) return { name: entry.name, path: item, kind: 'file' }
    return null
  }))
  return entries.filter((entry) => entry !== null).sort((a, b) =>
    Number(b.kind === 'folder') - Number(a.kind === 'folder') ||
    a.name.localeCompare(b.name, undefined, { numeric: true }),
  )
}

/**
 * Owns project registration, watch notifications, and scoped filesystem operations.
 */
export class Workspaces {
  private registry: Registry = { projects: [], last: null, restore: true }
  private active?: Active
  private watcher?: FSWatcher
  private projectSearch?: ProjectSearchIndex
  private refreshTimer?: ReturnType<typeof setTimeout>
  private readonly storage: string
  private readonly notify: (token: string) => void
  private readonly onSearchChange?: (token?: string) => void

  /**
   * Sets the registry location and the callback for coalesced filesystem events.
   */
  constructor(storage: string, notify: (token: string) => void, onSearchChange?: (token?: string) => void) {
    this.storage = storage
    this.notify = notify
    this.onSearchChange = onSearchChange
  }

  /**
   * Loads the registry and restores the last available project when enabled.
   */
  async initialize() {
    await mkdir(this.storage, { recursive: true })
    this.registry = await WorkspaceFiles.loadJson(this.registryFile, this.registry)
    if (this.registry.restore && this.registry.last) {
      const last = this.registry.projects.find((project) => project.id === this.registry.last)
      if (last && await this.available(last)) await this.activate(last.id)
    }
  }

  /**
   * Returns the registry file in the application data directory.
   */
  private get registryFile() {
    return path.join(this.storage, 'projects.json')
  }

  /**
   * Commits new registry contents before replacing the in-memory registry.
   */
  private async updateRegistry(registry: Registry) {
    await WorkspaceFiles.atomicWrite(this.registryFile, JSON.stringify(registry, null, 2) + '\n')
    this.registry = registry
  }

  /**
   * Finds a registry entry or rejects an unknown project ID.
   */
  private project(id: string) {
    const project = this.registry.projects.find((item) => item.id === id)
    if (!project) throw new Error('This project is no longer registered.')
    return project
  }

  /**
   * Revalidates the canonical identity of a registered root.
   */
  private async checkedRoot(project: Project) {
    const root = await WorkspaceFiles.canonicalFolder(project.root)
    if (!WorkspaceFiles.samePath(root, project.root)) throw new Error('The project path changed. Locate the folder again.')
    return root
  }

  /**
   * Reports whether a project root is still accessible.
   */
  private async available(project: Project) {
    try {
      await this.checkedRoot(project)
      return true
    } catch {
      return false
    }
  }

  /**
   * Scans the active workspace, or returns an empty list for a standalone document.
   */
  private async tree() {
    const active = this.active
    if (!active || !('project' in active.scope)) return []
    if (!await this.available(active.scope.project)) return []
    try {
      return await scan(await this.checkedRoot(active.scope.project))
    } catch (error) {
      if (WorkspaceFiles.hasCode(error, 'ENOENT', 'ENOTDIR', 'EACCES', 'EPERM')) return []
      throw error
    }
  }

  /**
   * Returns project availability, active session identity, and current entries.
   */
  async snapshot() {
    const active = this.active
    const projects = await Promise.all(this.registry.projects.map(async (project) => ({
      ...project, available: await this.available(project),
    })))
    return {
      projects: projects.sort((a, b) => b.openedAt - a.openedAt),
      restore: this.registry.restore,
      active: active ? {
        token: active.token,
        projectId: 'project' in active.scope ? active.scope.project.id : null,
        title: 'project' in active.scope ? active.scope.project.name : path.basename(active.scope.file),
      } : null,
      entries: await this.tree(),
    }
  }

  /**
   * Opens a registered root and records the last-open timestamp.
   */
  async activate(id: string) {
    const project = this.project(id)
    await this.checkedRoot(project)
    const updated = { ...project, openedAt: Date.now() }
    await this.updateRegistry({
      ...this.registry, last: id,
      projects: this.registry.projects.map((item) => item.id === id ? updated : item),
    })
    this.setActive({ project: updated })
  }

  /**
   * Opens an existing canonical project or registers the selected folder.
   */
  async openFolder(selected: string) {
    const root = await WorkspaceFiles.canonicalFolder(selected)
    const existing = this.registry.projects.find((item) => WorkspaceFiles.samePath(item.root, root))
    if (existing) {
      await this.activate(existing.id)
      return
    }
    const project = { id: randomUUID(), root, name: path.basename(root) || root, openedAt: Date.now() }
    await this.updateRegistry({
      ...this.registry, last: project.id, projects: [...this.registry.projects, project],
    })
    this.setActive({ project })
  }

  /**
   * Creates a folder under the selected parent or registers an empty folder.
   */
  async createProject(selected: string, name: string) {
    const folder = await WorkspaceFiles.canonicalFolder(selected)
    if (!name) {
      if ((await readdir(folder)).length !== 0) throw new Error('Select an empty folder.')
      await this.openFolder(folder)
      return
    }
    WorkspaceFiles.validateName(name)
    const target = path.join(folder, name)
    await mkdir(target)
    await this.openFolder(target)
  }

  /**
   * Opens a single Markdown file without adding its parent to the registry.
   */
  async openFile(selected: string) {
    const file = await realpath(selected)
    if (!WorkspaceFiles.isMarkdown(path.basename(file)) || !(await lstat(file)).isFile()) {
      throw new Error('Select a Markdown file.')
    }
    await access(file)
    if (this.registry.last) await this.updateRegistry({ ...this.registry, last: null })
    this.setActive({ file })
  }

  /**
   * Clears the active scope and the last-project startup preference.
   */
  async close() {
    await this.updateRegistry({ ...this.registry, last: null })
    this.setActive(undefined)
  }

  /**
   * Persists whether to reopen the last project at startup.
   */
  async setRestore(restore: boolean) {
    await this.updateRegistry({ ...this.registry, restore })
  }

  /**
   * Changes a display label without renaming the project directory.
   */
  async renameProject(id: string, name: string) {
    const project = this.project(id)
    if (!name.trim()) throw new Error('Enter a project name.')
    const updated = { ...project, name: name.trim() }
    await this.updateRegistry({
      ...this.registry, projects: this.registry.projects.map((item) => item.id === id ? updated : item),
    })
    if (this.active && 'project' in this.active.scope && this.active.scope.project.id === id) {
      this.active.scope.project = updated
    }
  }

  /**
   * Rebinds an unavailable inactive project to a user-selected root.
   */
  async recoverProject(id: string, selected: string) {
    const project = this.project(id)
    if (this.active && 'project' in this.active.scope && this.active.scope.project.id === id) {
      throw new Error('Close the active project before changing its path.')
    }
    const root = await WorkspaceFiles.canonicalFolder(selected)
    if (this.registry.projects.some((item) => item.id !== id && WorkspaceFiles.samePath(item.root, root))) {
      throw new Error('That folder is already registered as another project.')
    }
    await this.updateRegistry({
      ...this.registry, projects: this.registry.projects.map((item) => item.id === id ? { ...project, root } : item),
    })
  }

  /**
   * Removes a registry entry and stops its watcher without deleting files.
   */
  async removeProject(id: string) {
    this.project(id)
    await this.updateRegistry({
      ...this.registry,
      last: this.registry.last === id ? null : this.registry.last,
      projects: this.registry.projects.filter((item) => item.id !== id),
    })
    if (this.active && 'project' in this.active.scope && this.active.scope.project.id === id) {
      this.setActive(undefined)
    }
  }

  /**
   * Returns the verified root for opening in the system file browser.
   */
  revealPath(id: string) {
    return this.checkedRoot(this.project(id))
  }

  /**
   * Rejects commands carrying a stale workspace token.
   */
  checkSession(token: string) {
    if (!this.active || this.active.token !== token) throw new Error('This workspace session has ended.')
    return this.active.scope
  }

  /**
   * Requires a current folder project for search and index operations.
   */
  searchScope(token: string) {
    const scope = this.checkSession(token)
    if (!('project' in scope)) throw new Error('Open a folder to search its contents.')
    return scope.project
  }

  /**
   * Returns the current project's Markdown entries for vector indexing.
   */
  async searchEntries(token: string) {
    await this.checkedRoot(this.searchScope(token))
    const entries = await this.tree()
    this.searchScope(token)
    return Navigation.rows(entries).map(({ entry }) => entry).filter((entry) => entry.kind === 'file')
  }

  /**
   * Reads a verified document for indexing without touching the editor or recent files.
   */
  async searchDocument(token: string, relative: string): Promise<DocumentData | null> {
    this.searchScope(token)
    const file = await this.documentPath(token, relative)
    const document = await SearchDocuments.read(file)
    this.searchScope(token)
    if (!document || document.cached) return null
    return { path: relative, name: path.basename(file), source: document.source, revision: WorkspaceFiles.hash(document.bytes) }
  }

  /**
   * Searches saved Markdown in the active project only.
   */
  async searchProject(token: string, query: string) {
    const scope = this.checkSession(token)
    if (!('project' in scope) || !this.projectSearch) throw new Error('Open a folder to search its contents.')
    if (query.length > searchQueryLimit) throw new Error('The search query is too long.')
    const search = this.projectSearch
    await this.checkedRoot(scope.project)
    this.checkSession(token)
    if (!this.watcher) search.invalidate()
    const results = await search.search(query)
    this.checkSession(token)
    return results
  }

  /**
   * Revalidates the index after a project file changes.
   */
  invalidateSearch() {
    this.projectSearch?.invalidate()
    if (this.projectSearch && this.active) this.onSearchChange?.(this.active.token)
  }

  /**
   * Replaces the current watcher and starts one for the new scope.
   */
  private setActive(scope: Active['scope'] | undefined) {
    this.onSearchChange?.()
    clearTimeout(this.refreshTimer)
    this.watcher?.close()
    this.watcher = undefined
    this.projectSearch = undefined
    this.active = scope ? { token: randomUUID(), scope } : undefined
    if (!this.active || !scope) return

    const { token } = this.active
    const folder = 'project' in scope
    if (folder) {
      this.projectSearch = new ProjectSearchIndex(
        () => {
          this.checkSession(token)
          return this.tree()
        },
        (relative) => this.workspacePath(token, relative),
      )
    }
    /**
     * Coalesces filesystem events and sends only notifications for the active session.
     */
    const changed = () => {
      if (this.active?.token !== token) return
      this.invalidateSearch()
      clearTimeout(this.refreshTimer)
      this.refreshTimer = setTimeout(() => {
        if (this.active?.token === token) this.notify(token)
      }, 120)
    }
    try {
      this.watcher = watch(folder ? scope.project.root : path.dirname(scope.file), {
        recursive: folder, persistent: false,
      }, (_event, file) => {
        if (folder || !file || String(file) === path.basename(scope.file)) changed()
      })
      this.watcher.on('error', () => {
        if (this.active?.token !== token) return
        this.watcher?.close()
        this.watcher = undefined
        changed()
      })
    } catch {
      changed()
    }
  }

  /**
   * Stops filesystem notifications and releases the active scope.
   */
  dispose() {
    this.setActive(undefined)
  }

  /**
   * Restores persisted state for a registered project or the active standalone file.
   */
  async readSession(token: string) {
    const scope = this.checkSession(token)
    if (!('project' in scope)) return { ...blankSession(), document: path.basename(scope.file) }
    return WorkspaceFiles.loadJson(this.sessionFile(scope.project.id), blankSession())
  }

  /**
   * Writes session metadata to the application data directory.
   */
  async saveSession(token: string, session: Session) {
    const scope = this.checkSession(token)
    if (!('project' in scope)) return
    const file = this.sessionFile(scope.project.id)
    await mkdir(path.dirname(file), { recursive: true })
    await WorkspaceFiles.atomicWrite(file, JSON.stringify(session, null, 2) + '\n')
  }

  /**
   * Returns the state file for a registered project.
   */
  private sessionFile(id: string) {
    return path.join(this.storage, 'projects', id, 'session.json')
  }

  /**
   * Resolves an existing path under a validated project root and rejects symlinks.
   */
  private async workspacePath(token: string, relative: string) {
    const scope = this.checkSession(token)
    if (!('project' in scope)) throw new Error('Open a folder to manage its contents.')
    let current = await this.checkedRoot(scope.project)
    if (relative === '') return current
    for (const part of relative.split('/')) {
      if (!part || part === '.' || part === '..' || /[\\:\p{Cc}]/u.test(part)) {
        throw new Error('Invalid workspace path.')
      }
      current = path.join(current, part)
      if ((await lstat(current)).isSymbolicLink()) throw new Error('Symbolic links are outside this workspace view.')
    }
    if (!WorkspaceFiles.samePath(current, await realpath(current))) throw new Error('The workspace path changed.')
    return current
  }

  /**
   * Verifies Markdown extension and access within the current filesystem scope.
   */
  private async documentPath(token: string, relative: string) {
    const scope = this.checkSession(token)
    if (!WorkspaceFiles.isMarkdown(relative)) throw new Error('Select a Markdown file.')
    if ('project' in scope) return this.workspacePath(token, relative)
    if (relative !== path.basename(scope.file) || !WorkspaceFiles.samePath(scope.file, await realpath(scope.file))) {
      throw new Error('The file is outside the current session.')
    }
    return scope.file
  }

  /**
   * Reads UTF-8 text and hashes the original file bytes for conflict checks.
   */
  async readDocument(token: string, relative: string): Promise<DocumentData> {
    const file = await this.documentPath(token, relative)
    if (!(await lstat(file)).isFile()) throw new Error('Select a Markdown file.')
    const bytes = await readFile(file)
    let source: string
    try {
      source = decode.decode(bytes)
    } catch {
      throw new Error('This document is not valid UTF-8.')
    }
    return { path: relative, name: path.basename(file), source, revision: WorkspaceFiles.hash(bytes) }
  }

  /**
   * Reads the file or returns null when it has been removed.
   */
  async currentDocument(token: string, relative: string) {
    try {
      return await this.readDocument(token, relative)
    } catch (error) {
      if (WorkspaceFiles.hasCode(error, 'ENOENT', 'ENOTDIR')) return null
      throw error
    }
  }

  /**
   * Replaces the file only if its revision still matches. Returns the current version on conflict.
   */
  async saveDocument(token: string, relative: string, expected: string, source: string) {
    const current = await this.currentDocument(token, relative)
    if (current?.revision !== expected) return { saved: false as const, current }
    if (current.source === source) return { saved: true as const, document: current }
    const file = await this.documentPath(token, relative)
    let latest: DocumentData | null = current
    const replaced = await WorkspaceFiles.atomicWrite(file, source, async () => {
      latest = await this.currentDocument(token, relative)
      return latest?.revision === expected
    }, (await stat(file)).mode & 0o777)
    if (!replaced) return { saved: false as const, current: latest }
    this.invalidateSearch()
    return {
      saved: true as const,
      document: { ...current, source, revision: WorkspaceFiles.hash(Buffer.from(source, 'utf8')) },
    }
  }

  /**
   * Creates a new Markdown file without overwriting an existing path.
   */
  async saveCopy(selected: string, source: string) {
    if (!WorkspaceFiles.isMarkdown(selected)) throw new Error('Use a .md or .markdown extension.')
    await writeFile(selected, source, { flag: 'wx', encoding: 'utf8' })
    this.invalidateSearch()
  }

  /**
   * Returns a verified existing file path within the current workspace.
   */
  async attachment(token: string, relative: string) {
    if (!relative) throw new Error('Select a local attachment.')
    const file = await this.workspacePath(token, relative)
    if (!(await lstat(file)).isFile()) throw new Error('The local attachment is unavailable.')
    return file
  }

  /**
   * Creates a new Markdown file or directory under an allowed parent.
   */
  async createEntry(token: string, parent: string, name: string, kind: 'folder' | 'file') {
    WorkspaceFiles.validateName(name)
    if (kind === 'file' && !WorkspaceFiles.isMarkdown(name)) throw new Error('Use a .md or .markdown extension.')
    const folder = await this.workspacePath(token, parent)
    const target = path.join(folder, name)
    if (kind === 'folder') await mkdir(target)
    else await writeFile(target, '', { flag: 'wx' })
    this.invalidateSearch()
    return parent ? `${parent}/${name}` : name
  }

  /**
   * Moves a file or directory within the workspace without overwriting a destination.
   */
  async moveEntry(token: string, relative: string, parent: string, name: string) {
    WorkspaceFiles.validateName(name)
    const entry = await this.entry(token, relative)
    if (entry.stats.isFile() && !WorkspaceFiles.isMarkdown(name)) throw new Error('Use a .md or .markdown extension.')
    const folder = await this.workspacePath(token, parent)
    const destination = path.join(folder, name)
    if (entry.file === destination) return relative
    if (entry.stats.isDirectory()) {
      const nested = path.relative(entry.file, folder)
      if (!nested || (!path.isAbsolute(nested) && nested !== '..' && !nested.startsWith(`..${path.sep}`))) {
        throw new Error('A folder cannot be moved inside itself.')
      }
    }
    if (process.platform !== 'win32' || !WorkspaceFiles.samePath(entry.file, destination)) await WorkspaceFiles.absent(destination)
    await rename(entry.file, destination)
    this.invalidateSearch()
    return parent ? `${parent}/${name}` : name
  }

  /**
   * Validates a mutable tree item and rejects attempts to act on the root.
   */
  async entry(token: string, relative: string) {
    if (!relative) throw new Error('The project root cannot be changed here.')
    const file = await this.workspacePath(token, relative)
    const stats = await lstat(file)
    if (!stats.isDirectory() && !(stats.isFile() && WorkspaceFiles.isMarkdown(file))) throw new Error('Invalid workspace entry.')
    return { file, stats }
  }

  /**
   * Permanently deletes an entry. The caller must ask for confirmation first.
   */
  async permanentlyDelete(token: string, relative: string) {
    const entry = await this.entry(token, relative)
    await rm(entry.file, { recursive: entry.stats.isDirectory() })
    this.invalidateSearch()
  }
}

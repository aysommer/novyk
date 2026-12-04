import { createHash, randomUUID } from 'node:crypto'
import { watch, type FSWatcher } from 'node:fs'
import {
  access, chmod, lstat, mkdir, open, readFile, readdir, realpath, rename, rm, stat, unlink, writeFile,
} from 'node:fs/promises'
import path from 'node:path'

export interface Project {
  id: string
  name: string
  root: string
  openedAt: number
}

export interface Session {
  document: string | null
  expanded: string[]
  scroll: number
}

interface Registry {
  projects: Project[]
  last: string | null
  restore: boolean
}

export interface Entry {
  name: string
  path: string
  kind: 'folder' | 'file'
  children?: Entry[]
}

export interface DocumentData {
  path: string
  name: string
  source: string
  revision: string
}

type Active = {
  token: string
  scope: { project: Project } | { file: string }
}

const blankSession = (): Session => ({ document: null, expanded: [], scroll: 0 })
const hash = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex')
const isMarkdown = (name: string) => /\.(md|markdown)$/i.test(name)
const decode = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true })

export function hasCode(error: unknown, ...codes: string[]) {
  return typeof error === 'object' && error !== null && 'code' in error &&
    typeof error.code === 'string' && codes.includes(error.code)
}

function validateName(name: string) {
  if (
    !name || name === '.' || name === '..' || /[<>:"/\\|?*\p{Cc}]/u.test(name) ||
    /[. ]$/.test(name) || /^(con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(?:\.|$)/i.test(name)
  ) {
    throw new Error('Enter a valid file or folder name.')
  }
}

function samePath(a: string, b: string) {
  return path.relative(a, b) === ''
}

async function canonicalFolder(folder: string) {
  const full = await realpath(folder)
  if (!(await stat(full)).isDirectory()) throw new Error('Select a folder.')
  await access(full)
  return full
}

async function absent(target: string) {
  try {
    await lstat(target)
  } catch (error) {
    if (hasCode(error, 'ENOENT')) return
    throw error
  }
  throw new Error('A file or folder with that name already exists.')
}

async function atomicWrite(
  destination: string,
  contents: string,
  beforeReplace: () => Promise<boolean> = async () => true,
  mode = 0o600,
) {
  const temp = path.join(path.dirname(destination), `.novyk-${randomUUID()}.tmp`)
  const file = await open(temp, 'wx', mode)
  try {
    try {
      await file.writeFile(contents, 'utf8')
      await file.sync()
    } finally {
      await file.close()
    }
    await chmod(temp, mode)
    if (!(await beforeReplace())) return false
    await rename(temp, destination)
    return true
  } finally {
    await unlink(temp).catch((error: unknown) => {
      if (!hasCode(error, 'ENOENT')) throw error
    })
  }
}

async function loadJson<T>(file: string, initial: T): Promise<T> {
  try {
    return JSON.parse(await readFile(file, 'utf8')) as T
  } catch (error) {
    if (hasCode(error, 'ENOENT')) return initial
    throw error
  }
}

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
        if (hasCode(error, 'EACCES', 'EPERM', 'ENOENT', 'ENOTDIR')) {
          return { name: entry.name, path: item, kind: 'folder', children: [] }
        }
        throw error
      }
    }
    if (entry.isFile() && isMarkdown(entry.name)) return { name: entry.name, path: item, kind: 'file' }
    return null
  }))
  return entries.filter((entry) => entry !== null).sort((a, b) =>
    Number(b.kind === 'folder') - Number(a.kind === 'folder') ||
    a.name.localeCompare(b.name, undefined, { numeric: true }),
  )
}

export class Workspaces {
  private registry: Registry = { projects: [], last: null, restore: true }
  private active?: Active
  private watcher?: FSWatcher
  private refreshTimer?: ReturnType<typeof setTimeout>
  private readonly storage: string
  private readonly notify: (token: string) => void

  constructor(storage: string, notify: (token: string) => void) {
    this.storage = storage
    this.notify = notify
  }

  async initialize() {
    await mkdir(this.storage, { recursive: true })
    this.registry = await loadJson(this.registryFile, this.registry)
    if (this.registry.restore && this.registry.last) {
      const last = this.registry.projects.find((project) => project.id === this.registry.last)
      if (last && await this.available(last)) await this.activate(last.id)
    }
  }

  private get registryFile() {
    return path.join(this.storage, 'projects.json')
  }

  private async updateRegistry(registry: Registry) {
    await atomicWrite(this.registryFile, JSON.stringify(registry, null, 2) + '\n')
    this.registry = registry
  }

  private project(id: string) {
    const project = this.registry.projects.find((item) => item.id === id)
    if (!project) throw new Error('This project is no longer registered.')
    return project
  }

  private async checkedRoot(project: Project) {
    const root = await canonicalFolder(project.root)
    if (!samePath(root, project.root)) throw new Error('The project path changed. Locate the folder again.')
    return root
  }

  private async available(project: Project) {
    try {
      await this.checkedRoot(project)
      return true
    } catch {
      return false
    }
  }

  private async tree() {
    const active = this.active
    if (!active || !('project' in active.scope)) return []
    if (!await this.available(active.scope.project)) return []
    try {
      return await scan(await this.checkedRoot(active.scope.project))
    } catch (error) {
      if (hasCode(error, 'ENOENT', 'ENOTDIR', 'EACCES', 'EPERM')) return []
      throw error
    }
  }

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

  async openFolder(selected: string) {
    const root = await canonicalFolder(selected)
    const existing = this.registry.projects.find((item) => samePath(item.root, root))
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

  async createProject(selected: string, name: string) {
    const folder = await canonicalFolder(selected)
    if (!name) {
      if ((await readdir(folder)).length !== 0) throw new Error('Select an empty folder.')
      await this.openFolder(folder)
      return
    }
    validateName(name)
    const target = path.join(folder, name)
    await mkdir(target)
    await this.openFolder(target)
  }

  async openFile(selected: string) {
    const file = await realpath(selected)
    if (!isMarkdown(path.basename(file)) || !(await lstat(file)).isFile()) {
      throw new Error('Select a Markdown file.')
    }
    await access(file)
    if (this.registry.last) await this.updateRegistry({ ...this.registry, last: null })
    this.setActive({ file })
  }

  async close() {
    await this.updateRegistry({ ...this.registry, last: null })
    this.setActive(undefined)
  }

  async setRestore(restore: boolean) {
    await this.updateRegistry({ ...this.registry, restore })
  }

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

  async recoverProject(id: string, selected: string) {
    const project = this.project(id)
    if (this.active && 'project' in this.active.scope && this.active.scope.project.id === id) {
      throw new Error('Close the active project before changing its path.')
    }
    const root = await canonicalFolder(selected)
    if (this.registry.projects.some((item) => item.id !== id && samePath(item.root, root))) {
      throw new Error('That folder is already registered as another project.')
    }
    await this.updateRegistry({
      ...this.registry, projects: this.registry.projects.map((item) => item.id === id ? { ...project, root } : item),
    })
  }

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

  revealPath(id: string) {
    return this.checkedRoot(this.project(id))
  }

  checkSession(token: string) {
    if (!this.active || this.active.token !== token) throw new Error('This workspace session has ended.')
    return this.active.scope
  }

  private setActive(scope: Active['scope'] | undefined) {
    clearTimeout(this.refreshTimer)
    this.watcher?.close()
    this.watcher = undefined
    this.active = scope ? { token: randomUUID(), scope } : undefined
    if (!this.active || !scope) return

    const { token } = this.active
    const folder = 'project' in scope
    const changed = () => {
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
      this.watcher.on('error', changed)
    } catch {
      changed()
    }
  }

  dispose() {
    this.setActive(undefined)
  }

  async readSession(token: string) {
    const scope = this.checkSession(token)
    if (!('project' in scope)) return { ...blankSession(), document: path.basename(scope.file) }
    return loadJson(this.sessionFile(scope.project.id), blankSession())
  }

  async saveSession(token: string, session: Session) {
    const scope = this.checkSession(token)
    if (!('project' in scope)) return
    const file = this.sessionFile(scope.project.id)
    await mkdir(path.dirname(file), { recursive: true })
    await atomicWrite(file, JSON.stringify(session, null, 2) + '\n')
  }

  private sessionFile(id: string) {
    return path.join(this.storage, 'projects', id, 'session.json')
  }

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
    if (!samePath(current, await realpath(current))) throw new Error('The workspace path changed.')
    return current
  }

  private async documentPath(token: string, relative: string) {
    const scope = this.checkSession(token)
    if (!isMarkdown(relative)) throw new Error('Select a Markdown file.')
    if ('project' in scope) return this.workspacePath(token, relative)
    if (relative !== path.basename(scope.file) || !samePath(scope.file, await realpath(scope.file))) {
      throw new Error('The file is outside the current session.')
    }
    return scope.file
  }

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
    return { path: relative, name: path.basename(file), source, revision: hash(bytes) }
  }

  async currentDocument(token: string, relative: string) {
    try {
      return await this.readDocument(token, relative)
    } catch (error) {
      if (hasCode(error, 'ENOENT', 'ENOTDIR')) return null
      throw error
    }
  }

  async saveDocument(token: string, relative: string, expected: string, source: string) {
    const current = await this.currentDocument(token, relative)
    if (current?.revision !== expected) return { saved: false as const, current }
    if (current.source === source) return { saved: true as const, document: current }
    const file = await this.documentPath(token, relative)
    let latest: DocumentData | null = current
    const replaced = await atomicWrite(file, source, async () => {
      latest = await this.currentDocument(token, relative)
      return latest?.revision === expected
    }, (await stat(file)).mode & 0o777)
    if (!replaced) return { saved: false as const, current: latest }
    return {
      saved: true as const,
      document: { ...current, source, revision: hash(Buffer.from(source, 'utf8')) },
    }
  }

  async saveCopy(selected: string, source: string) {
    if (!isMarkdown(selected)) throw new Error('Use a .md or .markdown extension.')
    await writeFile(selected, source, { flag: 'wx', encoding: 'utf8' })
  }

  async attachment(token: string, relative: string) {
    if (!relative) throw new Error('Select a local attachment.')
    const file = await this.workspacePath(token, relative)
    if (!(await lstat(file)).isFile()) throw new Error('The local attachment is unavailable.')
    return file
  }

  async createEntry(token: string, parent: string, name: string, kind: 'folder' | 'file') {
    validateName(name)
    if (kind === 'file' && !isMarkdown(name)) throw new Error('Use a .md or .markdown extension.')
    const folder = await this.workspacePath(token, parent)
    const target = path.join(folder, name)
    if (kind === 'folder') await mkdir(target)
    else await writeFile(target, '', { flag: 'wx' })
    return parent ? `${parent}/${name}` : name
  }

  async moveEntry(token: string, relative: string, parent: string, name: string) {
    validateName(name)
    const entry = await this.entry(token, relative)
    if (entry.stats.isFile() && !isMarkdown(name)) throw new Error('Use a .md or .markdown extension.')
    const folder = await this.workspacePath(token, parent)
    const destination = path.join(folder, name)
    if (entry.file === destination) return relative
    if (entry.stats.isDirectory()) {
      const nested = path.relative(entry.file, folder)
      if (!nested || (!path.isAbsolute(nested) && nested !== '..' && !nested.startsWith(`..${path.sep}`))) {
        throw new Error('A folder cannot be moved inside itself.')
      }
    }
    if (process.platform !== 'win32' || !samePath(entry.file, destination)) await absent(destination)
    await rename(entry.file, destination)
    return parent ? `${parent}/${name}` : name
  }

  async entry(token: string, relative: string) {
    if (!relative) throw new Error('The project root cannot be changed here.')
    const file = await this.workspacePath(token, relative)
    const stats = await lstat(file)
    if (!stats.isDirectory() && !(stats.isFile() && isMarkdown(file))) throw new Error('Invalid workspace entry.')
    return { file, stats }
  }

  async permanentlyDelete(token: string, relative: string) {
    const entry = await this.entry(token, relative)
    await rm(entry.file, { recursive: entry.stats.isDirectory() })
  }
}

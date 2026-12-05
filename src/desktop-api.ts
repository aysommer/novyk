import { dialog, shell, type BrowserWindow } from 'electron'
import { open, readdir } from 'node:fs/promises'
import path from 'node:path'
import { type Workspaces } from './workspace'
import { WorkspaceFiles } from './shared/WorkspaceFiles'
import type { ProjectAiSearch } from './search/ProjectAiSearch'
import type { AiSearchMode } from './search/types'

/**
 * Validates a string argument from the renderer.
 */
const string = (value: unknown): value is string => typeof value === 'string'
/**
 * Validates a boolean argument from the renderer.
 */
const boolean = (value: unknown): value is boolean => typeof value === 'boolean'
/**
 * Checks that an IPC value is an array containing only strings.
 */
const strings = (value: unknown): value is string[] => Array.isArray(value) && value.every(string)
/**
 * Accepts a document path or null.
 */
const nullableString = (value: unknown): value is string | null => value === null || string(value)
/**
 * Checks that a scroll offset is finite and nonnegative.
 */
const scroll = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0
/**
 * Accepts the allowed file-tree entry kinds.
 */
const entryKind = (value: unknown): value is 'folder' | 'file' => value === 'folder' || value === 'file'
/**
 * Accepts the two ranking modes implemented by the AI process.
 */
const aiMode = (value: unknown): value is AiSearchMode => value === 'semantic' || value === 'hybrid'
const imageTypes = new Map([
  ['.png', 'image/png'], ['.jpg', 'image/jpeg'], ['.jpeg', 'image/jpeg'], ['.gif', 'image/gif'],
  ['.webp', 'image/webp'], ['.avif', 'image/avif'], ['.bmp', 'image/bmp'],
])
const attachments = new Set([...imageTypes.keys(), '.pdf', '.txt', '.csv', '.mp3', '.mp4', '.ogg', '.wav', '.webm'])
/**
 * Type guard for an individual IPC command argument.
 */
type Validator<T> = (value: unknown) => value is T

/**
 * Checks command arguments before passing them to the handler.
 */
function command<Args extends unknown[], Result>(
  validators: { [K in keyof Args]: Validator<Args[K]> },
  run: (...args: Args) => Result,
) {
  return {
    run,
    /**
     * Validates the entire payload before running the desktop handler.
     */
    dispatch(args: unknown[]) {
      if (args.length !== validators.length || !validators.every((validate, i) => validate(args[i]))) {
        throw new Error('Invalid desktop request.')
      }
      return run(...args as Args)
    },
  }
}

/**
 * Creates the commands exposed by the preload bridge.
 */
export function desktopCommands(workspaces: Workspaces, window: BrowserWindow, close: () => void, ai: ProjectAiSearch) {
  /**
   * Reads the current workspace and registry snapshot.
   */
  const snapshot = () => workspaces.snapshot()
  const filters = [{ name: 'Markdown', extensions: ['md', 'markdown'] }]
  /**
   * Prompts for a directory, optionally enabling folder creation in the picker.
   */
  async function pickFolder(title: string, allowCreation = false) {
    const { canceled, filePaths } = await dialog.showOpenDialog(window, {
      title,
      properties: allowCreation ? ['openDirectory', 'createDirectory'] : ['openDirectory'],
    })
    return canceled ? undefined : filePaths[0]
  }
  /**
   * Returns true only if the user picks the named action.
   */
  async function confirm(message: string, detail: string, action: string) {
    return (await dialog.showMessageBox(window, {
      type: 'warning', message, detail,
      buttons: ['Cancel', action], defaultId: 0, cancelId: 0,
    })).response === 1
  }

  return {
    snapshot: command([], snapshot),
    openFolder: command([], async () => {
      const folder = await pickFolder('Open project folder')
      if (!folder) return null
      await workspaces.openFolder(folder)
      return snapshot()
    }),
    createProject: command([string], async (name) => {
      const folder = await pickFolder(name ? 'Select the parent folder' : 'Select or create an empty project folder', true)
      if (!folder) return null
      await workspaces.createProject(folder, name)
      return snapshot()
    }),
    openFile: command([], async () => {
      const { filePaths } = await dialog.showOpenDialog(window, { properties: ['openFile'], filters })
      if (!filePaths[0]) return null
      await workspaces.openFile(filePaths[0])
      return snapshot()
    }),
    activate: command([string], async (id) => {
      await workspaces.activate(id)
      return snapshot()
    }),
    closeProject: command([], async () => {
      await workspaces.close()
      return snapshot()
    }),
    renameProject: command([string, string], async (id, name) => {
      await workspaces.renameProject(id, name)
      return snapshot()
    }),
    locateProject: command([string], async (id) => {
      const folder = await pickFolder('Locate project folder')
      if (folder) await workspaces.recoverProject(id, folder)
      return snapshot()
    }),
    removeProject: command([string], async (id) => {
      if (!await confirm('Remove this project from the list?', 'Its folder and files stay on disk.', 'Remove')) {
        return null
      }
      await workspaces.removeProject(id)
      return snapshot()
    }),
    revealProject: command([string], async (id) => {
      const error = await shell.openPath(await workspaces.revealPath(id))
      if (error) throw new Error(error)
    }),
    setRestore: command([boolean], async (value) => {
      await workspaces.setRestore(value)
      return snapshot()
    }),
    readSession: command([string], (token) => workspaces.readSession(token)),
    saveSession: command([string, nullableString, strings, scroll, scroll], (token, document, expanded, position, treeScroll) =>
      workspaces.saveSession(token, { document, expanded, scroll: position, treeScroll }),
    ),
    read: command([string, string], (token, relative) => workspaces.currentDocument(token, relative)),
    searchProject: command([string, string], (token, query) => workspaces.searchProject(token, query)),
    searchAi: command([string, string, aiMode], (token, query, mode) => ai.search(token, query, mode)),
    startAi: command([string], (token) => ai.start(token)),
    stopAi: command([string], (token) => {
      workspaces.searchScope(token)
      return ai.stop()
    }),
    rebuildAi: command([string], (token) => ai.rebuild(token)),
    clearAi: command([string], (token) => ai.clear(token)),
    chooseAiModel: command([string], async (token) => {
      workspaces.searchScope(token)
      const folder = await pickFolder('Choose the multilingual-e5-small model folder')
      if (folder) await ai.selectModel(token, folder)
    }),
    importAiDictionary: command([string], async (token) => {
      workspaces.searchScope(token)
      const { canceled, filePaths } = await dialog.showOpenDialog(window, {
        title: 'Import project synonyms', properties: ['openFile'], filters: [{ name: 'JSON', extensions: ['json'] }],
      })
      if (!canceled && filePaths[0]) await ai.importDictionary(token, filePaths[0])
    }),
    image: command([string, string], async (token, relative) => {
      const mime = imageTypes.get(path.extname(relative).toLowerCase())
      if (!mime) return null
      const handle = await open(await workspaces.attachment(token, relative), 'r')
      try {
        const stats = await handle.stat()
        if (!stats.isFile() || stats.size > 12 * 1024 * 1024) return null
        const bytes = Buffer.alloc(stats.size)
        const { bytesRead } = await handle.read(bytes, 0, bytes.length, 0)
        return 'data:' + mime + ';base64,' + bytes.subarray(0, bytesRead).toString('base64')
      } finally {
        await handle.close()
      }
    }),
    openAttachment: command([string, string], async (token, relative) => {
      if (!attachments.has(path.extname(relative).toLowerCase())) {
        throw new Error('This attachment type cannot be opened from novyk.')
      }
      const reason = await shell.openPath(await workspaces.attachment(token, relative))
      if (reason) throw new Error(reason)
    }),
    openExternal: command([string], async (href) => {
      const url = new URL(href)
      if (!['http:', 'https:', 'mailto:'].includes(url.protocol)) throw new Error('This link type is unavailable.')
      await shell.openExternal(url.href)
    }),
    save: command([string, string, string, string], (token, relative, revision, source) =>
      workspaces.saveDocument(token, relative, revision, source),
    ),
    saveCopy: command([string, string, string], async (token, name, source) => {
      workspaces.checkSession(token)
      const { filePath } = await dialog.showSaveDialog(window, {
        title: 'Save a copy', defaultPath: path.basename(name), filters,
      })
      if (!filePath) return false
      await workspaces.saveCopy(filePath, source)
      return true
    }),
    createEntry: command([string, string, string, entryKind], (token, parent, name, kind) =>
      workspaces.createEntry(token, parent, name, kind),
    ),
    moveEntry: command([string, string, string, string], async (token, relative, parent, name) => {
      await workspaces.entry(token, relative)
      if (!await confirm('Move or rename this item?', 'Relative links may stop working.', 'Continue')) return null
      return workspaces.moveEntry(token, relative, parent, name)
    }),
    deleteEntry: command([string, string], async (token, relative) => {
      const { file, stats } = await workspaces.entry(token, relative)
      const nonempty = stats.isDirectory() && (await readdir(file)).length > 0
      if (!await confirm(`Move “${path.basename(file)}” to the trash?`,
        nonempty ? 'This folder and all items inside it will be moved to the trash.' : '', 'Move to Trash')) return false
      const current = await workspaces.entry(token, relative)
      if (stats.ino !== current.stats.ino || stats.dev !== current.stats.dev ||
          stats.isDirectory() !== current.stats.isDirectory() ||
          (stats.isDirectory() && !nonempty && (await readdir(file)).length > 0)) {
        throw new Error('This item changed. Review it and try again.')
      }
      try {
        await shell.trashItem(file)
        workspaces.invalidateSearch()
        return true
      } catch (error) {
        if (WorkspaceFiles.hasCode(error, 'ENOENT', 'EACCES', 'EPERM')) throw error
      }
      if (!await confirm('Trash is unavailable. Delete permanently?',
        'The selected item and any contents will be permanently deleted.', 'Delete Permanently')) return false
      const latest = await workspaces.entry(token, relative)
      if (current.stats.ino !== latest.stats.ino || current.stats.dev !== latest.stats.dev ||
          current.stats.isDirectory() !== latest.stats.isDirectory()) {
        throw new Error('This item changed. Review it and try again.')
      }
      await workspaces.permanentlyDelete(token, relative)
      return true
    }),
    unsaved: command([string], async (name) => {
      const { response } = await dialog.showMessageBox(window, {
        type: 'warning', message: `Save changes to “${name}”?`,
        buttons: ['Save', 'Discard', 'Cancel'], defaultId: 0, cancelId: 2,
      })
      return response === 0 ? 'save' as const : response === 1 ? 'discard' as const : 'cancel' as const
    }),
    finishClose: command([], close),
  }
}

/**
 * Map of desktop command names to their validated handlers.
 */
export type DesktopCommands = ReturnType<typeof desktopCommands>

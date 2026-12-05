import { createHash, randomUUID } from 'node:crypto'
import { access, chmod, lstat, open, readFile, realpath, rename, stat, unlink } from 'node:fs/promises'
import path from 'node:path'

/**
 * Filesystem and persistence helpers shared by Electron's workspace operations.
 */
export class WorkspaceFiles {
  /**
   * Returns the SHA-256 revision for the exact bytes on disk.
   */
  static hash(bytes: Uint8Array) { return createHash('sha256').update(bytes).digest('hex') }
  /**
   * Recognizes both supported Markdown file extensions.
   */
  static isMarkdown(name: string) { return /\.(md|markdown)$/i.test(name) }

  /**
   * Tests filesystem error codes without assuming a particular error shape.
   */
  static hasCode(error: unknown, ...codes: string[]) {
    return typeof error === 'object' && error !== null && 'code' in error &&
      typeof error.code === 'string' && codes.includes(error.code)
  }

  /**
   * Rejects reserved, nonportable, or path-like file names.
   */
  static validateName(name: string) {
    if (
      !name || name === '.' || name === '..' || /[<>:"/\\|?*\p{Cc}]/u.test(name) ||
      /[. ]$/.test(name) || /^(con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(?:\.|$)/i.test(name)
    ) {
      throw new Error('Enter a valid file or folder name.')
    }
  }

  /**
   * Compares normalized paths using the current platform semantics.
   */
  static samePath(a: string, b: string) {
    return path.relative(a, b) === ''
  }

  /**
   * Resolves an existing accessible directory to its canonical path.
   */
  static async canonicalFolder(folder: string) {
    const full = await realpath(folder)
    if (!(await stat(full)).isDirectory()) throw new Error('Select a folder.')
    await access(full)
    return full
  }

  /**
   * Rejects a destination that already exists, including dangling links.
   */
  static async absent(target: string) {
    try {
      await lstat(target)
    } catch (error) {
      if (WorkspaceFiles.hasCode(error, 'ENOENT')) return
      throw error
    }
    throw new Error('A file or folder with that name already exists.')
  }

  /**
   * Syncs a temporary sibling and conditionally replaces the destination.
   */
  static async atomicWrite(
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
        if (!WorkspaceFiles.hasCode(error, 'ENOENT')) throw error
      })
    }
  }

  /**
   * Reads persisted JSON or returns an initial value when the file is absent.
   */
  static async loadJson<T>(file: string, initial: T): Promise<T> {
    try {
      return JSON.parse(await readFile(file, 'utf8')) as T
    } catch (error) {
      if (WorkspaceFiles.hasCode(error, 'ENOENT')) return initial
      throw error
    }
  }
}

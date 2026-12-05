import { constants } from 'node:fs'
import { lstat, open, realpath } from 'node:fs/promises'
import { WorkspaceFiles } from '../shared/WorkspaceFiles.ts'

const decode = new TextDecoder('utf-8', { fatal: true })
const flags = process.platform === 'win32'
  ? constants.O_RDONLY
  : constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK

/**
 * Reads saved text only after checking that the opened file is still the resolved regular file.
 */
export class SearchDocuments {
  /**
   * Returns a file version and its bytes, or just the version when the caller already has it.
   */
  static async read(file: string, cachedStamp?: string) {
    const stats = await lstat(file, { bigint: true })
    if (!stats.isFile()) return null
    const stamp = [stats.dev, stats.ino, stats.size, stats.mtimeNs, stats.ctimeNs].join(':')
    if (cachedStamp === stamp) return { stamp, cached: true as const }
    const handle = await open(file, flags)
    try {
      const opened = await handle.stat({ bigint: true })
      if (!opened.isFile() || opened.ino !== stats.ino || opened.dev !== stats.dev ||
          !WorkspaceFiles.samePath(file, await realpath(file))) return null
      const bytes = await handle.readFile()
      return { stamp, cached: false as const, source: decode.decode(bytes), bytes }
    } finally {
      await handle.close()
    }
  }
}

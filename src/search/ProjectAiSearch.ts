import { utilityProcess, type UtilityProcess } from 'electron'
import { mkdir, readFile, readdir, rm, stat } from 'node:fs/promises'
import path from 'node:path'
import { WorkspaceFiles } from '../shared/WorkspaceFiles'
import type { Workspaces } from '../workspace'
import { modelFiles, type AiOperation, type AiOperations, type AiReply } from './ai-protocol'
import { searchQueryLimit, type AiSearchMode, type AiStatus, type SearchHit } from './types'
import { SearchDictionary } from './SearchDictionary'

/**
 * Main-process state and pending requests for one isolated utility process.
 */
type Run = {
  token: string
  worker: UtilityProcess
  exited: Promise<void>
  requests: Map<number, { resolve: (value: unknown) => void; reject: (error: Error) => void }>
  generation: number
  ready: boolean
  loaded: boolean
  force: boolean
  index?: Promise<void>
  timer?: ReturnType<typeof setTimeout>
  queryNumber: number
  query?: Promise<unknown>
  dictionary: SearchDictionary
  summary?: AiStatus
}

const batchSize = 12

/**
 * Starts AI only on request, binds it to the active project, and owns its process lifetime.
 */
export class ProjectAiSearch {
  private current?: Run
  private stopping?: Promise<void>
  private sequence = 0

  /**
   * Receives scoped filesystem access, application storage, and a renderer status publisher.
   */
  constructor(
    private readonly workspaces: Workspaces,
    private readonly storage: string,
    private readonly workerFile: string,
    private readonly developmentModel: string | undefined,
    private readonly publish: (state: AiStatus) => void,
  ) {}

  /**
   * Persists the local model folder selected by the user.
   */
  async selectModel(token: string, folder: string) {
    this.workspaces.searchScope(token)
    if (this.current) throw new Error('Stop AI Mode before changing the model.')
    await this.checkModel(folder)
    this.workspaces.searchScope(token)
    await WorkspaceFiles.atomicWrite(this.modelPreference, JSON.stringify(folder))
    this.publish({ token, phase: 'off' })
  }

  /**
   * Import a local project glossary after validating its size and structure.
   */
  async importDictionary(token: string, file: string) {
    const project = this.workspaces.searchScope(token)
    if ((await stat(file)).size > 128 * 1024) throw new Error('The synonym file must be smaller than 128 KB.')
    const json = await readFile(file, 'utf8')
    let value: unknown
    try {
      value = JSON.parse(json)
    } catch {
      throw new Error('The synonym file is not valid JSON.')
    }
    const dictionary = new SearchDictionary(value)
    const destination = this.dictionaryFile(project.id)
    await mkdir(path.dirname(destination), { recursive: true })
    this.workspaces.searchScope(token)
    await WorkspaceFiles.atomicWrite(destination, JSON.stringify(dictionary))
    const run = this.current
    if (run?.token !== token) return
    run.dictionary = dictionary
    run.queryNumber++
    if (run.ready && run.summary) this.publish(run.summary)
  }

  /**
   * Loads the local model in a utility process after explicit user action.
   */
  async start(token: string) {
    this.workspaces.searchScope(token)
    await this.stopping
    const project = this.workspaces.searchScope(token)
    if (this.current) return
    this.publish({ token, phase: 'starting' })
    try {
      const model = await this.modelDirectory()
      const indexFile = this.indexFile(project.id)
      await mkdir(path.dirname(indexFile), { recursive: true })
      const directory = path.dirname(indexFile)
      const leftovers = (await readdir(directory)).filter((name) => /^\.novyk-[0-9a-f-]{36}\.tmp$/u.test(name))
      await Promise.all(leftovers.map((name) => rm(path.join(directory, name), { force: true })))
      const dictionary = new SearchDictionary(await WorkspaceFiles.loadJson(this.dictionaryFile(project.id), []))
      this.workspaces.searchScope(token)
      const worker = utilityProcess.fork(this.workerFile, [], {
        serviceName: 'novyk AI search',
        stdio: 'ignore',
        env: { ...process.env, ORT_DISABLE_TELEMETRY: '1' },
      })
      const exited = new Promise<void>((resolve) => worker.once('exit', () => resolve()))
      const run: Run = {
        token, worker, exited, requests: new Map(), generation: 0,
        loaded: false, ready: false, force: false, queryNumber: 0,
        dictionary,
      }
      this.current = run
      worker.on('message', (message: AiReply) => {
        const request = run.requests.get(message.id)
        if (!request) return
        run.requests.delete(message.id)
        if ('error' in message) request.reject(new Error(message.error))
        else request.resolve(message.result)
      })
      worker.once('exit', () => {
        this.rejectRequests(run)
        if (this.current !== run) return
        clearTimeout(run.timer)
        this.current = undefined
        this.publish({ token, phase: 'error', message: 'The local AI process stopped. Start AI Mode again.' })
      })
      void this.load(run, model, indexFile)
    } catch (error) {
      this.workspaces.searchScope(token)
      this.publish({ token, phase: 'error', message: ProjectAiSearch.message(error) })
    }
  }

  /**
   * Stops outstanding jobs and waits for the operating system to reclaim the model process.
   */
  async stop() {
    const run = this.current
    if (!run) return this.stopping
    this.current = undefined
    clearTimeout(run.timer)
    this.rejectRequests(run)
    this.publish({ token: run.token, phase: 'stopping' })
    this.stopping = run.exited.then(() => {
      this.stopping = undefined
      this.publish({ token: run.token, phase: 'off' })
    })
    if (!run.worker.kill()) run.worker.once('spawn', () => { run.worker.kill() })
    await this.stopping
  }

  /**
   * Cancels AI when its project closes, or schedules a refresh when saved files change.
   */
  invalidate(token?: string) {
    if (!token) {
      void this.stop()
      return
    }
    const run = this.current
    if (run?.token !== token) return
    run.generation++
    if (!run.loaded) return
    if (run.ready) this.publish({ token, phase: 'indexing' })
    run.ready = false
    clearTimeout(run.timer)
    if (!run.index) run.timer = setTimeout(() => this.scheduleIndex(run), 150)
  }

  /**
   * Recomputes every vector for the current project.
   */
  rebuild(token: string) {
    this.workspaces.searchScope(token)
    const run = this.current
    if (run?.token !== token) throw new Error('Start AI Mode before rebuilding its index.')
    run.force = true
    this.invalidate(token)
  }

  /**
   * Removes the project's saved vector index after its worker has exited.
   */
  async clear(token: string) {
    const project = this.workspaces.searchScope(token)
    await this.stop()
    this.workspaces.searchScope(token)
    await rm(this.indexFile(project.id), { force: true })
    this.publish({ token, phase: 'off' })
  }

  /**
   * Returns current semantic results and optionally fuses them with the lexical ranking.
   */
  async search(token: string, query: string, mode: AiSearchMode): Promise<SearchHit[]> {
    this.workspaces.searchScope(token)
    if (query.length > searchQueryLimit) throw new Error('The search query is too long.')
    const run = this.current
    if (!run?.ready || run.token !== token) return []
    const generation = run.generation
    const number = ++run.queryNumber
    await run.query?.catch(() => undefined)
    if (!this.isCurrentQuery(run, generation, number)) return []
    const search = this.request(run, 'find', query)
    run.query = search
    try {
      const semantic = await search
      if (!this.isCurrentQuery(run, generation, number)) return []
      if (mode === 'semantic') return semantic
      const lexical = await this.workspaces.searchProject(token, query)
      const alternatives = await Promise.all(run.dictionary.expand(query, searchQueryLimit).map((text) =>
        this.workspaces.searchProject(token, text),
      ))
      const exact = new Map(lexical.map((hit) => [hit.entry.path, hit]))
      for (const hit of alternatives.flat()) {
        if (!exact.has(hit.entry.path)) exact.set(hit.entry.path, hit)
      }
      return this.isCurrentQuery(run, generation, number) ? ProjectAiSearch.fuse(semantic, [...exact.values()]) : []
    } finally {
      if (run.query === search) run.query = undefined
    }
  }

  /**
   * Checks that an async search still belongs to the ready index and newest query.
   */
  private isCurrentQuery(run: Run, generation: number, number: number) {
    return this.current === run && run.ready && run.generation === generation && run.queryNumber === number
  }

  /**
   * Combines ranks with reciprocal rank fusion while retaining the best available excerpt.
   */
  private static fuse(semantic: SearchHit[], lexical: SearchHit[]) {
    const fused = new Map<string, { hit: SearchHit; score: number }>()
    for (const [hits, weight] of [[semantic, 0.6], [lexical, 0.4]] as const) {
      for (const [rank, hit] of hits.entries()) {
        const value = fused.get(hit.entry.path) ?? { hit, score: 0 }
        value.score += weight / (60 + rank + 1)
        fused.set(hit.entry.path, value)
      }
    }
    return [...fused.values()].sort((a, b) => b.score - a.score).map(({ hit }) => hit)
  }

  /**
   * Loads the model and starts the first indexing pass.
   */
  private async load(run: Run, model: string, indexFile: string) {
    try {
      await this.request(run, 'load', model, indexFile)
      if (this.current !== run) return
      run.loaded = true
      this.scheduleIndex(run)
    } catch (error) {
      await this.fail(run, error)
    }
  }

  /**
   * Keeps one indexing job active and retries an interrupted pass against the latest files.
   */
  private scheduleIndex(run: Run) {
    if (this.current !== run || run.index) return
    const generation = run.generation
    run.index = this.index(run, generation).catch((error) => this.fail(run, error)).finally(() => {
      run.index = undefined
      if (this.current === run && !run.ready && run.generation !== generation) this.scheduleIndex(run)
    })
  }

  /**
   * Streams verified files to the worker in batches and commits a complete snapshot.
   */
  private async index(run: Run, generation: number) {
    const started = Date.now()
    const { token } = run
    this.publish({ token, phase: 'indexing' })
    const entries = await this.workspaces.searchEntries(token)
    if (this.current !== run || run.generation !== generation) return
    const rebuild = run.force
    await this.request(run, 'begin', rebuild)
    let skipped = 0
    for (let offset = 0; offset < entries.length; offset += batchSize) {
      if (this.current !== run || run.generation !== generation) return
      const batch = entries.slice(offset, offset + batchSize)
      const documents = (await Promise.all(batch.map((entry) =>
        this.workspaces.searchDocument(token, entry.path).catch(() => null),
      ))).filter((item) => item !== null)
      if (this.current !== run || run.generation !== generation) return
      if (documents.length) await this.request(run, 'add', documents)
      if (this.current !== run || run.generation !== generation) return
      skipped += batch.length - documents.length
      this.publish({ token, phase: 'indexing', done: offset + batch.length, total: entries.length })
    }
    await this.request(run, 'commit')
    if (this.current !== run || run.generation !== generation) return
    run.force = false
    run.ready = true
    run.summary = { token, phase: 'ready', done: entries.length - skipped, total: entries.length, skipped, elapsedMs: Date.now() - started }
    this.publish(run.summary)
  }

  /**
   * Sends a correlated command and waits for the utility process reply.
   */
  private request<K extends AiOperation>(run: Run, operation: K, ...args: AiOperations[K]['args']): Promise<AiOperations[K]['result']> {
    return new Promise((resolve, reject) => {
      if (this.current !== run) {
        reject(new Error('AI Mode stopped.'))
        return
      }
      const id = ++this.sequence
      run.requests.set(id, { resolve: (value) => resolve(value as AiOperations[K]['result']), reject })
      try {
        run.worker.postMessage({ id, operation, args })
      } catch (error) {
        run.requests.delete(id)
        reject(error)
      }
    })
  }

  /**
   * Rejects requests that cannot complete once the process exits.
   */
  private rejectRequests(run: Run) {
    for (const request of run.requests.values()) request.reject(new Error('AI Mode stopped.'))
    run.requests.clear()
  }

  /**
   * Stops a failed worker and reports the failure for its project.
   */
  private async fail(run: Run, error: unknown) {
    if (this.current !== run) return
    await this.stop()
    try {
      this.workspaces.searchScope(run.token)
    } catch {
      return
    }
    if (!this.current) this.publish({ token: run.token, phase: 'error', message: ProjectAiSearch.message(error) })
  }

  /**
   * Finds the user's selected model or an existing model under the application data directory.
   */
  private async modelDirectory() {
    const selected = await WorkspaceFiles.loadJson<unknown>(this.modelPreference, null)
    const candidates = typeof selected === 'string'
      ? [selected]
      : [path.join(this.storage, 'models', 'multilingual-e5-small'), this.developmentModel]
    for (const folder of candidates) {
      if (folder && await this.checkModel(folder).then(() => true, () => false)) return folder
    }
    throw new Error('The local model is missing. Choose a multilingual-e5-small model folder.')
  }

  /**
   * Checks that the complete local model layout exists before launching the worker.
   */
  private async checkModel(folder: string) {
    const available = await Promise.all(modelFiles.map((name) =>
      stat(path.join(folder, name)).then((file) => file.isFile() && file.size > 0, () => false),
    ))
    if (available.includes(false)) throw new Error('Choose a folder containing the complete multilingual-e5-small model.')
  }

  /**
   * Returns the preference file for the user-selected model folder.
   */
  private get modelPreference() { return path.join(this.storage, 'ai-model.json') }

  /**
   * Stores each project's vector cache under the application data directory.
   */
  private indexFile(projectId: string) {
    return path.join(this.projectData(projectId), 'vectors', 'index.json')
  }

  /**
   * Returns the glossary path independently of the vector cache.
   */
  private dictionaryFile(projectId: string) {
    return path.join(this.projectData(projectId), 'synonyms.json')
  }

  /**
   * Derives a fixed application-owned directory from the project ID.
   */
  private projectData(projectId: string) {
    return path.join(this.storage, 'vector-indexes', WorkspaceFiles.hash(Buffer.from(projectId)))
  }

  /**
   * Provides a message without logging requests or document text.
   */
  private static message(error: unknown) {
    return error instanceof Error ? error.message : 'Local AI search failed.'
  }
}

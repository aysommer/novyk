import { useEffect, useEffectEvent, useRef, useState, type FormEvent } from 'react'
import { createRoot } from 'react-dom/client'
import { modes, Reader, SourceEditor, VisualEditor, type Mode, type VisualDraft } from './editor'
import type { CommandResult, MenuAction } from './contract'
import type { DocumentData, Entry } from './workspace'
import './style.css'

type Snapshot = CommandResult<'snapshot'>
type Project = Snapshot['projects'][number]
type PanelForm =
  | { kind: 'new-project' }
  | { kind: 'rename-project'; project: Project }
  | { kind: 'new-entry'; entryKind: 'file' | 'folder'; parent: string }
  | { kind: 'move-entry'; entry: Entry }

const desktop = window.novyk
const parentPath = (relative: string) => relative.split('/').slice(0, -1).join('/')
const isWithin = (relative: string, parent: string) =>
  relative === parent || relative.startsWith(parent + '/')
const errorText = (error: unknown) =>
  error instanceof Error ? error.message.replace(/^Error invoking remote method '[^']+': Error: /, '') : String(error)

function flatten(entries: Entry[]): Entry[] {
  return entries.flatMap((entry) => [entry, ...flatten(entry.children ?? [])])
}

function Tree({ entries, expanded, selected, activeDocument, onSelect }: {
  entries: Entry[]
  expanded: string[]
  selected: string | null
  activeDocument: string | null
  onSelect: (entry: Entry) => void
}) {
  return <ul className="tree">
    {entries.map((entry) => {
      const open = expanded.includes(entry.path)
      return <li key={entry.path}>
        <button className="tree-entry" aria-label={entry.name} aria-expanded={entry.kind === 'folder' ? open : undefined}
          aria-current={entry.path === activeDocument ? 'page' : undefined}
          data-selected={entry.path === selected} onClick={() => onSelect(entry)}>
          <span aria-hidden="true">{entry.kind === 'folder' ? open ? '▾' : '▸' : '·'}</span>
          {entry.name}
        </button>
        {entry.children && open && <Tree entries={entry.children} expanded={expanded}
          selected={selected} activeDocument={activeDocument} onSelect={onSelect} />}
      </li>
    })}
  </ul>
}

function EditForm({ form, folders, onSubmit, onCancel }: {
  form: PanelForm
  folders: Entry[]
  onSubmit: (name: string, folder: string) => Promise<boolean>
  onCancel: () => void
}) {
  const view = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = view.current
    dialog?.showModal()
    return () => { dialog?.close() }
  }, [])

  const [name, setName] = useState(form.kind === 'rename-project' ? form.project.name :
    form.kind === 'move-entry' ? form.entry.name : '')
  const [destination, setDestination] = useState(form.kind === 'move-entry' ? parentPath(form.entry.path) : '')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const title = form.kind === 'new-project' ? 'Create project' : form.kind === 'rename-project' ? 'Rename project' :
    form.kind === 'move-entry' ? 'Move or rename' : form.entryKind === 'file' ? 'New Markdown file' : 'New folder'

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (submitting) return
    setSubmitting(true)
    setError('')
    try {
      if (await onSubmit(name.trim(), destination)) onCancel()
    } catch (reason) {
      setError(errorText(reason))
    } finally {
      setSubmitting(false)
    }
  }

  return <dialog ref={view} onCancel={(event) => {
    event.preventDefault()
    if (!submitting) onCancel()
  }} aria-label={title}>
    <form onSubmit={submit}>
      <h2>{title}</h2>
      <label>Name <input autoFocus value={name} onChange={(event) => setName(event.target.value)}
        required={form.kind !== 'new-project'} disabled={submitting} /></label>
      {form.kind === 'new-project' && <p>Leave the name empty to use an existing empty folder.</p>}
      {form.kind === 'move-entry' && <label>Destination
        <select value={destination} onChange={(event) => setDestination(event.target.value)} disabled={submitting}>
          <option value="">Project root</option>
          {folders.filter((folder) => !isWithin(folder.path, form.entry.path)).map((folder) =>
            <option key={folder.path} value={folder.path}>{folder.path}</option>)}
        </select>
      </label>}
      {error && <p role="alert">{error}</p>}
      <div className="tools">
        <button type="button" onClick={onCancel} disabled={submitting}>Cancel</button>
        <button className="apply" disabled={submitting}>{form.kind === 'new-project' ? 'Choose folder' : 'Continue'}</button>
      </div>
    </form>
  </dialog>
}

function App() {
  const [workspace, setWorkspace] = useState<Snapshot | null>(null)
  const [document, setDocument] = useState<DocumentData | null>(null)
  const [source, setSource] = useState('')
  const [mode, setMode] = useState<Mode>('read')
  const [expanded, setExpanded] = useState<string[]>([])
  const [selected, setSelected] = useState<string | null>(null)
  const [manager, setManager] = useState(false)
  const [visualPending, setVisualPending] = useState(false)
  const [conflict, setConflict] = useState<{ current: DocumentData | null } | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [form, setForm] = useState<PanelForm | null>(null)
  const [note, setNote] = useState('')
  const running = useRef(false)
  const refreshing = useRef(false)
  const waiting = useRef<string | null>(null)
  const tokenRef = useRef<string | null>(null)
  const changeCounter = useRef(0)
  const pane = useRef<HTMLElement>(null)
  const visual = useRef<VisualDraft>(null)
  const active = workspace?.active
  const files = workspace?.entries ?? []
  const selectedEntry = flatten(files).find((entry) => entry.path === selected)
  const dirty = Boolean(document && (document.source !== source || visualPending))

  function setOpenFile(value: DocumentData | null, position = 0, resetMode = true) {
    setDocument(value)
    setSource(value?.source ?? '')
    if (resetMode) setMode('read')
    setVisualPending(false)
    setConflict(null)
    changeCounter.current++
    requestAnimationFrame(() => { if (pane.current) pane.current.scrollTop = position })
  }

  async function loadWorkspace(next: Snapshot) {
    tokenRef.current = next.active?.token ?? null
    if (!next.active) {
      setWorkspace(next)
      setExpanded([])
      setSelected(null)
      setOpenFile(null)
      return
    }

    const session = await desktop.call('readSession', next.active.token)
    const value = session.document ? await desktop.call('read', next.active.token, session.document).catch((reason) => {
      setError(errorText(reason))
      return null
    }) : null
    setWorkspace(next)
    setExpanded(session.expanded)
    setSelected(value?.path ?? null)
    setOpenFile(value, session.scroll)
    setManager(false)
  }

  async function persistSession(currentDocument = document?.path ?? null, tree = expanded, position = pane.current?.scrollTop ?? 0) {
    if (active) await desktop.call('saveSession', active.token, currentDocument, tree, position)
  }

  async function save(expected = document?.revision) {
    if (!active || !document || !expected) return false
    const text = draftSource()
    const result = await desktop.call('save', active.token, document.path, expected, text)
    if (!result.saved) {
      setConflict({ current: result.current })
      return false
    }
    setOpenFile(result.document, pane.current?.scrollTop ?? 0, visualPending)
    return true
  }

  function draftSource() {
    if (!visualPending) return source
    if (!visual.current) throw new Error('Wait for the visual editor before saving.')
    return visual.current.value()
  }

  async function protectEdits() {
    if (!dirty || !document) return true
    const decision = await desktop.call('unsaved', document.name)
    if (decision === 'save') return save()
    return decision === 'discard'
  }

  function run(action: () => Promise<void>, showError = true) {
    if (running.current) return Promise.resolve(false)
    running.current = true
    changeCounter.current++
    setBusy(true)
    setError('')
    setNote('')
    return action().then(() => true).catch((reason: unknown) => {
      if (!showError) throw reason
      setError(errorText(reason))
      return false
    }).finally(() => {
      running.current = false
      setBusy(false)
      const pending = waiting.current
      waiting.current = null
      if (pending) setTimeout(() => { void refreshEvent(pending) }, 0)
    })
  }

  async function switchSession(getNext: () => Promise<Snapshot | null>) {
    if (!await protectEdits()) return
    await persistSession()
    const next = await getNext()
    if (next) await loadWorkspace(next)
  }

  function updateSource(value: string) {
    changeCounter.current++
    setSource(value)
  }

  function setPending(value: boolean) {
    changeCounter.current++
    setVisualPending(value)
  }

  async function openEntry(entry: Entry) {
    if (!active) return
    if (entry.kind === 'folder') {
      const next = expanded.includes(entry.path) ? expanded.filter((path) => path !== entry.path) : [...expanded, entry.path]
      await persistSession(document?.path ?? null, next)
      setSelected(entry.path)
      setExpanded(next)
      return
    }
    if (document?.path === entry.path || !await protectEdits()) return
    const next = await desktop.call('read', active.token, entry.path)
    if (!next) throw new Error('This document is no longer available.')
    await persistSession(next.path, expanded, 0)
    setSelected(entry.path)
    setOpenFile(next)
  }

  async function refresh(token: string) {
    if (tokenRef.current !== token) return
    if (running.current || refreshing.current) {
      waiting.current = token
      return
    }
    refreshing.current = true
    const version = changeCounter.current
    try {
      const next = await desktop.call('snapshot')
      const current = document ? await desktop.call('read', token, document.path) : null
      if (tokenRef.current !== token) return
      if (running.current || version !== changeCounter.current) {
        waiting.current = token
        return
      }
      setWorkspace(next)
      if (!document || current?.revision === document.revision) {
        setConflict(null)
      } else if (dirty) {
        setConflict({ current })
      } else {
        setOpenFile(current, pane.current?.scrollTop ?? 0, false)
        if (!current) setNote('The open document was removed or moved outside novyk.')
      }
    } catch (reason) {
      if (tokenRef.current === token && !running.current) setError(errorText(reason))
    } finally {
      refreshing.current = false
      if (waiting.current && !running.current) {
        const pending = waiting.current
        waiting.current = null
        setTimeout(() => { void refreshEvent(pending) }, 0)
      }
    }
  }

  const refreshEvent = useEffectEvent(refresh)
  const closeEvent = useEffectEvent(() => {
    void run(async () => {
      if (!await protectEdits()) return
      await persistSession()
      await desktop.call('finishClose')
    })
  })

  const keyEvent = useEffectEvent((event: KeyboardEvent) => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
      event.preventDefault()
      if (dirty && !form) void run(async () => { await save() })
    }
  })
  const menuEvent = useEffectEvent((action: MenuAction) => {
    if (busy || form) return
    if (action === 'createProject') setForm({ kind: 'new-project' })
    else if (action === 'manageProjects') setManager(Boolean(active))
    else void run(() => switchSession(() => desktop.call(action)))
  })

  useEffect(() => {
    void run(async () => { await loadWorkspace(await desktop.call('snapshot')) })
    const removeChange = desktop.onChange((token) => { void refreshEvent(token) })
    const removeClose = desktop.onClose(() => closeEvent())
    const removeMenu = desktop.onMenu((action) => menuEvent(action))
    const onKey = (event: KeyboardEvent) => keyEvent(event)
    window.addEventListener('keydown', onKey)
    return () => {
      removeChange()
      removeClose()
      removeMenu()
      window.removeEventListener('keydown', onKey)
    }
  }, [])

  async function submitForm(name: string, folder: string) {
    if (!form) return false
    let completed = false
    await run(async () => {
      if (form.kind === 'new-project') {
        await switchSession(async () => {
          const next = await desktop.call('createProject', name)
          completed = next !== null
          return next
        })
      } else if (form.kind === 'rename-project') {
        setWorkspace(await desktop.call('renameProject', form.project.id, name))
        completed = true
      } else if (active?.projectId && form.kind === 'new-entry') {
        const entryName = form.entryKind === 'file' && !/\.(md|markdown)$/i.test(name) ? name + '.md' : name
        const created = await desktop.call('createEntry', active.token, form.parent, entryName, form.entryKind)
        setWorkspace(await desktop.call('snapshot'))
        const tree = form.parent ? [...new Set([...expanded, form.parent])] : expanded
        setExpanded(tree)
        setSelected(created)
        if (form.entryKind === 'file' && !dirty) {
          const value = await desktop.call('read', active.token, created)
          setOpenFile(value)
          setMode('source')
          await persistSession(created, tree, 0)
        } else {
          await persistSession(document?.path ?? null, tree)
        }
        completed = true
      } else if (active?.projectId && form.kind === 'move-entry') {
        const movesDocument = document && isWithin(document.path, form.entry.path)
        if (movesDocument && !await protectEdits()) return
        const relative = await desktop.call('moveEntry', active.token, form.entry.path, folder, name)
        if (!relative) return
        const remap = (item: string) =>
          isWithin(item, form.entry.path) ? relative + item.slice(form.entry.path.length) : item
        const tree = expanded.map(remap)
        setWorkspace(await desktop.call('snapshot'))
        setSelected(relative)
        setExpanded(tree)
        if (movesDocument) {
          const movedPath = remap(document.path)
          const value = await desktop.call('read', active.token, movedPath)
          setOpenFile(value)
          await persistSession(value?.path ?? null, tree, 0)
        } else {
          await persistSession(document?.path ?? null, tree)
        }
        completed = true
      }
    }, false)
    return completed
  }

  async function removeEntry() {
    if (!active?.projectId || !selectedEntry) return
    const removesDocument = document && isWithin(document.path, selectedEntry.path)
    if (removesDocument && !await protectEdits()) return
    if (!await desktop.call('deleteEntry', active.token, selectedEntry.path)) return
    const tree = expanded.filter((item) => !isWithin(item, selectedEntry.path))
    setWorkspace(await desktop.call('snapshot'))
    setExpanded(tree)
    setSelected(null)
    if (removesDocument) setOpenFile(null)
    await persistSession(removesDocument ? null : document?.path ?? null, tree)
  }

  function selectMode(next: Mode) {
    try {
      if (next !== 'visual' && visualPending) {
        updateSource(draftSource())
        setPending(false)
      }
      setMode(next)
      setError('')
    } catch (reason) { setError(errorText(reason)) }
  }

  function projects() {
    return <div className="projects">
      {workspace?.projects.length === 0 && <p className="hint">No recent projects.</p>}
      {workspace?.projects.map((project) => <article key={project.id} className="project-card">
        <div>
          <strong>{project.name}</strong>
          <div className="path">{project.root}</div>
          {!project.available && <span className="hint">Folder unavailable</span>}
        </div>
        <div className="tools">
          <button disabled={busy || !project.available || active?.projectId === project.id}
            onClick={() => { void run(() => switchSession(() => desktop.call('activate', project.id))) }}>Open</button>
          <button disabled={busy} onClick={() => setForm({ kind: 'rename-project', project })}>Rename label</button>
          <button disabled={busy || !project.available}
            onClick={() => { void run(() => desktop.call('revealProject', project.id)) }}>Show folder</button>
          {!project.available && <button disabled={busy || active?.projectId === project.id}
            onClick={() => { void run(async () => { setWorkspace(await desktop.call('locateProject', project.id)) }) }}>Locate</button>}
          <button disabled={busy} onClick={() => {
            void run(async () => {
              if (active?.projectId === project.id) {
                await switchSession(() => desktop.call('removeProject', project.id))
              } else {
                const next = await desktop.call('removeProject', project.id)
                if (next) setWorkspace(next)
              }
            })
          }}>Remove</button>
        </div>
      </article>)}
      <label className="setting"><input type="checkbox" checked={workspace?.restore ?? false}
        disabled={busy || !workspace} onChange={(event) => {
          const value = event.target.checked
          void run(async () => { setWorkspace(await desktop.call('setRestore', value)) })
        }} /> Restore the last project at startup</label>
    </div>
  }

  const parent = selectedEntry?.kind === 'folder' ? selectedEntry.path : parentPath(selectedEntry?.path ?? '')

  return <main className="app-shell">
    <aside className="sidebar">
      <div className="brand">novyk</div>
      <div className="project-title">{active?.title ?? 'Projects'}</div>
      <div className="side-actions">
        <button disabled={busy} onClick={() => { void run(() => switchSession(() => desktop.call('openFolder'))) }}>Open folder</button>
        <button disabled={busy} onClick={() => setForm({ kind: 'new-project' })}>Create project</button>
        <button disabled={busy} onClick={() => { void run(() => switchSession(() => desktop.call('openFile'))) }}>Open Markdown file</button>
        {active && <button disabled={busy} onClick={() => { void run(() => switchSession(() => desktop.call('closeProject'))) }}>
          {active.projectId ? 'Close project' : 'Close file'}
        </button>}
      </div>
      {active?.projectId && <>
        <div className="tree-toolbar">
          <span>Files</span>
          <button disabled={busy} onClick={() => { void refresh(active.token) }}>Refresh</button>
          <button disabled={busy} onClick={() => setForm({ kind: 'new-entry', entryKind: 'file', parent })}>New file</button>
          <button disabled={busy} onClick={() => setForm({ kind: 'new-entry', entryKind: 'folder', parent })}>New folder</button>
        </div>
        {files.length ? <div inert={busy}><Tree entries={files} expanded={expanded} selected={selected}
          activeDocument={document?.path ?? null} onSelect={(entry) => { void run(() => openEntry(entry)) }} /></div>
          : <p className="hint">No Markdown files found.</p>}
        {selectedEntry && <div className="tools file-actions">
          <button disabled={busy} onClick={() => setForm({ kind: 'move-entry', entry: selectedEntry })}>Move / rename</button>
          <button disabled={busy} onClick={() => { void run(removeEntry) }}>Delete</button>
        </div>}
      </>}
    </aside>
    <div className="work-area">
      <header className="toolbar">
        {active && <button disabled={busy} aria-pressed={manager} onClick={() => setManager(!manager)}>Projects</button>}
        <div className="document-path">{document?.path}</div>
        {document && <>
          <nav aria-label="Document mode">
            {(Object.keys(modes) as Mode[]).map((value) =>
              <button key={value} aria-pressed={mode === value} disabled={busy} onClick={() => selectMode(value)}>{modes[value]}</button>,
            )}
          </nav>
          <span role="status">{dirty ? 'Unsaved changes' : 'Saved'}</span>
          <button className="apply" disabled={!dirty || busy} onClick={() => { void run(async () => { await save() }) }}>Save</button>
        </>}
      </header>
      {error && <p className="feedback" role="alert">{error}</p>}
      {note && <p className="feedback">{note}</p>}
      {conflict && document && <div role="alert" className="feedback">
        {conflict.current ? 'This file changed on disk.' : 'This file is missing on disk.'}
        <div className="tools">
          <button disabled={busy} onClick={() => { setOpenFile(conflict.current); setError('') }}>
            {conflict.current ? 'Reload disk version' : 'Discard draft'}
          </button>
          <button disabled={busy} onClick={() => {
            void run(async () => {
              if (!active) return
              if (await desktop.call('saveCopy', active.token, document.name, draftSource())) setNote('Copy saved.')
            })
          }}>Save a copy</button>
          {conflict.current && <button disabled={busy} onClick={() => {
            void run(async () => { await save(conflict.current?.revision) })
          }}>Overwrite disk version</button>}
        </div>
      </div>}
      {(!active || manager) && <div className="welcome">
        <h1>{active ? 'Manage projects' : 'Open your knowledge base'}</h1>
        {projects()}
      </div>}
      {active && !document && !manager && <div className="welcome"><h1>{active.title}</h1>
        <p>Open a Markdown file from the sidebar or create a new one.</p></div>}
      {document && <section ref={pane} className="document" aria-label="Document" inert={busy || manager} hidden={manager}>
        {mode === 'read' && <Reader source={source} />}
        {mode === 'source' && <SourceEditor key={document.path} source={source} onChange={updateSource} />}
        {mode === 'visual' && <VisualEditor key={document.path + ':' + document.revision} source={source} draftRef={visual}
          onPending={setPending} onError={setError}
          onApply={(value) => { setError(''); updateSource(value); setPending(false); setMode('read') }} />}
      </section>}
    </div>
    {form && <EditForm form={form} folders={flatten(files).filter((entry) => entry.kind === 'folder')}
      onSubmit={submitForm} onCancel={() => setForm(null)} />}
  </main>
}

createRoot(window.document.getElementById('root')!).render(<App />)

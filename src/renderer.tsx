import { useEffect, useEffectEvent, useRef, useState, useMemo, type CSSProperties, type FormEvent } from 'react'
import { createRoot } from 'react-dom/client'
import { modes, Reader, SourceEditor, type Mode } from './editor'
import { VisualEditor, type VisualDraft } from './visual-editor'
import { AppearanceDialog, useAppearance } from './appearance'
import { documentLink, outline } from './markdown'
import {
  BookOpen, Check, ChevronDown, ChevronRight, Code2, FilePlus2, FileText, Folder, FolderOpen,
  FolderPlus, ListTree, NotebookPen, PanelLeft, PencilLine, RefreshCw, Save, Search, Settings2, X,
} from 'lucide-react'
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
          <span className="tree-chevron" aria-hidden="true">{entry.kind === 'folder' ? open ? <ChevronDown /> : <ChevronRight /> : null}</span>
          {entry.kind === 'folder' ? open ? <FolderOpen /> : <Folder /> : <FileText />}
          <span className="tree-name">{entry.name}</span>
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

function QuickOpen({ entries, onOpen, onClose }: {
  entries: Entry[]
  onOpen: (entry: Entry) => void
  onClose: () => void
}) {
  const view = useRef<HTMLDialogElement>(null)
  const [query, setQuery] = useState('')
  useEffect(() => {
    const dialog = view.current
    dialog?.showModal()
    return () => { dialog?.close() }
  }, [])
  const results = entries.filter((entry) => entry.kind === 'file' &&
    entry.path.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())).slice(0, 40)
  return <dialog ref={view} aria-label="Find a file" className="quick-open"
    onCancel={(event) => { event.preventDefault(); onClose() }}>
    <form onSubmit={(event) => {
      event.preventDefault()
      if (results[0]) onOpen(results[0])
    }}>
      <label><Search /><input autoFocus aria-label="File name or path" placeholder="Find a file by name or path"
        value={query} onChange={(event) => setQuery(event.target.value)} />
        <button type="button" className="icon-button" aria-label="Close file finder" onClick={onClose}><X /></button>
      </label>
    </form>
    <div className="quick-results">
      {results.length === 0 && <p className="hint">No matching files.</p>}
      {results.map((entry) => <button key={entry.path} onClick={() => onOpen(entry)}>
        <FileText /><span><strong>{entry.name}</strong><small>{entry.path}</small></span>
      </button>)}
    </div>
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
  const [appearance, setAppearance] = useState(false)
  const [quickOpen, setQuickOpen] = useState(false)
  const [targetHeading, setTargetHeading] = useState<string | null>(null)
  const { settings, setSettings, dark } = useAppearance()
  const running = useRef(false)
  const refreshing = useRef(false)
  const waiting = useRef<string | null>(null)
  const tokenRef = useRef<string | null>(null)
  const changeCounter = useRef(0)
  const pane = useRef<HTMLElement>(null)
  const visual = useRef<VisualDraft>(null)
  const active = workspace?.active
  const files = workspace?.entries ?? []
  const allEntries = useMemo(() => flatten(workspace?.entries ?? []), [workspace?.entries])
  const selectedEntry = allEntries.find((entry) => entry.path === selected)
  const headings = useMemo(() => outline(source), [source])
  const scope = active && document ? { token: active.token, path: document.path, project: Boolean(active.projectId) } : undefined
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

  async function openEntry(entry: Entry, heading?: string) {
    if (!active) return
    if (entry.kind === 'folder') {
      const next = expanded.includes(entry.path) ? expanded.filter((path) => path !== entry.path) : [...expanded, entry.path]
      await persistSession(document?.path ?? null, next)
      setSelected(entry.path)
      setExpanded(next)
      return
    }
    if (document?.path === entry.path) {
      if (heading !== undefined) jumpTo(heading)
      return
    }
    if (!await protectEdits()) return
    const next = await desktop.call('read', active.token, entry.path)
    if (!next) throw new Error('This document is no longer available.')
    await persistSession(next.path, expanded, 0)
    setSelected(entry.path)
    setOpenFile(next)
    if (heading !== undefined) setTargetHeading(heading)
  }

  function jumpTo(slug: string) {
    const heading = Array.from(pane.current?.querySelectorAll<HTMLElement>('[data-heading]') ?? [])
      .find((element) => element.dataset.heading === slug)
    if (heading) {
      heading.tabIndex = -1
      heading.scrollIntoView({ block: 'start' })
      heading.focus({ preventScroll: true })
    } else if (slug) setNote('This heading was not found.')
  }

  useEffect(() => {
    if (targetHeading === null || mode !== 'read' || manager) return
    jumpTo(targetHeading)
    setTargetHeading(null)
  }, [targetHeading, mode, manager, document?.path])

  function followLink(target: NonNullable<ReturnType<typeof documentLink>>) {
    if (!active) return
    if (target.kind === 'heading') jumpTo(target.anchor)
    else if (target.kind === 'external') void run(() => desktop.call('openExternal', target.href))
    else if (target.kind === 'attachment') void run(() => desktop.call('openAttachment', active.token, target.path))
    else void run(() => openEntry({
      kind: 'file', name: target.path.split('/').at(-1) ?? target.path, path: target.path,
    }, target.anchor))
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
    const key = event.key.toLowerCase()
    if ((event.ctrlKey || event.metaKey) && key === 'k' && active?.projectId && !form && !appearance) {
      event.preventDefault()
      setQuickOpen(true)
    }
    if ((event.ctrlKey || event.metaKey) && key === 's') {
      event.preventDefault()
      if (dirty && !form && !appearance && !quickOpen) void run(async () => { await save() })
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

  const modeIcons = { read: BookOpen, visual: PencilLine, source: Code2 }
  const readingStyle = { '--reading-size': settings.size + 'px' } as CSSProperties

  return <main className="app-shell" data-sidebar={settings.sidebar} data-width={settings.width} style={readingStyle}>
    {settings.sidebar && <aside className="sidebar">
      <div className="brand-row">
        <div className="brand"><span className="brand-mark"><NotebookPen /></span><span>novyk</span></div>
        <button className="icon-button" title="Collapse sidebar" aria-label="Collapse sidebar"
          onClick={() => setSettings({ ...settings, sidebar: false })}><PanelLeft /></button>
      </div>
      {active ? <button className="project-switch" aria-pressed={manager} onClick={() => setManager(!manager)}>
        <FolderOpen /><span>{active.title}</span><ChevronDown />
      </button> : <h2 className="sidebar-heading">Projects</h2>}
      <div className="side-actions">
        <button disabled={busy} onClick={() => { void run(() => switchSession(() => desktop.call('openFolder'))) }}><FolderOpen />Open folder</button>
        <button disabled={busy} onClick={() => setForm({ kind: 'new-project' })}><FolderPlus />Create project</button>
        <button disabled={busy} onClick={() => { void run(() => switchSession(() => desktop.call('openFile'))) }}><FileText />Open Markdown file</button>
        {active && <button disabled={busy} onClick={() => { void run(() => switchSession(() => desktop.call('closeProject'))) }}>
          <X />{active.projectId ? 'Close project' : 'Close file'}
        </button>}
      </div>
      {active?.projectId && <div className="sidebar-tree">
        <button className="quick-link" onClick={() => setQuickOpen(true)}><Search />Find a file<kbd>Ctrl K</kbd></button>
        <div className="tree-toolbar">
          <span>Files</span>
          <button className="icon-button" title="Refresh files" aria-label="Refresh files" disabled={busy} onClick={() => { void refresh(active.token) }}><RefreshCw /></button>
          <button className="icon-button" title="New file" aria-label="New file" disabled={busy} onClick={() => setForm({ kind: 'new-entry', entryKind: 'file', parent })}><FilePlus2 /></button>
          <button className="icon-button" title="New folder" aria-label="New folder" disabled={busy} onClick={() => setForm({ kind: 'new-entry', entryKind: 'folder', parent })}><FolderPlus /></button>
        </div>
        {files.length ? <div inert={busy}><Tree entries={files} expanded={expanded} selected={selected}
          activeDocument={document?.path ?? null} onSelect={(entry) => { void run(() => openEntry(entry)) }} /></div>
          : <p className="hint">No Markdown files found.</p>}
        {selectedEntry && <div className="tools file-actions">
          <button disabled={busy} onClick={() => setForm({ kind: 'move-entry', entry: selectedEntry })}>Move / rename</button>
          <button disabled={busy} onClick={() => { void run(removeEntry) }}>Delete</button>
        </div>}
      </div>}
      <div className="sidebar-bottom">
        <button onClick={() => setAppearance(true)}><Settings2 />Appearance</button>
      </div>
    </aside>}
    <div className="work-area">
      <header className="toolbar">
        {!settings.sidebar && <button className="icon-button" aria-label="Expand sidebar" title="Expand sidebar"
          onClick={() => setSettings({ ...settings, sidebar: true })}><PanelLeft /></button>}
        <div className="breadcrumb" aria-label="Document path">
          {active && <button className="breadcrumb-project" disabled={busy}
            onClick={() => setManager(!manager)}>{active.title}</button>}
          {document?.path.split('/').map((part, index, parts) => <span key={index} className={index === parts.length - 1 ? 'current' : ''}>
            <ChevronRight aria-hidden="true" />{part}
          </span>)}
          {!active && <span className="current">Projects</span>}
        </div>
        {document && !manager && <>
          <nav className="mode-tabs" aria-label="Document mode">
            {(Object.keys(modes) as Mode[]).map((value) => {
              const Icon = modeIcons[value]
              return <button key={value} aria-pressed={mode === value} disabled={busy}
                onClick={() => selectMode(value)}><Icon aria-hidden="true" />{modes[value]}</button>
            })}
          </nav>
          <span className="save-status" role="status">{dirty ? <span className="unsaved-dot" /> : <Check aria-hidden="true" />}
            <span>{dirty ? 'Unsaved changes' : 'Saved'}</span></span>
          <button className="apply save-button" disabled={!dirty || busy} onClick={() => { void run(async () => { await save() }) }}><Save aria-hidden="true" />Save</button>
          {mode === 'read' && headings.length > 0 && <button className="icon-button" aria-label="Toggle outline"
            aria-pressed={settings.outline} title="Toggle outline"
            onClick={() => setSettings({ ...settings, outline: !settings.outline })}><ListTree /></button>}
        </>}
        {!settings.sidebar && <button className="icon-button" aria-label="Appearance" title="Appearance" onClick={() => setAppearance(true)}><Settings2 /></button>}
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
        <div className="welcome-mark"><FolderOpen aria-hidden="true" /></div>
        <h1>{active ? 'Manage projects' : 'Your knowledge base'}</h1>
        {!active && <p className="welcome-copy">Open a folder to read and edit its Markdown files, or pick up a recent project below.</p>}
        {!active && <div className="welcome-actions">
          <button className="apply" disabled={busy} onClick={() => { void run(() => switchSession(() => desktop.call('openFolder'))) }}><FolderOpen />Open folder</button>
          <button disabled={busy} onClick={() => setForm({ kind: 'new-project' })}><FolderPlus />Create project</button>
        </div>}
        <h2>Recent projects</h2>
        {projects()}
      </div>}
      {active && !document && !manager && <div className="welcome">
        <div className="welcome-mark"><BookOpen aria-hidden="true" /></div>
        <h1>{active.title}</h1>
        <p className="welcome-copy">Open a Markdown file from the sidebar or create a new one.</p>
        {active.projectId && <div className="welcome-actions">
          <button className="apply" onClick={() => setQuickOpen(true)}><Search />Find a file</button>
          <button onClick={() => setForm({ kind: 'new-entry', entryKind: 'file', parent })}><FilePlus2 />New file</button>
        </div>}
      </div>}
      {document && <div className="document-shell" hidden={manager}>
        <section ref={pane} className="document" aria-label="Document" inert={busy || manager}>
          <div className="document-inner">
            {mode === 'read' && <Reader source={source} scope={scope} onLink={followLink} />}
            {mode === 'source' && <SourceEditor key={document.path} source={source} onChange={updateSource} dark={dark} />}
            {mode === 'visual' && <VisualEditor key={document.path + ':' + document.revision} source={source} scope={scope} draftRef={visual}
              onPending={setPending} onError={setError} />}
          </div>
        </section>
        {mode === 'read' && settings.outline && headings.length > 0 && <aside className="outline" aria-label="Document outline">
          <h2><ListTree />On this page</h2>
          {headings.map((heading) => <button key={heading.offset} data-depth={heading.depth}
            onClick={() => jumpTo(heading.slug)}>{heading.title || 'Untitled heading'}</button>)}
        </aside>}
      </div>}
    </div>
    {form && <EditForm form={form} folders={allEntries.filter((entry) => entry.kind === 'folder')}
      onSubmit={submitForm} onCancel={() => setForm(null)} />}
    {appearance && <AppearanceDialog settings={settings} onChange={setSettings} onClose={() => setAppearance(false)} />}
    {quickOpen && <QuickOpen entries={allEntries} onClose={() => setQuickOpen(false)} onOpen={(entry) => {
      setQuickOpen(false)
      setManager(false)
      void run(() => openEntry(entry))
    }} />}
  </main>
}

createRoot(window.document.getElementById('root')!).render(<App />)

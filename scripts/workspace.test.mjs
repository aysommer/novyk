import assert from 'node:assert/strict'
import { mkdtemp, mkdir, readFile, readdir, rename, rm, symlink, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { Workspaces } from '../src/workspace.ts'
import { SearchDictionary } from '../src/search/SearchDictionary.ts'

async function setup(t, notify = () => {}) {
  const temp = await mkdtemp(path.join(os.tmpdir(), 'novyk-workspace-'))
  const storage = path.join(temp, 'user-data')
  const workspaces = new Workspaces(storage, notify)
  t.after(async () => {
    workspaces.dispose()
    await rm(temp, { recursive: true, force: true })
  })
  await workspaces.initialize()
  return { temp, storage, workspaces }
}

test('project search ranks saved English and Russian words and stays within the open project', async (t) => {
  const { temp, workspaces } = await setup(t)
  const root = path.join(temp, 'Project')
  const other = path.join(temp, 'Other project')
  await mkdir(root)
  await mkdir(other)
  const russian = '\u0415\u043b\u043a\u0430'
  const accented = '\u0451\u043b\u043a\u0430'
  const source = '# Guide\n\n' + accented + ' **indexing** [indexing](https://example.test) for local notes.'
  await writeFile(path.join(root, 'guide.md'), source)
  await writeFile(path.join(root, 'reference.markdown'), russian + ' indexing once.')
  await writeFile(path.join(root, 'short.md'), 'reindexing ' + russian)
  await writeFile(path.join(root, 'excluded.txt'), source)
  await writeFile(path.join(root, 'malformed.md'), Buffer.from([255]))
  const unrelated = path.join(other, 'private.md')
  await writeFile(unrelated, source)
  if (process.platform !== 'win32') {
    await symlink(unrelated, path.join(root, 'linked.md'))
    await symlink(other, path.join(root, 'linked-folder'), 'dir')
  }
  await workspaces.openFolder(root)
  const token = (await workspaces.snapshot()).active.token
  const hits = await workspaces.searchProject(token, 'INDEXING ' + russian)
  assert.deepEqual(hits.map(({ entry }) => entry.path), ['guide.md', 'reference.markdown'])
  assert.ok(hits[0].excerpt.includes(accented + ' indexing'))
  assert.equal(hits[0].title, 'Guide')
  assert.equal(hits[0].anchor, 'guide')
  assert.doesNotMatch(hits[0].excerpt, /\*\*|https:/)
  assert.deepEqual(await workspaces.searchProject(token, 'indexing missing'), [])
  assert.deepEqual(await workspaces.searchProject(token, '?!'), [])
  await assert.rejects(() => workspaces.searchProject(token, 'a'.repeat(257)), /query is too long/)

  await workspaces.openFolder(other)
  const next = (await workspaces.snapshot()).active.token
  await assert.rejects(() => workspaces.searchProject(token, russian), /session has ended/)
  assert.deepEqual((await workspaces.searchProject(next, russian)).map(({ entry }) => entry.path), ['private.md'])
  await workspaces.openFile(unrelated)
  const standalone = (await workspaces.snapshot()).active.token
  await assert.rejects(() => workspaces.searchProject(standalone, russian), /Open a folder/)
})

test('project synonyms expand whole phrases in either direction', () => {
  const dictionary = new SearchDictionary([['SSO', 'single sign-on'], ['VPN', 'virtual private network']])
  assert.deepEqual(dictionary.expand('reset sso access', 256), ['reset single sign-on access'])
  assert.deepEqual(dictionary.expand('reset SINGLE SIGN-ON access', 256), ['reset SSO access'])
  assert.deepEqual(dictionary.expand('lesson', 256), [])
  assert.throws(() => new SearchDictionary({ SSO: 'single sign-on' }), /synonym groups/)
})

test('project search refreshes after saves, external edits, moves and deletion', { timeout: 5000 }, async (t) => {
  let notify
  const { temp, workspaces } = await setup(t, (token) => notify?.(token))
  const root = path.join(temp, 'Project')
  const file = path.join(root, 'guide.md')
  await mkdir(root)
  await writeFile(file, 'original')
  await workspaces.openFolder(root)
  const token = (await workspaces.snapshot()).active.token
  assert.equal((await workspaces.searchProject(token, 'original')).length, 1)

  const { revision } = await workspaces.readDocument(token, 'guide.md')
  const saved = new Promise((resolve) => { notify = resolve })
  const save = await workspaces.saveDocument(token, 'guide.md', revision, 'updated')
  assert.equal(save.saved, true)
  await saved
  assert.deepEqual(await workspaces.searchProject(token, 'original'), [])
  assert.equal((await workspaces.searchProject(token, 'updated')).length, 1)

  const changed = new Promise((resolve) => { notify = resolve })
  await writeFile(file, 'external')
  assert.equal(await changed, token)
  assert.deepEqual(await workspaces.searchProject(token, 'updated'), [])
  assert.equal((await workspaces.searchProject(token, 'external')).length, 1)

  await workspaces.moveEntry(token, 'guide.md', '', 'renamed.md')
  assert.deepEqual((await workspaces.searchProject(token, 'external')).map(({ entry }) => entry.path), ['renamed.md'])
  await workspaces.permanentlyDelete(token, 'renamed.md')
  assert.deepEqual(await workspaces.searchProject(token, 'external'), [])
})

test('project IDs and isolated sessions survive restarts, moves, and registry removal', async (t) => {
  const { temp, storage, workspaces } = await setup(t)
  const first = path.join(temp, 'First project')
  const second = path.join(temp, 'Second project')
  await mkdir(first)
  await writeFile(path.join(first, 'guide.md'), 'First guide.')
  await workspaces.openFolder(first)
  const before = (await workspaces.snapshot()).active
  await workspaces.saveSession(before.token, { document: 'guide.md', expanded: ['old'], scroll: 34 })
  await workspaces.openFolder(path.join(first, '.'))
  assert.equal((await workspaces.snapshot()).projects.length, 1)
  await workspaces.createProject(temp, 'Second project')
  const other = (await workspaces.snapshot()).active
  assert.notEqual(other.projectId, before.projectId)
  assert.deepEqual(await workspaces.readSession(other.token), { document: null, expanded: [], scroll: 0 })
  await assert.rejects(() => workspaces.readSession(before.token), /session has ended/)
  await workspaces.renameProject(before.projectId, 'Reference')
  await workspaces.activate(before.projectId)
  workspaces.dispose()

  const reopened = new Workspaces(storage, () => {})
  t.after(() => reopened.dispose())
  await reopened.initialize()
  const restored = await reopened.snapshot()
  assert.equal(restored.active.title, 'Reference')
  assert.deepEqual(await reopened.readSession(restored.active.token), { document: 'guide.md', expanded: ['old'], scroll: 34 })
  assert.deepEqual(await readdir(first), ['guide.md'])
  await reopened.close()
  const moved = path.join(temp, 'Relocated')
  await rename(first, moved)
  assert.equal((await reopened.snapshot()).projects.find(({ id }) => id === before.projectId).available, false)
  await reopened.recoverProject(before.projectId, moved)
  await reopened.activate(before.projectId)
  assert.equal((await reopened.snapshot()).active.projectId, before.projectId)
  await reopened.setRestore(false)
  const manual = new Workspaces(storage, () => {})
  t.after(() => manual.dispose())
  await manual.initialize()
  assert.equal((await manual.snapshot()).active, null)
  await reopened.removeProject(before.projectId)
  assert.equal(await readFile(path.join(moved, 'guide.md'), 'utf8'), 'First guide.')
  assert.deepEqual(await readdir(second), [])
})

test('file operations protect revisions, collisions, and the workspace boundary', async (t) => {
  const { temp, workspaces } = await setup(t)
  const root = path.join(temp, 'Project')
  await mkdir(root)
  const outside = path.join(temp, 'outside.md')
  await writeFile(outside, 'Outside the project')
  await workspaces.openFolder(root)
  const { token } = (await workspaces.snapshot()).active
  await workspaces.createEntry(token, '', 'Guides', 'folder')
  const relative = await workspaces.createEntry(token, 'Guides', 'Café notes.md', 'file')
  assert.equal(relative, 'Guides/Café notes.md')
  await assert.rejects(() => workspaces.createEntry(token, 'Guides', 'Café notes.md', 'file'), { code: 'EEXIST' })
  const file = path.join(root, relative)
  await writeFile(file, '\uFEFF# Notes\r\n')
  const opened = await workspaces.readDocument(token, relative)
  assert.equal(opened.source, '\uFEFF# Notes\r\n')
  await writeFile(file, '# External change\n')
  const conflict = await workspaces.saveDocument(token, relative, opened.revision, 'Local change')
  assert.equal(conflict.saved, false)
  assert.equal(conflict.current.source, '# External change\n')
  assert.equal(await readFile(file, 'utf8'), '# External change\n')
  const copy = path.join(temp, 'copy.md')
  await workspaces.saveCopy(copy, 'Local change')
  await assert.rejects(() => workspaces.saveCopy(copy, 'Another change'), { code: 'EEXIST' })
  assert.equal(await readFile(copy, 'utf8'), 'Local change')
  const saved = await workspaces.saveDocument(token, relative, conflict.current.revision, 'Local change')
  assert.equal(saved.saved, true)
  assert.equal(await readFile(file, 'utf8'), 'Local change')
  assert.deepEqual(await readdir(path.dirname(file)), ['Café notes.md'])

  await assert.rejects(() => workspaces.readDocument(token, '../outside.md'), /Invalid workspace path/)
  if (process.platform !== 'win32') {
    await symlink(outside, path.join(root, 'linked.md'))
    await assert.rejects(() => workspaces.readDocument(token, 'linked.md'), /Symbolic links/)
    assert.equal((await workspaces.snapshot()).entries.some(({ name }) => name === 'linked.md'), false)
  }
  await workspaces.createEntry(token, '', 'Existing.md', 'file')
  await assert.rejects(() => workspaces.moveEntry(token, relative, '', 'Existing.md'), /already exists/)
  await assert.rejects(() => workspaces.moveEntry(token, 'Guides', 'Guides', 'Nested'), /inside itself/)
  const moved = await workspaces.moveEntry(token, relative, '', 'Moved.md')
  assert.equal(await workspaces.currentDocument(token, relative), null)
  assert.equal((await workspaces.readDocument(token, moved)).source, 'Local change')
  await workspaces.permanentlyDelete(token, moved)
  assert.equal(await workspaces.currentDocument(token, moved), null)
  await assert.rejects(() => workspaces.permanentlyDelete(token, ''), /project root/)
})

test('standalone documents grant no access to sibling files or workspace mutations', async (t) => {
  const { temp, workspaces } = await setup(t)
  const one = path.join(temp, 'one.md')
  await writeFile(one, 'One')
  await writeFile(path.join(temp, 'two.md'), 'Two')
  await workspaces.openFile(one)
  const snapshot = await workspaces.snapshot()
  assert.equal(snapshot.active.projectId, null)
  assert.equal(snapshot.projects.length, 0)
  assert.deepEqual(snapshot.entries, [])
  const { token } = snapshot.active
  assert.equal((await workspaces.readDocument(token, 'one.md')).source, 'One')
  await assert.rejects(() => workspaces.readDocument(token, 'two.md'), /outside the current session/)
  await assert.rejects(() => workspaces.createEntry(token, '', 'three.md', 'file'), /Open a folder/)
})

test('external changes notify the active token after coalescing watcher events', { timeout: 5000 }, async (t) => {
  let onChange
  const notification = new Promise((resolve) => { onChange = resolve })
  const { temp, workspaces } = await setup(t, onChange)
  const root = path.join(temp, 'Watched')
  await mkdir(root)
  await workspaces.openFolder(root)
  const { token } = (await workspaces.snapshot()).active
  await writeFile(path.join(root, 'External.md'), 'Created outside novyk.')
  const reminder = setTimeout(() => {}, 4000)
  t.after(() => clearTimeout(reminder))
  assert.equal(await notification, token)
  assert.equal((await workspaces.snapshot()).entries[0].name, 'External.md')
})

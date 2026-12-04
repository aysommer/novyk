import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createAppStore } from '../src/state/app-store.ts'
import { WorkspaceController } from '../src/state/WorkspaceController.ts'

function snapshot(token) {
  return { projects: [], restore: true, entries: [], active: { token, projectId: token, title: token } }
}

function document(token, source = token) {
  return { path: 'example.md', name: 'example.md', source, revision: source }
}

test('a late read from the previous workspace cannot replace the restored document', async () => {
  const store = createAppStore()
  let active = 'first'
  let delayFirstRead = false
  let notifyRead
  const reading = new Promise((resolve) => { notifyRead = resolve })
  let finishRead
  const delay = new Promise((resolve) => { finishRead = resolve })
  const desktop = {
    async call(command, token) {
      switch (command) {
        case 'snapshot': return snapshot(active)
        case 'readSession': return { document: 'example.md', expanded: [], scroll: 0, treeScroll: token === 'second' ? 510 : 0 }
        case 'read':
          if (token === 'first' && delayFirstRead) {
            notifyRead()
            return delay
          }
          return document(token)
        case 'saveSession': return
        case 'activate': active = token; return snapshot(token)
        default: throw new Error('Unexpected command: ' + command)
      }
    },
  }
  const controller = new WorkspaceController(store, desktop)
  await controller.initialize()
  assert.equal(store.getState().source, 'first')
  delayFirstRead = true
  const refresh = controller.refresh('first')
  await reading
  await controller.activate('second')
  assert.equal(store.getState().treeScroll, 510)
  finishRead(document('first', 'unexpected stale contents'))
  await refresh
  assert.equal(store.getState().source, 'second')
  assert.equal(store.getState().workspace.active.token, 'second')
})

test('an external change keeps a dirty draft and prevents an implicit overwrite', async () => {
  const store = createAppStore()
  let disk = document('first')
  let savedSession
  const desktop = {
    async call(command, ...args) {
      switch (command) {
        case 'snapshot': return snapshot('first')
        case 'readSession': return { document: 'example.md', expanded: [], scroll: 0 }
        case 'read': return disk
        case 'save':
          assert.equal(args[2], 'first')
          assert.equal(args[3], 'local draft')
          return { saved: false, current: disk }
        case 'unsaved': return 'save'
        case 'saveSession': savedSession = args
          return
        default: throw new Error('Unexpected command: ' + command)
      }
    },
  }
  const controller = new WorkspaceController(store, desktop)
  await controller.initialize()
  assert.equal(store.getState().treeScroll, 0)
  controller.updateSource('local draft')
  disk = document('first', 'external update')
  await controller.refresh('first')
  assert.equal(store.getState().source, 'local draft')
  assert.equal(store.getState().conflict.current.source, 'external update')
  await controller.activate('second')
  assert.equal(savedSession, undefined)
  assert.equal(store.getState().workspace.active.token, 'first')
  controller.reloadConflict()
  assert.equal(store.getState().source, 'external update')
  assert.equal(store.getState().conflict, null)
})

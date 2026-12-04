import { app, BrowserWindow, ipcMain, Menu } from 'electron'
import assert from 'node:assert/strict'
import { copyFile, mkdir, mkdtemp, readFile, rm } from 'node:fs/promises'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { changedChannel, closeChannel, desktopChannel, menuChannel, type MenuAction } from './contract'
import { desktopCommands } from './desktop-api'
import { hasCode, Workspaces } from './workspace'

app.commandLine.appendSwitch('disable-background-networking')
app.commandLine.appendSwitch('disable-component-update')

const renderer = path.join(__dirname, 'renderer', 'index.html')
const smoke = process.argv.includes('--prototype-smoke')
const smokeFixture = path.join(__dirname, '..', 'fixtures', 'prototype.md')
let window: BrowserWindow | null = null

function readableError(error: unknown) {
  if (hasCode(error, 'EACCES', 'EPERM', 'EROFS')) return 'Permission denied. Check access to this file or folder.'
  if (hasCode(error, 'ENOENT', 'ENOTDIR')) return 'The file or folder is no longer available.'
  if (hasCode(error, 'ENOSPC', 'EDQUOT')) return 'There is not enough disk space.'
  if (hasCode(error, 'EEXIST', 'ENOTEMPTY')) return 'A file or folder with that name already exists.'
  if (hasCode(error, 'EBUSY', 'ETXTBSY')) return 'This file is in use.'
  if (hasCode(error, 'EXDEV')) return 'Moving between filesystems is unavailable.'
  return error instanceof Error ? error.message : 'The desktop operation failed.'
}

async function openWindow() {
  const temporary = smoke ? await mkdtemp(path.join(app.getPath('temp'), 'novyk-smoke-')) : null
  const view = new BrowserWindow({
    title: 'novyk',
    width: 1160,
    height: 800,
    minWidth: 700,
    backgroundColor: '#f7f6f2',
    show: !smoke,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  })
  window = view
  const workspaces = new Workspaces(temporary ? path.join(temporary, 'state') : app.getPath('userData'), (token) => {
    if (!view.isDestroyed()) view.webContents.send(changedChannel, token)
  })
  await workspaces.initialize()
  let approvedClose = false
  let queue: Promise<unknown> = Promise.resolve()
  const commands = desktopCommands(workspaces, view, () => {
    approvedClose = true
    setImmediate(() => { if (!view.isDestroyed()) view.close() })
  })
  ipcMain.handle(desktopChannel, async (event, name: unknown, ...args: unknown[]) => {
    if (event.sender !== view.webContents ||
        !event.senderFrame || event.senderFrame !== event.sender.mainFrame ||
        event.senderFrame.url !== pathToFileURL(renderer).href ||
        typeof name !== 'string' || !Object.hasOwn(commands, name)) {
      throw new Error('Invalid desktop request.')
    }
    const result = queue.then<unknown>(() => commands[name as keyof typeof commands].dispatch(args))
    queue = result.catch(() => {})
    try {
      return await result
    } catch (error) {
      throw new Error(readableError(error))
    }
  })
  view.on('close', (event) => {
    if (!approvedClose && !view.webContents.isLoading() && !view.webContents.isCrashed()) {
      event.preventDefault()
      view.webContents.send(closeChannel)
    }
  })
  view.on('closed', () => {
    ipcMain.removeHandler(desktopChannel)
    workspaces.dispose()
    window = null
  })
  view.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  view.webContents.on('will-navigate', (event) => event.preventDefault())
  view.webContents.session.webRequest.onBeforeRequest((details, callback) => {
    callback({ cancel: /^(https?|wss?):/i.test(details.url) })
  })
  const menuAction = (action: MenuAction) => () => {
    if (!view.isDestroyed()) view.webContents.send(menuChannel, action)
  }
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: 'File', submenu: [
      { label: 'Open Folder', click: menuAction('openFolder') },
      { label: 'Open Markdown File', click: menuAction('openFile') },
      { label: 'Create Project', click: menuAction('createProject') },
      { label: 'Manage Projects', click: menuAction('manageProjects') },
      { label: 'Close Workspace', click: menuAction('closeProject') },
      { type: 'separator' },
      { role: 'close' },
    ] },
    { role: 'editMenu' },
    { role: 'viewMenu', submenu: [{ role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' }] },
  ]))

  try {
    let sourceFile: string | null = null
    if (temporary) {
      const project = path.join(temporary, 'Smoke workspace')
      await mkdir(project)
      sourceFile = path.join(project, 'example.md')
      await copyFile(smokeFixture, sourceFile)
      await workspaces.openFolder(project)
    }
    await view.loadFile(renderer)

    if (sourceFile) {
      await view.webContents.executeJavaScript(`
        (async () => {
          const waitFor = async (description, find) => {
            for (let attempt = 0; attempt < 160; attempt++) {
              const result = find()
              if (result) return result
              await new Promise((resolve) => setTimeout(resolve, 25))
            }
            throw new Error('Waiting for ' + description + ': ' + document.body.innerText)
          }
          const button = (label) => [...document.querySelectorAll('button')]
            .find((item) => (item.getAttribute('aria-label') ?? item.textContent) === label && !item.disabled)
          const status = await window.novyk.call('snapshot')
          if (status.active?.title !== 'Smoke workspace' || typeof require !== 'undefined') {
            throw new Error('Unexpected workspace or renderer privileges')
          }
          const documentButton = await waitFor('workspace document', () => button('example.md'))
          documentButton.click()
          await waitFor('rendered table', () => document.querySelector('section table tbody'))
          const visual = await waitFor('visual mode button', () => button('Visual'))
          visual.click()
          const editParagraph = await waitFor('paragraph block', () => button('Edit Paragraph 3'))
          editParagraph.click()
          const editor = await waitFor('visual editor', () => document.querySelector('.tiptap'))
          editor.focus()
          const range = document.createRange()
          range.selectNodeContents(editor.firstElementChild)
          window.getSelection().removeAllRanges()
          window.getSelection().addRange(range)
          if (!document.execCommand('insertText', false, 'Updated paragraph.')) {
            throw new Error('Unable to type in the visual editor')
          }
          await waitFor('typed text', () => editor.textContent === 'Updated paragraph.')
          await waitFor('visual draft', () => document.querySelector('[role=status]')?.textContent === 'Unsaved changes')
          button('Apply block').click()
          await waitFor('applied draft', () => !document.querySelector('.tiptap') &&
            document.querySelector('section')?.textContent.includes('Updated paragraph.'))
          await waitFor('enabled Save', () => button('Save')).then((save) => save.click())
          await waitFor('saved status', () => document.querySelector('[role=status]')?.textContent === 'Saved')
          const heading = await waitFor('outline', () => document.querySelector('aside[aria-label="Document outline"] button'))
          heading.click()
          if (document.activeElement?.dataset.heading !== 'markdown-preview') throw new Error('Outline did not focus the heading')
          button('Visual').click()
          await waitFor('block insertion button', () => button('Add block')).then((add) => add.click())
          await waitFor('insert table', () => button('Table')).then((table) => table.click())
          await waitFor('visual table', () => document.querySelector('.tiptap table'))
          await waitFor('undo block insertion', () => button('Undo block change')).then((undo) => undo.click())
          await waitFor('undo completed', () => document.querySelector('[role=status]')?.textContent === 'Saved')
          button('Appearance').click()
          await waitFor('appearance dialog', () => document.querySelector('.settings-dialog[open]'))
          button('dark').click()
          await waitFor('dark appearance', () => document.documentElement.dataset.theme === 'dark')
          button('Close settings').click()
          button('Source').click()
          await waitFor('source editor', () => document.querySelector('.cm-content')?.textContent.includes('preserve-me'))
        })()
      `)
      const expected = (await readFile(smokeFixture, 'utf8'))
        .replace('Edit this sample paragraph.', 'Updated paragraph.')
      assert.equal(await readFile(sourceFile, 'utf8'), expected)
      console.log('Electron workspace, block editor, themes, outline, and disk write: OK')
    }
  } finally {
    if (temporary) {
      if (!view.isDestroyed()) view.destroy()
      await queue
      workspaces.dispose()
      await rm(temporary, { recursive: true, force: true })
    }
  }
  if (smoke) app.exit(0)
}

function reportFailure(error: unknown) {
  console.error(error)
  app.exit(1)
}

if (smoke || app.requestSingleInstanceLock()) {
  app.on('second-instance', () => { window?.show(); window?.focus() })
  app.whenReady().then(openWindow).catch(reportFailure)
  app.on('activate', () => {
    if (!window) void openWindow().catch(reportFailure)
  })
  app.on('window-all-closed', () => {
    if (!smoke && process.platform !== 'darwin') app.quit()
  })
} else {
  app.quit()
}

import { app, BrowserWindow, ipcMain, Menu } from 'electron'
import assert from 'node:assert/strict'
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { aiStatusChannel, changedChannel, closeChannel, desktopChannel, menuChannel, type MenuAction } from './contract'
import { desktopCommands } from './desktop-api'
import { Workspaces } from './workspace'
import { WorkspaceFiles } from './shared/WorkspaceFiles'
import { ProjectAiSearch } from './search/ProjectAiSearch'
import { prepareAiSmoke, runAiSmoke } from './search/ai-smoke'

app.commandLine.appendSwitch('disable-background-networking')
app.commandLine.appendSwitch('disable-component-update')

const renderer = path.join(__dirname, 'renderer', 'index.html')
const aiSmoke = process.argv.includes('--prototype-ai-smoke')
const smoke = aiSmoke || process.argv.includes('--prototype-smoke')
const smokeFixture = path.join(__dirname, '..', 'fixtures', 'prototype.md')
let window: BrowserWindow | null = null

/**
 * Maps filesystem failures to user-visible messages.
 */
function readableError(error: unknown) {
  if (WorkspaceFiles.hasCode(error, 'EACCES', 'EPERM', 'EROFS')) return 'Permission denied. Check access to this file or folder.'
  if (WorkspaceFiles.hasCode(error, 'ENOENT', 'ENOTDIR')) return 'The file or folder is no longer available.'
  if (WorkspaceFiles.hasCode(error, 'ENOSPC', 'EDQUOT')) return 'There is not enough disk space.'
  if (WorkspaceFiles.hasCode(error, 'EEXIST', 'ENOTEMPTY')) return 'A file or folder with that name already exists.'
  if (WorkspaceFiles.hasCode(error, 'EBUSY', 'ETXTBSY')) return 'This file is in use.'
  if (WorkspaceFiles.hasCode(error, 'EXDEV')) return 'Moving between filesystems is unavailable.'
  return error instanceof Error ? error.message : 'The desktop operation failed.'
}

/**
 * Creates two disposable projects, one with enough rows to exercise virtualization.
 */
async function prepareSmokeProjects(temporary: string, workspaces: Workspaces) {
  const project = path.join(temporary, 'Smoke workspace')
  const second = path.join(temporary, 'Second workspace')
  const largeFolder = path.join(project, 'Bulk notes')
  await mkdir(largeFolder, { recursive: true })
  await mkdir(second)
  await writeFile(path.join(second, 'second.md'), '# Second project')
  for (let start = 0; start < 1250; start += 50) {
    await Promise.all(Array.from({ length: 50 }, (_, index) => {
      const file = 'note-' + String(start + index).padStart(4, '0') + '.md'
      return writeFile(path.join(largeFolder, file), '# ' + file)
    }))
  }
  const source = path.join(project, 'example.md')
  await copyFile(smokeFixture, source)
  await workspaces.openFolder(second)
  await workspaces.openFolder(project)
  return source
}

/**
 * Creates the secured Electron window and starts its workspace and IPC lifecycle.
 */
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
  const storage = temporary ? path.join(temporary, 'state') : app.getPath('userData')
  const workspaces = new Workspaces(storage, (token) => {
    if (!view.isDestroyed()) view.webContents.send(changedChannel, token)
  }, (token) => ai.invalidate(token))
  const ai = new ProjectAiSearch(
    workspaces,
    storage,
    path.join(__dirname, 'ai-worker.cjs'),
    aiSmoke ? path.resolve('models', 'multilingual-e5-small')
      : app.isPackaged ? undefined : path.join(app.getAppPath(), 'models', 'multilingual-e5-small'),
    (status) => {
      if (!view.isDestroyed()) view.webContents.send(aiStatusChannel, status)
    },
  )
  await workspaces.initialize()
  let approvedClose = false
  let queue: Promise<unknown> = Promise.resolve()
  const commands = desktopCommands(workspaces, view, () => {
    approvedClose = true
    setImmediate(() => { if (!view.isDestroyed()) view.close() })
  }, ai)
  ipcMain.handle(desktopChannel, async (event, name: unknown, ...args: unknown[]) => {
    if (event.sender !== view.webContents ||
        !event.senderFrame || event.senderFrame !== event.sender.mainFrame ||
        event.senderFrame.url !== pathToFileURL(renderer).href ||
        typeof name !== 'string' || !Object.hasOwn(commands, name)) {
      throw new Error('Invalid desktop request.')
    }
    try {
      if (name === 'searchProject') return await commands.searchProject.dispatch(args)
      if (name === 'searchAi') return await commands.searchAi.dispatch(args)
      const result = queue.then<unknown>(() => commands[name as keyof typeof commands].dispatch(args))
      queue = result.catch(() => {})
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
    void ai.stop()
    workspaces.dispose()
    window = null
  })
  view.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  view.webContents.on('will-navigate', (event) => event.preventDefault())
  view.webContents.session.webRequest.onBeforeRequest((details, callback) => {
    callback({ cancel: /^(https?|wss?):/i.test(details.url) })
  })
  /**
   * Builds a native menu callback that notifies the current renderer.
   */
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
    if (temporary && aiSmoke) await prepareAiSmoke(workspaces, temporary)
    const sourceFile = temporary && !aiSmoke ? await prepareSmokeProjects(temporary, workspaces) : null
    await view.loadFile(renderer)

    if (aiSmoke) {
      await runAiSmoke(view)
      console.log('Local AI worker, bilingual ranking, index refresh, stop, and project isolation: OK')
    }

    if (sourceFile) {
      await view.webContents.executeJavaScript(`
        (async () => {
          // Wait for IPC and renderer commits before interacting with the next control.
          const waitFor = async (description, find) => {
            for (let attempt = 0; attempt < 160; attempt++) {
              const result = find()
              if (result) return result
              await new Promise((resolve) => setTimeout(resolve, 25))
            }
            throw new Error('Waiting for ' + description + ': ' + document.body.innerText)
          }
          // Locate a button by its accessible label or visible text.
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
          await waitFor('focused heading', () => document.activeElement?.dataset.heading === 'markdown-preview')
          button('Visual').click()
          await waitFor('block insertion button', () => button('Add block')).then((add) => add.click())
          await waitFor('insert table', () => button('Table')).then((table) => table.click())
          await waitFor('visual table', () => document.querySelector('.tiptap table'))
          await waitFor('undo block insertion', () => button('Undo block change')).then((undo) => undo.click())
          await waitFor('undo completed', () => document.querySelector('[role=status]')?.textContent === 'Saved')
          // Simulate ordinary key navigation within the open app.
          const press = (target, key) => target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }))
          const appearance = button('Settings')
          appearance.focus()
          appearance.click()
          await waitFor('appearance dialog', () => document.querySelector('.settings-dialog[role="dialog"]'))
          button('dark').click()
          await waitFor('dark appearance', () => document.documentElement.dataset.theme === 'dark')
          press(document.activeElement, 'Escape')
          await waitFor('modal closed and focus restored', () =>
            !document.querySelector('.settings-dialog') && document.activeElement === appearance)
          button('Source').click()
          await waitFor('source editor', () => document.querySelector('.cm-content')?.textContent.includes('preserve-me'))
          button('Bulk notes').click()
          const tree = await waitFor('expanded file tree', () => {
            const container = document.querySelector('.virtual-tree')
            return container?.querySelector('[aria-label="note-0000.md"]') ? container : null
          })
          tree.focus()
          press(tree, 'End')
          await waitFor('virtual tree scrolling', () => tree.scrollTop > 20000)
          if (tree.querySelectorAll('[role=treeitem]').length > 40 ||
              document.getElementById(tree.getAttribute('aria-activedescendant'))?.getAttribute('aria-label') !== 'example.md') {
            throw new Error('Virtual tree did not maintain a bounded range and the active row')
          }
          button('Search project').click()
          const input = await waitFor('file finder input', () => document.querySelector('.quick-open input[role=combobox]'))
          await waitFor('mounted finder options', () => document.querySelector('.quick-results [role=option]'))
          if (document.querySelectorAll('.quick-results [role=option]').length > 35) {
            throw new Error('File finder mounted more than its visible range')
          }
          const firstOption = input.getAttribute('aria-activedescendant')
          press(input, 'ArrowDown')
          await waitFor('finder keyboard selection', () => {
            const activeOption = input.getAttribute('aria-activedescendant')
            return activeOption !== firstOption && document.getElementById(activeOption)?.getAttribute('aria-selected') === 'true'
          })
          Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, 'note-1249')
          input.dispatchEvent(new Event('input', { bubbles: true }))
          await waitFor('finder matches beyond the old result limit', () =>
            document.querySelector('.quick-results [role=option]')?.textContent.includes('note-1249'))
          press(input, 'Escape')
          await waitFor('file finder closed', () => !document.querySelector('.quick-open'))
          if (tree.scrollTop <= 20000) throw new Error('Closing the file finder moved the tree')

          button('Search project').click()
          await waitFor('contents search mode', () => button('Contents')).then((mode) => mode.click())
          const contents = await waitFor('contents search field', () =>
            document.querySelector('input[aria-label="Search project contents"]'))
          Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(contents, 'updated paragraph')
          contents.dispatchEvent(new Event('input', { bubbles: true }))
          await waitFor('content result with a saved excerpt', () => {
            const result = document.querySelector('.quick-results [role=option]')
            return result?.textContent.includes('Markdown preview') && !result.textContent.includes('.md') &&
              result.querySelector('mark')?.textContent.toLowerCase() === 'updated' &&
              result.querySelector('.search-excerpt')?.textContent.includes('Updated paragraph.')
          })
          contents.form.requestSubmit()
          await waitFor('opened content match', () =>
            !document.querySelector('.quick-open') && document.querySelector('section')?.textContent.includes('Updated paragraph.'))

          // Switch through the project manager to verify that each tree restores its own offset.
          const activate = async (name) => {
            document.querySelector('.project-switch').click()
            const project = await waitFor(name + ' project action', () =>
              [...document.querySelectorAll('.project-card')].find((item) =>
                item.querySelector('strong')?.textContent === name)?.querySelector('button'))
            project.click()
            await waitFor(name + ' project restored', () =>
              document.querySelector('.project-switch .project-name')?.textContent === name &&
              !document.querySelector('.project-card'))
          }
          await activate('Second workspace')
          await waitFor('second project files', () => button('second.md'))
          await activate('Smoke workspace')
          const restored = await window.novyk.call('snapshot')
          const session = await window.novyk.call('readSession', restored.active.token)
          if (session.treeScroll <= 20000 || !session.expanded.includes('Bulk notes')) {
            throw new Error('First project tree state was not saved: ' + JSON.stringify(session))
          }
          await waitFor('first project scroll position restored', () =>
            document.querySelector('.virtual-tree')?.scrollTop > 20000)
          await waitFor('first project document restored', () =>
            document.querySelector('section')?.textContent.includes('Updated paragraph.'))

          const entry = await waitFor('file row for context menu', () => button('note-1249.md'))
          const bounds = entry.getBoundingClientRect()
          entry.dispatchEvent(new MouseEvent('contextmenu', {
            bubbles: true, cancelable: true, button: 2, clientX: bounds.left + 20, clientY: bounds.top + 10,
          }))
          const fileMenu = await waitFor('file context menu', () => document.querySelector('[aria-label="Actions for note-1249.md"][role=menu]'))
          fileMenu.querySelector('[role=menuitem]').click()
          await waitFor('rename targets the right-clicked file', () =>
            document.querySelector('[aria-label="Move or rename"][role=dialog] input')?.value === 'note-1249.md')
          if (!document.querySelector('section')?.textContent.includes('Updated paragraph.')) {
            throw new Error('Opening a file action changed the open document.')
          }
          button('Cancel').click()
          await waitFor('file action dialog closed', () => !document.querySelector('[aria-label="Move or rename"][role=dialog]'))
          const fileTree = document.querySelector('.virtual-tree')
          fileTree.focus()
          fileTree.dispatchEvent(new KeyboardEvent('keydown', { key: 'F10', shiftKey: true, bubbles: true }))
          await waitFor('keyboard file context menu', () => document.querySelector('[aria-label="Actions for note-1249.md"][role=menu]'))
          press(document.activeElement, 'Escape')
          await waitFor('keyboard context menu closed', () => !document.querySelector('[aria-label="Actions for note-1249.md"][role=menu]'))
          const inlineMove = await waitFor('inline rename icon', () => button('Move or rename note-1249.md'))
          inlineMove.click()
          await waitFor('inline action targets the row', () =>
            document.querySelector('[aria-label="Move or rename"][role=dialog] input')?.value === 'note-1249.md')
          button('Cancel').click()

          document.querySelector('.workspace-rail [aria-label="Projects"]').click()
          await waitFor('project actions', () => button('Actions for Second workspace')).then((actions) => actions.click())
          const rename = await waitFor('rename menu item', () =>
            [...document.querySelectorAll('[role=menuitem]')].find((item) => item.textContent === 'Rename label'))
          rename.click()
          const field = await waitFor('project name input', () => document.querySelector('[role=dialog] input.control-input'))
          Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(field, 'Review workspace')
          field.dispatchEvent(new Event('input', { bubbles: true }))
          button('Continue').click()
          await waitFor('renamed project card', () =>
            [...document.querySelectorAll('article.control-card strong')].some((item) => item.textContent === 'Review workspace'))
        })()
      `)
      const expected = (await readFile(smokeFixture, 'utf8'))
        .replace('Edit this sample paragraph.', 'Updated paragraph.')
      assert.equal(await readFile(sourceFile, 'utf8'), expected)
      console.log('Electron editor, Base UI focus, virtual lists, project restoration, and disk write: OK')
    }
  } finally {
    if (temporary) {
      if (!view.isDestroyed()) view.destroy()
      await queue
      await ai.stop()
      workspaces.dispose()
      await rm(temporary, { recursive: true, force: true })
    }
  }
  if (smoke) app.exit(0)
}

/**
 * Logs a startup or smoke-test failure and exits with an error code.
 */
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

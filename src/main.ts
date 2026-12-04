import { app, BrowserWindow, ipcMain } from 'electron'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { readFixtureChannel } from './contract'

app.commandLine.appendSwitch('disable-background-networking')
app.commandLine.appendSwitch('disable-component-update')

const renderer = path.join(__dirname, 'renderer', 'index.html')
const fixture = path.join(__dirname, '..', 'fixtures', 'prototype.md')
let window: BrowserWindow | null = null

ipcMain.handle(readFixtureChannel, (event, ...args: unknown[]) => {
  const frame = event.senderFrame
  if (
    args.length !== 0 ||
    !window ||
    event.sender !== window.webContents ||
    frame !== event.sender.mainFrame ||
    frame.url !== pathToFileURL(renderer).href
  ) {
    throw new Error('Invalid prototype request')
  }
  return readFile(fixture, 'utf8')
})

async function openWindow() {
  const view = new BrowserWindow({
    title: 'novyk',
    width: 1050,
    height: 760,
    minWidth: 620,
    backgroundColor: '#f7f6f2',
    show: !process.argv.includes('--prototype-smoke'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  })
  window = view
  view.on('closed', () => { window = null })
  view.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  view.webContents.on('will-navigate', (event) => event.preventDefault())
  view.webContents.session.webRequest.onBeforeRequest((details, callback) => {
    callback({ cancel: /^(https?|wss?):/i.test(details.url) })
  })
  await view.loadFile(renderer)

  if (process.argv.includes('--prototype-smoke')) {
    const passed = await view.webContents.executeJavaScript(`
      (async () => {
        const waitFor = async (find) => {
          for (let attempt = 0; attempt < 100; attempt++) {
            const result = find()
            if (result) return result
            await new Promise((resolve) => setTimeout(resolve, 25))
          }
          throw new Error('Renderer did not reach the expected state')
        }
        const button = (label) => [...document.querySelectorAll('button')]
          .find((item) => item.textContent === label && !item.disabled)
        const fixture = await window.novyk.readFixture()
        if (!fixture.includes('Markdown preview') || typeof require !== 'undefined') return false
        await waitFor(() => document.querySelector('section table tbody'))
        const visual = await waitFor(() => button('Visual'))
        visual.click()
        const editor = await waitFor(() => document.querySelector('.tiptap'))
        if (!editor.textContent.includes('Edit this sample paragraph.')) return false
        editor.focus()
        const range = document.createRange()
        range.selectNodeContents(editor.firstElementChild)
        window.getSelection().removeAllRanges()
        window.getSelection().addRange(range)
        if (!document.execCommand('insertText', false, 'Updated paragraph.')) return false
        button('Apply to document').click()
        await waitFor(() => document.querySelector('section')?.textContent.includes('Updated paragraph.'))
        button('Source').click()
        const source = await waitFor(() => document.querySelector('.cm-content'))
        if (!source.textContent.includes('This comment must be preserved.')) return false
        if ((await window.novyk.readFixture()) !== fixture) return false
        return true
      })()
    `)
    console.log(passed ? 'Electron renderer, bridge and Tiptap: OK' : 'Electron smoke check failed')
    app.exit(passed ? 0 : 1)
  }
}

function reportFailure(error: unknown) {
  console.error(error)
  app.exit(1)
}

app.whenReady().then(openWindow).catch(reportFailure)
app.on('activate', () => {
  if (!window) void openWindow().catch(reportFailure)
})
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})

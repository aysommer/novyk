import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import type { BrowserWindow } from 'electron'
import type { Workspaces } from '../workspace'

/**
 * Creates two small, disposable projects for the real model and utility process checks.
 */
export async function prepareAiSmoke(workspaces: Workspaces, temporary: string) {
  const first = path.join(temporary, 'Search workspace')
  const other = path.join(temporary, 'Different workspace')
  await mkdir(first)
  await mkdir(other)
  await writeFile(path.join(first, 'account.md'), '# Account access\n\n## Reset credentials\n\nUse the password reset feature to regain access.')
  await writeFile(path.join(first, 'finance.md'), '# Finance office\n\nThe accounting office is open from nine to six. Reference ZX157.')
  await writeFile(path.join(other, 'separate.md'), '# Private project\n\nThis project is indexed only on request.')
  await workspaces.openFolder(other)
  await workspaces.openFolder(first)
}

/**
 * Exercises AI controls, bilingual ranking, cache reuse, refresh, and project isolation in Electron.
 */
export async function runAiSmoke(view: BrowserWindow) {
  await view.webContents.executeJavaScript(`
    (async () => {
      const assert = (condition, message) => { if (!condition) throw new Error(message) }
      let state
      const events = []
      const stopListening = window.novyk.onAiStatus((next) => {
        state = next
        events.push(next)
      })
      const waitFor = async (label, predicate) => {
        for (let attempt = 0; attempt < 800; attempt++) {
          const value = predicate()
          if (value) return value
          if (state?.phase === 'error') throw new Error(state.message)
          await new Promise((resolve) => setTimeout(resolve, 25))
        }
        throw new Error('Waiting for ' + label + ': ' + JSON.stringify(state))
      }
      const button = (label) => [...document.querySelectorAll('button')]
        .find((item) => (item.getAttribute('aria-label') ?? item.textContent) === label && !item.disabled)

      try {
        const { active, projects } = await window.novyk.call('snapshot')
        const { token } = active
        await waitFor('global search button', () => button('Search project')).then((item) => item.click())
        await waitFor('AI initially off', () => document.querySelector('.ai-search-status')?.textContent === 'AI ModeOff')
        assert((await window.novyk.call('searchProject', token, 'password'))[0]?.entry.name === 'account.md',
          'Lexical search is unavailable with AI stopped.')
        button('Start AI').click()
        await waitFor('local model and index', () => state?.phase === 'ready')
        assert(events.some((event) => event.phase === 'starting') && events.some((event) => event.phase === 'indexing'),
          'AI startup and indexing progress were not published.')
        await waitFor('recommended hybrid mode', () => button('Hybrid')?.getAttribute('aria-pressed') === 'true')

        button('Semantic').click()
        const input = document.querySelector('.quick-open input[role=combobox]')
        const query = '\\u041a\\u0430\\u043a \\u0432\\u043e\\u0441\\u0441\\u0442\\u0430\\u043d\\u043e\\u0432\\u0438\\u0442\\u044c \\u0434\\u043e\\u0441\\u0442\\u0443\\u043f \\u043a \\u0443\\u0447\\u0435\\u0442\\u043d\\u043e\\u0439 \\u0437\\u0430\\u043f\\u0438\\u0441\\u0438?'
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, query)
        input.dispatchEvent(new Event('input', { bubbles: true }))
        await waitFor('cross-language result', () => {
          const row = document.querySelector('.quick-results [role=option]')
          return row?.textContent.includes('Reset credentials') && row.textContent.includes('password reset') &&
            !row.textContent.includes('.md')
        })
        input.form.requestSubmit()
        await waitFor('matching section opened', () => document.activeElement?.dataset.heading === 'reset-credentials')

        const hybrid = await window.novyk.call('searchAi', token, 'ZX157', 'hybrid')
        assert(hybrid.some((hit) => hit.entry.path === 'finance.md'), 'Hybrid search lost an exact identifier.')
        const { revision } = await window.novyk.call('read', token, 'finance.md')
        const beforeEdit = events.length
        await window.novyk.call('save', token, 'finance.md', revision, '# Finance office\\n\\nReference VF299.')
        await waitFor('incremental vector refresh', () => events.slice(beforeEdit).some((event) => event.phase === 'indexing') && state?.phase === 'ready')
        assert((await window.novyk.call('searchAi', token, 'VF299', 'hybrid')).some((hit) => hit.excerpt.includes('VF299')),
          'The updated file was missing from search.')
        assert(!(await window.novyk.call('searchAi', token, 'ZX157', 'hybrid')).some((hit) => hit.excerpt.includes('ZX157')),
          'The old text remained in the vector index.')

        await window.novyk.call('stopAi', token)
        assert((await window.novyk.call('searchAi', token, query, 'semantic')).length === 0, 'Search ran after Stop.')
        assert((await window.novyk.call('searchProject', token, 'password')).length === 1, 'Stop disabled ordinary search.')
        await window.novyk.call('startAi', token)
        await window.novyk.call('stopAi', token)
        await window.novyk.call('startAi', token)
        await waitFor('ready after restart', () => state?.phase === 'ready')
        assert((await window.novyk.call('searchAi', token, query, 'semantic'))[0]?.entry.path === 'account.md',
          'The restarted process did not return the saved project index.')

        const other = projects.find((project) => project.name === 'Different workspace')
        const switched = await window.novyk.call('activate', other.id)
        await waitFor('worker stopped at project switch', () => state?.phase === 'off')
        assert((await window.novyk.call('searchAi', switched.active.token, query, 'semantic')).length === 0,
          'A different project unexpectedly inherited AI search.')
      } finally {
        stopListening()
      }
    })()
  `)
}

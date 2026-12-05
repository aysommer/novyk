import { desktop } from '../../renderer-desktop'
import { useEffect, useEffectEvent, useMemo, useState, type CSSProperties } from 'react'
import type { MenuAction } from '../../contract'
import { appStore, hasUnsavedChanges, useApp, type PanelForm } from '../../state/app-store'
import { useDarkTheme } from '../../state/useDarkTheme'
import { workspaceController } from '../../state/workspace-controller'
import { Navigation } from '../../shared/Navigation'
import { DocumentPane } from '../editor/DocumentPane'
import { EditForm } from '../projects/EditForm'
import { QuickOpen } from '../projects/QuickOpen'
import { Sidebar } from '../projects/Sidebar'
import { WelcomePanel } from '../projects/WelcomePanel'
import { AppearanceDialog } from './AppearanceDialog'
import { Feedback } from './Feedback'
import { Toolbar } from './Toolbar'

/**
 * The shell owns the open dialog while forms own their individual inputs.
 */
type ShellDialog = { kind: 'appearance' } | { kind: 'quick-open' } | { kind: 'form'; form: PanelForm }

/**
 * Mounts the workspace views and handles desktop menu commands and shortcuts.
 */
export function App() {
  const [dialog, setDialog] = useState<ShellDialog | null>(null)
  const dark = useDarkTheme()
  const settings = useApp((state) => state.settings)
  const active = useApp((state) => state.workspace?.active)
  const entries = useApp((state) => state.workspace?.entries)
  const allEntries = useMemo(
    () =>
      dialog?.kind === 'form' || dialog?.kind === 'quick-open'
        ? Navigation.rows(entries ?? []).map(({ entry }) => entry)
        : [],
    [entries, dialog?.kind],
  )
  const readingStyle = { '--reading-size': settings.size + 'px' } as CSSProperties

  /**
   * Opens a shell dialog for the supplied file or project operation.
   */
  function showForm(form: PanelForm) {
    setDialog({ kind: 'form', form })
  }

  /**
   * Opens the appearance preferences dialog.
   */
  function showAppearance() {
    setDialog({ kind: 'appearance' })
  }

  /**
   * Opens a scoped finder for the workspace file tree.
   */
  function showFinder() {
    setDialog({ kind: 'quick-open' })
  }

  /**
   * Dismisses the shell's current dialog.
   */
  function closeDialog() {
    setDialog(null)
  }

  /**
   * Handles save and quick-open shortcuts without intercepting unrelated keyboard events.
   */
  const keyEvent = useEffectEvent((event: KeyboardEvent) => {
    if (!event.ctrlKey && !event.metaKey) return
    const state = appStore.getState()
    const key = event.key.toLowerCase()
    if (key === 'k' && state.workspace?.active?.projectId && !dialog) {
      event.preventDefault()
      showFinder()
    }
    if (key === 's') {
      event.preventDefault()
      if (hasUnsavedChanges(state) && !dialog) void workspaceController.save()
    }
  })

  /**
   * Dispatches native File menu commands into the shell and controller.
   */
  const menuEvent = useEffectEvent((action: MenuAction) => {
    const state = appStore.getState()
    if (dialog || state.busy) return
    if (action === 'createProject') showForm({ kind: 'new-project' })
    else if (action === 'manageProjects') appStore.setState({ manager: Boolean(state.workspace?.active) })
    else void workspaceController.workspaceAction(action)
  })

  useEffect(() => {
    void workspaceController.initialize()
    const removeChange = desktop.onChange((token) => {
      void workspaceController.refresh(token)
    })
    const removeClose = desktop.onClose(() => {
      void workspaceController.closeWindow()
    })
    const removeMenu = desktop.onMenu((action) => menuEvent(action))
    const removeAiStatus = desktop.onAiStatus((ai) => appStore.setState({ ai }))
    /**
     * Passes browser keyboard events to the latest shell shortcut handler.
     */
    const onKey = (event: KeyboardEvent) => keyEvent(event)
    window.addEventListener('keydown', onKey)
    return () => {
      removeChange()
      removeClose()
      removeMenu()
      removeAiStatus()
      window.removeEventListener('keydown', onKey)
    }
  }, [])

  return (
    <main
      className="app-shell"
      data-sidebar={settings.sidebar}
      data-width={settings.width}
      style={readingStyle}
    >
      {settings.sidebar ? (
        <Sidebar
          onAppearance={showAppearance}
          onForm={showForm}
        />
      ) : null}
      <div
        className="work-area"
      >
        <Toolbar
          onAppearance={showAppearance}
          onSearch={showFinder}
        />
        <Feedback />
        <WelcomePanel
          onForm={showForm}
          onQuickOpen={showFinder}
        />
        <DocumentPane
          dark={dark}
        />
      </div>
      {dialog?.kind === 'form' ? (
        <EditForm
          form={dialog.form}
          folders={allEntries.filter((entry) => entry.kind === 'folder')}
          onCancel={closeDialog}
          onSubmit={(name, folder) => workspaceController.submit(dialog.form, name, folder)}
        />
      ) : dialog?.kind === 'appearance' ? (
        <AppearanceDialog
          onClose={closeDialog}
        />
      ) : dialog?.kind === 'quick-open' && active?.projectId ? (
        <QuickOpen
          key={active.token}
          token={active.token}
          entries={allEntries}
          onClose={closeDialog}
          onOpen={(entry, anchor) => {
            closeDialog()
            appStore.setState({ manager: false })
            void workspaceController.open(entry, anchor)
          }}
        />
      ) : null}
    </main>
  )
}

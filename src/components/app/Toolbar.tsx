import { BookOpen, Check, ChevronRight, Code2, ListTree, PanelLeft, PencilLine, Save, Settings2 } from 'lucide-react'
import { useMemo } from 'react'
import { MarkdownDocument } from '../../markdown'
import { appStore, hasUnsavedChanges, useApp } from '../../state/app-store'
import { workspaceController } from '../../state/workspace-controller'
import { modes, type Mode } from '../editor/types'
import { ChoiceGroup } from '../ui/ChoiceGroup'

const modeIcons = { read: BookOpen, visual: PencilLine, source: Code2 }
const modeChoices = (Object.keys(modes) as Mode[]).map((value) => {
  const Icon = modeIcons[value]
  return { value, content: <><Icon aria-hidden="true" />{modes[value]}</> }
})

/** Opens settings from the toolbar when the sidebar is collapsed. */
interface ToolbarProps { onAppearance: () => void }

/** Renders breadcrumbs, mode controls, save status, and view toggles. */
export function Toolbar({ onAppearance }: ToolbarProps) {
  const active = useApp((state) => state.workspace?.active)
  const path = useApp((state) => state.document?.path)
  const mode = useApp((state) => state.mode)
  const manager = useApp((state) => state.manager)
  const busy = useApp((state) => state.busy)
  const dirty = useApp(hasUnsavedChanges)
  const settings = useApp((state) => state.settings)
  const readerSource = useApp((state) => state.mode === 'read' ? state.source : '')
  const haveOutline = useMemo(() => MarkdownDocument.outline(readerSource).length > 0, [readerSource])
  if ((!active || manager) && settings.sidebar) return null
  const projectScreen = !active || manager
  return <header className={projectScreen ? "toolbar toolbar-compact" : "toolbar"}>
    {!settings.sidebar && <button className="icon-button" aria-label="Expand sidebar" title="Expand sidebar"
      onClick={() => appStore.setState({ settings: { ...settings, sidebar: true } })}><PanelLeft /></button>}
    {!projectScreen && <div className="breadcrumb" aria-label="Document path">
      {active && <button className="breadcrumb-project" disabled={busy}
        onClick={() => appStore.setState({ manager: !manager })}>{active.title}</button>}
      {path?.split('/').map((part, index, parts) => <span key={index} className={index === parts.length - 1 ? 'current' : ''}>
        <ChevronRight aria-hidden="true" />{part}
      </span>)}
    </div>}
    {path && !manager && <>
      <ChoiceGroup label="Document mode" className="mode-tabs" value={mode} items={modeChoices} disabled={busy}
        onChange={(value) => workspaceController.selectMode(value)} />
      <span className="save-status" role="status">{dirty ? <span className="unsaved-dot" /> : <Check aria-hidden="true" />}
        <span>{dirty ? 'Unsaved changes' : 'Saved'}</span></span>
      <button className="apply save-button" disabled={!dirty || busy}
        onClick={() => { void workspaceController.save() }}><Save aria-hidden="true" />Save</button>
      {mode === 'read' && haveOutline && <button className="icon-button" aria-label="Toggle outline" aria-pressed={settings.outline}
        title="Toggle outline" onClick={() => appStore.setState({ settings: { ...settings, outline: !settings.outline } })}><ListTree /></button>}
    </>}
    {!settings.sidebar && <button className="icon-button" aria-label="Settings" title="Settings" onClick={onAppearance}><Settings2 /></button>}
  </header>
}

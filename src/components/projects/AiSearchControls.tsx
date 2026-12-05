import { useState } from 'react'
import { Button } from '../../controls/button'
import { desktop } from '../../renderer-desktop'
import type { AiStatus } from '../../search/types'
import { DesktopErrors } from '../../shared/DesktopErrors'

/**
 * UI inputs for controlling the active project's optional AI process.
 */
type AiSearchControlsProps = {
  /**
   * Current project token used for every search operation.
   */
  token: string
  /**
   * Latest model and indexing status for this project.
   */
  status: AiStatus
  /**
   * Selects hybrid search when the requested start completes.
   */
  onStart: () => void
  /**
   * Returns the finder to its regular search modes.
   */
  onStop: () => void
}

/**
 * Produces a short status message for each worker phase.
 */
function describe({ phase, total, done, elapsedMs, skipped, message }: AiStatus) {
  switch (phase) {
    case 'starting': return 'Loading the local model…'
    case 'indexing': return total === undefined ? 'Preparing the vector index…' : `Indexing ${done} / ${total} files…`
    case 'ready': {
      const elapsed = ((elapsedMs ?? 0) / 1000).toFixed(1)
      const unreadable = skipped ? ` · ${skipped} skipped` : ''
      return `Ready · ${done} / ${total} files · ${elapsed}s${unreadable}`
    }
    case 'stopping': return 'Stopping the local AI process…'
    case 'error': return message ?? 'Unable to start AI Mode.'
    case 'off': return 'Off'
  }
}

/**
 * Shows explicit model controls, indexing progress, and recoverable errors.
 */
export function AiSearchControls({
  token,
  status,
  onStart,
  onStop,
}: AiSearchControlsProps) {
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const idle = status.phase === 'off' || status.phase === 'error'
  const ready = status.phase === 'ready'
  const stoppable = status.phase === 'starting' || status.phase === 'indexing' || ready

  /**
   * Runs one AI control action and reports native dialog or storage errors.
   */
  async function act(command: 'startAi' | 'stopAi' | 'chooseAiModel' | 'rebuildAi' | 'clearAi' | 'importAiDictionary') {
    if (pending) return
    setPending(true)
    setError('')
    if (command === 'startAi') onStart()
    if (command === 'clearAi' || command === 'stopAi') onStop()
    try {
      await desktop.call(command, token)
    } catch (reason) {
      setError(DesktopErrors.message(reason))
    } finally {
      setPending(false)
    }
  }

  return (
    <section
      className="ai-search-controls"
      aria-label="AI Mode"
    >
      <div
        className="ai-search-status"
        role="status"
      >
        <strong>AI Mode</strong>
        <span>{error || describe(status)}</span>
      </div>
      <div
        className="tools"
      >
        {idle ? (
          <Button
            variant="primary"
            disabled={pending}
            onClick={() => void act('startAi')}
          >
            Start AI
          </Button>
        ) : stoppable ? (
          <Button
            disabled={pending}
            onClick={() => void act('stopAi')}
          >
            Stop AI
          </Button>
        ) : null}
        {idle ? (
          <Button
            disabled={pending}
            onClick={() => void act('chooseAiModel')}
          >
            Choose model folder
          </Button>
        ) : null}
        {ready ? (
          <Button
            disabled={pending}
            onClick={() => void act('rebuildAi')}
          >
            Rebuild index
          </Button>
        ) : null}
        {idle || ready ? (
          <>
            <Button
              disabled={pending}
              onClick={() => void act('importAiDictionary')}
            >
              Import synonyms
            </Button>
            <Button
              disabled={pending}
              onClick={() => void act('clearAi')}
            >
              Clear index
            </Button>
          </>
        ) : null}
      </div>
    </section>
  )
}

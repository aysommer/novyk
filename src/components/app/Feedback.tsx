import { Button } from '../../controls/button'
import { useApp } from '../../state/app-store'
import { workspaceController } from '../../state/workspace-controller'

/**
 * Shows errors, notices, and the available actions when disk contents conflict with a draft.
 */
export function Feedback() {
  const error = useApp((state) => state.error)
  const note = useApp((state) => state.note)
  const conflict = useApp((state) => state.conflict)
  const document = useApp((state) => state.document)
  const busy = useApp((state) => state.busy)
  return (
    <>
      {error ? (
        <p
          className="feedback"
          role="alert"
        >
          {error}
        </p>
      ) : null}
      {note ? (
        <p
          className="feedback"
        >
          {note}
        </p>
      ) : null}
      {conflict && document ? (
        <div
          role="alert"
          className="feedback"
        >
          {conflict.current ? 'This file changed on disk.' : 'This file is missing on disk.'}
          <div
            className="tools"
          >
            <Button
              disabled={busy}
              onClick={() => workspaceController.reloadConflict()}
            >
              {conflict.current ? 'Reload disk version' : 'Discard draft'}
            </Button>
            <Button
              disabled={busy}
              onClick={() => {
                void workspaceController.saveCopy()
              }}
            >
              Save a copy
            </Button>
            {conflict.current ? (
              <Button
                disabled={busy}
                onClick={() => {
                  void workspaceController.save(conflict.current?.revision)
                }}
              >
                Overwrite disk version
              </Button>
            ) : null}
          </div>
        </div>
      ) : null}
    </>
  )
}

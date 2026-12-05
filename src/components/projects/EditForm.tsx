import { Input } from '../../controls/input'
import { Button } from '../../controls/button'
import { useRef, useState, type FormEvent } from 'react'
import type { PanelForm } from '../../state/app-store'
import type { Entry } from '../../workspace'
import { Navigation } from '../../shared/Navigation'
import { DesktopErrors } from '../../shared/DesktopErrors'
import { Dropdown } from '../../controls/select'
import { Modal } from '../../controls/dialog'

/**
 * Data and callbacks for the create, rename, and move dialogs.
 */
type EditFormProps = {
  /**
   * Operation being edited and its context.
   */
  form: PanelForm
  /**
   * Folders available as destinations.
   */
  folders: Entry[]
  /**
   * Saves the supplied name and destination. Resolves to true on success.
   */
  onSubmit: (name: string, folder: string) => Promise<boolean>
  /**
   * Dismisses the form without saving.
   */
  onCancel: () => void
}

/**
 * Captures a file or project change and displays any failure without closing the form.
 */
export function EditForm({
  form,
  folders,
  onSubmit,
  onCancel,
}: EditFormProps) {
  const input = useRef<HTMLInputElement>(null)
  const [name, setName] = useState(
    form.kind === 'rename-project' ? form.project.name : form.kind === 'move-entry' ? form.entry.name : '',
  )
  const [destination, setDestination] = useState(
    form.kind === 'move-entry' ? Navigation.parent(form.entry.path) : '',
  )
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const title =
    form.kind === 'new-project'
      ? 'Create project'
      : form.kind === 'rename-project'
        ? 'Rename project'
        : form.kind === 'move-entry'
          ? 'Move or rename'
          : form.entryKind === 'file'
            ? 'New Markdown file'
            : 'New folder'

  /**
   * Submits the form once and keeps its values available for retry on failure.
   */
  async function submit(event: FormEvent) {
    event.preventDefault()
    if (submitting) return
    setSubmitting(true)
    setError('')
    try {
      if (await onSubmit(name.trim(), destination)) onCancel()
    } catch (reason) {
      setError(DesktopErrors.message(reason))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Modal
      label={title}
      locked={submitting}
      initialFocus={input}
      onClose={onCancel}
    >
      <form
        onSubmit={submit}
      >
        <h2>{title}</h2>
        <label>
          Name{' '}
          <Input
            ref={input}
            value={name}
            onChange={(event) => setName(event.target.value)}
            required={form.kind !== 'new-project'}
            disabled={submitting}
          />
        </label>
        {form.kind === 'new-project' ? (
          <p>
            Enter a name to create a subfolder in the location you choose. Leave the name blank to use an empty folder
            you select or create in the folder picker.
          </p>
        ) : null}
        {form.kind === 'move-entry' ? (
          <label>
            Destination
            <Dropdown
              label="Destination"
              value={destination}
              disabled={submitting}
              onChange={setDestination}
              options={[
                { value: '', label: 'Project root' },
                ...folders
                  .filter((folder) => !Navigation.contains(folder.path, form.entry.path))
                  .map((folder) => ({ value: folder.path, label: folder.path })),
              ]}
            />
          </label>
        ) : null}
        {error ? (
          <p
            role="alert"
          >
            {error}
          </p>
        ) : null}
        <div
          className="tools"
        >
          <Button
            type="button"
            onClick={onCancel}
            disabled={submitting}
          >
            Cancel
          </Button>
          <Button
            variant="primary"
            type="submit"
            disabled={submitting}
          >
            {form.kind === 'new-project' ? 'Choose folder' : 'Continue'}
          </Button>
        </div>
      </form>
    </Modal>
  )
}

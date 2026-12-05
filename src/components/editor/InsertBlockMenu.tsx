import { Input } from '../../controls/input'
import { Button } from '../../controls/button'
import { useState } from 'react'
import {
  Braces,
  Heading,
  Image as ImageIcon,
  List,
  ListChecks,
  ListOrdered,
  Minus,
  Quote,
  Table2,
  Type,
} from 'lucide-react'

const blockChoices = [
  { title: 'Text', icon: Type, markdown: 'New paragraph' },
  { title: 'Heading', icon: Heading, markdown: '## New heading' },
  { title: 'Bulleted list', icon: List, markdown: '- List item' },
  { title: 'Numbered list', icon: ListOrdered, markdown: '1. List item' },
  { title: 'Task list', icon: ListChecks, markdown: '- [ ] New task' },
  { title: 'Quote', icon: Quote, markdown: '> New quote' },
  { title: 'Code block', icon: Braces, markdown: '```text\nCode\n```' },
  { title: 'Table', icon: Table2, markdown: '| Column 1 | Column 2 |\n| --- | --- |\n| Value | Value |' },
  { title: 'Divider', icon: Minus, markdown: '---' },
  { title: 'Image', icon: ImageIcon, markdown: '' },
]

/**
 * Callbacks for inserting a template or reporting an invalid image path.
 */
type InsertBlockMenuProps = {
  /**
   * Inserts the chosen block as Markdown.
   */
  add: (markdown: string) => void
  /**
   * Closes the dialog.
   */
  onClose: () => void
  /**
   * Reports a message the application can display.
   */
  onError: (message: string) => void
}

/**
 * Presents block templates and collects the source path and alt text for images.
 */
export function InsertBlockMenu({
  add,
  onClose,
  onError,
}: InsertBlockMenuProps) {
  const [image, setImage] = useState(false)
  const [imagePath, setImagePath] = useState('')
  const [altText, setAltText] = useState('')
  return (
    <div
      className="slash-menu"
    >
      {image ? (
        <form
          className="inline-form"
          onSubmit={(event) => {
            event.preventDefault()
            const path = imagePath.trim()
            if (!path || /^[a-z][a-z0-9+.-]*:|^[/\\]|[<>\p{Cc}]/iu.test(path)) {
              onError('Enter a relative path to an image in this project.')
              return
            }
            const label = altText.replace(/[\\[\]]/g, '\\$&')
            add('![' + label + '](<' + path + '>)')
          }}
        >
          <Input
            autoFocus
            aria-label="Image path"
            placeholder="attachments/image.png"
            required
            value={imagePath}
            onChange={(event) => setImagePath(event.target.value)}
          />
          <Input
            aria-label="Image description"
            placeholder="Image description"
            value={altText}
            onChange={(event) => setAltText(event.target.value)}
          />
          <Button
            variant="primary"
            type="submit"
          >
            Insert image
          </Button>
          <Button
            type="button"
            onClick={() => setImage(false)}
          >
            Back
          </Button>
        </form>
      ) : (
        <div
          className="slash-grid"
          role="group"
          aria-label="Insert a block"
        >
          {blockChoices.map(({ title, icon: Icon, markdown }) => (
            <Button
              key={title}
              autoFocus={title === 'Text'}
              onClick={() => {
                if (markdown) add(markdown)
                else {
                  setImagePath('')
                  setAltText('')
                  setImage(true)
                }
              }}
            >
              <Icon />
              {title}
            </Button>
          ))}
        </div>
      )}
      <Button
        variant="quiet"
        onClick={onClose}
      >
        Close menu
      </Button>
    </div>
  )
}

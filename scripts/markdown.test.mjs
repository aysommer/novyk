import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { MarkdownDocument, MarkdownLinks } from '../src/markdown.ts'

const fixture = await readFile(new URL('../fixtures/prototype.md', import.meta.url), 'utf8')
const paragraph = 'Edit this sample paragraph.'
const indexOf = (source, text) => MarkdownDocument.visualBlocks(source).findIndex((block) => block.text.startsWith(text))

test('visual edits preserve every byte outside the selected block, including BOM and CRLF', () => {
  for (const source of [fixture, '\uFEFF' + fixture.replaceAll('\n', '\r\n')]) {
    const index = indexOf(source, paragraph)
    const replacement = '**New** paragraph.'
    assert.equal(MarkdownDocument.replaceVisualBlock(source, index, replacement), source.replace(paragraph, replacement))
    assert.equal(MarkdownDocument.replaceVisualBlock(source, index, paragraph), source)
  }
})

test('heading, list, table, and quote edits leave unrelated Markdown unchanged', () => {
  const cases = [
    ['# Heading', '## Revised'],
    ['- [ ] First', '- [x] First'],
    ['| Key |\n| --- |\n| Value |', '| Key |\n| --- |\n| **Updated** |'],
    ['> A quote', '> A **longer** quote'],
    ['![Diagram](images/one.png)', '![New description](images/two.png)'],
    ['```js\nlet value = 1\n```', '```js\nlet value = 2\n```'],
  ]
  for (const [before, after] of cases) {
    const content = '# Title\n\n' + before + '\n\n<!-- keep -->\n\nA separate paragraph.\n'
    assert.equal(MarkdownDocument.replaceVisualBlock(content, 1, after), content.replace(before, after))
  }
})

test('protected blocks and changes that alter a neighboring node fall back to source', () => {
  assert.deepEqual(MarkdownDocument.visualBlocks(fixture).filter(({ editable }) => !editable).map(({ type }) => type),
    ['yaml', 'html', 'list', 'blockquote'])
  for (const value of ['[[Wiki link]]', '> [!NOTE]\n> Text', '$x$', '<script></script>']) {
    assert.equal(MarkdownDocument.visualBlocks(value)[0]?.editable, false, value)
    assert.throws(() => MarkdownDocument.replaceVisualBlock(fixture, indexOf(fixture, paragraph), value), /Source mode/)
  }
  assert.throws(() => MarkdownDocument.replaceVisualBlock('Text\n# Heading', 1, 'Another sentence'), /neighboring Markdown/)
  assert.throws(() => MarkdownDocument.replaceVisualBlock(fixture, 0, 'Metadata'), /Source mode/)
})

test('insertion and removal retain source spacing and refuse merging distinct lists', () => {
  const original = '# Title\n\nText.\n\n<!-- preserve -->\n'
  assert.equal(MarkdownDocument.insertVisualBlock(original, 1, '> Quote'), '# Title\n\nText.\n\n> Quote\n\n<!-- preserve -->\n')
  assert.equal(MarkdownDocument.insertVisualBlock('\uFEFF', -1, '# Title'), '\uFEFF# Title')
  assert.equal(MarkdownDocument.replaceVisualBlock(original, 1, ''), '# Title\n\n\n\n<!-- preserve -->\n')
  assert.throws(() => MarkdownDocument.insertVisualBlock('- First\n', 0, '- Second'), /neighboring Markdown/)
  assert.equal(MarkdownDocument.sameMarkdown('*Example*', '_Example_'), true)
})

test('outline slugs handle duplicate headings, formatting, and nested headings', () => {
  assert.deepEqual(MarkdownDocument.outline('# **Setup**\n\n## Setup\n\n> ### Local setup').map(({ slug, depth }) => [slug, depth]),
    [['setup', 1], ['setup-1', 2], ['local-setup', 3]])
})

test('relative links stay within the project and protocols are restricted', () => {
  assert.deepEqual(MarkdownLinks.resolve('guides/start.md', '../Other%20notes.md#first%20step'),
    { kind: 'document', path: 'Other notes.md', anchor: 'first step' })
  assert.deepEqual(MarkdownLinks.resolve('guides/start.md', '#setup'), { kind: 'heading', anchor: 'setup' })
  assert.deepEqual(MarkdownLinks.resolve('guide.md', 'media/figure.png'), { kind: 'attachment', path: 'media/figure.png' })
  assert.deepEqual(MarkdownLinks.resolve('guide.md', 'https://example.com'), { kind: 'external', href: 'https://example.com' })
  for (const href of ['../../outside.md', '/tmp/secret.md', 'javascript:alert(1)', 'C:%5Csecret.md', 'file:///secret.md']) {
    assert.equal(MarkdownLinks.resolve('guides/start.md', href), null)
  }
})

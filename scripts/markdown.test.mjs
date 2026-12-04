import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { editableParagraph, replaceParagraph } from '../src/markdown.ts'

const fixture = await readFile(new URL('../fixtures/prototype.md', import.meta.url), 'utf8')
const paragraph = 'Edit this sample paragraph.'

test('a visual edit preserves all bytes outside the selected paragraph', () => {
  for (const source of [fixture, '\uFEFF' + fixture.replaceAll('\n', '\r\n')]) {
    const replacement = '**New** paragraph.'
    assert.equal(replaceParagraph(source, replacement), source.replace(paragraph, replacement))
    assert.equal(replaceParagraph(source, paragraph), source)
  }
})

test('unsupported structures fall back to source mode', () => {
  assert.equal(editableParagraph('[[Wiki-link]]\n\n> [!TIP]\n'), null)
  for (const value of ['# Heading', '<img src="https://example.com">', 'A\n\nB', '']) {
    assert.throws(() => replaceParagraph(fixture, value), /Source mode/)
  }
})

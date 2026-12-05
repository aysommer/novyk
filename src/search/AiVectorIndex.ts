import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'
import path from 'node:path'
import { LocalE5, dimensions, tokenLimit } from './LocalE5'
import { MarkdownDocument } from '../markdown'
import { WorkspaceFiles } from '../shared/WorkspaceFiles'
import type { DocumentData } from '../workspace'
import type { SearchHit } from './types'
import { modelFiles } from './ai-protocol'

const format = 3
const minimumSimilarity = 0.76
const embeddingBatchSize = 8

/**
 * Source excerpt, optional heading, and normalized float32 embedding.
 */
type Passage = {
  title: string
  anchor?: string
  text: string
  vector: string
}

/**
 * Cached embeddings for one revision of a file.
 */
type VectorDocument = { revision: string; title: string; passages: Passage[] }

/**
 * Versioned cache written only after a complete indexing pass.
 */
type VectorCache = { signature: string; documents: [string, VectorDocument][] }

/**
 * Loaded document paired with in-memory float32 vectors for ranking.
 */
type RankedDocument = { file: string; title: string; passages: { passage: Passage; vector: Float32Array }[] }

/**
 * Encodes local Markdown, persists vectors, and ranks passages in the utility process.
 */
export class AiVectorIndex {
  private model?: LocalE5
  private signature = ''
  private indexFile = ''
  private documents = new Map<string, VectorDocument>()
  private ranked: RankedDocument[] = []
  private pending = new Map<string, VectorDocument>()
  private reusable = new Map<string, VectorDocument>()

  /**
   * Loads the installed model and accepts only a cache for the same model assets and format.
   */
  async load(modelDirectory: string, indexFile: string) {
    const hash = createHash('sha256').update(String(format))
    for (const name of modelFiles) {
      hash.update(name)
      for await (const chunk of createReadStream(path.join(modelDirectory, name))) hash.update(chunk)
    }
    this.signature = hash.digest('hex')
    this.indexFile = indexFile
    this.model = await LocalE5.load(modelDirectory)

    try {
      const cache = await WorkspaceFiles.loadJson<VectorCache | null>(indexFile, null)
      if (cache?.signature === this.signature && Array.isArray(cache.documents)) {
        const documents = new Map(cache.documents)
        // Validate the shapes before making any cached document reusable.
        this.prepare(documents)
        this.documents = documents
      }
    } catch (error) {
      if (!(error instanceof SyntaxError || error instanceof TypeError || error instanceof RangeError)) throw error
      this.documents.clear()
    }
  }

  /**
   * Starts a fresh manifest, reusing cached vectors by content revision across renames.
   */
  begin(rebuild: boolean) {
    this.pending = new Map()
    this.reusable = rebuild ? new Map() : new Map([...this.documents.values()].map((item) => [item.revision, item]))
  }

  /**
   * Embeds new or changed passages in small batches.
   */
  async add(documents: DocumentData[]) {
    const model = this.model!
    for (const document of documents) {
      const cached = this.reusable.get(document.revision)
      if (cached) {
        this.pending.set(document.path, cached)
        continue
      }
      const sections = MarkdownDocument.searchSections(document.source)
      const chunks = sections.flatMap(({ title, anchor, text }) =>
        this.split(text || title, title).map((text) => ({ title, anchor, text })),
      )
      const passages: Passage[] = []
      for (let offset = 0; offset < chunks.length; offset += embeddingBatchSize) {
        const batch = chunks.slice(offset, offset + embeddingBatchSize)
        const inputs = batch.map(({ title, text }) => AiVectorIndex.passage(title, text))
        const vectors = await model.embed(inputs)
        for (const [index, chunk] of batch.entries()) {
          const vector = vectors.subarray(index * dimensions, (index + 1) * dimensions)
          passages.push({ ...chunk, vector: Buffer.from(vector.buffer, vector.byteOffset, vector.byteLength).toString('base64') })
        }
      }
      const indexed = { revision: document.revision, title: sections.find((section) => section.title)?.title ?? '', passages }
      this.reusable.set(document.revision, indexed)
      this.pending.set(document.path, indexed)
    }
  }

  /**
   * Verifies the new index and atomically replaces the previous cache when it changed.
   */
  async commit() {
    const changed = this.pending.size !== this.documents.size ||
      [...this.pending].some(([file, value]) => this.documents.get(file) !== value)
    const ranked = this.prepare(this.pending)
    if (changed) {
      const cache: VectorCache = { signature: this.signature, documents: [...this.pending] }
      await WorkspaceFiles.atomicWrite(this.indexFile, JSON.stringify(cache))
    }
    this.documents = this.pending
    this.ranked = ranked
    this.pending = new Map()
    this.reusable.clear()
  }

  /**
   * Ranks by cosine similarity, retaining only the best matching passage per file.
   */
  async find(query: string): Promise<SearchHit[]> {
    const model = this.model!
    const vector = await model.embed(['query: ' + query])
    const matches = []
    for (const { file, title, passages } of this.ranked) {
      let best: { score: number; passage: Passage } | undefined
      for (const item of passages) {
        let score = 0
        for (let index = 0; index < dimensions; index++) score += vector[index] * item.vector[index]
        if (score >= minimumSimilarity && (!best || score > best.score)) best = { score, passage: item.passage }
      }
      if (best) matches.push({ file, title, ...best })
    }

    return matches.sort((a, b) => b.score - a.score || a.file.localeCompare(b.file)).map(({ file, title, passage }) => ({
      entry: { kind: 'file', path: file, name: path.posix.basename(file) },
      title: title || undefined,
      section: passage.title || undefined,
      anchor: passage.anchor,
      excerpt: passage.text.replace(/\s+/gu, ' '),
    }))
  }

  /**
   * Makes headings searchable alongside their original text.
   */
  private static passage(title: string, text: string) {
    const heading = Array.from(title).slice(0, 120).join('')
    return 'passage: ' + (heading && title !== text ? heading + '\n' : '') + text
  }

  /**
   * Splits long section text with overlap and verifies each passage against the tokenizer limit.
   */
  private split(text: string, title: string): string[] {
    const points = Array.from(text)
    const chunks: string[] = []
    const model = this.model!
    for (let start = 0; start < points.length;) {
      let end = Math.min(points.length, start + 900)
      let slice = points.slice(start, end).join('').trim()
      while (model.count(AiVectorIndex.passage(title, slice)) > tokenLimit) {
        end = start + Math.floor((end - start) / 2)
        slice = points.slice(start, end).join('').trim()
      }
      if (slice) chunks.push(slice)
      if (end === points.length) break
      start = end - Math.min(120, Math.floor((end - start) / 4))
    }
    return chunks
  }

  /**
   * Checks persisted entries before turning base64 vectors into typed arrays.
   */
  private prepare(documents: Map<string, VectorDocument>): RankedDocument[] {
    return [...documents].map(([file, document]) => {
      if (typeof file !== 'string' || typeof document?.revision !== 'string' ||
          typeof document.title !== 'string' || !Array.isArray(document.passages)) {
        throw new TypeError('Invalid vector cache document.')
      }
      const passages = document.passages.map((passage) => {
        if (typeof passage?.title !== 'string' || typeof passage?.text !== 'string' ||
            (passage.anchor !== undefined && typeof passage.anchor !== 'string') ||
            typeof passage?.vector !== 'string') throw new TypeError('Invalid vector cache passage.')
        const bytes = Buffer.from(passage.vector, 'base64')
        if (bytes.length !== dimensions * Float32Array.BYTES_PER_ELEMENT) throw new RangeError('Invalid cached vector size.')
        const vector = new Float32Array(bytes.buffer, bytes.byteOffset, dimensions)
        if (!vector.every(Number.isFinite)) throw new RangeError('Invalid cached vector.')
        return { passage, vector }
      })
      return { file, title: document.title, passages }
    })
  }
}

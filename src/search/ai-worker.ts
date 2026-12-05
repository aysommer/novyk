import { AiVectorIndex } from './AiVectorIndex'
import type { AiReply, AiRequest } from './ai-protocol'

const port = process.parentPort
const index = new AiVectorIndex()
let queue: Promise<void> = Promise.resolve()

/**
 * Dispatches commands in order so inference and index writes cannot overlap.
 */
function run(message: AiRequest) {
  switch (message.operation) {
    case 'load': return index.load(...message.args)
    case 'begin': return index.begin(...message.args)
    case 'add': return index.add(...message.args)
    case 'commit': return index.commit()
    case 'find': return index.find(...message.args)
  }
}

port.on('message', ({ data }: { data: AiRequest }) => {
  queue = queue.then(async () => {
    let reply: AiReply
    try {
      reply = { id: data.id, result: await run(data) }
    } catch (error) {
      reply = { id: data.id, error: error instanceof Error ? error.message : 'Local AI operation failed.' }
    }
    port.postMessage(reply)
  })
})

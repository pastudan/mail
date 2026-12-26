import { parentPort } from 'node:worker_threads'
import { boot, handle } from './mailbox.js'
boot()
parentPort.on('message', async ({ id, path, input }) => {
  try {
    parentPort.postMessage({ id, result: await handle(path, input) })
  } catch (e) {
    parentPort.postMessage({ id, error: e.message })
  }
})

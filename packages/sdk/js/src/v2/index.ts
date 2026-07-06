export * from "./client.js"
export * from "./server.js"

import { createLeptoscodeClient } from "./client.js"
import { createLeptoscodeServer } from "./server.js"
import type { ServerOptions } from "./server.js"

export * as data from "./data.js"

export async function createLeptoscode(options?: ServerOptions) {
  const server = await createLeptoscodeServer({
    ...options,
  })

  const client = createLeptoscodeClient({
    baseUrl: server.url,
  })

  return {
    client,
    server,
  }
}

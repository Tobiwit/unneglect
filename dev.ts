import { mkdir, readFile, writeFile } from 'node:fs/promises'
import type { IncomingMessage } from 'node:http'
import type { Plugin } from 'vite'
import type { Db } from './server/db.js'

const DATA = '.data'

/** Runs the API, an embedded Postgres and the reminder schedule inside the Vite dev server. */
export function backend(): Plugin {
  return {
    name: 'unneglect-backend',
    apply: 'serve',
    async configureServer(server) {
      if (process.env.VITEST) return
      await mkdir(DATA, { recursive: true })
      await loadKeys()
      const { PGlite } = await import('@electric-sql/pglite')
      const pg = await PGlite.create(`${DATA}/pg`)
      await pg.exec(await readFile('server/schema.sql', 'utf8'))
      const db: Db = { query: async (sql, params) => (await pg.query(sql, params)).rows as never }

      const tick = async () => {
        const { remind } = await server.ssrLoadModule('/server/remind.ts')
        await remind(db)
      }
      const timer = setInterval(() => void tick().catch(console.error), 60_000)
      server.httpServer?.on('close', () => clearInterval(timer))

      server.middlewares.use(async (req, res, next) => {
        if (!req.url?.startsWith('/api/')) return next()
        try {
          const { handle } = await server.ssrLoadModule('/server/app.ts')
          const response: Response = await handle(await toRequest(req), db)
          res.writeHead(response.status, Object.fromEntries(response.headers))
          res.end(Buffer.from(await response.arrayBuffer()))
        } catch (error) {
          next(error)
        }
      })
    },
  }
}

async function toRequest(req: IncomingMessage) {
  const chunks: Buffer[] = []
  for await (const chunk of req) chunks.push(chunk as Buffer)
  return new Request(`http://${req.headers.host}${req.url}`, {
    method: req.method!,
    headers: req.headers as Record<string, string>,
    body: chunks.length ? Buffer.concat(chunks) : undefined,
  })
}

async function loadKeys() {
  if (process.env.VAPID_PRIVATE_KEY) return
  const file = `${DATA}/vapid.json`
  let keys = await readFile(file, 'utf8').then(JSON.parse, () => null)
  if (!keys) {
    const { generateVAPIDKeys } = await import('web-push')
    keys = generateVAPIDKeys()
    await writeFile(file, JSON.stringify(keys))
  }
  process.env.VAPID_PUBLIC_KEY = keys.publicKey
  process.env.VAPID_PRIVATE_KEY = keys.privateKey
}

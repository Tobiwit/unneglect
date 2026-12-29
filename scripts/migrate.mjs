import { readFile } from 'node:fs/promises'
import postgres from 'postgres'

const url = process.env.DATABASE_URL
if (!url) {
  console.warn('DATABASE_URL is not set, skipping migration')
  process.exit(0)
}
const sql = postgres(url, { max: 1, prepare: false, onnotice: () => {} })
await sql.unsafe(await readFile(new URL('../server/schema.sql', import.meta.url), 'utf8'))
await sql.end()
console.log('schema is up to date')

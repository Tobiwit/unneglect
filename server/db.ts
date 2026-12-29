import postgres from 'postgres'

export interface Db {
  query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T[]>
}

let shared: Db | undefined

export function connect(): Db {
  if (shared) return shared
  const url = process.env.DATABASE_URL
  if (!url) throw new Error('DATABASE_URL is not set')
  // prepare: false keeps this safe behind transaction poolers
  const sql = postgres(url, { max: 3, idle_timeout: 20, prepare: false })
  shared = { query: async (text, params = []) => [...(await sql.unsafe(text, params as never[]))] as never }
  return shared
}

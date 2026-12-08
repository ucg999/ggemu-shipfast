import postgres, { type Sql } from 'postgres'
import { translatePostgresSql } from './postgres-sql.ts'
import { managedSchemaNoop } from './vps-managed-schema.ts'

type QueryRow = Record<string, unknown>
export type DatabaseResult = { success: boolean; meta: { changes: number; last_row_id?: number }; results?: QueryRow[] }

export type DatabaseStatement = {
  bind: (...values: unknown[]) => DatabaseStatement
  first: <T = QueryRow>() => Promise<T | null>
  all: <T = QueryRow>() => Promise<{ results: T[] }>
  run: () => Promise<DatabaseResult>
}

export type DatabaseLike = {
  prepare: (query: string) => DatabaseStatement
  batch: (statements: DatabaseStatement[]) => Promise<DatabaseResult[]>
  transaction?: <T>(operation: (db: DatabaseLike) => Promise<T>) => Promise<T>
}

type ConnectionOptions = { hyperdrive?: boolean }
const productionClients = new Map<string,Sql>()
async function releaseClient(client:Sql) { if(process.env.VPS_ENV!=='production')await client.end({timeout:1}) }
function beginOperation(client:Sql,operation:any):Promise<any> {return process.env.VPS_ENV==='production'&&process.env.VPS_READ_ONLY==='1'?client.begin('read only',operation) as any:client.begin(operation) as any}
export async function closeProductionDatabaseClients() { await Promise.all([...productionClients.values()].map(client=>client.end({timeout:3})));productionClients.clear() }

export function postgresDatabase(connectionString: string, options: ConnectionOptions = {}): DatabaseLike {
  return {
    async transaction<T>(operation: (db: DatabaseLike) => Promise<T>): Promise<T> {
      const client = createClient(connectionString, options)
      try {
        return await beginOperation(client,async (tx:any) => operation(transactionDatabase(tx))) as T
      } finally { await releaseClient(client) }
    },
    prepare(query) {
      return createStatement(connectionString, query, [], options)
    },
    async batch(statements) {
      const client = createClient(connectionString, options)
      try {
        return await beginOperation(client,async (transaction:any) => {
          const results = []
          let previousChanges = 0
          for (const statement of statements as PostgresStatement[]) {
            const result = await statement.execute(transaction, previousChanges)
            results.push(result)
            previousChanges = result.meta.changes
          }
          return results
        })
      } finally {
        await releaseClient(client)
      }
    },
  }
}

function transactionDatabase(executor: Pick<Sql, 'unsafe'>): DatabaseLike {
  return {
    prepare(source) {
      const make = (values: unknown[] = []): DatabaseStatement => ({
        bind: (...next) => make(next),
        first: async <T>() => ((await executeRows(executor, source, values))[0] as T) ?? null,
        all: async <T>() => ({ results: await executeRows(executor, source, values) as unknown as T[] }),
        run: async () => { const rows = await executeRows(executor, source, values); return { success: true, meta: { changes: Number(rows.count) || 0 } } },
      })
      return make()
    },
    batch: async statements => { const results = []; for (const statement of statements) results.push(await statement.run()); return results },
  }
}

type PostgresStatement = DatabaseStatement & {
  execute: (sql: Pick<Sql, 'unsafe'>, previousChanges?: number) => Promise<DatabaseResult>
}

export function postgresClientOptions(connectionString: string, options: ConnectionOptions = {}) {
  const hostname = new URL(connectionString).hostname
  const throughHyperdrive = options.hyperdrive || hostname.endsWith('.hyperdrive.local') || hostname.endsWith('.workers.alt')
  return {
    max: process.env.VPS_ENV==='production'?4:1,
    idle_timeout: 20,
    connect_timeout: 10,
    prepare: false,
    fetch_types: false,
    ...(throughHyperdrive ? {} : { ssl: 'require' as const }),
  }
}

function createClient(connectionString: string, options: ConnectionOptions) {
  if(process.env.VPS_ENV==='production'){
    let client=productionClients.get(connectionString)
    if(!client){client=postgres(connectionString,postgresClientOptions(connectionString,options));productionClients.set(connectionString,client)}
    return client
  }
  return postgres(connectionString, postgresClientOptions(connectionString, options))
}

async function withClient<T>(connectionString: string, options: ConnectionOptions, operation: (client: Sql) => Promise<T>) {
  const client = createClient(connectionString, options)
  try {
    return process.env.VPS_ENV==='production'&&process.env.VPS_READ_ONLY==='1'?await beginOperation(client,operation):await operation(client)
  } finally {
    await releaseClient(client)
  }
}

function createStatement(connectionString: string, source: string, values: unknown[] = [], options: ConnectionOptions = {}): PostgresStatement {
  const statement: PostgresStatement = {
    bind(...nextValues) {
      return createStatement(connectionString, source, nextValues, options)
    },
    async first<T>() {
      const rows = await withClient(connectionString, options, client => executeRows(client, source, values))
      return (rows[0] as T | undefined) ?? null
    },
    async all<T>() {
      const rows = await withClient(connectionString, options, client => executeRows(client, source, values))
      return { results: rows as unknown as T[] }
    },
    async run() {
      return withClient(connectionString, options, client => statement.execute(client))
    },
    async execute(executor, previousChanges = 0) {
      const rows = await executeRows(executor, source, values, previousChanges)
      return {
        success: true,
        meta: {
          changes: Number(rows.count) || 0,
          ...(typeof rows[0]?.id === 'number' ? { last_row_id: rows[0].id } : {}),
        },
        ...(rows.length ? { results: rows as unknown as QueryRow[] } : {}),
      }
    },
  }
  return statement
}

async function executeRows(sql: Pick<Sql, 'unsafe'>, source: string, values: unknown[], previousChanges = 0) {
  const query = translatePostgresSql(source, previousChanges)
  try {
    if (process.env.VPS_ENV === 'production' && await managedSchemaNoop(sql as any, query)) {
      return Object.assign([], {count:0}) as any
    }
    const rows = await sql.unsafe(query, values.map(normalizeParameter) as Parameters<Sql['unsafe']>[1])
    for (const row of rows) normalizeRow(row as QueryRow)
    return rows
  } catch (error) {
    console.error('Supabase query failed', {
      query: query.replace(/\s+/g, ' ').slice(0, 240),
      message: error instanceof Error ? error.message : String(error),
      code: typeof error === 'object' && error && 'code' in error ? String(error.code) : undefined,
    })
    throw error
  }
}

function normalizeParameter(value: unknown) {
  return value === undefined ? null : value
}

function normalizeRow(row: QueryRow) {
  for (const [key, value] of Object.entries(row)) {
    if ((key.endsWith('_json') || key === 'bets_json') && value !== null && typeof value === 'object') {
      row[key] = JSON.stringify(value)
    } else if (value instanceof Date) {
      const iso = value.toISOString()
      row[key] = key === 'today' || key.endsWith('_date') ? iso.slice(0, 10) : iso.replace('T', ' ').replace('Z', '')
    } else if (typeof value === 'string' && (key === 'coins_gained' || key.endsWith('_at_ms'))) {
      row[key] = Number(value)
    }
  }
}

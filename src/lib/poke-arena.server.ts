import { env } from 'cloudflare:workers'
import { memberDb, originalGameDb } from './member-auth.server'
import { ensurePokeSchema, type PokeStores } from './poke-arena-store.ts'
export const pokeLocalPreview=()=>import.meta.env.DEV&&!env.HYPERDRIVE?.connectionString&&!env.SUPABASE_DATABASE_URL
let ready:Promise<void>|undefined
export async function pokeStores():Promise<PokeStores>{
  if(pokeLocalPreview())return (await import('./poke-arena-local.server')).localPokeStores
  const stores={game:originalGameDb(),wallet:memberDb()}
  ready??=ensurePokeSchema(stores.game).catch(error=>{ready=undefined;throw error})
  await ready
  return stores
}

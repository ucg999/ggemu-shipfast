import { originalGameDb } from './member-auth.server'

// Only the local cabinet preview uses the isolated SQLite queue and board.
export async function coinBoardDb(id:string){
  if(import.meta.env.DEV && import.meta.env.MODE==='local-preview' && (id==='coin-dcity'||id==='coin-ylwq')){
    const {previewRankings}=await import('./dcity-offline.server')
    return previewRankings()
  }
  return originalGameDb()
}

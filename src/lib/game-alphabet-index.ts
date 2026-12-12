export function getGameAlphabetIndex(game: { original_name?: string; name?: string }) {
  const initial = (game.original_name || game.name || '').normalize('NFKC').trim().charAt(0).toUpperCase()
  return /^[A-Z]$/.test(initial) ? initial : '#'
}

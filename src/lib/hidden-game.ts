export function isHiddenGame(game: { _id?: string; url_slug?: string }) {
  return game._id === '6b1b92ab816fad0d20c58717' || game.url_slug === 'legend-of-mir-2-html5-2001'
}

// Keep account initialization ahead of profile code, including cache-versioned URLs.
export function injectMuBootstrap(html: string, bootstrap: string): string {
  const profile = /<script\b[^>]*\bsrc\s*=\s*(["'])profile\.js(?:\?[^"']*)?\1[^>]*>/i
  if (!profile.test(html)) throw new Error('MU profile script missing')
  return html.replace(profile, tag => bootstrap + tag)
}

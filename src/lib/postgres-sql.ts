export function translatePostgresSql(source: string, previousChanges = 0) {
  let query = source.trim().replace(/;\s*$/, '')
  if (/^insert\s+into\s+member_number_sequence\s+default\s+values$/i.test(query)) {
    return `SELECT nextval('member_number_sequence')::integer AS id`
  }
  const ignoreConflict = /^insert\s+or\s+ignore\s+/i.test(query)
  query = query
    .replace(/^insert\s+or\s+ignore\s+/i, 'INSERT ')
    .replace(/datetime\('now',\s*'-(30|15) minutes'\)/gi, (_, minutes: string) => `CURRENT_TIMESTAMP - INTERVAL '${minutes} minutes'`)
    .replace(/datetime\('now',\s*'-1 year'\)/gi, "CURRENT_TIMESTAMP - INTERVAL '1 year'")
    .replace(/datetime\('now'\)/gi, 'CURRENT_TIMESTAMP')
    .replace(/datetime\(period_key,\s*'\+7 days',\s*'\+19 hours'\)/gi, "(CAST(period_key AS TIMESTAMP) + INTERVAL '7 days 19 hours')")
    .replace(/date\('now'\)/gi, 'CURRENT_DATE')
    .replace(/\bchanges\(\)/gi, String(Math.max(0, Math.floor(previousChanges))))
    .replace(/\bMAX\((\w+),\s*excluded\.(\w+)\)/gi, 'GREATEST($1, excluded.$2)')

  const table = query.match(/^INSERT\s+INTO\s+([\w.]+)/i)?.[1]
  if (table && /\bDO UPDATE SET\b/i.test(query)) {
    query = query.replace(/(\bDO UPDATE SET\b)([\s\S]*)/i, (_, prefix: string, update: string) => prefix + update.replace(
      /(?<![\w.])(score|wins|losses|cashout_coins|bomb_hits|ghost_hits|won_coins|lost_coins)(?=\s*[+,])/g,
      `${table}.$1`,
    ))
  }

  let parameter = 0
  // Do not turn question marks inside SQL string literals into parameters.
  query = query.replace(/'(?:''|[^'])*'|\?/g, token => token === '?' ? `$${++parameter}` : token)
  if (ignoreConflict && !/\bon\s+conflict\b/i.test(query)) query += ' ON CONFLICT DO NOTHING'
  return query
}

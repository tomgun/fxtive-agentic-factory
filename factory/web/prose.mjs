// The shape of a message as written by a model or a person: headings, lists, quotes, code and
// plain paragraphs. One reading for the terminal and the browser. Nothing here draws anything.
/** The blocks of a text, in order. Runs of empty lines are one gap, and none at the start or end. */
export function blocks(text) {
  const out = []
  let code = null
  for (const line of String(text).split('\n')) {
    const fence = /^\s*(?:```|~~~)/.test(line)
    if (code) {
      if (fence) {
        out.push({ type: 'code', lines: code })
        code = null
      } else code.push(line)
      continue
    }
    let m
    if (fence) code = []
    else if (!line.trim()) {
      if (out.length && out.at(-1).type !== 'gap') out.push({ type: 'gap' })
    } else if ((m = /^\s{0,3}(#{1,6})\s+(.*)$/.exec(line))) out.push({ type: 'heading', level: m[1].length, text: m[2].trim() })
    else if (/^\s*([-*_])(?:\s*\1){2,}\s*$/.test(line)) out.push({ type: 'rule' })
    else if ((m = /^(\s*)(?:[-*•]|(\d+)[.)])\s+(.*)$/.exec(line))) out.push({ type: 'item', depth: Math.min(3, Math.floor(m[1].length / 2)), mark: m[2] ? m[2] + '.' : '•', text: m[3] })
    else if ((m = /^\s*>\s?(.*)$/.exec(line))) out.push({ type: 'quote', text: m[1] })
    else out.push({ type: 'para', text: line.trim() })
  }
  // An unclosed fence is still code: a cut answer must not turn into running text.
  if (code) out.push({ type: 'code', lines: code })
  while (out.at(-1)?.type === 'gap') out.pop()
  return out
}
// Parts between a mark, alternately outside and inside it. A mark without its pair stays as written.
const between = (text, mark) => {
  const parts = text.split(mark)
  if (parts.length % 2 === 0) parts.splice(-2, 2, parts.at(-2) + mark + parts.at(-1))
  return parts
}
/** A line as runs of plain, bold and code text. */
export function spans(text) {
  const out = []
  between(String(text), '`').forEach((part, i) => {
    if (i % 2) return part && out.push({ text: part, code: true })
    between(part, '**').forEach((t, j) => t && out.push(j % 2 ? { text: t, bold: true } : { text: t }))
  })
  return out
}

/**
 * The person's own messages of a conversation as an outline: where each one is, its first line and
 * how many answers follow it before the next one. Pure.
 */
export function outline(body) {
  const mine = body.map((m, index) => ({ m, index })).filter(({ m }) => m.role === 'user')
  return mine.map(({ m, index }, i) => {
    const first = String(m.text || '').trim().split('\n')[0]
    const until = mine[i + 1]?.index ?? body.length
    return { index, text: first.length > 120 ? first.slice(0, 117) + '…' : first, at: m.at, answers: body.slice(index + 1, until).filter((x) => x.role === 'assistant').length }
  })
}
/**
 * The conversations that changed since the person last had them open. seen: id → [revision, message count].
 * A conversation never opened in this browser is not flagged, so a first visit does not mark everything.
 */
export function unseen(chats, seen) {
  return new Set(chats.filter((t) => Array.isArray(seen[t.id]) && Number.isInteger(seen[t.id][0]) && t.rev > seen[t.id][0]).map((t) => t.id))
}


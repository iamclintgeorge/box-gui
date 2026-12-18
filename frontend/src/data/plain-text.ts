// Frappe's text fields hold HTML; this is what they say. It reads the HTML with a parser, so nothing in
// it runs. `lines` keeps paragraphs apart; without it the text is one line, for a title or a cell.
export function plainText(value: unknown, lines = false): string {
  if (value == null || typeof value === 'object') return ''
  const text = String(value)
  if (!/<[a-z!/]/i.test(text)) return text
  const spaced = text.replace(/<(br|\/p|\/div|\/li|\/h\d)[^>]*>/gi, '\n$&')
  const plain = (new DOMParser().parseFromString(spaced, 'text/html').body.textContent ?? '').trim()
  return lines ? plain.replace(/\n{3,}/g, '\n\n') : plain.replace(/\s+/g, ' ')
}

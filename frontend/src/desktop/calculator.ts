// Sums typed into the palette: + - * / ^, brackets and a trailing % ("20% of" is not). It reads the text
// itself rather than running it as code.
export function calculate(text: string): number | null {
  const source = text.replace(/[\s,]/g, '').replace(/×/g, '*').replace(/÷/g, '/').replace(/=$/, '')
  // A lone number is not a sum, and neither is a date or a phone number with letters in it.
  if (!/^[\d.+\-*/^()%]+$/.test(source) || !/\d/.test(source) || !/[+\-*/^%]/.test(source.slice(1))) return null
  const parser = new Parser(source)
  const value = parser.sum()
  return parser.isDone() && Number.isFinite(value) ? Number(value.toPrecision(12)) : null
}

class Parser {
  private at = 0
  constructor(private readonly source: string) {}

  isDone(): boolean { return this.at === this.source.length }

  sum(): number {
    let value = this.product()
    for (;;) {
      if (this.take('+')) value += this.product()
      else if (this.take('-')) value -= this.product()
      else return value
    }
  }

  private product(): number {
    let value = this.signed()
    for (;;) {
      if (this.take('*')) value *= this.signed()
      else if (this.take('/')) value /= this.signed()
      else return value
    }
  }

  private signed(): number {
    if (this.take('-')) return -this.signed()
    if (this.take('+')) return this.signed()
    const base = this.value()
    return this.take('^') ? base ** this.signed() : base
  }

  private value(): number {
    let value: number
    if (this.take('(')) {
      value = this.sum()
      if (!this.take(')')) return NaN
    } else {
      const digits = /^(\d+\.?\d*|\.\d+)/.exec(this.source.slice(this.at))
      if (!digits) return NaN
      this.at += digits[0].length
      value = Number(digits[0])
    }
    while (this.take('%')) value /= 100
    return value
  }

  private take(character: string): boolean {
    if (this.source[this.at] !== character) return false
    this.at += 1
    return true
  }
}

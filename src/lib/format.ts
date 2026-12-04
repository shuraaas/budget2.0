const fmt2 = new Intl.NumberFormat('ru-RU', { minimumFractionDigits: 0, maximumFractionDigits: 2 })
const fmt0 = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 0 })

export const round2 = (v: number) => Math.round((v + Number.EPSILON) * 100) / 100 + 0 || 0

export function money(v: number, currency = '₽', opts: { whole?: boolean; sign?: boolean } = {}) {
  const r = round2(v)
  const abs = (opts.whole ? fmt0 : fmt2).format(Math.abs(r))
  const sign = r < 0 ? '−' : opts.sign && r > 0 ? '+' : ''
  return `${sign}${abs} ${currency}`
}

export function sanitizeAmount(input: string): string {
  const s = input.replace(/−/g, '-').replace(/[^\d.,-]/g, '')
  const sep = s.match(/[.,]/)?.[0]
  const [int, ...frac] = s.replace(/-/g, '').split(/[.,]/)
  return (s.startsWith('-') ? '-' : '') + int + (sep ? sep + frac.join('') : '')
}

/** «1 000,50» / «1000.5» / «-200» → число; пусто или мусор → null */
export function parseAmount(input: string): number | null {
  const s = input.replace(/[\s ]/g, '').replace(',', '.').replace('−', '-')
  if (!/^-?\d+(\.\d{0,2})?$/.test(s)) return null
  const n = Number(s)
  return Number.isFinite(n) ? n : null
}

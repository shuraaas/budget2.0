const fmt2 = new Intl.NumberFormat('ru-RU', { minimumFractionDigits: 0, maximumFractionDigits: 2 })
const fmt0 = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 0 })

export const round2 = (v: number) => Math.round((v + Number.EPSILON) * 100) / 100 + 0 || 0

export function money(v: number, currency = '₽', opts: { whole?: boolean; sign?: boolean } = {}) {
  const r = round2(v)
  const abs = (opts.whole ? fmt0 : fmt2).format(Math.abs(r))
  const sign = r < 0 ? '−' : opts.sign && r > 0 ? '+' : ''
  return `${sign}${abs} ${currency}`
}

function cleanTerm(t: string): string {
  const [int, ...frac] = t.replace(/[^\d.,]/g, '').split(/[.,]/)
  return int + (frac.length ? ',' + frac.join('').slice(0, 2) : '')
}

export function sanitizeAmount(input: string, allowSum = false): string {
  const s = input.replace(/−/g, '-').replace(allowSum ? /[^\d.,+-]/g : /[^\d.,-]/g, '')
  const terms = s.split('+').map(cleanTerm)
  const body = terms.filter((t, i) => t !== '' || i === terms.length - 1).join('+')
  return (s.startsWith('-') ? '-' : '') + body
}

/** «1 000,50» / «1000.5» / «-200» → число; пусто или мусор → null */
export function parseAmount(input: string): number | null {
  const terms = input.replace(/[\s ]/g, '').replace(/−/g, '-').split('+')
  if (terms.length > 1 && terms[terms.length - 1] === '') terms.pop()
  let sum = 0
  for (const t of terms) {
    const s = t.replace(',', '.')
    if (!/^-?\d+(\.\d{0,2})?$/.test(s)) return null
    sum += Number(s)
  }
  return Number.isFinite(sum) ? round2(sum) : null
}

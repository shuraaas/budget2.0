/**
 * Google Sheets хранит даты как «серийные числа»: дни с 30.12.1899.
 * Дробная часть — время суток. Работаем в локальном времени пользователя.
 */
const MS_PER_DAY = 86_400_000
const EPOCH_UTC = Date.UTC(1899, 11, 30)

export const MONTHS_SHORT = ['янв', 'фев', 'мар', 'апр', 'май', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек']
export const MONTHS_FULL = [
  'Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь',
  'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь',
]

export interface YMD { y: number; m: number; d: number } // m: 1..12

export function ymdToSerial({ y, m, d }: YMD): number {
  return Math.round((Date.UTC(y, m - 1, d) - EPOCH_UTC) / MS_PER_DAY)
}

export function serialToYMD(serial: number): YMD {
  const dt = new Date(EPOCH_UTC + Math.floor(serial) * MS_PER_DAY)
  return { y: dt.getUTCFullYear(), m: dt.getUTCMonth() + 1, d: dt.getUTCDate() }
}

export function todayYMD(now = new Date()): YMD {
  return { y: now.getFullYear(), m: now.getMonth() + 1, d: now.getDate() }
}

/** Текущий момент как серийное число (дата + время), для «Дата добавления» */
export function nowSerial(now = new Date()): number {
  const day = ymdToSerial(todayYMD(now))
  const secs = now.getHours() * 3600 + now.getMinutes() * 60 + now.getSeconds()
  return day + secs / 86_400
}

export function daysInMonth(y: number, m: number): number {
  return new Date(Date.UTC(y, m, 0)).getUTCDate()
}

/** 'YYYY-MM-DD' для <input type="date"> */
export function ymdToIso({ y, m, d }: YMD): string {
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`
}
export function isoToYMD(iso: string): YMD | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso)
  return m ? { y: +m[1], m: +m[2], d: +m[3] } : null
}

export function formatDay(serial: number, now = new Date()): string {
  const t = ymdToSerial(todayYMD(now))
  const s = Math.floor(serial)
  if (s === t) return 'Сегодня'
  if (s === t - 1) return 'Вчера'
  const { y, m, d } = serialToYMD(s)
  const base = `${d} ${['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'][m - 1]}`
  return y === now.getFullYear() ? base : `${base} ${y}`
}

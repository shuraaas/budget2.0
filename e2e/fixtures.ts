import { test as base, type Page } from '@playwright/test'

const SCOPES = 'https://www.googleapis.com/auth/drive.file https://www.googleapis.com/auth/drive.appdata openid email'
const DAY = 86_400_000
const serial = (ms: number) => Math.floor((ms - Date.UTC(1899, 11, 30)) / DAY)

function budgetData() {
  const today = serial(Date.now())
  const accounts = [
    ['1', true, true, 'Яндекс банк', '', 100000, null, 0, false, 0, false, '₽'],
    ['2', true, false, 'Подушка', '', 50000, null, 0, false, 0, false, '₽'],
    ['3', true, false, 'Наличные', '', 3000, null, 0, false, 0, false, '₽'],
  ]
  const cats = ['Продукты', 'Транспорт', 'Готовая еда', 'Дом', 'Машина', 'Подарки']
  const categories = [
    ...cats.map((c, i) => [String(i + 1), true, true, false, c, '', 0]),
    ['7', true, false, true, 'Зарплата', '', 0],
    ['8', true, true, true, 'Перевод', '', 0],
  ]
  const expenses = Array.from({ length: 150 }, (_, i) => {
    const d = today - Math.floor(i / 3)
    return [i + 1, d, 'Расходы', 'Яндекс банк', cats[i % cats.length], 100 + i * 7, `запись ${i + 1}`, 'test', d + 0.5, '₽']
  })
  const incomes = [[1, today - 5, 'Яндекс банк', 'Зарплата', 90000, 'зп', 'test', today - 5 + 0.5, '₽']]
  return { accounts, categories, expenses, incomes }
}

export type Fake = { keyboard: (h: number, offsetTop?: number) => Promise<void> }

async function mockGoogle(page: Page) {
  const data = budgetData()
  await page.route('https://accounts.google.com/**', (r) =>
    r.fulfill({ contentType: 'text/javascript', body: 'window.google={accounts:{oauth2:{initCodeClient:()=>({requestCode(){}}),initTokenClient:()=>({requestAccessToken(){}})},id:{}}};' }),
  )
  await page.route('https://apis.google.com/**', (r) => r.fulfill({ contentType: 'text/javascript', body: '' }))
  await page.route('https://sheets.googleapis.com/**', (r) => {
    const url = r.request().url()
    if (url.includes('values:batchGet') && url.includes('H2')) return r.fulfill({ json: { valueRanges: [{ values: data.expenses.map((x) => x.slice(7, 9)) }, { values: data.incomes.map((x) => x.slice(6, 8)) }] } })
    if (url.includes('values:batchGet')) return r.fulfill({ json: { valueRanges: [{ values: data.accounts }, { values: data.categories }, { values: data.expenses }, { values: data.incomes }] } })
    return r.fulfill({ json: { properties: { title: 'Тест' }, sheets: [] } })
  })
  await page.route('https://www.googleapis.com/**', (r) => {
    const url = r.request().url()
    if (url.includes('/drive/v3/files') && url.includes('appDataFolder')) return r.fulfill({ json: { files: [] } })
    if (url.includes('userinfo')) return r.fulfill({ json: { email: 'test@example.com' } })
    return r.fulfill({ json: { id: 'settings' } })
  })
}

async function seed(page: Page, standalone: boolean) {
  await page.addInitScript(
    ({ scopes, standalone }) => {
      localStorage.setItem('budget.auth', JSON.stringify({ token: 'test', exp: Date.now() + 3_600_000, email: 'test@example.com', scope: scopes }))
      localStorage.setItem('budget.settings', JSON.stringify({ settings: { version: 1, spreadsheet: { id: 'sheet', name: 'Тест' }, hidden: {}, updatedAt: 1 }, dirty: false, migrated: false }))
      if (standalone) Object.defineProperty(navigator, 'standalone', { get: () => true })
    },
    { scopes: SCOPES, standalone },
  )
}

async function fakeVisualViewport(page: Page) {
  await page.addInitScript(() => {
    const target = new EventTarget()
    let kb = 0
    let shift = 0
    const vv = Object.assign(target, {})
    const props: Record<string, () => number> = {
      width: () => window.innerWidth,
      height: () => window.innerHeight - kb,
      offsetTop: () => shift,
      offsetLeft: () => 0,
      pageTop: () => window.scrollY,
      pageLeft: () => window.scrollX,
      scale: () => 1,
    }
    for (const [k, get] of Object.entries(props)) Object.defineProperty(vv, k, { get })
    Object.defineProperty(window, 'visualViewport', { get: () => vv })
    window.addEventListener('resize', () => vv.dispatchEvent(new Event('resize')))
    ;(window as unknown as { __keyboard: (h: number, offsetTop: number) => void }).__keyboard = (h, offsetTop) => {
      kb = h
      shift = offsetTop
      vv.dispatchEvent(new Event('resize'))
    }
  })
}

async function recorder(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as { __scrolls: number[] }
    w.__scrolls = []
    window.addEventListener('scroll', () => w.__scrolls.push(window.scrollY), { passive: true })
    const f = window as unknown as { __focuses: { bottom: number; preventScroll: boolean }[] }
    f.__focuses = []
    const focus = HTMLElement.prototype.focus
    HTMLElement.prototype.focus = function (opts?: FocusOptions) {
      if (this.tagName === 'INPUT') f.__focuses.push({ bottom: Math.round(this.getBoundingClientRect().bottom), preventScroll: !!opts?.preventScroll })
      focus.call(this, opts)
    }
  })
}

export const test = base.extend<{ app: Page; fake: Fake }>({
  app: async ({ page }, provide) => {
    await mockGoogle(page)
    await seed(page, false)
    await fakeVisualViewport(page)
    await recorder(page)
    await page.goto('/')
    await page.getByRole('button', { name: 'Добавить операцию' }).waitFor()
    await provide(page)
  },
  fake: async ({ app }, provide) => {
    await provide({ keyboard: (h, offsetTop = 0) => app.evaluate(([h, o]) => (window as unknown as { __keyboard: (h: number, o: number) => void }).__keyboard(h, o), [h, offsetTop] as const) })
  },
})

export { expect } from '@playwright/test'

export async function settle(page: Page, ms = 600) {
  await page.waitForTimeout(ms)
}

export async function sample<T>(page: Page, ms: number, fn: string): Promise<T[]> {
  return page.evaluate(
    ({ ms, fn }) =>
      new Promise<T[]>((resolve) => {
        const read = new Function(`return (${fn})()`) as () => T
        const out: T[] = []
        const start = performance.now()
        const tick = () => {
          out.push(read())
          if (performance.now() - start < ms) requestAnimationFrame(tick)
          else resolve(out)
        }
        requestAnimationFrame(tick)
      }),
    { ms, fn },
  )
}

export async function scrollEvents(page: Page) {
  return page.evaluate(() => {
    const w = window as unknown as { __scrolls: number[] }
    const out = w.__scrolls.slice()
    w.__scrolls.length = 0
    return out
  })
}

export async function startTrack(page: Page, selector: string) {
  await page.evaluate((selector) => {
    const w = window as unknown as { __track: { tops: number[]; on: boolean } }
    const el = document.querySelector(selector)!
    w.__track = { tops: [], on: true }
    const tick = () => {
      if (!w.__track.on) return
      w.__track.tops.push(Math.round(el.getBoundingClientRect().top))
      requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
  }, selector)
}

export async function stopTrack(page: Page) {
  return page.evaluate(() => {
    const w = window as unknown as { __track: { tops: number[]; on: boolean } }
    w.__track.on = false
    return w.__track.tops
  })
}

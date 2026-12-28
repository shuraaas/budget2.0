import { expect, sample, scrollEvents, settle, startTrack, stopTrack, test } from './fixtures'

const SHEET = '[data-slot="sheet-content"]'

async function openHistoryScrolled(page: import('@playwright/test').Page, y = 700) {
  await page.getByRole('button', { name: 'История' }).click()
  await page.getByRole('button', { name: /запись 40 ·/ }).waitFor()
  await page.evaluate((y) => window.scrollTo(0, y), y)
  await settle(page, 300)
  await scrollEvents(page)
  return page.evaluate(() => window.scrollY)
}

async function markRowInView(page: import('@playwright/test').Page) {
  const vp = page.viewportSize()!
  const ok = await page.evaluate(({ x, y }) => {
    const row = document.elementFromPoint(x, y)?.closest('main button')
    row?.setAttribute('data-probe', '')
    return !!row
  }, { x: vp.width / 2, y: vp.height / 2 })
  expect(ok).toBe(true)
  return { x: vp.width / 2, y: vp.height / 2 }
}

async function expectStill(page: import('@playwright/test').Page) {
  const tops = await stopTrack(page)
  expect(tops.length).toBeGreaterThan(10)
  expect(new Set(tops).size, `положение строки по кадрам: ${tops.join(',')}`).toBe(1)
}

async function iosScrollsPage(page: import('@playwright/test').Page) {
  await page.evaluate(() => window.scrollBy(0, 300))
  await settle(page, 100)
}

test('«Новая операция»: страница под окном стоит на месте при открытии, клавиатуре и закрытии', async ({ app }) => {
  const y = await openHistoryScrolled(app)
  await markRowInView(app)
  await startTrack(app, '[data-probe]')
  await app.getByRole('button', { name: 'Добавить операцию' }).click()
  await app.locator(SHEET).waitFor()
  await settle(app)
  await iosScrollsPage(app)
  await app.getByRole('button', { name: 'Закрыть' }).click()
  await app.locator(SHEET).waitFor({ state: 'detached' })
  await settle(app)
  await expectStill(app)
  expect(await app.evaluate(() => window.scrollY)).toBe(y)
})

test('карточка операции: страница стоит на месте при открытии и закрытии', async ({ app }) => {
  const y = await openHistoryScrolled(app)
  const at = await markRowInView(app)
  await startTrack(app, '[data-probe]')
  await app.touchscreen.tap(at.x, at.y)
  await app.locator(SHEET).waitFor()
  await settle(app)
  await iosScrollsPage(app)
  await app.getByRole('button', { name: 'Закрыть' }).click()
  await app.locator(SHEET).waitFor({ state: 'detached' })
  await settle(app)
  await expectStill(app)
  expect(await app.evaluate(() => window.scrollY)).toBe(y)
})

test('сумма в фокусе после открытия «Новой операции»', async ({ app }) => {
  await app.getByRole('button', { name: 'Добавить операцию' }).click()
  await app.locator(SHEET).waitFor()
  await settle(app)
  const focused = await app.evaluate(() => {
    const el = document.activeElement as HTMLInputElement | null
    return el?.tagName === 'INPUT' && el.inputMode === 'decimal'
  })
  expect(focused).toBe(true)
})

test('контент и нижнее меню не сдвигаются, пока окно открыто', async ({ app }) => {
  await openHistoryScrolled(app)
  const rects = () =>
    app.evaluate(() => {
      const r = (el: Element | null) => (el ? el.getBoundingClientRect() : null)
      const m = r(document.querySelector('main'))
      const n = r(document.querySelector('nav'))
      return { mainX: m?.left, mainTop: m?.top, mainW: m?.width, navBottom: n?.bottom, bodyW: document.body.clientWidth }
    })
  const before = await rects()
  await app.getByRole('button', { name: 'Добавить операцию' }).click()
  await app.locator(SHEET).waitFor()
  await settle(app)
  expect(await rects()).toEqual(before)
})

test('окно выезжает плавно: без отскоков и с нижним краем у низа экрана', async ({ app }) => {
  await app.getByRole('button', { name: 'Добавить операцию' }).click()
  const frames = await sample<number>(app, 900, `() => { const el = document.querySelector('${SHEET}'); return el ? Math.round(el.getBoundingClientRect().top) : -1 }`)
  const tops = frames.filter((t) => t >= 0)
  for (let i = 1; i < tops.length; i++) expect(tops[i], `кадр ${i}: ${tops.join(',')}`).toBeLessThanOrEqual(tops[i - 1])
  const bottom = await app.locator(SHEET).evaluate((el) => Math.round(el.getBoundingClientRect().bottom))
  expect(bottom).toBe(await app.evaluate(() => window.innerHeight))
})

test('клавиатура: окно плавно поднимается над ней и возвращается назад', async ({ app, fake }) => {
  await app.getByRole('button', { name: 'Добавить операцию' }).click()
  await app.locator(SHEET).waitFor()
  await settle(app)
  const h = await app.evaluate(() => window.innerHeight)
  await fake.keyboard(300)
  const frames = await app.evaluate(async (sel) => {
    const el = document.querySelector(sel)!
    const out: number[] = []
    const start = performance.now()
    while (performance.now() - start < 500) {
      out.push(Math.round(el.getBoundingClientRect().bottom))
      await new Promise((r) => setTimeout(r, 10))
    }
    return out
  }, SHEET)
  for (let i = 1; i < frames.length; i++) expect(frames[i], frames.join(',')).toBeLessThanOrEqual(frames[i - 1])
  expect(new Set(frames).size, frames.join(',')).toBeGreaterThan(2)
  expect(frames.at(-1)).toBe(h - 300)
  const top = await app.locator(SHEET).evaluate((el) => el.getBoundingClientRect().top)
  expect(top).toBeGreaterThanOrEqual(0)
  await fake.keyboard(0)
  await settle(app, 500)
  expect(await app.locator(SHEET).evaluate((el) => Math.round(el.getBoundingClientRect().bottom))).toBe(h)
})

test('свайп вниз закрывает окно и страница остаётся на месте', async ({ app }) => {
  const y = await openHistoryScrolled(app)
  await app.getByRole('button', { name: 'Добавить операцию' }).click()
  await app.locator(SHEET).waitFor()
  await settle(app)
  const box = (await app.locator('[data-sheet-handle]').boundingBox())!
  const x = box.x + box.width / 2
  const y0 = box.y + box.height / 2
  const touch = (type: string, cy: number) =>
    app.locator('[data-sheet-handle]').dispatchEvent(type, { touches: type === 'touchend' ? [] : [{ identifier: 1, clientX: x, clientY: cy }], changedTouches: [{ identifier: 1, clientX: x, clientY: cy }] })
  await touch('touchstart', y0)
  for (let i = 1; i <= 10; i++) await touch('touchmove', y0 + i * 40)
  await touch('touchend', y0 + 400)
  await app.locator(SHEET).waitFor({ state: 'detached' })
  await settle(app)
  expect(await app.evaluate(() => window.scrollY)).toBe(y)
})

const KEYBOARD = 336
const SUM = `${SHEET} input[inputmode="decimal"]`

async function openTransfer(page: import('@playwright/test').Page) {
  await page.getByRole('button', { name: 'Добавить операцию' }).click()
  await page.locator(SHEET).waitFor()
  await page.locator(SHEET).getByRole('tab', { name: 'Перевод' }).click()
  await settle(page)
}

test('сумма получает фокус без прокрутки и сразу в зоне над клавиатурой', async ({ app }) => {
  await app.getByRole('button', { name: 'Добавить операцию' }).click()
  await app.locator(SHEET).waitFor()
  await settle(app)
  const focuses = await app.evaluate(() => (window as unknown as { __focuses: { bottom: number; preventScroll: boolean }[] }).__focuses)
  const h = await app.evaluate(() => window.innerHeight)
  expect(focuses.length).toBeGreaterThan(0)
  for (const f of focuses) {
    expect(f.preventScroll).toBe(true)
    expect(f.bottom).toBeLessThan(h - KEYBOARD)
  }
})

test('поле суммы не двигается, когда клавиатура появляется и уходит', async ({ app, fake }) => {
  await openTransfer(app)
  await startTrack(app, SUM)
  await fake.keyboard(KEYBOARD)
  await settle(app)
  await fake.keyboard(0)
  await settle(app)
  await expectStill(app)
})

test('кнопка остаётся над клавиатурой, даже если iOS сообщает неверное смещение экрана', async ({ app, fake }) => {
  await openTransfer(app)
  await fake.keyboard(KEYBOARD, 320)
  await settle(app)
  const h = await app.evaluate(() => window.innerHeight)
  const box = (await app.getByRole('button', { name: 'Перевести' }).boundingBox())!
  expect(box.y + box.height).toBeLessThanOrEqual(h - KEYBOARD)
  expect(box.y + box.height).toBeGreaterThan(h - KEYBOARD - 40)
})

test('нижнее поле прокручивается внутри окна и видно над клавиатурой', async ({ app, fake }) => {
  await openTransfer(app)
  const note = app.locator(SHEET).getByPlaceholder('необязательно')
  await note.tap()
  await fake.keyboard(KEYBOARD)
  await settle(app, 1000)
  const box = (await note.boundingBox())!
  const bar = (await app.getByRole('button', { name: 'Перевести' }).boundingBox())!
  expect(box.y).toBeGreaterThan(0)
  expect(box.y + box.height).toBeLessThanOrEqual(bar.y)
})

test('высота документа и шапка страницы не меняются под открытым окном', async ({ app }) => {
  await openHistoryScrolled(app)
  const read = () =>
    app.evaluate(() => ({
      height: document.documentElement.scrollHeight,
      header: Math.round(document.querySelector('main header')!.getBoundingClientRect().top),
    }))
  const before = await read()
  await app.getByRole('button', { name: 'Добавить операцию' }).click()
  await app.locator(SHEET).waitFor()
  await settle(app)
  expect(await read()).toEqual(before)
})

test('после сохранения список не сдвигается, пока операция отправляется', async ({ app }) => {
  await app.getByRole('button', { name: 'История' }).click()
  await app.getByRole('button', { name: /запись 1 ·/ }).waitFor()
  let sent = 0
  await app.route('https://sheets.googleapis.com/**', async (r) => {
    if (r.request().method() === 'GET') return r.fallback()
    sent++
    await new Promise((done) => setTimeout(done, 1500))
    await r.fallback().catch(() => {})
  })
  await openTransfer(app)
  await app.locator(SUM).fill('500')
  await startTrack(app, 'main [role="tablist"]')
  await app.getByRole('button', { name: 'Перевести' }).click()
  await app.locator(SHEET).waitFor({ state: 'detached' })
  await settle(app, 900)
  expect(sent).toBeGreaterThan(0)
  await expectStill(app)
})

test('поля «Счёт» и «Дата» одной высоты', async ({ app, browserName }) => {
  for (const width of browserName === 'chromium' ? [390, 1280] : [390]) {
    if (browserName === 'chromium') await app.setViewportSize({ width, height: 844 })
    await app.getByRole('button', { name: 'Добавить операцию' }).click()
    const sheet = app.locator(SHEET)
    await sheet.waitFor()
    await settle(app)
    const account = (await sheet.getByRole('combobox').boundingBox())!
    const date = (await sheet.getByRole('button', { name: 'Сегодня' }).boundingBox())!
    expect(date.height).toBe(account.height)
    expect(date.y).toBe(account.y)
    await app.keyboard.press('Escape')
    await sheet.waitFor({ state: 'detached' })
  }
})

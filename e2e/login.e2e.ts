import type { Page } from '@playwright/test'
import { expect, test } from './fixtures'

const WORKER = 'http://localhost:8787/**'
const SCOPES = 'https://www.googleapis.com/auth/drive.file https://www.googleapis.com/auth/drive.appdata openid email'

async function expired(page: Page, extra: Record<string, unknown> = {}) {
  await page.addInitScript((extra) => {
    if (sessionStorage.getItem('expired')) return
    sessionStorage.setItem('expired', '1')
    const auth = JSON.parse(localStorage.getItem('budget.auth') ?? '{}')
    localStorage.setItem('budget.auth', JSON.stringify({ ...auth, exp: 0, ...extra }))
  }, extra)
}

async function google(page: Page, codeReply: object) {
  await page.route('https://accounts.google.com/**', (r) =>
    r.fulfill({
      contentType: 'text/javascript',
      body: `window.__popups=[];
        const reply=(kind,o,v)=>()=>{window.__popups.push(kind);setTimeout(()=>o.callback(v),50)};
        window.google={accounts:{oauth2:{
          hasGrantedAllScopes:()=>true,
          initCodeClient:(o)=>({requestCode:reply('code',o,${JSON.stringify(codeReply)})}),
          initTokenClient:(o)=>({requestAccessToken:reply('token',o,{access_token:'direct',expires_in:3600,scope:'${SCOPES}'})})
        },id:{}}};`,
    }),
  )
}

const popups = (page: Page) => page.evaluate(() => (window as unknown as { __popups: string[] }).__popups)
const stored = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem('budget.auth') ?? '{}') as { token: string; sealed?: string })
const banner = (page: Page) => page.getByRole('status').filter({ hasText: 'Войти' })
const login = (page: Page) => banner(page).getByRole('button', { name: 'Войти' })

test('неудачный вход после истечения сессии виден на экране', async ({ app }) => {
  await expired(app)
  await google(app, { error: 'access_denied' })
  await app.route(WORKER, (r) => r.fulfill({ status: 400, json: { error: 'bad_request' } }))
  await app.reload()
  await expect(banner(app)).toContainText('Вход истёк')
  await login(app).click()
  await expect(banner(app)).toContainText('Вход не выполнен: access_denied')
  await expect(login(app)).toBeVisible()
})

test('воркер доступен: вход идёт через него', async ({ app }) => {
  await expired(app)
  await google(app, { code: 'c', scope: SCOPES })
  await app.route(WORKER, (r) =>
    r.request().url().endsWith('/exchange')
      ? r.fulfill({ json: { accessToken: 'worker', expiresIn: 3600, email: 'test@example.com', sealed: 'v1.a.b' } })
      : r.fulfill({ status: 400, json: { error: 'bad_request' } }),
  )
  await app.reload()
  await login(app).click()
  await expect(banner(app)).toHaveCount(0)
  expect(await popups(app)).toEqual(['code'])
  expect(await stored(app)).toMatchObject({ token: 'worker', sealed: 'v1.a.b' })
})

test('воркер недоступен: вход напрямую с первого нажатия, ключ продления сохраняется', async ({ app }) => {
  await expired(app, { sealed: 'v1.old.key' })
  await google(app, { code: 'c', scope: SCOPES })
  await app.route(WORKER, (r) => r.abort())
  const failed = app.waitForEvent('requestfailed', (r) => r.url().startsWith('http://localhost:8787'))
  await app.reload()
  await failed
  await login(app).click()
  await expect(banner(app)).toHaveCount(0)
  expect(await popups(app)).toEqual(['token'])
  expect(await stored(app)).toMatchObject({ token: 'direct', sealed: 'v1.old.key' })
})

test('воркер молчит, но в прошлый раз был недоступен: вход сразу напрямую', async ({ app }) => {
  await expired(app)
  await app.evaluate(() => localStorage.setItem('budget.serverDown', '1'))
  await google(app, { code: 'c', scope: SCOPES })
  await app.route(WORKER, () => {})
  await app.reload()
  await login(app).click()
  await expect(banner(app)).toHaveCount(0)
  expect(await popups(app)).toEqual(['token'])
})

test('воркер пропал во время входа: подсказка и вход со второго нажатия', async ({ app }) => {
  await expired(app)
  await google(app, { code: 'c', scope: SCOPES })
  await app.route(WORKER, (r) => (r.request().url().endsWith('/exchange') ? r.abort() : r.fulfill({ status: 400, json: { error: 'bad_request' } })))
  await app.reload()
  await login(app).click()
  await expect(banner(app)).toContainText('Нажмите «Войти» ещё раз')
  await login(app).click()
  await expect(banner(app)).toHaveCount(0)
  expect(await popups(app)).toEqual(['code', 'token'])
})

test('воркер снова доступен: при возврате в приложение вход продлевается сам', async ({ app }) => {
  await expired(app, { sealed: 'v1.old.key' })
  await google(app, { code: 'c', scope: SCOPES })
  let up = false
  await app.route(WORKER, (r) => (up ? r.fulfill({ json: { accessToken: 'renewed', expiresIn: 3600 } }) : r.abort()))
  const failed = app.waitForEvent('requestfailed', (r) => r.url().startsWith('http://localhost:8787'))
  await app.reload()
  await failed
  await expect(login(app)).toBeVisible()
  up = true
  await app.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  await expect(banner(app)).toHaveCount(0)
  expect(await stored(app)).toMatchObject({ token: 'renewed' })
  expect(await popups(app)).toEqual([])
})

test('пока вход продлевается, полоска «Вход истёк» не появляется', async ({ app }) => {
  await expired(app, { sealed: 'v1.old.key' })
  await google(app, { code: 'c', scope: SCOPES })
  await app.addInitScript(() => {
    const w = window as unknown as { __banner: boolean }
    w.__banner = false
    new MutationObserver(() => { if (document.body?.innerText.includes('Вход истёк')) w.__banner = true }).observe(document, { childList: true, subtree: true })
  })
  await app.route(WORKER, async (r) => {
    await new Promise((done) => setTimeout(done, 1500))
    await r.fulfill({ json: { accessToken: 'renewed', expiresIn: 3600 } })
  })
  await app.reload()
  await expect.poll(async () => (await stored(app)).token).toBe('renewed')
  expect(await app.evaluate(() => (window as unknown as { __banner: boolean }).__banner)).toBe(false)
})

test('после окна Google видно, что вход выполняется', async ({ app }) => {
  await expired(app)
  await google(app, { code: 'c', scope: SCOPES })
  await app.route(WORKER, async (r) => {
    if (!r.request().url().endsWith('/exchange')) return r.fulfill({ status: 400, json: { error: 'bad_request' } })
    await new Promise((done) => setTimeout(done, 1500))
    await r.fulfill({ json: { accessToken: 'worker', expiresIn: 3600, email: 'test@example.com', sealed: 'v1.a.b' } })
  })
  await app.reload()
  await login(app).click()
  const progress = app.getByRole('status').filter({ hasText: 'Выполняю вход…' })
  await expect(progress).toBeVisible()
  await expect(login(app)).toHaveCount(0)
  await expect(progress).toHaveCount(0)
})

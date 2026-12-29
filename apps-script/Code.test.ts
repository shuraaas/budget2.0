import { createHash, randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { beforeEach, describe, expect, it } from 'vitest'

const code = readFileSync(new URL('./Code.gs', import.meta.url), 'utf8')
const idToken = (email: string) => `x.${Buffer.from(JSON.stringify({ email })).toString('base64url')}.y`

type Sent = { url: string; payload: Record<string, string> }
type Reply = Record<string, unknown> & { status: number }

let props: Map<string, string>
let sent: Sent[]
let replies: ([number, unknown] | Error)[]
let logs: string[]
let app: { doPost: (e: unknown) => string; doGet: () => string; check: () => void }

beforeEach(() => {
  props = new Map([['GOOGLE_CLIENT_ID', 'cid.apps.googleusercontent.com'], ['GOOGLE_CLIENT_SECRET', 's3cr3t']])
  sent = []
  replies = []
  logs = []
  const store = {
    getProperty: (k: string) => props.get(k) ?? null,
    getProperties: () => Object.fromEntries(props),
    setProperty: (k: string, v: string) => void props.set(k, v),
    deleteProperty: (k: string) => void props.delete(k),
  }
  const globals = {
    PropertiesService: { getScriptProperties: () => store },
    UrlFetchApp: {
      fetch: (url: string, o: { payload: Record<string, string> }) => {
        sent.push({ url, payload: o.payload })
        const r = replies.shift()
        if (!r) throw new Error('unexpected fetch')
        if (r instanceof Error) throw r
        return { getResponseCode: () => r[0], getContentText: () => (typeof r[1] === 'string' ? r[1] : JSON.stringify(r[1])) }
      },
    },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: (s: string) => ({ setMimeType: () => s, toString: () => s }) },
    Utilities: {
      DigestAlgorithm: { SHA_256: 'sha256' },
      getUuid: () => randomUUID(),
      computeDigest: (_: string, s: string) => [...new Int8Array(createHash('sha256').update(s).digest())],
      base64EncodeWebSafe: (b: number[]) => Buffer.from(Int8Array.from(b).buffer).toString('base64url'),
      base64DecodeWebSafe: (s: string) => [...Buffer.from(s, 'base64url')],
      newBlob: (b: number[]) => ({ getDataAsString: () => Buffer.from(b).toString('utf8') }),
    },
    console: { log: (s: string) => void logs.push(s) },
  }
  app = new Function(...Object.keys(globals), `${code}\nreturn { doPost, doGet, check }`)(...Object.values(globals))
})

const call = (body: unknown): Reply => JSON.parse(app.doPost({ postData: { contents: typeof body === 'string' ? body : JSON.stringify(body) } }))
const login = (refresh = '1//refresh') => {
  replies.push([200, { access_token: 'at', expires_in: 3599, refresh_token: refresh, scope: 's', id_token: idToken('me@example.com') }])
  return call({ action: 'exchange', code: 'code' })
}
const tokenKeys = () => [...props.keys()].filter((k) => k.startsWith('token.'))

describe('exchange', () => {
  it('returns an access token and a key instead of the refresh token', () => {
    const r = login()
    expect(r).toMatchObject({ status: 200, accessToken: 'at', expiresIn: 3599, email: 'me@example.com' })
    expect(r.sealed).toMatch(/^s1\.[0-9a-f]{64}$/)
    expect(JSON.stringify(r)).not.toContain('1//refresh')
    expect(sent[0]).toEqual({
      url: 'https://oauth2.googleapis.com/token',
      payload: { client_id: 'cid.apps.googleusercontent.com', client_secret: 's3cr3t', code: 'code', grant_type: 'authorization_code', redirect_uri: 'postmessage' },
    })
  })
  it('does not keep the issued key itself', () => {
    const key = String(login().sealed)
    expect(tokenKeys()).toHaveLength(1)
    expect(JSON.stringify([...props])).not.toContain(key.slice(3))
  })
  it('gives no key when Google returns no refresh token', () => {
    replies.push([200, { access_token: 'at' }])
    expect(call({ action: 'exchange', code: 'c' })).toMatchObject({ status: 200, sealed: null, email: null, expiresIn: 3600 })
    expect(tokenKeys()).toHaveLength(0)
  })
  it('passes the Google error through', () => {
    replies.push([400, { error: 'invalid_grant', error_description: 'Bad Request' }])
    expect(call({ action: 'exchange', code: 'c' })).toEqual({ status: 400, error: 'invalid_grant', detail: 'Bad Request' })
  })
  it('keeps the 30 most recent keys', () => {
    const first = String(login('1//first').sealed)
    for (const [k, v] of props) if (k.startsWith('token.')) props.set(k, JSON.stringify({ ...JSON.parse(v), at: 1 }))
    for (let i = 0; i < 30; i++) login(`1//${i}`)
    expect(tokenKeys()).toHaveLength(30)
    expect(call({ action: 'refresh', sealed: first }).status).toBe(401)
  })
})

describe('refresh', () => {
  it('returns a new access token', () => {
    const { sealed } = login()
    replies.push([200, { access_token: 'new', expires_in: 3599 }])
    expect(call({ action: 'refresh', sealed })).toMatchObject({ status: 200, accessToken: 'new', expiresIn: 3599 })
    expect(sent[1].payload).toMatchObject({ grant_type: 'refresh_token', refresh_token: '1//refresh' })
  })
  it('rejects unknown and foreign keys without calling Google', () => {
    for (const sealed of ['s1.nope', 'v1.a.b', 'GOOGLE_CLIENT_SECRET', { a: 1 }]) {
      expect(call({ action: 'refresh', sealed })).toEqual({ status: 401, error: 'invalid_grant' })
    }
    expect(sent).toHaveLength(0)
  })
  it('forgets the key when Google revoked access', () => {
    const { sealed } = login()
    replies.push([400, { error: 'invalid_grant' }])
    expect(call({ action: 'refresh', sealed }).status).toBe(401)
    expect(tokenKeys()).toHaveLength(0)
  })
  it('keeps the key on a temporary failure', () => {
    const { sealed } = login()
    replies.push([503, 'oops'], new Error('network'))
    expect(call({ action: 'refresh', sealed })).toEqual({ status: 502, error: 'refresh_failed' })
    expect(call({ action: 'refresh', sealed })).toEqual({ status: 502, error: 'upstream_unavailable' })
    expect(tokenKeys()).toHaveLength(1)
  })
})

describe('revoke', () => {
  it('revokes access and forgets the key', () => {
    const { sealed } = login()
    replies.push([200, {}])
    expect(call({ action: 'revoke', sealed })).toEqual({ status: 200, ok: true })
    expect(sent[1]).toEqual({ url: 'https://oauth2.googleapis.com/revoke', payload: { token: '1//refresh' } })
    expect(tokenKeys()).toHaveLength(0)
  })
})

describe('bad input', () => {
  it('answers with an error instead of throwing', () => {
    expect(call('not json')).toEqual({ status: 400, error: 'bad_request' })
    expect(call('null')).toEqual({ status: 400, error: 'bad_request' })
    expect(call({ action: 'exchange' })).toEqual({ status: 400, error: 'bad_request' })
    expect(call({ action: 'refresh' })).toEqual({ status: 400, error: 'bad_request' })
    expect(call({ action: 'other', sealed: 'x' })).toEqual({ status: 404, error: 'not_found' })
    expect(JSON.parse(app.doPost(undefined))).toEqual({ status: 400, error: 'bad_request' })
  })
  it('says when the settings are missing', () => {
    props.delete('GOOGLE_CLIENT_SECRET')
    expect(call({ action: 'exchange', code: 'c' })).toEqual({ status: 500, error: 'not_configured' })
  })
})

describe('check', () => {
  it.each([
    [[400, { error: 'invalid_grant' }], /Всё готово/],
    [[401, { error: 'invalid_client' }], /не подходит/],
  ] as [[number, unknown], RegExp][])('reports the state of the settings', (reply, text) => {
    replies.push(reply)
    app.check()
    expect(logs.join()).toMatch(text)
    expect(logs.join()).not.toContain('s3cr3t')
  })
  it('names missing settings', () => {
    props.clear()
    app.check()
    expect(logs.join()).toMatch(/GOOGLE_CLIENT_ID.*GOOGLE_CLIENT_SECRET/)
  })
})

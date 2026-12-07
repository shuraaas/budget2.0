import { seal, unseal } from './seal'

export interface Env {
  GOOGLE_CLIENT_ID: string
  GOOGLE_CLIENT_SECRET: string
  SEAL_KEY: string
  ALLOWED_ORIGINS: string
}

interface GoogleReply {
  access_token?: string
  expires_in?: number
  refresh_token?: string
  id_token?: string
  scope?: string
  error?: string
  error_description?: string
}

interface Input { code?: string; sealed?: string; redirectUri?: string }

const TOKEN_URL = 'https://oauth2.googleapis.com/token'
const REVOKE_URL = 'https://oauth2.googleapis.com/revoke'

const corsHeaders = (origin: string) => ({
  'Access-Control-Allow-Origin': origin,
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, X-Requested-With',
  'Access-Control-Max-Age': '86400',
  Vary: 'Origin',
})

const json = (body: unknown, status: number, origin: string) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...corsHeaders(origin) } })

function emailOf(idToken: string | undefined): string | null {
  const part = idToken?.split('.')[1]
  if (!part) return null
  try {
    const norm = part.replace(/-/g, '+').replace(/_/g, '/')
    const payload = JSON.parse(atob(norm + '='.repeat((4 - (norm.length % 4)) % 4))) as { email?: unknown }
    return typeof payload.email === 'string' ? payload.email : null
  } catch {
    return null
  }
}

async function google(url: string, params: Record<string, string>): Promise<{ status: number; body: GoogleReply }> {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(params),
  })
  let body: GoogleReply = {}
  try {
    body = (await res.json()) as GoogleReply
  } catch {
    body = {}
  }
  return { status: res.status, body }
}

async function handle(path: string, input: Input, env: Env, origin: string): Promise<Response> {
  const client = { client_id: env.GOOGLE_CLIENT_ID, client_secret: env.GOOGLE_CLIENT_SECRET }

  if (path === '/exchange') {
    if (!input.code) return json({ error: 'bad_request' }, 400, origin)
    const { status, body } = await google(TOKEN_URL, {
      ...client,
      code: input.code,
      grant_type: 'authorization_code',
      redirect_uri: input.redirectUri === origin ? origin : 'postmessage',
    })
    if (status !== 200 || !body.access_token) {
      return json({ error: body.error ?? 'exchange_failed', detail: body.error_description ?? null }, 400, origin)
    }
    return json({
      accessToken: body.access_token,
      expiresIn: body.expires_in ?? 3600,
      scope: body.scope ?? '',
      email: emailOf(body.id_token),
      sealed: body.refresh_token ? await seal(body.refresh_token, env.SEAL_KEY) : null,
    }, 200, origin)
  }

  if (path === '/refresh' || path === '/revoke') {
    if (!input.sealed) return json({ error: 'bad_request' }, 400, origin)
    let refreshToken: string
    try {
      refreshToken = await unseal(input.sealed, env.SEAL_KEY)
    } catch {
      return json({ error: 'invalid_grant' }, 401, origin)
    }
    if (path === '/revoke') {
      await google(REVOKE_URL, { token: refreshToken })
      return json({ ok: true }, 200, origin)
    }
    const { status, body } = await google(TOKEN_URL, { ...client, refresh_token: refreshToken, grant_type: 'refresh_token' })
    if (body.error === 'invalid_grant') return json({ error: 'invalid_grant' }, 401, origin)
    if (status !== 200 || !body.access_token) return json({ error: body.error ?? 'refresh_failed' }, 502, origin)
    return json({ accessToken: body.access_token, expiresIn: body.expires_in ?? 3600, scope: body.scope ?? '' }, 200, origin)
  }

  return json({ error: 'not_found' }, 404, origin)
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const origin = req.headers.get('Origin') ?? ''
    const allowed = env.ALLOWED_ORIGINS.split(',').map((s) => s.trim()).filter(Boolean)
    if (!allowed.includes(origin)) return new Response('Forbidden', { status: 403 })
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders(origin) })
    if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405, origin)
    if (req.headers.get('X-Requested-With') !== 'XMLHttpRequest') return json({ error: 'bad_request' }, 400, origin)

    let input: Input
    try {
      input = (await req.json()) as Input
    } catch {
      return json({ error: 'bad_request' }, 400, origin)
    }
    try {
      return await handle(new URL(req.url).pathname, input ?? {}, env, origin)
    } catch {
      return json({ error: 'upstream_unavailable' }, 502, origin)
    }
  },
}

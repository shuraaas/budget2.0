const TOKEN_URL = 'https://oauth2.googleapis.com/token'
const REVOKE_URL = 'https://oauth2.googleapis.com/revoke'
const TOKEN_PREFIX = 'token.'
const MAX_TOKENS = 30

function doGet() {
  return ContentService.createTextOutput('Сервер входа приложения «Бюджет» работает')
}

function doPost(e) {
  let input = null
  try {
    input = JSON.parse(e.postData.contents)
  } catch (err) {
    input = null
  }
  let result
  try {
    result = input && typeof input === 'object' ? handle_(input) : { status: 400, error: 'bad_request' }
  } catch (err) {
    result = { status: 502, error: 'upstream_unavailable' }
  }
  return ContentService.createTextOutput(JSON.stringify(result)).setMimeType(ContentService.MimeType.JSON)
}

function handle_(input) {
  const props = PropertiesService.getScriptProperties()
  const client = {
    client_id: props.getProperty('GOOGLE_CLIENT_ID'),
    client_secret: props.getProperty('GOOGLE_CLIENT_SECRET'),
  }
  if (!client.client_id || !client.client_secret) return { status: 500, error: 'not_configured' }
  if (input.action === 'exchange') return exchange_(props, client, input.code)
  if (input.action === 'refresh') return refresh_(props, client, input.sealed)
  if (input.action === 'revoke') return revoke_(props, input.sealed)
  return { status: 404, error: 'not_found' }
}

function exchange_(props, client, code) {
  if (!code || typeof code !== 'string') return { status: 400, error: 'bad_request' }
  const { status, body } = google_(TOKEN_URL, {
    ...client,
    code,
    grant_type: 'authorization_code',
    redirect_uri: 'postmessage',
  })
  if (status !== 200 || !body.access_token) {
    return { status: 400, error: body.error || 'exchange_failed', detail: body.error_description || null }
  }
  return {
    status: 200,
    accessToken: body.access_token,
    expiresIn: body.expires_in || 3600,
    scope: body.scope || '',
    email: emailOf_(body.id_token),
    sealed: body.refresh_token ? keep_(props, body.refresh_token) : null,
  }
}

function refresh_(props, client, sealed) {
  if (!sealed) return { status: 400, error: 'bad_request' }
  const name = nameOf_(sealed)
  const saved = name && props.getProperty(name)
  if (!saved) return { status: 401, error: 'invalid_grant' }
  const { status, body } = google_(TOKEN_URL, {
    ...client,
    refresh_token: JSON.parse(saved).token,
    grant_type: 'refresh_token',
  })
  if (body.error === 'invalid_grant') {
    props.deleteProperty(name)
    return { status: 401, error: 'invalid_grant' }
  }
  if (status !== 200 || !body.access_token) return { status: 502, error: body.error || 'refresh_failed' }
  return { status: 200, accessToken: body.access_token, expiresIn: body.expires_in || 3600, scope: body.scope || '' }
}

function revoke_(props, sealed) {
  if (!sealed) return { status: 400, error: 'bad_request' }
  const name = nameOf_(sealed)
  const saved = name && props.getProperty(name)
  if (saved) {
    props.deleteProperty(name)
    google_(REVOKE_URL, { token: JSON.parse(saved).token })
  }
  return { status: 200, ok: true }
}

function keep_(props, token) {
  const secret = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '')
  const sealed = `s1.${secret}`
  const all = props.getProperties()
  Object.keys(all)
    .filter((k) => k.startsWith(TOKEN_PREFIX))
    .sort((a, b) => JSON.parse(all[b]).at - JSON.parse(all[a]).at)
    .slice(MAX_TOKENS - 1)
    .forEach((k) => props.deleteProperty(k))
  props.setProperty(nameOf_(sealed), JSON.stringify({ token, at: Date.now() }))
  return sealed
}

function nameOf_(sealed) {
  if (typeof sealed !== 'string' || !sealed.startsWith('s1.')) return null
  const digest = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, sealed)
  return TOKEN_PREFIX + Utilities.base64EncodeWebSafe(digest)
}

function google_(url, payload) {
  const res = UrlFetchApp.fetch(url, { method: 'post', payload, muteHttpExceptions: true })
  let body = {}
  try {
    body = JSON.parse(res.getContentText()) || {}
  } catch (err) {
    body = {}
  }
  return { status: res.getResponseCode(), body }
}

function emailOf_(idToken) {
  try {
    const part = idToken.split('.')[1]
    const bytes = Utilities.base64DecodeWebSafe(part + '='.repeat((4 - (part.length % 4)) % 4))
    const { email } = JSON.parse(Utilities.newBlob(bytes).getDataAsString())
    return typeof email === 'string' ? email : null
  } catch (err) {
    return null
  }
}

function check() {
  const props = PropertiesService.getScriptProperties()
  const missing = ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET'].filter((k) => !props.getProperty(k))
  if (missing.length) {
    console.log(`Не заполнены свойства скрипта: ${missing.join(', ')}`)
    return
  }
  const { body } = google_(TOKEN_URL, {
    client_id: props.getProperty('GOOGLE_CLIENT_ID'),
    client_secret: props.getProperty('GOOGLE_CLIENT_SECRET'),
    code: 'check',
    grant_type: 'authorization_code',
    redirect_uri: 'postmessage',
  })
  if (body.error === 'invalid_grant') console.log('Всё готово: Client ID и Client secret подходят')
  else console.log(`Client ID или Client secret не подходит: ${body.error || 'нет ответа Google'}`)
}

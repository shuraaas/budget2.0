const encoder = new TextEncoder()
const decoder = new TextDecoder()

const toB64 = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')

const fromB64 = (s: string) => {
  const norm = s.replace(/-/g, '+').replace(/_/g, '/')
  return Uint8Array.from(atob(norm + '='.repeat((4 - (norm.length % 4)) % 4)), (c) => c.charCodeAt(0))
}

async function importKey(secret: string): Promise<CryptoKey> {
  const raw = fromB64(secret)
  if (raw.length !== 32) throw new Error('SEAL_KEY must be 32 bytes in base64')
  return crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt'])
}

export async function seal(text: string, secret: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await importKey(secret), encoder.encode(text))
  return `v1.${toB64(iv)}.${toB64(new Uint8Array(data))}`
}

export async function unseal(sealed: string, secret: string): Promise<string> {
  const [version, iv, data] = sealed.split('.')
  if (version !== 'v1' || !iv || !data) throw new Error('Unknown sealed format')
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromB64(iv) }, await importKey(secret), fromB64(data))
  return decoder.decode(plain)
}

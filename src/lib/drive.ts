import { googleApi } from './sheets'
import type { Settings, SettingsDrive } from './settings'

const FILES = 'https://www.googleapis.com/drive/v3/files'
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files'
const NAME = 'settings.json'

let fileId: string | null = null

async function findFile(): Promise<string | null> {
  if (fileId) return fileId
  const q = encodeURIComponent(`name = '${NAME}' and trashed = false`)
  const r = await googleApi<{ files?: { id: string }[] }>(
    `${FILES}?spaces=appDataFolder&q=${q}&fields=${encodeURIComponent('files(id)')}&orderBy=modifiedTime%20desc&pageSize=1`,
  )
  fileId = r.files?.[0]?.id ?? null
  return fileId
}

async function create(s: Settings): Promise<void> {
  const boundary = `budget${Date.now().toString(36)}`
  const body = [
    `--${boundary}`,
    'Content-Type: application/json; charset=UTF-8',
    '',
    JSON.stringify({ name: NAME, parents: ['appDataFolder'], mimeType: 'application/json' }),
    `--${boundary}`,
    'Content-Type: application/json; charset=UTF-8',
    '',
    JSON.stringify(s),
    `--${boundary}--`,
    '',
  ].join('\r\n')
  const r = await googleApi<{ id: string }>(`${UPLOAD}?uploadType=multipart&fields=id`, {
    method: 'POST',
    headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
    body,
  })
  fileId = r.id
}

export const driveSettings: SettingsDrive = {
  async read() {
    const id = await findFile()
    if (!id) return null
    try {
      return await googleApi<unknown>(`${FILES}/${id}?alt=media`)
    } catch (e) {
      if (/\b404\b|not found/i.test((e as Error).message)) {
        fileId = null
        return null
      }
      throw e
    }
  },
  async write(s) {
    const id = await findFile()
    if (!id) return create(s)
    await googleApi(`${UPLOAD}/${id}?uploadType=media&fields=id`, { method: 'PATCH', body: JSON.stringify(s) })
  },
}

export function forgetDriveFile() {
  fileId = null
}

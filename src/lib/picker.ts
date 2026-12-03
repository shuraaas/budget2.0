import { config } from './config'

declare const gapi: { load: (name: string, opts: { callback: () => void; onerror: () => void }) => void }

export interface PickedFile {
  id: string
  name: string
}

let loading: Promise<void> | null = null

function loadPicker(): Promise<void> {
  loading ??= new Promise<void>((resolve, reject) => {
    const fail = () => {
      loading = null
      reject(new Error('Не удалось загрузить окно выбора файлов Google'))
    }
    const s = document.createElement('script')
    s.src = 'https://apis.google.com/js/api.js'
    s.async = true
    s.onload = () => gapi.load('picker', { callback: () => resolve(), onerror: fail })
    s.onerror = fail
    document.head.appendChild(s)
  })
  return loading
}

export async function pickSpreadsheet(token: string): Promise<PickedFile | null> {
  await loadPicker()
  const { picker } = google
  return new Promise((resolve) => {
    const view = new picker.DocsView(picker.ViewId.SPREADSHEETS).setMode(picker.DocsViewMode.LIST)
    new picker.PickerBuilder()
      .addView(view)
      .setOAuthToken(token)
      .setDeveloperKey(config.apiKey)
      .setAppId(config.appId)
      .setLocale('ru')
      .setTitle('Выберите таблицу бюджета')
      .enableFeature(picker.Feature.NAV_HIDDEN)
      .setCallback((data: google.picker.ResponseObject) => {
        const action = data[picker.Response.ACTION]
        if (action === picker.Action.PICKED) {
          const doc = data[picker.Response.DOCUMENTS]?.[0]
          resolve(doc ? { id: doc[picker.Document.ID], name: doc[picker.Document.NAME] ?? '' } : null)
        } else if (action === picker.Action.CANCEL) {
          resolve(null)
        }
      })
      .build()
      .setVisible(true)
  })
}

export const config = {
  clientId: (import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined) ?? '',
  apiKey: (import.meta.env.VITE_GOOGLE_API_KEY as string | undefined) ?? '',
  appId: (import.meta.env.VITE_GOOGLE_APP_ID as string | undefined) ?? '',
  author: (import.meta.env.VITE_AUTHOR as string | undefined) ?? '',
  authUrl: ((import.meta.env.VITE_AUTH_URL as string | undefined) ?? '').replace(/\/+$/, ''),
}

export const isConfigured = () =>
  config.clientId.endsWith('.apps.googleusercontent.com') && config.apiKey.length > 10 && /^\d+$/.test(config.appId)

/** Названия листов — как в шаблоне МОбса */
export const SHEETS = {
  accounts: 'Счета',
  categories: 'Категории',
  expenses: 'Расходы',
  incomes: 'Доходы',
} as const

export const TRANSFER_CATEGORY = 'Перевод'
export const FEE_CATEGORY = 'Комиссия'
export const DEFAULT_CURRENCY = '₽'

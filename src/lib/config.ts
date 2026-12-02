export const config = {
  clientId: (import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined) ?? '',
  spreadsheetId: (import.meta.env.VITE_SPREADSHEET_ID as string | undefined) ?? '',
  author: (import.meta.env.VITE_AUTHOR as string | undefined) ?? '',
}

export const isConfigured = () =>
  config.clientId.endsWith('.apps.googleusercontent.com') && config.spreadsheetId.length > 10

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

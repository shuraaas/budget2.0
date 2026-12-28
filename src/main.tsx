import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { QueryClient } from '@tanstack/react-query'
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client'
import { AuthProvider } from '@/lib/auth'
import { PERSIST_MAX_AGE, persister } from '@/lib/persist'
import { SpreadsheetProvider } from '@/lib/spreadsheet'
import { AuthError, NetworkError } from '@/lib/sheets'
import { watchViewportGap } from '@/lib/viewportGap'
import { keepPageStillOnFocus } from '@/lib/sheetFocus'
import { Toaster } from '@/components/ui/misc'
import App from './App'
import './index.css'

watchViewportGap()
keepPageStillOnFocus()

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      gcTime: Infinity,
      retry: (count, err) => !(err instanceof AuthError) && !(err instanceof NetworkError) && count < 2,
      refetchOnWindowFocus: true,
    },
  },
})

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AuthProvider>
      <PersistQueryClientProvider
        client={queryClient}
        persistOptions={{
          persister,
          maxAge: PERSIST_MAX_AGE,
          buster: '1',
          dehydrateOptions: { shouldDehydrateQuery: (q) => q.queryKey[0] === 'budget' && q.state.status === 'success' },
        }}
      >
        <SpreadsheetProvider>
          <App />
          <Toaster />
        </SpreadsheetProvider>
      </PersistQueryClientProvider>
    </AuthProvider>
  </StrictMode>,
)

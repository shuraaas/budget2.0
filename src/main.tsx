import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { AuthProvider } from '@/lib/auth'
import { SpreadsheetProvider } from '@/lib/spreadsheet'
import { AuthError } from '@/lib/sheets'
import { Toaster } from '@/components/ui/misc'
import App from './App'
import './index.css'

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: (count, err) => !(err instanceof AuthError) && count < 2,
      refetchOnWindowFocus: true,
    },
  },
})

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AuthProvider>
      <QueryClientProvider client={queryClient}>
        <SpreadsheetProvider>
          <App />
          <Toaster />
        </SpreadsheetProvider>
      </QueryClientProvider>
    </AuthProvider>
  </StrictMode>,
)

import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import './selectControls.css'
import App from './App.tsx'
import { AppErrorBoundary } from './components/AppErrorBoundary'
import { QaForcedRenderError } from './components/QaForcedRenderError'
import { cleanupLegacyRuntimeStorage } from './utils/serviceWorkerCleanup'
import { readStoredPreferences } from './utils/preferences'
import { applyTheme } from './utils/theme'

declare global {
  interface Window { __xiangqiIsolationRegistration?: Promise<unknown> }
}

// Before the first render, so a light-theme reader never sees a dark flash.
applyTheme(readStoredPreferences().theme)

void cleanupLegacyRuntimeStorage({ appWorkerRegistration: window.__xiangqiIsolationRegistration })

const forceErrorBoundary = import.meta.env.DEV &&
  new URLSearchParams(window.location.search).has('qa-error-boundary')

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AppErrorBoundary>
      {forceErrorBoundary ? <QaForcedRenderError /> : <App />}
    </AppErrorBoundary>
  </StrictMode>,
)

import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import './selectControls.css'
import App from './App.tsx'
import { AppErrorBoundary } from './components/AppErrorBoundary'
import { QaForcedRenderError } from './components/QaForcedRenderError'
import { readStoredPreferences } from './utils/preferences'
import { applyTheme } from './utils/theme'
import { applyLaunchLanguage } from './utils/launchLanguage'

// A landing page's ?lang= sets the language of a first visit, before App reads it.
applyLaunchLanguage()
// Before the first render, so a light-theme reader never sees a dark flash.
applyTheme(readStoredPreferences().theme)

const forceErrorBoundary = import.meta.env.DEV &&
  new URLSearchParams(window.location.search).has('qa-error-boundary')

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AppErrorBoundary>
      {forceErrorBoundary ? <QaForcedRenderError /> : <App />}
    </AppErrorBoundary>
  </StrictMode>,
)

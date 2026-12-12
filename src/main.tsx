import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import './selectControls.css'
import App from './App.tsx'
import { AppErrorBoundary } from './components/AppErrorBoundary'
import { QaForcedRenderError } from './components/QaForcedRenderError'
import { readStoredPreferences } from './utils/preferences'
import { applyTheme } from './utils/theme'

// Before the first render, so a light-theme reader never sees a dark flash.
applyTheme(readStoredPreferences().theme)

const forceErrorBoundary = import.meta.env.DEV &&
  new URLSearchParams(window.location.search).has('qa-error-boundary')

const render = () => createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AppErrorBoundary>
      {forceErrorBoundary ? <QaForcedRenderError /> : <App />}
    </AppErrorBoundary>
  </StrictMode>,
)

// A landing page's ?lang= sets the language of a first visit, before App reads it. Only those
// visits load the code (`utils/launchLanguage.ts`); the rest render at once.
if (/[?&]lang=/.test(window.location.search)) {
  import('./utils/launchLanguage')
    .then(({ applyLaunchLanguage }) => { applyLaunchLanguage() })
    .catch(() => undefined)
    .then(render)
} else {
  render()
}

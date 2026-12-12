import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import './selectControls.css'
import App from './App.tsx'
import { AppErrorBoundary } from './components/AppErrorBoundary'
import { QaForcedRenderError } from './components/QaForcedRenderError'
import { readStoredPreferences } from './utils/preferences'
import { applyTheme } from './utils/theme'
import { mayHoldSharedGame } from './utils/shareUrl'
import { sharedLinkPlanModule } from './utils/lazyModules'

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

// Code some first visits need before App reads the address, and the rest never load:
// a landing page's ?lang= sets the language (`utils/launchLanguage.ts`), and a shared game
// is read synchronously on mount (`utils/sharedLinkPlan.ts`). Other visits render at once.
const beforeFirstRender: Promise<unknown>[] = []
if (/[?&]lang=/.test(window.location.search)) {
  beforeFirstRender.push(import('./utils/launchLanguage').then(({ applyLaunchLanguage }) => { applyLaunchLanguage() }))
}
if (mayHoldSharedGame(window.location)) beforeFirstRender.push(sharedLinkPlanModule.load())
if (beforeFirstRender.length > 0) {
  // A part that fails to load leaves its job to App (which says why a link did not open).
  Promise.allSettled(beforeFirstRender).then(render)
} else {
  render()
}

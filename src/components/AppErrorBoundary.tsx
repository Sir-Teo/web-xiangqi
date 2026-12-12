import { Component, type ErrorInfo, type ReactNode } from 'react';
import { createTranslator, isLocale, loadCatalogue, type Translate } from '../i18n/core';
import '../i18n/messages/en/dialogsStartup';

interface AppErrorBoundaryProps {
  children: ReactNode;
}

interface AppErrorBoundaryState {
  errorMessage: string;
  hasError: boolean;
  t: Translate;
}

export class AppErrorBoundary extends Component<AppErrorBoundaryProps, AppErrorBoundaryState> {
  state: AppErrorBoundaryState = {
    errorMessage: '',
    hasError: false,
    t: createTranslator({}),
  };

  static getDerivedStateFromError(error: unknown): Partial<AppErrorBoundaryState> {
    return {
      errorMessage: error instanceof Error ? error.message : 'Unexpected application error',
      hasError: true,
    };
  }

  componentDidCatch(error: unknown, info: ErrorInfo) {
    if (import.meta.env.DEV) {
      console.error('Web Xiangqi render error', error, info.componentStack);
    }
    // This sits outside App's language provider; App left its language on the page.
    const locale = document.documentElement.lang;
    if (isLocale(locale) && locale !== 'en') {
      loadCatalogue(locale).then((catalogue) => this.setState({ t: createTranslator(catalogue.messages) })).catch(() => {});
    }
  }

  private reloadApp = () => {
    window.location.reload();
  };

  render() {
    if (!this.state.hasError) return this.props.children;
    const { t } = this.state;

    return (
      <main
        className="app-error-fallback"
        role="alert"
        aria-labelledby="app-error-title"
        aria-describedby="app-error-message"
      >
        <div className="app-error-mark" aria-hidden="true">XQ</div>
        <p className="app-error-brand">Web Xiangqi</p>
        <h1 id="app-error-title">{t('dlg.error.title')}</h1>
        <p id="app-error-message">
          {t('dlg.error.message')}
        </p>
        <button type="button" onClick={this.reloadApp}>
          {t('dlg.error.reload')}
        </button>
        {import.meta.env.DEV && this.state.errorMessage ? (
          <code>{this.state.errorMessage}</code>
        ) : null}
      </main>
    );
  }
}

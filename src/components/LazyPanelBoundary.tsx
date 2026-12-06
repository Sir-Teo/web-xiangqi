import { Component, type ReactNode } from 'react';
import './LazyPanelBoundary.css';

type Props = { children: ReactNode; fallback?: ReactNode };
type State = { failed: boolean };

/**
 * Suspense does not catch errors, so a lazy panel chunk that fails to load (typically a
 * stale tab after a deploy) would take down the whole app. Stays failed until reload,
 * since the missing chunk would throw again.
 */
export class LazyPanelBoundary extends Component<Props, State> {
    state: State = { failed: false };

    static getDerivedStateFromError(): State {
        return { failed: true };
    }

    componentDidCatch(error: unknown) {
        console.warn('A lazily loaded panel failed to load; the rest of the app is unaffected.', error);
    }

    render() {
        if (!this.state.failed) return this.props.children;
        if (this.props.fallback) return this.props.fallback;
        return (
            <div className="lazy-panel-error" role="alert">
                This panel could not be loaded. Reload the page to get it back —
                the game on the board is unaffected.
            </div>
        );
    }
}

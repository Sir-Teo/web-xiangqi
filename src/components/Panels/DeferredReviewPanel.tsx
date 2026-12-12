import { lazy, Suspense, type ComponentProps } from 'react';
import type { ReviewPanel } from './ReviewPanel';
import { LazyPanelBoundary } from '../LazyPanelBoundary';
import { useI18n } from '../../i18n/react';
import '../../i18n/messages/en/panelsStartup';

const Panel = lazy(() => import('./ReviewPanel').then(module => ({ default: module.ReviewPanel })));
type Props = ComponentProps<typeof ReviewPanel>;

function ReviewNotice({ failed = false, status, onCancel }: Pick<Props, 'status' | 'onCancel'> & { failed?: boolean }) {
  const { t } = useI18n();
  return <div className={failed ? 'lazy-panel-error' : 'panel-loading'} role={failed ? 'alert' : 'status'} data-testid={failed ? 'review-load-error' : 'review-loading'}>
    <p>{t(failed ? 'panels.loading.reviewFailed' : 'panels.loading.review')}</p>
    {status === 'running' && <button type="button" className="chip-btn" onClick={onCancel}>{t('panels.loading.cancelReview')}</button>}
  </div>;
}

export function DeferredReviewPanel(props: Props) {
  return <LazyPanelBoundary fallback={<ReviewNotice status={props.status} onCancel={props.onCancel} failed />}>
    <Suspense fallback={<ReviewNotice status={props.status} onCancel={props.onCancel} />}><Panel {...props} /></Suspense>
  </LazyPanelBoundary>;
}

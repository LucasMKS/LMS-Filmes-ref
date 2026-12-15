import { lazy, Suspense, type ComponentProps } from 'react';

const Rate = lazy(() => import('./RatingModal').then(m=>({default:m.RatingModal})));
const Episode = lazy(() => import('./EpisodeRatingModal').then(m=>({default:m.EpisodeRatingModal})));
const Add = lazy(() => import('./AddToListModal').then(m=>({default:m.AddToListModal})));

const waiting = <p role="status" className="lm-dialog-wait">Abrindo…</p>;

export function RatingModal(props:ComponentProps<typeof Rate>) {
  return props.isOpen ? <Suspense fallback={waiting}><Rate {...props}/></Suspense> : null;
}
export function EpisodeRatingModal(props:ComponentProps<typeof Episode>) {
  return props.isOpen ? <Suspense fallback={waiting}><Episode {...props}/></Suspense> : null;
}
export function AddToListModal(props:ComponentProps<typeof Add>) {
  return props.isOpen ? <Suspense fallback={waiting}><Add {...props}/></Suspense> : null;
}

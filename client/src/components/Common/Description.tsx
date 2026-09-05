import { lazy, memo, Suspense } from 'react';

const Content = lazy(() => import('./DescriptionContent'));

export default memo(function Description({ children }: { children: string }) {
    return <Suspense fallback={null}><Content>{children}</Content></Suspense>;
});

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

interface ProgressiveListOptions {
    initialCount: number;
    step: number;
    rootMargin?: string;
}

export function useProgressiveList<T>(items: T[], options: ProgressiveListOptions) {
    const { initialCount, step, rootMargin = '700px 0px' } = options;
    const [visibleCount, setVisibleCount] = useState(initialCount);
    const sentinelRef = useRef<HTMLDivElement | null>(null);

    useEffect(() => {
        setVisibleCount(Math.min(initialCount, items.length));
    }, [items, initialCount]);

    const hasMore = visibleCount < items.length;

    const loadMore = useCallback(() => {
        setVisibleCount((current) => Math.min(current + step, items.length));
    }, [items.length, step]);

    useEffect(() => {
        if (!hasMore) {
            return;
        }

        const node = sentinelRef.current;
        if (!node || typeof window === 'undefined' || !('IntersectionObserver' in window)) {
            return;
        }

        const observer = new IntersectionObserver(
            (entries) => {
                if (entries.some((entry) => entry.isIntersecting)) {
                    loadMore();
                }
            },
            { rootMargin }
        );

        observer.observe(node);

        return () => {
            observer.disconnect();
        };
    }, [hasMore, loadMore, rootMargin]);

    const visibleItems = useMemo(() => items.slice(0, visibleCount), [items, visibleCount]);

    return {
        visibleItems,
        visibleCount,
        totalCount: items.length,
        hasMore,
        loadMore,
        sentinelRef,
    };
}

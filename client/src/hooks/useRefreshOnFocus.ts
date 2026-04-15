import { useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import { liveSync } from '../services/liveSync';

export interface RefreshOptions {
    /** Enable/disable all refresh behavior */
    enabled?: boolean;
    /** Enable periodic polling (default: true) */
    enablePolling?: boolean;
    /** Polling interval in milliseconds (default: 60000 = 60s) */
    pollingInterval?: number;
    /** Refresh when live sync mutations arrive (default: true) */
    enableLiveSync?: boolean;
}

/**
 * Hook that calls a refresh function when:
 * - The page/tab becomes visible again (visibilitychange)
 * - User navigates back to this route
 * - Periodically while the tab is visible (configurable interval)
 */
export function useRefreshOnFocus(
    refreshFn: () => void,
    enabledOrOptions: boolean | RefreshOptions = true
) {
    const location = useLocation();
    const refreshFnRef = useRef(refreshFn);
    refreshFnRef.current = refreshFn;

    // Track if this is the initial mount
    const isInitialMount = useRef(true);
    // Track last refresh time to debounce rapid triggers
    const lastRefreshTime = useRef(0);

    // Normalize options
    const options: RefreshOptions = typeof enabledOrOptions === 'boolean'
        ? { enabled: enabledOrOptions }
        : enabledOrOptions;

    const {
        enabled = true,
        enablePolling = true,
        pollingInterval = 60000, // 60 seconds default
        enableLiveSync = true,
    } = options;

    // Debounced refresh to prevent rapid-fire calls
    const debouncedRefresh = () => {
        const now = Date.now();
        // Only refresh if at least 1 second since last refresh
        if (now - lastRefreshTime.current > 1000) {
            lastRefreshTime.current = now;
            refreshFnRef.current();
        }
    };

    // Tab visibility change handler
    useEffect(() => {
        if (!enabled) return;

        const handleVisibilityChange = () => {
            if (document.visibilityState === 'visible') {
                debouncedRefresh();
            }
        };

        document.addEventListener('visibilitychange', handleVisibilityChange);

        return () => {
            document.removeEventListener('visibilitychange', handleVisibilityChange);
        };
    }, [enabled]);

    // Navigation change handler - refresh when returning to this route
    useEffect(() => {
        if (!enabled) return;

        // Skip refresh on initial mount (component already loads data on mount)
        if (isInitialMount.current) {
            isInitialMount.current = false;
            return;
        }

        // Refresh when navigating to this page
        debouncedRefresh();
    }, [enabled, location.pathname]);

    // Periodic polling - only when tab is visible
    useEffect(() => {
        if (!enabled || !enablePolling) return;

        let intervalId: ReturnType<typeof setInterval> | null = null;

        const startPolling = () => {
            if (intervalId) return;
            intervalId = setInterval(() => {
                if (document.visibilityState === 'visible') {
                    refreshFnRef.current();
                    lastRefreshTime.current = Date.now();
                }
            }, pollingInterval);
        };

        const stopPolling = () => {
            if (intervalId) {
                clearInterval(intervalId);
                intervalId = null;
            }
        };

        const handleVisibilityChange = () => {
            if (document.visibilityState === 'visible') {
                startPolling();
            } else {
                stopPolling();
            }
        };

        // Start polling if tab is visible
        if (document.visibilityState === 'visible') {
            startPolling();
        }

        document.addEventListener('visibilitychange', handleVisibilityChange);

        return () => {
            stopPolling();
            document.removeEventListener('visibilitychange', handleVisibilityChange);
        };
    }, [enabled, enablePolling, pollingInterval]);

    // Near-real-time refreshes for cross-device mutations.
    useEffect(() => {
        if (!enabled || !enableLiveSync) return;

        return liveSync.subscribe(() => {
            debouncedRefresh();
        });
    }, [enabled, enableLiveSync]);
}

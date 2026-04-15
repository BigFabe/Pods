import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { podcastsApi } from '../services/api';
import type { PodcastSummary } from '../types/podcast';

type PodcastLibraryContextValue = {
    podcasts: PodcastSummary[];
    loading: boolean;
    refreshPodcasts: () => Promise<void>;
};

const PodcastLibraryContext = createContext<PodcastLibraryContextValue | null>(null);

export function PodcastLibraryProvider({ children }: { children: ReactNode }) {
    const [podcasts, setPodcasts] = useState<PodcastSummary[]>([]);
    const [loading, setLoading] = useState(true);

    const refreshPodcasts = useCallback(async () => {
        try {
            const response = await podcastsApi.getAll();
            setPodcasts(response.data);
        } catch (error) {
            console.error('Failed to load podcasts:', error);
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        refreshPodcasts();
    }, [refreshPodcasts]);

    const value = useMemo(() => ({ podcasts, loading, refreshPodcasts }), [podcasts, loading, refreshPodcasts]);

    return (
        <PodcastLibraryContext.Provider value={value}>
            {children}
        </PodcastLibraryContext.Provider>
    );
}

export function usePodcastLibrary() {
    const context = useContext(PodcastLibraryContext);

    if (!context) {
        throw new Error('usePodcastLibrary must be used within a PodcastLibraryProvider');
    }

    return context;
}

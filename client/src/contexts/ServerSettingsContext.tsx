import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { playbackSettingsApi } from '../services/api';

const DEFAULT_COMPLETION_THRESHOLD_PERCENT = 95;
const DEFAULT_PLAYBACK_RATE = 1;

type ServerSettingsContextValue = {
    completionThresholdPercent: number;
    defaultPlaybackRate: number;
    isPlaybackSettingsLoading: boolean;
    isPlaybackSettingsSaving: boolean;
    playbackSettingsError: string | null;
    updateCompletionThresholdPercent: (value: number) => Promise<void>;
    updateDefaultPlaybackRate: (value: number) => Promise<void>;
};

const ServerSettingsContext = createContext<ServerSettingsContextValue | undefined>(undefined);

export function ServerSettingsProvider({ children }: { children: ReactNode }) {
    const [completionThresholdPercent, setCompletionThresholdPercent] = useState(DEFAULT_COMPLETION_THRESHOLD_PERCENT);
    const [defaultPlaybackRate, setDefaultPlaybackRate] = useState(DEFAULT_PLAYBACK_RATE);
    const [isPlaybackSettingsLoading, setIsPlaybackSettingsLoading] = useState(true);
    const [isPlaybackSettingsSaving, setIsPlaybackSettingsSaving] = useState(false);
    const [playbackSettingsError, setPlaybackSettingsError] = useState<string | null>(null);

    useEffect(() => {
        let isMounted = true;

        const loadPlaybackSettings = async () => {
            try {
                const settings = await playbackSettingsApi.get();
                if (!isMounted) {
                    return;
                }

                setCompletionThresholdPercent(settings.completionThresholdPercent);
                setDefaultPlaybackRate(settings.defaultPlaybackRate);
                setPlaybackSettingsError(null);
            } catch (error) {
                console.error('Failed to load playback settings:', error);
                if (isMounted) {
                    setPlaybackSettingsError('Wiedergabe-Einstellungen konnten nicht geladen werden.');
                }
            } finally {
                if (isMounted) {
                    setIsPlaybackSettingsLoading(false);
                }
            }
        };

        void loadPlaybackSettings();

        return () => {
            isMounted = false;
        };
    }, []);

    const updateCompletionThresholdPercent = async (value: number) => {
        setIsPlaybackSettingsSaving(true);
        setPlaybackSettingsError(null);

        try {
            const settings = await playbackSettingsApi.update({ completionThresholdPercent: value });
            setCompletionThresholdPercent(settings.completionThresholdPercent);
            setDefaultPlaybackRate(settings.defaultPlaybackRate);
        } catch (error) {
            console.error('Failed to update playback settings:', error);
            setPlaybackSettingsError('Wiedergabe-Einstellungen konnten nicht gespeichert werden.');
            throw error;
        } finally {
            setIsPlaybackSettingsSaving(false);
        }
    };

    const updateDefaultPlaybackRate = async (value: number) => {
        setIsPlaybackSettingsSaving(true);
        setPlaybackSettingsError(null);

        try {
            const settings = await playbackSettingsApi.update({ defaultPlaybackRate: value });
            setCompletionThresholdPercent(settings.completionThresholdPercent);
            setDefaultPlaybackRate(settings.defaultPlaybackRate);
        } catch (error) {
            console.error('Failed to update playback settings:', error);
            setPlaybackSettingsError('Wiedergabe-Einstellungen konnten nicht gespeichert werden.');
            throw error;
        } finally {
            setIsPlaybackSettingsSaving(false);
        }
    };

    return (
        <ServerSettingsContext.Provider
            value={{
                completionThresholdPercent,
                defaultPlaybackRate,
                isPlaybackSettingsLoading,
                isPlaybackSettingsSaving,
                playbackSettingsError,
                updateCompletionThresholdPercent,
                updateDefaultPlaybackRate,
            }}
        >
            {children}
        </ServerSettingsContext.Provider>
    );
}

export function useServerSettings() {
    const context = useContext(ServerSettingsContext);
    if (!context) {
        throw new Error('useServerSettings must be used within a ServerSettingsProvider');
    }

    return context;
}

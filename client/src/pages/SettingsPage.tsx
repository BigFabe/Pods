import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Pencil, Play, Plus, Trash2, X } from 'lucide-react';
import ThemeSwitcher from '../components/Settings/ThemeSwitcher';
import ListeningHeatmap from '../components/Settings/ListeningHeatmap';
import { useI18n } from '../contexts/I18nContext';
import { useServerSettings } from '../contexts/ServerSettingsContext';
import { aiAdSkippingSettingsApi, deviceSettingsApi, podcastsApi, type AiAdSkippingDebugResult, type AiAdSkippingProcessResult, type AiAdSkippingSettings } from '../services/api';
import type { Episode } from '../types/episode';
import type { PodcastSummary } from '../types/podcast';
import { getPlaybackDeviceId } from '../utils/playbackIdentity';

const MIN_COMPLETION_THRESHOLD_PERCENT = 1;
const MAX_COMPLETION_THRESHOLD_PERCENT = 100;
const MIN_DEFAULT_PLAYBACK_RATE = 0.5;
const MAX_DEFAULT_PLAYBACK_RATE = 3;

const EMPTY_AI_AD_SKIPPING_SETTINGS: AiAdSkippingSettings = {
    transcriptionBaseUrl: '',
    transcriptionApiKey: '',
    llmBaseUrl: '',
    llmApiKey: '',
    llmModel: '',
    podcastIds: [],
};

export default function SettingsPage() {
    const navigate = useNavigate();
    const { language, setLanguage, t } = useI18n();
    const {
        completionThresholdPercent,
        defaultPlaybackRate,
        isPlaybackSettingsLoading,
        isPlaybackSettingsSaving,
        playbackSettingsError,
        updateCompletionThresholdPercent,
        updateDefaultPlaybackRate,
    } = useServerSettings();
    const [deviceName, setDeviceName] = useState('');
    const [defaultDeviceName, setDefaultDeviceName] = useState('Web Browser');
    const [isCustomDeviceName, setIsCustomDeviceName] = useState(false);
    const [isLoadingDeviceName, setIsLoadingDeviceName] = useState(true);
    const [isSavingDeviceName, setIsSavingDeviceName] = useState(false);
    const [deviceNameError, setDeviceNameError] = useState<string | null>(null);
    const [deviceNameSuccess, setDeviceNameSuccess] = useState<string | null>(null);
    const [completionThresholdInput, setCompletionThresholdInput] = useState(String(completionThresholdPercent));
    const [completionThresholdInputError, setCompletionThresholdInputError] = useState<string | null>(null);
    const [defaultPlaybackRateInput, setDefaultPlaybackRateInput] = useState(String(defaultPlaybackRate));
    const [defaultPlaybackRateInputError, setDefaultPlaybackRateInputError] = useState<string | null>(null);
    const [aiSettings, setAiSettings] = useState<AiAdSkippingSettings>(EMPTY_AI_AD_SKIPPING_SETTINGS);
    const [savedAiSettings, setSavedAiSettings] = useState<AiAdSkippingSettings>(EMPTY_AI_AD_SKIPPING_SETTINGS);
    const [podcasts, setPodcasts] = useState<PodcastSummary[]>([]);
    const [selectedPodcastToAdd, setSelectedPodcastToAdd] = useState('');
    const [isLoadingAiSettings, setIsLoadingAiSettings] = useState(true);
    const [isSavingAiSettings, setIsSavingAiSettings] = useState(false);
    const [aiSettingsError, setAiSettingsError] = useState<string | null>(null);
    const [aiSettingsSuccess, setAiSettingsSuccess] = useState<string | null>(null);
    const [debugPodcast, setDebugPodcast] = useState<PodcastSummary | null>(null);
    const [debugEpisodes, setDebugEpisodes] = useState<Episode[]>([]);
    const [isLoadingDebugEpisodes, setIsLoadingDebugEpisodes] = useState(false);
    const [debugEpisodeId, setDebugEpisodeId] = useState<number | null>(null);
    const [debugResult, setDebugResult] = useState<AiAdSkippingDebugResult | AiAdSkippingProcessResult | null>(null);
    const [debugError, setDebugError] = useState<string | null>(null);
    const [processingEpisodeId, setProcessingEpisodeId] = useState<number | null>(null);

    useEffect(() => {
        setCompletionThresholdInput(String(completionThresholdPercent));
        setCompletionThresholdInputError(null);
    }, [completionThresholdPercent]);

    useEffect(() => {
        setDefaultPlaybackRateInput(String(defaultPlaybackRate));
        setDefaultPlaybackRateInputError(null);
    }, [defaultPlaybackRate]);

    useEffect(() => {
        let isMounted = true;

        const loadAiSettings = async () => {
            try {
                const [settings, podcastsResponse] = await Promise.all([
                    aiAdSkippingSettingsApi.get(),
                    podcastsApi.getAll()
                ]);

                if (!isMounted) {
                    return;
                }

                setAiSettings(settings);
                setSavedAiSettings(settings);
                setPodcasts(podcastsResponse.data);
            } catch (error) {
                console.error('Failed to load AI ad skipping settings:', error);
                if (isMounted) {
                    setAiSettingsError(t('settings.aiAdSkipLoadError'));
                }
            } finally {
                if (isMounted) {
                    setIsLoadingAiSettings(false);
                }
            }
        };

        void loadAiSettings();

        return () => {
            isMounted = false;
        };
    }, [t]);

    useEffect(() => {
        let isMounted = true;

        const loadDeviceName = async () => {
            try {
                const settings = await deviceSettingsApi.get(getPlaybackDeviceId(), 'web');
                if (!isMounted) {
                    return;
                }

                setDeviceName(settings.deviceName);
                setDefaultDeviceName(settings.defaultDeviceName);
                setIsCustomDeviceName(settings.isCustom);
            } catch (error) {
                console.error('Failed to load device name settings:', error);
                if (isMounted) {
                    setDeviceNameError(t('settings.deviceNameLoadError'));
                }
            } finally {
                if (isMounted) {
                    setIsLoadingDeviceName(false);
                }
            }
        };

        void loadDeviceName();

        return () => {
            isMounted = false;
        };
    }, [t]);

    const persistDeviceName = async (nextDeviceName: string) => {
        setIsSavingDeviceName(true);
        setDeviceNameError(null);
        setDeviceNameSuccess(null);

        try {
            const settings = await deviceSettingsApi.update(getPlaybackDeviceId(), nextDeviceName, 'web');
            setDeviceName(settings.deviceName);
            setDefaultDeviceName(settings.defaultDeviceName);
            setIsCustomDeviceName(settings.isCustom);
            setDeviceNameSuccess(settings.isCustom ? t('settings.deviceNameSaved') : t('settings.deviceNameReset'));
        } catch (error) {
            console.error('Failed to update device name settings:', error);
            setDeviceNameError(t('settings.deviceNameSaveError'));
        } finally {
            setIsSavingDeviceName(false);
        }
    };

    const handleDeviceNameSubmit = async (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        await persistDeviceName(deviceName);
    };

    const handleDeviceNameReset = async () => {
        await persistDeviceName('');
    };

    const handleCompletionThresholdSubmit = async (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();

        const nextValue = Number(completionThresholdInput);
        if (!Number.isInteger(nextValue)) {
            setCompletionThresholdInputError(t('settings.enterWholeNumber'));
            return;
        }

        if (nextValue < MIN_COMPLETION_THRESHOLD_PERCENT || nextValue > MAX_COMPLETION_THRESHOLD_PERCENT) {
            setCompletionThresholdInputError(t('settings.enterPercentageBetween'));
            return;
        }

        try {
            setCompletionThresholdInputError(null);
            await updateCompletionThresholdPercent(nextValue);
        } catch {
            // Error state is already handled by the shared settings context.
        }
    };

    const completionThresholdHasChanged = Number(completionThresholdInput) !== completionThresholdPercent;

    const handleDefaultPlaybackRateSubmit = async (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();

        const nextValue = Number(defaultPlaybackRateInput);
        if (!Number.isFinite(nextValue)) {
            setDefaultPlaybackRateInputError(t('settings.enterNumber'));
            return;
        }

        if (nextValue < MIN_DEFAULT_PLAYBACK_RATE || nextValue > MAX_DEFAULT_PLAYBACK_RATE) {
            setDefaultPlaybackRateInputError(t('settings.enterPlaybackRateBetween'));
            return;
        }

        try {
            setDefaultPlaybackRateInputError(null);
            await updateDefaultPlaybackRate(nextValue);
        } catch {
            // Error state is already handled by the shared settings context.
        }
    };

    const defaultPlaybackRateHasChanged = Number(defaultPlaybackRateInput) !== defaultPlaybackRate;

    const updateAiSettingsInput = (updates: Partial<AiAdSkippingSettings>) => {
        setAiSettings((current) => ({ ...current, ...updates }));
        setAiSettingsError(null);
        setAiSettingsSuccess(null);
    };

    const selectedAiPodcasts = podcasts
        .filter((podcast) => aiSettings.podcastIds.includes(podcast.id))
        .sort((a, b) => a.title.localeCompare(b.title));
    const availableAiPodcasts = podcasts
        .filter((podcast) => !aiSettings.podcastIds.includes(podcast.id))
        .sort((a, b) => a.title.localeCompare(b.title));
    const aiSettingsHasChanged = JSON.stringify(aiSettings) !== JSON.stringify(savedAiSettings);

    const handleAddAiPodcast = () => {
        const podcastId = Number(selectedPodcastToAdd);
        if (!Number.isInteger(podcastId) || podcastId <= 0) {
            return;
        }

        updateAiSettingsInput({
            podcastIds: [...new Set([...aiSettings.podcastIds, podcastId])].sort((a, b) => a - b)
        });
        setSelectedPodcastToAdd('');
    };

    const handleRemoveAiPodcast = (podcastId: number) => {
        updateAiSettingsInput({
            podcastIds: aiSettings.podcastIds.filter((id) => id !== podcastId)
        });
    };

    const openDebugPodcast = async (podcast: PodcastSummary) => {
        setDebugPodcast(podcast);
        setDebugEpisodes([]);
        setDebugResult(null);
        setDebugError(null);
        setIsLoadingDebugEpisodes(true);

        try {
            const response = await podcastsApi.getEpisodes(podcast.id);
            setDebugEpisodes(response.data);
        } catch (error) {
            console.error('Failed to load debug episodes:', error);
            setDebugError(t('settings.aiDebugLoadEpisodesError'));
        } finally {
            setIsLoadingDebugEpisodes(false);
        }
    };

    const closeDebugPodcast = () => {
        setDebugPodcast(null);
        setDebugEpisodes([]);
        setDebugEpisodeId(null);
        setDebugResult(null);
        setDebugError(null);
    };

    const runDebugEpisode = async (episodeId: number) => {
        setDebugEpisodeId(episodeId);
        setDebugResult(null);
        setDebugError(null);

        try {
            const result = await aiAdSkippingSettingsApi.debugEpisode(episodeId);
            setDebugResult(result);
        } catch (error) {
            console.error('Failed to debug AI ad skipping episode:', error);
            setDebugError(t('settings.aiDebugRunError'));
        } finally {
            setDebugEpisodeId(null);
        }
    };

    const processDebugEpisode = async (episodeId: number) => {
        setProcessingEpisodeId(episodeId);
        setDebugError(null);

        try {
            const result = await aiAdSkippingSettingsApi.processEpisode(episodeId);
            setDebugResult(result);
            if (debugPodcast) {
                const response = await podcastsApi.getEpisodes(debugPodcast.id);
                setDebugEpisodes(response.data);
            }
        } catch (error) {
            console.error('Failed to process AI ad skipping episode:', error);
            setDebugError(t('settings.aiProcessRunError'));
        } finally {
            setProcessingEpisodeId(null);
        }
    };

    const handleAiSettingsSubmit = async (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        setIsSavingAiSettings(true);
        setAiSettingsError(null);
        setAiSettingsSuccess(null);

        try {
            const savedSettings = await aiAdSkippingSettingsApi.update(aiSettings);
            setAiSettings(savedSettings);
            setSavedAiSettings(savedSettings);
            setAiSettingsSuccess(t('settings.aiAdSkipSaved'));
        } catch (error) {
            console.error('Failed to save AI ad skipping settings:', error);
            setAiSettingsError(t('settings.aiAdSkipSaveError'));
        } finally {
            setIsSavingAiSettings(false);
        }
    };

    return (
        <div className="app-shell-page settings-page">
            <div className="page-header">
                <div className="page-header-main">
                    <button className="btn btn-ghost btn-icon" onClick={() => navigate('/')}>
                        <ArrowLeft size={24} />
                    </button>
                    <h2>{t('settings.title')}</h2>
                </div>
            </div>

            <section className="card settings-section section-reveal">
                <div className="section-header settings-section-header">
                    <h3>{t('settings.language')}</h3>
                </div>

                <p className="settings-section-copy">{t('settings.languageCopy')}</p>

                <div className="form-group">
                    <label htmlFor="languagePicker">{t('settings.language')}</label>
                    <select
                        id="languagePicker"
                        className="input"
                        value={language}
                        onChange={(event) => setLanguage(event.target.value as 'de' | 'en')}
                    >
                        <option value="de">{t('language.german')}</option>
                        <option value="en">{t('language.english')}</option>
                    </select>
                </div>
            </section>

            <section className="card settings-section section-reveal section-delay-1">
                <div className="section-header settings-section-header">
                    <h3>{t('settings.thisDevice')}</h3>
                </div>

                <p className="settings-section-copy">{t('settings.thisDeviceCopy')}</p>

                <form className="settings-device-form" onSubmit={handleDeviceNameSubmit}>
                    <div className="form-group">
                        <label htmlFor="deviceName">{t('settings.deviceName')}</label>
                        <input
                            id="deviceName"
                            className="input"
                            type="text"
                            value={deviceName}
                            onChange={(event) => {
                                setDeviceName(event.target.value);
                                setDeviceNameError(null);
                                setDeviceNameSuccess(null);
                            }}
                            placeholder={defaultDeviceName}
                            maxLength={60}
                            disabled={isLoadingDeviceName || isSavingDeviceName}
                        />
                    </div>

                    <p className="settings-device-hint">
                        {t('settings.defaultDeviceName', { name: defaultDeviceName })}
                    </p>

                    <div className="settings-actions">
                        <button
                            type="submit"
                            className="btn btn-primary"
                            disabled={isLoadingDeviceName || isSavingDeviceName}
                        >
                            {isSavingDeviceName ? t('common.saving') : t('common.save')}
                        </button>

                        <button
                            type="button"
                            className="btn btn-secondary"
                            onClick={handleDeviceNameReset}
                            disabled={isLoadingDeviceName || isSavingDeviceName || !isCustomDeviceName}
                        >
                            {t('common.default')}
                        </button>
                    </div>
                </form>

                {deviceNameError && <p className="error-message">{deviceNameError}</p>}
                {deviceNameSuccess && <p className="success-message">{deviceNameSuccess}</p>}
            </section>

            <section className="card settings-section section-reveal section-delay-2">
                <div className="section-header settings-section-header">
                    <h3>{t('settings.playback')}</h3>
                </div>

                <form className="settings-device-form" onSubmit={handleCompletionThresholdSubmit}>
                    <div className="form-group">
                        <label htmlFor="completionThreshold">{t('settings.markCompletedAt')}</label>
                        <div className="settings-threshold-input-row">
                            <input
                                id="completionThreshold"
                                className="input settings-threshold-input"
                                type="number"
                                inputMode="numeric"
                                min={MIN_COMPLETION_THRESHOLD_PERCENT}
                                max={MAX_COMPLETION_THRESHOLD_PERCENT}
                                step={1}
                                value={completionThresholdInput}
                                onChange={(event) => {
                                    setCompletionThresholdInput(event.target.value);
                                    setCompletionThresholdInputError(null);
                                }}
                                disabled={isPlaybackSettingsLoading || isPlaybackSettingsSaving}
                            />
                            <span className="settings-threshold-suffix">%</span>
                        </div>
                    </div>

                    <div className="settings-actions">
                        <button
                            type="submit"
                            className="btn btn-primary"
                            disabled={
                                isPlaybackSettingsLoading
                                || isPlaybackSettingsSaving
                                || !completionThresholdHasChanged
                            }
                        >
                            {isPlaybackSettingsSaving ? t('common.saving') : t('common.save')}
                        </button>
                    </div>
                </form>

                {completionThresholdInputError && <p className="error-message">{completionThresholdInputError}</p>}

                <form className="settings-device-form" onSubmit={handleDefaultPlaybackRateSubmit}>
                    <div className="form-group">
                        <label htmlFor="defaultPlaybackRate">{t('settings.defaultPlaybackRate')}</label>
                        <div className="settings-threshold-input-row">
                            <input
                                id="defaultPlaybackRate"
                                className="input settings-threshold-input"
                                type="number"
                                inputMode="decimal"
                                min={MIN_DEFAULT_PLAYBACK_RATE}
                                max={MAX_DEFAULT_PLAYBACK_RATE}
                                step={0.01}
                                value={defaultPlaybackRateInput}
                                onChange={(event) => {
                                    setDefaultPlaybackRateInput(event.target.value);
                                    setDefaultPlaybackRateInputError(null);
                                }}
                                disabled={isPlaybackSettingsLoading || isPlaybackSettingsSaving}
                            />
                            <span className="settings-threshold-suffix">x</span>
                        </div>
                    </div>

                    <div className="settings-actions">
                        <button
                            type="submit"
                            className="btn btn-primary"
                            disabled={
                                isPlaybackSettingsLoading
                                || isPlaybackSettingsSaving
                                || !defaultPlaybackRateHasChanged
                            }
                        >
                            {isPlaybackSettingsSaving ? t('common.saving') : t('common.save')}
                        </button>
                    </div>
                </form>

                {defaultPlaybackRateInputError && <p className="error-message">{defaultPlaybackRateInputError}</p>}
                {playbackSettingsError && <p className="error-message">{playbackSettingsError}</p>}
            </section>


            <section className="card settings-section section-reveal section-delay-3">
                <div className="section-header settings-section-header">
                    <h3>{t('settings.aiAdSkip')}</h3>
                </div>

                <p className="settings-section-copy">{t('settings.aiAdSkipCopy')}</p>

                <form className="settings-device-form" onSubmit={handleAiSettingsSubmit}>
                    <div className="settings-ai-grid">
                        <div className="form-group">
                            <label htmlFor="aiTranscriptionBaseUrl">{t('settings.aiTranscriptionBaseUrl')}</label>
                            <input
                                id="aiTranscriptionBaseUrl"
                                className="input"
                                type="url"
                                value={aiSettings.transcriptionBaseUrl}
                                onChange={(event) => updateAiSettingsInput({ transcriptionBaseUrl: event.target.value })}
                                placeholder="https://api.example.com/v1"
                                disabled={isLoadingAiSettings || isSavingAiSettings}
                            />
                        </div>
                        <div className="form-group">
                            <label htmlFor="aiTranscriptionApiKey">{t('settings.aiTranscriptionApiKey')}</label>
                            <input
                                id="aiTranscriptionApiKey"
                                className="input"
                                type="password"
                                value={aiSettings.transcriptionApiKey}
                                onChange={(event) => updateAiSettingsInput({ transcriptionApiKey: event.target.value })}
                                placeholder={t('settings.aiApiKeyPlaceholder')}
                                disabled={isLoadingAiSettings || isSavingAiSettings}
                            />
                        </div>
                        <div className="form-group">
                            <label htmlFor="aiLlmBaseUrl">{t('settings.aiLlmBaseUrl')}</label>
                            <input
                                id="aiLlmBaseUrl"
                                className="input"
                                type="url"
                                value={aiSettings.llmBaseUrl}
                                onChange={(event) => updateAiSettingsInput({ llmBaseUrl: event.target.value })}
                                placeholder="https://api.example.com/v1"
                                disabled={isLoadingAiSettings || isSavingAiSettings}
                            />
                        </div>
                        <div className="form-group">
                            <label htmlFor="aiLlmApiKey">{t('settings.aiLlmApiKey')}</label>
                            <input
                                id="aiLlmApiKey"
                                className="input"
                                type="password"
                                value={aiSettings.llmApiKey}
                                onChange={(event) => updateAiSettingsInput({ llmApiKey: event.target.value })}
                                placeholder={t('settings.aiApiKeyPlaceholder')}
                                disabled={isLoadingAiSettings || isSavingAiSettings}
                            />
                        </div>
                        <div className="form-group">
                            <label htmlFor="aiLlmModel">{t('settings.aiLlmModel')}</label>
                            <input
                                id="aiLlmModel"
                                className="input"
                                type="text"
                                value={aiSettings.llmModel}
                                onChange={(event) => updateAiSettingsInput({ llmModel: event.target.value })}
                                placeholder="gpt-4.1-mini"
                                disabled={isLoadingAiSettings || isSavingAiSettings}
                            />
                        </div>
                    </div>

                    <div className="settings-ai-podcasts">
                        <div className="settings-ai-podcasts-header">
                            <div>
                                <h4>{t('settings.aiPodcasts')}</h4>
                                <p className="settings-section-copy">{t('settings.aiPodcastsCopy')}</p>
                            </div>
                            <div className="settings-ai-add-row">
                                <select
                                    className="input"
                                    value={selectedPodcastToAdd}
                                    onChange={(event) => setSelectedPodcastToAdd(event.target.value)}
                                    disabled={isLoadingAiSettings || isSavingAiSettings || availableAiPodcasts.length === 0}
                                >
                                    <option value="">{t('settings.aiChoosePodcast')}</option>
                                    {availableAiPodcasts.map((podcast) => (
                                        <option key={podcast.id} value={podcast.id}>{podcast.title}</option>
                                    ))}
                                </select>
                                <button
                                    type="button"
                                    className="btn btn-secondary btn-icon"
                                    onClick={handleAddAiPodcast}
                                    disabled={!selectedPodcastToAdd || isLoadingAiSettings || isSavingAiSettings}
                                    aria-label={t('settings.aiAddPodcast')}
                                >
                                    <Plus size={18} />
                                </button>
                            </div>
                        </div>

                        <div className="settings-ai-table" role="table" aria-label={t('settings.aiPodcasts')}>
                            {selectedAiPodcasts.length === 0 ? (
                                <p className="settings-device-hint">{t('settings.aiNoPodcasts')}</p>
                            ) : selectedAiPodcasts.map((podcast) => (
                                <div className="settings-ai-table-row" key={podcast.id} role="row">
                                    <span>{podcast.title}</span>
                                    <div className="settings-ai-row-actions">
                                        <button
                                            type="button"
                                            className="btn btn-ghost btn-icon"
                                            onClick={() => openDebugPodcast(podcast)}
                                            aria-label={t('settings.aiDebugPodcast')}
                                        >
                                            <Pencil size={18} />
                                        </button>
                                        <button
                                            type="button"
                                            className="btn btn-ghost btn-icon"
                                            onClick={() => handleRemoveAiPodcast(podcast.id)}
                                            aria-label={t('settings.aiRemovePodcast')}
                                        >
                                            <Trash2 size={18} />
                                        </button>
                                    </div>
                                </div>
                            ))}
                        </div>
                    </div>

                    <div className="settings-actions">
                        <button
                            type="submit"
                            className="btn btn-primary"
                            disabled={isLoadingAiSettings || isSavingAiSettings || !aiSettingsHasChanged}
                        >
                            {isSavingAiSettings ? t('common.saving') : t('common.save')}
                        </button>
                    </div>
                </form>

                {aiSettingsError && <p className="error-message">{aiSettingsError}</p>}
                {aiSettingsSuccess && <p className="success-message">{aiSettingsSuccess}</p>}
            </section>


            {debugPodcast && (
                <div className="settings-ai-debug-backdrop" role="presentation" onClick={closeDebugPodcast}>
                    <div
                        className="settings-ai-debug-modal card"
                        role="dialog"
                        aria-modal="true"
                        aria-labelledby="aiDebugTitle"
                        onClick={(event) => event.stopPropagation()}
                    >
                        <div className="settings-ai-debug-header">
                            <div>
                                <h3 id="aiDebugTitle">{t('settings.aiDebugTitle')}</h3>
                                <p className="settings-section-copy">{debugPodcast.title}</p>
                            </div>
                            <button
                                type="button"
                                className="btn btn-ghost btn-icon"
                                onClick={closeDebugPodcast}
                                aria-label={t('common.close')}
                            >
                                <X size={20} />
                            </button>
                        </div>

                        <div className="settings-ai-debug-content">
                            <div className="settings-ai-debug-episodes">
                                {isLoadingDebugEpisodes ? (
                                    <p className="settings-device-hint">{t('common.loading')}</p>
                                ) : debugEpisodes.length === 0 ? (
                                    <p className="settings-device-hint">{t('settings.aiDebugNoEpisodes')}</p>
                                ) : debugEpisodes.map((episode) => (
                                    <div className="settings-ai-debug-episode-row" key={episode.id}>
                                        <span>{episode.title}</span>
                                        <button
                                            type="button"
                                            className="btn btn-secondary"
                                            onClick={() => runDebugEpisode(episode.id)}
                                            disabled={debugEpisodeId === episode.id}
                                        >
                                            <Play size={16} />
                                            {debugEpisodeId === episode.id ? t('settings.aiDebugRunning') : t('settings.aiDebugRun')}
                                        </button>
                                    </div>
                                ))}
                            </div>

                            <div className="settings-ai-debug-result">
                                <h4>{t('settings.aiDebugRemovedAds')}</h4>
                                {debugError && <p className="error-message">{debugError}</p>}
                                {debugResult ? (
                                    <>
                                        {debugResult.removedAdStrings.length > 0 ? (
                                            <ul>
                                                {debugResult.removedAdStrings.map((adString, index) => (
                                                    <li key={`${index}-${adString}`}>{adString}</li>
                                                ))}
                                            </ul>
                                        ) : (
                                            <p className="settings-device-hint">{debugResult.message || t('settings.aiDebugNoAdsRemoved')}</p>
                                        )}
                                        {'replaced' in debugResult && debugResult.replaced && debugResult.processedAudioUrl && (
                                            <p className="success-message">{t('settings.aiProcessReplaced')}</p>
                                        )}
                                        {debugResult.removedAdSegments.length > 0 && !(('replaced' in debugResult) && debugResult.replaced) && (
                                            <button
                                                type="button"
                                                className="btn btn-primary"
                                                onClick={() => processDebugEpisode(debugResult.episodeId)}
                                                disabled={processingEpisodeId === debugResult.episodeId}
                                            >
                                                {processingEpisodeId === debugResult.episodeId ? t('settings.aiProcessRunning') : t('settings.aiProcessReplaceAudio')}
                                            </button>
                                        )}
                                    </>
                                ) : (
                                    <p className="settings-device-hint">{t('settings.aiDebugPickEpisode')}</p>
                                )}
                            </div>
                        </div>
                    </div>
                </div>
            )}

            <div className="section-reveal section-delay-4">
                <ThemeSwitcher />
            </div>

            <div className="section-reveal section-delay-5">
                <ListeningHeatmap />
            </div>
        </div>
    );
}

import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import ThemeSwitcher from '../components/Settings/ThemeSwitcher';
import ListeningHeatmap from '../components/Settings/ListeningHeatmap';
import { useI18n } from '../contexts/I18nContext';
import { useServerSettings } from '../contexts/ServerSettingsContext';
import { deviceSettingsApi } from '../services/api';
import { getPlaybackDeviceId } from '../utils/playbackIdentity';

const MIN_COMPLETION_THRESHOLD_PERCENT = 1;
const MAX_COMPLETION_THRESHOLD_PERCENT = 100;
const MIN_DEFAULT_PLAYBACK_RATE = 0.5;
const MAX_DEFAULT_PLAYBACK_RATE = 3;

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

            <div className="section-reveal section-delay-3">
                <ThemeSwitcher />
            </div>

            <div className="section-reveal section-delay-4">
                <ListeningHeatmap />
            </div>
        </div>
    );
}

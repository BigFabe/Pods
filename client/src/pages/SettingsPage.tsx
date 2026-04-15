import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import ThemeSwitcher from '../components/Settings/ThemeSwitcher';
import ListeningHeatmap from '../components/Settings/ListeningHeatmap';
import { useServerSettings } from '../contexts/ServerSettingsContext';
import { deviceSettingsApi } from '../services/api';
import { getPlaybackDeviceId } from '../utils/playbackIdentity';

const MIN_COMPLETION_THRESHOLD_PERCENT = 1;
const MAX_COMPLETION_THRESHOLD_PERCENT = 100;
const MIN_DEFAULT_PLAYBACK_RATE = 0.5;
const MAX_DEFAULT_PLAYBACK_RATE = 3;

export default function SettingsPage() {
    const navigate = useNavigate();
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
                    setDeviceNameError('Gerätename konnte nicht geladen werden.');
                }
            } finally {
                if (isMounted) {
                    setIsLoadingDeviceName(false);
                }
            }
        };

        loadDeviceName();

        return () => {
            isMounted = false;
        };
    }, []);

    const persistDeviceName = async (nextDeviceName: string) => {
        setIsSavingDeviceName(true);
        setDeviceNameError(null);
        setDeviceNameSuccess(null);

        try {
            const settings = await deviceSettingsApi.update(getPlaybackDeviceId(), nextDeviceName, 'web');
            setDeviceName(settings.deviceName);
            setDefaultDeviceName(settings.defaultDeviceName);
            setIsCustomDeviceName(settings.isCustom);
            setDeviceNameSuccess(settings.isCustom ? 'Gerätename gespeichert.' : 'Gerätename zurückgesetzt.');
        } catch (error) {
            console.error('Failed to update device name settings:', error);
            setDeviceNameError('Gerätename konnte nicht gespeichert werden.');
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
            setCompletionThresholdInputError('Bitte gib eine ganze Zahl ein.');
            return;
        }

        if (nextValue < MIN_COMPLETION_THRESHOLD_PERCENT || nextValue > MAX_COMPLETION_THRESHOLD_PERCENT) {
            setCompletionThresholdInputError('Bitte gib einen Wert zwischen 1 und 100 ein.');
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
            setDefaultPlaybackRateInputError('Bitte gib eine Zahl ein.');
            return;
        }

        if (nextValue < MIN_DEFAULT_PLAYBACK_RATE || nextValue > MAX_DEFAULT_PLAYBACK_RATE) {
            setDefaultPlaybackRateInputError('Bitte gib einen Wert zwischen 0.5 und 3 ein.');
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
                    <h2>Einstellungen</h2>
                </div>
            </div>

            <section className="card settings-section section-reveal">
                <div className="section-header settings-section-header">
                    <h3>Dieses Gerät</h3>
                </div>

                <p className="settings-section-copy">
                    Dieser Name erscheint bei den verbundenen Geräten und hilft dir, das aktuelle Gerät schneller zu erkennen.
                </p>

                <form className="settings-device-form" onSubmit={handleDeviceNameSubmit}>
                    <div className="form-group">
                        <label htmlFor="deviceName">Gerätename</label>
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
                        Standard: <strong>{defaultDeviceName}</strong>
                    </p>

                    <div className="settings-actions">
                        <button
                            type="submit"
                            className="btn btn-primary"
                            disabled={isLoadingDeviceName || isSavingDeviceName}
                        >
                            {isSavingDeviceName ? 'Speichert...' : 'Speichern'}
                        </button>

                        <button
                            type="button"
                            className="btn btn-secondary"
                            onClick={handleDeviceNameReset}
                            disabled={isLoadingDeviceName || isSavingDeviceName || !isCustomDeviceName}
                        >
                            Standard
                        </button>
                    </div>
                </form>

                {deviceNameError && <p className="error-message">{deviceNameError}</p>}
                {deviceNameSuccess && <p className="success-message">{deviceNameSuccess}</p>}
            </section>

            <section className="card settings-section section-reveal section-delay-1">
                <div className="section-header settings-section-header">
                    <h3>Wiedergabe</h3>
                </div>

                <form className="settings-device-form" onSubmit={handleCompletionThresholdSubmit}>
                    <div className="form-group">
                        <label htmlFor="completionThreshold">ALS GEHÖRT MARKIEREN AB</label>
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
                                isPlaybackSettingsLoading ||
                                isPlaybackSettingsSaving ||
                                !completionThresholdHasChanged
                            }
                        >
                            {isPlaybackSettingsSaving ? 'Speichert...' : 'Speichern'}
                        </button>
                    </div>
                </form>

                {completionThresholdInputError && <p className="error-message">{completionThresholdInputError}</p>}

                <form className="settings-device-form" onSubmit={handleDefaultPlaybackRateSubmit}>
                    <div className="form-group">
                        <label htmlFor="defaultPlaybackRate">STANDARD-ABSPIELGESCHWINDIGKEIT</label>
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
                                isPlaybackSettingsLoading ||
                                isPlaybackSettingsSaving ||
                                !defaultPlaybackRateHasChanged
                            }
                        >
                            {isPlaybackSettingsSaving ? 'Speichert...' : 'Speichern'}
                        </button>
                    </div>
                </form>

                {defaultPlaybackRateInputError && <p className="error-message">{defaultPlaybackRateInputError}</p>}
                {playbackSettingsError && <p className="error-message">{playbackSettingsError}</p>}
            </section>

            <div className="section-reveal section-delay-2">
                <ThemeSwitcher />
            </div>

            <div className="section-reveal section-delay-3">
                <ListeningHeatmap />
            </div>
        </div>
    );
}

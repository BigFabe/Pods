import React, { createContext, useContext, useState, useRef, useEffect, useCallback, useMemo } from 'react';
import { useServerSettings } from './ServerSettingsContext';
import { progressApi } from '../services/api';
import { liveSync } from '../services/liveSync';
import { createPlaybackSessionId, getPlaybackDeviceId } from '../utils/playbackIdentity';

interface Episode {
    id: number;
    title: string;
    description?: string;
    audio_url: string;
    podcast_id?: number;
    podcast_title?: string;
    podcast_image?: string;
    image_url?: string;
    chapters_json?: string;
    current_time?: number;
    duration?: number;
}

interface ProgressResponse {
    current_time?: number;
    duration?: number;
    completed?: number | boolean;
}

// Separate context types for granular subscriptions
interface PlayerStateContextType {
    currentEpisode: Episode | null;
    isPlaying: boolean;
}

interface PlayerTimeContextType {
    currentTime: number;
    duration: number;
}

interface PlayerControlsContextType {
    playbackRate: number;
    volume: number;
    play: (episode: Episode) => void;
    pause: () => void;
    togglePlay: () => void;
    seek: (time: number) => void;
    setPlaybackRate: (rate: number) => void;
    setVolume: (volume: number) => void;
}

// Create separate contexts
const PlayerStateContext = createContext<PlayerStateContextType | undefined>(undefined);
const PlayerTimeContext = createContext<PlayerTimeContextType | undefined>(undefined);
const PlayerControlsContext = createContext<PlayerControlsContextType | undefined>(undefined);

export function PlayerProvider({ children }: { children: React.ReactNode }) {
    const { completionThresholdPercent, defaultPlaybackRate } = useServerSettings();
    const completionThresholdRatio = completionThresholdPercent / 100;
    const completionThresholdRef = useRef(completionThresholdRatio);
    completionThresholdRef.current = completionThresholdRatio;

    // State context values
    const [currentEpisode, setCurrentEpisode] = useState<Episode | null>(null);
    const [isPlaying, setIsPlaying] = useState(false);

    // Time context values (updates frequently)
    const [currentTime, setCurrentTime] = useState(0);
    const [duration, setDuration] = useState(0);

    // Controls context values
    const [playbackRate, setPlaybackRateState] = useState(1);
    const [volume, setVolumeState] = useState(() => {
        const saved = localStorage.getItem('podcast-volume');
        const value = saved === null ? 1 : Number(saved);
        return Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 1;
    });

    // Refs
    const audioRef = useRef<HTMLAudioElement | null>(null);
    const progressSaveInterval = useRef<number | null>(null);
    const currentEpisodeRef = useRef<Episode | null>(null);
    const completionMarkedRef = useRef<boolean>(false);
    const isPlayingRef = useRef<boolean>(false);
    const playbackRateRef = useRef<number>(1);
    const hasManualPlaybackRateRef = useRef(false);
    const playbackSessionIdRef = useRef<string | null>(null);
    const playRequestIdRef = useRef(0);

    // Keep refs in sync with state
    useEffect(() => {
        currentEpisodeRef.current = currentEpisode;
    }, [currentEpisode]);

    useEffect(() => {
        isPlayingRef.current = isPlaying;
    }, [isPlaying]);

    useEffect(() => {
        playbackRateRef.current = playbackRate;
    }, [playbackRate]);

    // Update position state for Media Session
    const updatePositionState = useCallback(() => {
        if ('mediaSession' in navigator && 'setPositionState' in navigator.mediaSession) {
            const audio = audioRef.current;
            if (audio && audio.duration && !isNaN(audio.duration)) {
                try {
                    navigator.mediaSession.setPositionState({
                        duration: audio.duration,
                        playbackRate: audio.playbackRate,
                        position: audio.currentTime
                    });
                } catch (e) {
                    // Ignore errors from invalid state
                }
            }
        }
    }, []);

    useEffect(() => {
        if (hasManualPlaybackRateRef.current) {
            return;
        }

        setPlaybackRateState(defaultPlaybackRate);
        playbackRateRef.current = defaultPlaybackRate;

        if (audioRef.current) {
            audioRef.current.playbackRate = defaultPlaybackRate;
            updatePositionState();
        }
    }, [defaultPlaybackRate, updatePositionState]);

    const persistProgress = useCallback((episodeId: number, time: number, episodeDuration: number, completed: boolean) => {
        if (episodeId <= 0 || !Number.isFinite(time) || !Number.isFinite(episodeDuration) || episodeDuration <= 0) return;
        void progressApi.save(episodeId, time, episodeDuration, completed, {
            clientUpdatedAt: new Date().toISOString(),
            deviceId: getPlaybackDeviceId(),
            sessionId: playbackSessionIdRef.current ?? undefined,
        }).catch(error => console.error('Failed to save playback progress:', error));
    }, []);

    useEffect(() => {
        return liveSync.subscribe((event) => {
            const episode = currentEpisodeRef.current;
            const audio = audioRef.current;
            if (!episode || !audio) {
                return;
            }

            if (event.entityType !== 'progress' || event.episodeId !== episode.id) {
                return;
            }

            if (event.sourceSessionId && event.sourceSessionId === playbackSessionIdRef.current) {
                return;
            }

            if (isPlayingRef.current) {
                return;
            }

            void (async () => {
                try {
                    const response = await progressApi.get(event.episodeId);
                    const serverProgress = response.data as ProgressResponse | null;
                    const audioElement = audioRef.current;
                    if (!audioElement || currentEpisodeRef.current?.id !== event.episodeId || isPlayingRef.current) {
                        return;
                    }

                    const nextDuration = typeof serverProgress?.duration === 'number'
                        ? serverProgress.duration
                        : (Number.isFinite(audioElement.duration) ? audioElement.duration : duration);
                    const nextTime = serverProgress?.completed
                        ? nextDuration
                        : typeof serverProgress?.current_time === 'number'
                            ? Math.max(0, serverProgress.current_time)
                            : 0;

                    if (Number.isFinite(nextDuration) && nextDuration > 0) {
                        setDuration(nextDuration);
                    }
                    setCurrentTime(nextTime);
                    audioElement.currentTime = nextTime;
                    setCurrentEpisode((current) => current && current.id === event.episodeId
                        ? {
                            ...current,
                            current_time: nextTime,
                            duration: Number.isFinite(nextDuration) && nextDuration > 0 ? nextDuration : current.duration,
                        }
                        : current
                    );
                } catch {
                    // Keep local playback state if the live refresh request fails.
                }
            })();
        });
    }, [duration]);

    // Media Session API for background playback and lock screen controls
    const updateMediaSession = useCallback((episode: Episode) => {
        if ('mediaSession' in navigator) {
            const artworkUrl = episode.image_url || episode.podcast_image || '/icon-512.png';
            const artwork: MediaImage[] = [
                { src: artworkUrl, sizes: '512x512', type: 'image/png' }
            ];

            if (episode.image_url || episode.podcast_image) {
                artwork.unshift({ src: artworkUrl, sizes: '96x96', type: 'image/png' });
                artwork.unshift({ src: artworkUrl, sizes: '256x256', type: 'image/png' });
            }

            navigator.mediaSession.metadata = new MediaMetadata({
                title: episode.title,
                artist: episode.podcast_title || 'Podcast',
                album: episode.podcast_title,
                artwork
            });

            navigator.mediaSession.setActionHandler('play', () => {
                void audioRef.current?.play().catch(error => console.error('Playback failed:', error));
            });

            navigator.mediaSession.setActionHandler('pause', () => {
                audioRef.current?.pause();
                setIsPlaying(false);
            });

            navigator.mediaSession.setActionHandler('seekbackward', (details) => {
                const skipTime = details.seekOffset || 15;
                if (audioRef.current) {
                    audioRef.current.currentTime = Math.max(0, audioRef.current.currentTime - skipTime);
                    updatePositionState();
                }
            });

            navigator.mediaSession.setActionHandler('seekforward', (details) => {
                const skipTime = details.seekOffset || 30;
                if (audioRef.current) {
                    audioRef.current.currentTime = Math.min(
                        audioRef.current.duration,
                        audioRef.current.currentTime + skipTime
                    );
                    updatePositionState();
                }
            });

            navigator.mediaSession.setActionHandler('seekto', (details) => {
                if (details.seekTime !== null && details.seekTime !== undefined && audioRef.current) {
                    audioRef.current.currentTime = details.seekTime;
                    updatePositionState();
                }
            });

            navigator.mediaSession.setActionHandler('stop', () => {
                if (audioRef.current) {
                    audioRef.current.pause();
                    audioRef.current.currentTime = 0;
                }
                setIsPlaying(false);
                navigator.mediaSession.playbackState = 'none';
            });

            navigator.mediaSession.playbackState = isPlayingRef.current ? 'playing' : 'paused';
            updatePositionState();
        }
    }, [updatePositionState]);

    // Initialize audio element
    useEffect(() => {
        audioRef.current = new Audio();
        const audio = audioRef.current;

        const savedVolume = Number(localStorage.getItem('podcast-volume') ?? 1);
        audio.volume = Number.isFinite(savedVolume) ? Math.max(0, Math.min(1, savedVolume)) : 1;
        audio.playbackRate = playbackRateRef.current;

        let lastPositionUpdate = 0;

        const handleTimeUpdate = () => {
            setCurrentTime(audio.currentTime);

            const now = Date.now();
            if (now - lastPositionUpdate >= 1000) {
                lastPositionUpdate = now;
                updatePositionState();
            }

            if (!completionMarkedRef.current && audio.duration > 0 && currentEpisodeRef.current) {
                const progress = audio.currentTime / audio.duration;
                if (progress >= completionThresholdRef.current) {
                    completionMarkedRef.current = true;
                    persistProgress(
                        currentEpisodeRef.current.id,
                        audio.currentTime,
                        audio.duration,
                        true
                    );
                }
            }
        };

        const handlePlay = () => {
            isPlayingRef.current = true;
            setIsPlaying(true);
            if ('mediaSession' in navigator) {
                navigator.mediaSession.playbackState = 'playing';
            }
            updatePositionState();
        };

        const handlePause = () => {
            isPlayingRef.current = false;
            setIsPlaying(false);
            if (currentEpisodeRef.current) {
                persistProgress(currentEpisodeRef.current.id, audio.currentTime, audio.duration,
                    audio.currentTime >= audio.duration * completionThresholdRef.current);
            }
            if ('mediaSession' in navigator) {
                navigator.mediaSession.playbackState = 'paused';
            }
            updatePositionState();
        };

        const handleDurationChange = () => {
            if (Number.isFinite(audio.duration)) setDuration(audio.duration);
            updatePositionState();
        };

        const handleEnded = () => {
            isPlayingRef.current = false;
            setIsPlaying(false);
            if (currentEpisodeRef.current) {
                persistProgress(currentEpisodeRef.current.id, audio.duration, audio.duration, true);
            }
        };

        audio.addEventListener('timeupdate', handleTimeUpdate);
        audio.addEventListener('play', handlePlay);
        audio.addEventListener('pause', handlePause);
        audio.addEventListener('durationchange', handleDurationChange);
        audio.addEventListener('ended', handleEnded);

        return () => {
            audio.removeEventListener('timeupdate', handleTimeUpdate);
            audio.removeEventListener('play', handlePlay);
            audio.removeEventListener('pause', handlePause);
            audio.removeEventListener('durationchange', handleDurationChange);
            audio.removeEventListener('ended', handleEnded);
            if (currentEpisodeRef.current) {
                persistProgress(currentEpisodeRef.current.id, audio.currentTime, audio.duration, completionMarkedRef.current);
            }
            playRequestIdRef.current++;
            audio.pause();
            audio.src = '';
            audioRef.current = null;
        };
    }, [persistProgress, updatePositionState]);

    // Save progress periodically
    useEffect(() => {
        if (isPlaying && currentEpisode) {
            progressSaveInterval.current = window.setInterval(() => {
                if (audioRef.current && currentEpisodeRef.current) {
                    const time = audioRef.current.currentTime;
                    const dur = audioRef.current.duration;
                    const completed = time >= dur * completionThresholdRatio;
                    persistProgress(currentEpisodeRef.current.id, time, dur, completed);
                }
            }, 5000);
        } else if (progressSaveInterval.current) {
            clearInterval(progressSaveInterval.current);
        }

        return () => {
            if (progressSaveInterval.current) {
                clearInterval(progressSaveInterval.current);
            }
        };
    }, [completionThresholdRatio, currentEpisode, isPlaying, persistProgress]);

    // Control functions (memoized to prevent re-renders)
    const play = useCallback((episode: Episode) => {
        if (!audioRef.current) return;
        const audio = audioRef.current;
        const playRequestId = ++playRequestIdRef.current;

        if (currentEpisodeRef.current?.id !== episode.id) {
            const sessionId = createPlaybackSessionId();
            audio.pause();
            if (currentEpisodeRef.current) {
                persistProgress(currentEpisodeRef.current.id, audio.currentTime, audio.duration, completionMarkedRef.current);
            }

            void (async () => {
                let startTime = episode.current_time || 0;

                try {
                    const response = await progressApi.get(episode.id);
                    const serverProgress = response.data as ProgressResponse | null;

                    if (serverProgress?.completed && typeof serverProgress.duration === 'number') {
                        startTime = serverProgress.duration;
                    } else if (typeof serverProgress?.current_time === 'number') {
                        startTime = Math.max(0, serverProgress.current_time);
                    }
                } catch {
                    // Fall back to the position already present in the episode row.
                }

                if (playRequestIdRef.current !== playRequestId || !audioRef.current) {
                    return;
                }

                playbackSessionIdRef.current = sessionId;
                completionMarkedRef.current = false;
                currentEpisodeRef.current = episode;
                setCurrentEpisode(episode);
                setCurrentTime(Math.max(0, startTime));
                setDuration(episode.duration || 0);
                audioRef.current.src = episode.audio_url;
                audioRef.current.currentTime = Math.max(0, startTime);
                audioRef.current.playbackRate = playbackRateRef.current;
                updateMediaSession(episode);
                try {
                    await audioRef.current.play();
                } catch (error) {
                    if (playRequestIdRef.current === playRequestId) {
                        setIsPlaying(false);
                        console.error('Playback failed:', error);
                    }
                }
            })();
        } else {
            if (!playbackSessionIdRef.current) {
                playbackSessionIdRef.current = createPlaybackSessionId();
            }
            void audio.play().catch(error => {
                if (playRequestIdRef.current === playRequestId) setIsPlaying(false);
                console.error('Playback failed:', error);
            });
            updateMediaSession(episode);
        }

    }, [persistProgress, updateMediaSession]);

    const pause = useCallback(() => {
        playRequestIdRef.current++;
        isPlayingRef.current = false;
        if (audioRef.current) {
            audioRef.current.pause();
            setIsPlaying(false);

            if ('mediaSession' in navigator) {
                navigator.mediaSession.playbackState = 'paused';
            }
            updatePositionState();
        }
    }, [updatePositionState]);

    const togglePlay = useCallback(() => {
        if (isPlayingRef.current) {
            pause();
        } else if (currentEpisodeRef.current) {
            play(currentEpisodeRef.current);
        }
    }, [pause, play]);

    const seek = useCallback((time: number) => {
        if (audioRef.current) {
            audioRef.current.currentTime = time;
            setCurrentTime(time);
            updatePositionState();
        }
    }, [updatePositionState]);

    const setPlaybackRate = useCallback((rate: number) => {
        if (!Number.isFinite(rate) || rate < 0.5 || rate > 3) return;
        hasManualPlaybackRateRef.current = true;
        playbackRateRef.current = rate;
        if (audioRef.current) {
            audioRef.current.playbackRate = rate;
            setPlaybackRateState(rate);
            updatePositionState();
        } else {
            setPlaybackRateState(rate);
        }
    }, [updatePositionState]);

    const setVolume = useCallback((vol: number) => {
        if (!Number.isFinite(vol)) return;
        const clampedVol = Math.max(0, Math.min(1, vol));
        if (audioRef.current) {
            audioRef.current.volume = clampedVol;
        }
        setVolumeState(clampedVol);
        localStorage.setItem('podcast-volume', String(clampedVol));
    }, []);

    // Memoize context values to prevent unnecessary re-renders
    const stateValue = useMemo(() => ({
        currentEpisode,
        isPlaying
    }), [currentEpisode, isPlaying]);

    const timeValue = useMemo(() => ({
        currentTime,
        duration
    }), [currentTime, duration]);

    const controlsValue = useMemo(() => ({
        playbackRate,
        volume,
        play,
        pause,
        togglePlay,
        seek,
        setPlaybackRate,
        setVolume
    }), [playbackRate, volume, play, pause, togglePlay, seek, setPlaybackRate, setVolume]);

    return (
        <PlayerStateContext.Provider value={stateValue}>
            <PlayerTimeContext.Provider value={timeValue}>
                <PlayerControlsContext.Provider value={controlsValue}>
                    {children}
                </PlayerControlsContext.Provider>
            </PlayerTimeContext.Provider>
        </PlayerStateContext.Provider>
    );
}

// Individual hooks for granular subscriptions
export function usePlayerState() {
    const context = useContext(PlayerStateContext);
    if (!context) {
        throw new Error('usePlayerState must be used within PlayerProvider');
    }
    return context;
}

export function usePlayerTime() {
    const context = useContext(PlayerTimeContext);
    if (!context) {
        throw new Error('usePlayerTime must be used within PlayerProvider');
    }
    return context;
}

export function usePlayerControls() {
    const context = useContext(PlayerControlsContext);
    if (!context) {
        throw new Error('usePlayerControls must be used within PlayerProvider');
    }
    return context;
}

// Combined hook for backwards compatibility and components that need everything
export function usePlayer() {
    const state = usePlayerState();
    const time = usePlayerTime();
    const controls = usePlayerControls();

    return useMemo(() => ({
        ...state,
        ...time,
        ...controls
    }), [state, time, controls]);
}

// Episode lists only subscribe to track changes and play/pause, never to the clock.
export function useEpisodePlayback() {
    const { currentEpisode, isPlaying } = usePlayerState();
    const { play, togglePlay } = usePlayerControls();
    const handlePlay = useCallback((episode: Episode) => {
        if (episode.id === currentEpisode?.id) togglePlay();
        else play(episode);
    }, [currentEpisode?.id, play, togglePlay]);

    return { currentEpisode, playingId: isPlaying ? currentEpisode?.id : undefined, handlePlay };
}

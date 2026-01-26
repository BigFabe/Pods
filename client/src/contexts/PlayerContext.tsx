import React, { createContext, useContext, useState, useRef, useEffect, useCallback, useMemo } from 'react';
import { progressApi } from '../services/api';

interface Episode {
    id: number;
    title: string;
    description?: string;
    audio_url: string;
    podcast_id?: number;
    podcast_title?: string;
    podcast_image?: string;
    image_url?: string;
    current_time?: number;
    duration?: number;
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
        return saved ? parseFloat(saved) : 1;
    });

    // Refs
    const audioRef = useRef<HTMLAudioElement | null>(null);
    const progressSaveInterval = useRef<number | null>(null);
    const currentEpisodeRef = useRef<Episode | null>(null);
    const completionMarkedRef = useRef<boolean>(false);
    const isPlayingRef = useRef<boolean>(false);
    const playbackRateRef = useRef<number>(1);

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
                audioRef.current?.play();
                setIsPlaying(true);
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

            navigator.mediaSession.playbackState = 'playing';
            setTimeout(() => updatePositionState(), 100);
        }
    }, [updatePositionState]);

    // Initialize audio element
    useEffect(() => {
        audioRef.current = new Audio();
        const audio = audioRef.current;

        const savedVolume = localStorage.getItem('podcast-volume');
        audio.volume = savedVolume ? parseFloat(savedVolume) : 1;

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
                if (progress >= 0.95) {
                    completionMarkedRef.current = true;
                    progressApi.save(
                        currentEpisodeRef.current.id,
                        audio.currentTime,
                        audio.duration,
                        true
                    );
                }
            }
        };

        const handlePlay = () => {
            if ('mediaSession' in navigator) {
                navigator.mediaSession.playbackState = 'playing';
            }
            updatePositionState();
        };

        const handlePause = () => {
            if ('mediaSession' in navigator) {
                navigator.mediaSession.playbackState = 'paused';
            }
            updatePositionState();
        };

        const handleDurationChange = () => {
            setDuration(audio.duration);
            updatePositionState();
        };

        const handleEnded = () => {
            setIsPlaying(false);
            if (currentEpisodeRef.current) {
                progressApi.save(currentEpisodeRef.current.id, audio.duration, audio.duration, true);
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
            audio.pause();
            audio.src = '';
        };
    }, [updatePositionState]);

    // Save progress periodically
    useEffect(() => {
        if (isPlaying && currentEpisode) {
            progressSaveInterval.current = window.setInterval(() => {
                if (audioRef.current && currentEpisodeRef.current) {
                    const time = audioRef.current.currentTime;
                    const dur = audioRef.current.duration;
                    const completed = time >= dur * 0.95;
                    progressApi.save(currentEpisodeRef.current.id, time, dur, completed);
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
    }, [isPlaying, currentEpisode]);

    // Control functions (memoized to prevent re-renders)
    const play = useCallback((episode: Episode) => {
        if (!audioRef.current) return;
        const audio = audioRef.current;

        if (currentEpisodeRef.current?.id !== episode.id) {
            completionMarkedRef.current = false;
            setCurrentEpisode(episode);
            audio.src = episode.audio_url;
            audio.currentTime = episode.current_time || 0;
            audio.playbackRate = playbackRateRef.current;
            audio.play();
            setIsPlaying(true);
            updateMediaSession(episode);
        } else {
            audio.play();
            setIsPlaying(true);
            updateMediaSession(episode);
        }

        if ('mediaSession' in navigator) {
            navigator.mediaSession.playbackState = 'playing';
        }
    }, [updateMediaSession]);

    const pause = useCallback(() => {
        if (audioRef.current) {
            audioRef.current.pause();
            setIsPlaying(false);

            if ('mediaSession' in navigator) {
                navigator.mediaSession.playbackState = 'paused';
            }
            updatePositionState();

            if (currentEpisodeRef.current) {
                const time = audioRef.current.currentTime;
                const dur = audioRef.current.duration;
                progressApi.save(currentEpisodeRef.current.id, time, dur, false);
            }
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
        if (audioRef.current) {
            audioRef.current.playbackRate = rate;
            setPlaybackRateState(rate);
            updatePositionState();
        }
    }, [updatePositionState]);

    const setVolume = useCallback((vol: number) => {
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

import React, { useState, useEffect } from 'react';
import { usePlayer } from '../../contexts/PlayerContext';
import { Play, Pause, SkipBack, SkipForward, Volume2, VolumeX, X, Bookmark, BookmarkCheck } from 'lucide-react';
import { podcastsApi } from '../../services/api';
import './Player.css';

export default function AudioPlayer() {
    const {
        currentEpisode,
        isPlaying,
        currentTime,
        duration,
        playbackRate,
        volume,
        togglePlay,
        seek,
        setPlaybackRate,
        setVolume
    } = usePlayer();

    const [showDescription, setShowDescription] = useState(false);
    const [isInListenLater, setIsInListenLater] = useState(false);

    // Check listen later status when episode changes
    useEffect(() => {
        if (currentEpisode?.id) {
            podcastsApi.isInListenLater(currentEpisode.id)
                .then(response => setIsInListenLater(response.data.isInList))
                .catch(() => setIsInListenLater(false));
        }
    }, [currentEpisode?.id]);

    const toggleListenLater = async () => {
        if (!currentEpisode) return;
        try {
            if (isInListenLater) {
                await podcastsApi.removeFromListenLater(currentEpisode.id);
                setIsInListenLater(false);
            } else {
                await podcastsApi.addToListenLater(currentEpisode.id);
                setIsInListenLater(true);
            }
        } catch (error) {
            console.error('Failed to toggle listen later:', error);
        }
    };

    if (!currentEpisode) return null;

    const formatTime = (seconds: number): string => {
        const hrs = Math.floor(seconds / 3600);
        const mins = Math.floor((seconds % 3600) / 60);
        const secs = Math.floor(seconds % 60);

        if (hrs > 0) {
            return `${hrs}:${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
        }
        return `${mins}:${secs.toString().padStart(2, '0')}`;
    };

    const handleSeek = (e: React.ChangeEvent<HTMLInputElement>) => {
        const newTime = parseFloat(e.target.value);
        seek(newTime);
    };

    const handleVolumeChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        setVolume(parseFloat(e.target.value));
    };

    const toggleMute = () => {
        setVolume(volume === 0 ? 1 : 0);
    };

    const handleSpeedChange = () => {
        const speeds = [1, 1.25, 1.5, 1.75, 2];
        const currentIndex = speeds.indexOf(playbackRate);
        const nextIndex = (currentIndex + 1) % speeds.length;
        setPlaybackRate(speeds[nextIndex]);
    };

    const skipBackward = () => {
        seek(Math.max(0, currentTime - 15));
    };

    const skipForward = () => {
        seek(Math.min(duration, currentTime + 30));
    };

    const progress = duration > 0 ? (currentTime / duration) * 100 : 0;
    const episodeImage = currentEpisode.image_url || currentEpisode.podcast_image || '/icon-192.png';

    return (
        <>
            <div className="audio-player glass">
                <div className="player-content">
                    {/* Episode Image - clickable for description */}
                    <button
                        className="player-image-wrapper"
                        onClick={() => setShowDescription(true)}
                        title="Beschreibung anzeigen"
                    >
                        <img
                            src={episodeImage}
                            alt={currentEpisode.title}
                            className="player-image"
                        />
                    </button>

                    <div className="player-main">
                        {/* Progress Bar - at top for mobile, avoids Android gesture conflicts */}
                        <div className="player-progress">
                            <input
                                type="range"
                                min="0"
                                max={duration || 0}
                                value={currentTime}
                                onChange={handleSeek}
                                className="progress-slider"
                            />
                            <div
                                className="progress-slider-fill"
                                style={{ width: `${progress}%` }}
                            ></div>
                        </div>

                        <div className="player-info">
                            <h4
                                className="player-title"
                                onClick={() => setShowDescription(true)}
                                style={{ cursor: 'pointer' }}
                            >
                                {currentEpisode.title}
                            </h4>
                            <div className="player-time">
                                {formatTime(currentTime)} / {formatTime(duration)}
                            </div>
                        </div>

                        <div className="player-controls">
                            <button
                                className={`btn-icon btn-ghost listen-later-btn ${isInListenLater ? 'active' : ''}`}
                                onClick={toggleListenLater}
                                title={isInListenLater ? 'Aus Später Hören entfernen' : 'Zu Später Hören hinzufügen'}
                            >
                                {isInListenLater ? <BookmarkCheck size={20} /> : <Bookmark size={20} />}
                            </button>

                            <button className="btn-icon btn-ghost" onClick={skipBackward} title="15 Sekunden zurück">
                                <SkipBack size={24} />
                            </button>

                            <button className="play-button-main" onClick={togglePlay}>
                                {isPlaying ? <Pause size={32} fill="currentColor" /> : <Play size={32} fill="currentColor" />}
                            </button>

                            <button className="btn-icon btn-ghost" onClick={skipForward} title="30 Sekunden vor">
                                <SkipForward size={24} />
                            </button>

                            <button className="btn-icon btn-ghost speed-button" onClick={handleSpeedChange}>
                                {playbackRate}×
                            </button>

                            {/* Volume Control - hidden on mobile */}
                            <div className="volume-control">
                                <button className="btn-icon btn-ghost" onClick={toggleMute} title={volume === 0 ? 'Ton an' : 'Stumm'}>
                                    {volume === 0 ? <VolumeX size={20} /> : <Volume2 size={20} />}
                                </button>
                                <input
                                    type="range"
                                    min="0"
                                    max="1"
                                    step="0.01"
                                    value={volume}
                                    onChange={handleVolumeChange}
                                    className="volume-slider"
                                />
                            </div>
                        </div>
                    </div>
                </div>
            </div>

            {/* Episode Description Modal */}
            {showDescription && (
                <div className="description-modal-overlay" onClick={() => setShowDescription(false)}>
                    <div className="description-modal glass" onClick={e => e.stopPropagation()}>
                        <button
                            className="description-close"
                            onClick={() => setShowDescription(false)}
                        >
                            <X size={24} />
                        </button>

                        <div className="description-header">
                            <img
                                src={episodeImage}
                                alt={currentEpisode.title}
                                className="description-image"
                            />
                            <div className="description-meta">
                                <h3>{currentEpisode.title}</h3>
                                {currentEpisode.podcast_title && (
                                    <p className="description-podcast">{currentEpisode.podcast_title}</p>
                                )}
                            </div>
                        </div>

                        <div className="description-content">
                            {currentEpisode.description ? (
                                <div dangerouslySetInnerHTML={{ __html: currentEpisode.description }} />
                            ) : (
                                <p className="description-empty">Keine Beschreibung verfügbar</p>
                            )}
                        </div>
                    </div>
                </div>
            )}
        </>
    );
}

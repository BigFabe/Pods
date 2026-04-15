import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { usePlayer } from '../../contexts/PlayerContext';
import { Play, Pause, SkipBack, SkipForward, Volume2, VolumeX, X, Bookmark, BookmarkCheck, ChevronDown, Info } from 'lucide-react';
import { podcastsApi } from '../../services/api';
import { liveSync } from '../../services/liveSync';
import { getOptimizedImageSrcSet, getOptimizedImageUrl } from '../../utils/image';
import { parseChaptersJson, EpisodeChapter } from '../../utils/formatting';
import ProgressiveImage from '../Common/ProgressiveImage';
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
    const [isExpandedPlayerOpen, setIsExpandedPlayerOpen] = useState(false);
    const [isClosingExpanded, setIsClosingExpanded] = useState(false);
    const expRef = useRef<HTMLDivElement>(null);

    // Check listen later status when episode changes
    useEffect(() => {
        if (currentEpisode?.id) {
            podcastsApi.isInListenLater(currentEpisode.id)
                .then(response => setIsInListenLater(response.data.isInListenLater))
                .catch(() => setIsInListenLater(false));
        } else {
            setIsInListenLater(false);
        }
    }, [currentEpisode?.id]);

    useEffect(() => {
        if (!currentEpisode?.id) {
            return;
        }

        return liveSync.subscribe((event) => {
            if (event.entityType !== 'listen_later' || event.episodeId !== currentEpisode.id) {
                return;
            }

            setIsInListenLater(event.operation === 'add');
        });
    }, [currentEpisode?.id]);

    useEffect(() => {
        if (!currentEpisode) {
            setIsExpandedPlayerOpen(false);
            setIsClosingExpanded(false);
            setShowDescription(false);
        }
    }, [currentEpisode]);

    useEffect(() => {
        if (!isExpandedPlayerOpen) return;

        const previousOverflow = document.body.style.overflow;
        const previousPaddingRight = document.body.style.paddingRight;
        const scrollbarWidth = window.innerWidth - document.documentElement.clientWidth;
        const handleEscape = (event: KeyboardEvent) => {
            if (event.key === 'Escape') {
                closeExpandedPlayer();
            }
        };

        document.body.style.overflow = 'hidden';
        document.body.style.paddingRight = scrollbarWidth > 0 ? `${scrollbarWidth}px` : previousPaddingRight;
        window.addEventListener('keydown', handleEscape);

        return () => {
            document.body.style.overflow = previousOverflow;
            document.body.style.paddingRight = previousPaddingRight;
            window.removeEventListener('keydown', handleEscape);
        };
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [isExpandedPlayerOpen]);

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
        const nextSpeed = speeds.find((speed) => speed > playbackRate + 0.001) ?? speeds[0];
        setPlaybackRate(nextSpeed);
    };

    const skipBackward = () => {
        seek(Math.max(0, currentTime - 15));
    };

    const skipForward = () => {
        seek(Math.min(duration, currentTime + 30));
    };

    const openExpandedPlayer = useCallback(() => {
        setIsClosingExpanded(false);
        setIsExpandedPlayerOpen(true);
    }, []);

    const closeExpandedPlayer = useCallback(() => {
        if (isClosingExpanded) return;
        setIsClosingExpanded(true);
        // Wait for the slide-down animation to finish, then unmount
        const el = expRef.current;
        if (el) {
            const onEnd = () => {
                setIsExpandedPlayerOpen(false);
                setIsClosingExpanded(false);
                el.removeEventListener('animationend', onEnd);
            };
            el.addEventListener('animationend', onEnd);
        } else {
            setIsExpandedPlayerOpen(false);
            setIsClosingExpanded(false);
        }
    }, [isClosingExpanded]);

    const handleMiniPlayerClick = (event: React.MouseEvent<HTMLDivElement>) => {
        const target = event.target as HTMLElement;
        if (target.closest('button, input, a')) {
            return;
        }
        openExpandedPlayer();
    };

    const chapters = useMemo(() => parseChaptersJson(currentEpisode?.chapters_json), [currentEpisode?.chapters_json]);

    const activeChapterIndex = useMemo(() => {
        if (chapters.length === 0) return -1;
        let index = -1;
        for (let i = 0; i < chapters.length; i += 1) {
            if (currentTime + 0.001 >= chapters[i].startTime) {
                index = i;
            } else {
                break;
            }
        }
        return index;
    }, [chapters, currentTime]);

    const handleChapterClick = (chapter: EpisodeChapter) => {
        const targetTime = duration > 0 ? Math.min(duration, chapter.startTime) : chapter.startTime;
        seek(Math.max(0, targetTime));
    };

    if (!currentEpisode) return null;

    const progress = duration > 0 ? (currentTime / duration) * 100 : 0;
    const sourceImage = currentEpisode.image_url || currentEpisode.podcast_image;
    const episodeImage = getOptimizedImageUrl(sourceImage, 160) || '/icon-192.png';
    const episodeImagePlaceholder = getOptimizedImageUrl(sourceImage, 40) || '/icon-192.png';
    const episodeImageLarge = getOptimizedImageUrl(sourceImage, 400) || episodeImage;
    const episodeImageLargePlaceholder = getOptimizedImageUrl(sourceImage, 64) || episodeImagePlaceholder;
    const episodeImageSrcSet = getOptimizedImageSrcSet(sourceImage, [56, 112, 160]);
    const episodeImageLargeSrcSet = getOptimizedImageSrcSet(sourceImage, [160, 320, 480, 640]);

    return (
        <>
            <div className="audio-player" onClick={handleMiniPlayerClick}>
                <div className="player-content">
                    {/* Episode image opens expanded player */}
                    <button
                        className="player-image-wrapper"
                        onClick={openExpandedPlayer}
                        title="Player öffnen"
                    >
                        <ProgressiveImage
                            src={episodeImage}
                            placeholderSrc={episodeImagePlaceholder}
                            alt={currentEpisode.title}
                            className="player-image"
                            srcSet={episodeImageSrcSet}
                            sizes="56px"
                            decoding="async"
                            width={56}
                            height={56}
                        />
                    </button>

                    <div className="player-main">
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
                                className="player-title player-title-clickable"
                                onClick={openExpandedPlayer}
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

            {isExpandedPlayerOpen && (
                <div ref={expRef} className={`exp${isClosingExpanded ? ' exp--closing' : ''}`} onClick={closeExpandedPlayer}>
                    {/* Blurred artwork background for ambient color effect */}
                    <div className="exp-bg" style={{ backgroundImage: `url(${episodeImageLarge})` }} />
                    <div className="exp-panel" onClick={e => e.stopPropagation()}>

                        {/* Top bar */}
                        <header className="exp-topbar">
                            <button className="exp-topbar-btn" onClick={closeExpandedPlayer} aria-label="Minimieren">
                                <ChevronDown size={24} />
                            </button>
                            <span className="exp-topbar-label">Wiedergabe</span>
                            <button className="exp-topbar-btn" onClick={() => setShowDescription(true)} aria-label="Info">
                                <Info size={20} />
                            </button>
                        </header>

                        {/* Artwork stage */}
                        <div className="exp-stage">
                            <div className="exp-artwork">
                                <ProgressiveImage
                                    src={episodeImageLarge}
                                    placeholderSrc={episodeImageLargePlaceholder}
                                    alt={currentEpisode.title}
                                    className="exp-artwork-img"
                                    srcSet={episodeImageLargeSrcSet}
                                    sizes="(max-width: 520px) calc(100vw - 3rem), 480px"
                                    decoding="async"
                                    width={480}
                                    height={480}
                                />
                            </div>
                        </div>

                        {/* Bottom controls block — pushed to bottom */}
                        <div className="exp-bottom">
                            {/* Track info */}
                            <div className="exp-meta">
                                <h2 className="exp-title">{currentEpisode.title}</h2>
                                {currentEpisode.podcast_title && (
                                    <p className="exp-artist">{currentEpisode.podcast_title}</p>
                                )}
                            </div>

                            {/* Progress */}
                            <div className="exp-progress">
                                <div className="exp-slider-wrap">
                                    <input
                                        type="range"
                                        min="0"
                                        max={duration || 0}
                                        value={currentTime}
                                        onChange={handleSeek}
                                        className="exp-slider"
                                    />
                                    <div className="exp-slider-fill" style={{ width: `${progress}%` }} />
                                </div>
                                <div className="exp-time">
                                    <span>{formatTime(currentTime)}</span>
                                    <span>-{formatTime(Math.max(0, duration - currentTime))}</span>
                                </div>
                            </div>

                            {chapters.length > 0 && (
                                <div className="exp-chapters">
                                    <div className="exp-chapters-header">
                                        <span>Kapitel</span>
                                        <span className="exp-chapters-count">{chapters.length}</span>
                                    </div>
                                    <div className="exp-chapters-list">
                                        {chapters.map((chapter, index) => (
                                            <button
                                                key={`${chapter.startTime}-${chapter.title}`}
                                                type="button"
                                                className={`exp-chapter${index === activeChapterIndex ? ' is-active' : ''}`}
                                                onClick={() => handleChapterClick(chapter)}
                                                aria-label={`${chapter.title} bei ${formatTime(chapter.startTime)}`}
                                            >
                                                <span className="exp-chapter-time">{formatTime(chapter.startTime)}</span>
                                                <span className="exp-chapter-title">{chapter.title}</span>
                                            </button>
                                        ))}
                                    </div>
                                </div>
                            )}

                            {/* Primary transport */}
                            <div className="exp-transport">
                                <button className="exp-skip" onClick={skipBackward} aria-label="15s zurück">
                                    <SkipBack size={28} />
                                    <span className="exp-skip-label">15</span>
                                </button>

                                <button className="exp-play" onClick={togglePlay} aria-label={isPlaying ? 'Pause' : 'Abspielen'}>
                                    {isPlaying ? <Pause size={36} fill="currentColor" /> : <Play size={36} fill="currentColor" />}
                                </button>

                                <button className="exp-skip" onClick={skipForward} aria-label="30s vor">
                                    <SkipForward size={28} />
                                    <span className="exp-skip-label">30</span>
                                </button>
                            </div>

                            {/* Secondary controls */}
                            <div className="exp-actions">
                                <button
                                    className={`exp-action-btn ${isInListenLater ? 'is-active' : ''}`}
                                    onClick={toggleListenLater}
                                    aria-label={isInListenLater ? 'Entfernen' : 'Später hören'}
                                >
                                    {isInListenLater ? <BookmarkCheck size={20} /> : <Bookmark size={20} />}
                                </button>

                                <button className="exp-action-btn exp-speed-btn" onClick={handleSpeedChange}>
                                    {playbackRate}x
                                </button>

                                <div className="exp-vol">
                                    <button className="exp-action-btn" onClick={toggleMute} aria-label={volume === 0 ? 'Ton an' : 'Stumm'}>
                                        {volume === 0 ? <VolumeX size={20} /> : <Volume2 size={20} />}
                                    </button>
                                    <input
                                        type="range"
                                        min="0"
                                        max="1"
                                        step="0.01"
                                        value={volume}
                                        onChange={handleVolumeChange}
                                        className="exp-vol-slider"
                                    />
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* Episode Description Modal */}
            {showDescription && (
                <div className="player-description-modal-overlay" onClick={() => setShowDescription(false)}>
                    <div className="player-description-modal" onClick={e => e.stopPropagation()}>
                        <button
                            className="player-description-close"
                            onClick={() => setShowDescription(false)}
                        >
                            <X size={24} />
                        </button>

                        <div className="player-description-header">
                            <ProgressiveImage
                                src={episodeImageLarge}
                                placeholderSrc={episodeImageLargePlaceholder}
                                alt={currentEpisode.title}
                                className="player-description-image"
                                srcSet={episodeImageLargeSrcSet}
                                sizes="100px"
                                loading="lazy"
                                decoding="async"
                                width={100}
                                height={100}
                            />
                            <div className="player-description-meta">
                                <h3>{currentEpisode.title}</h3>
                                {currentEpisode.podcast_title && (
                                    <p className="player-description-podcast">{currentEpisode.podcast_title}</p>
                                )}
                            </div>
                        </div>

                        <div className="player-description-content">
                            {currentEpisode.description ? (
                                <div dangerouslySetInnerHTML={{ __html: currentEpisode.description }} />
                            ) : (
                                <p className="player-description-empty">Keine Beschreibung verfügbar</p>
                            )}
                        </div>
                    </div>
                </div>
            )}
        </>
    );
}

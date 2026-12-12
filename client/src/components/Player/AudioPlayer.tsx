import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { usePlayer } from '../../contexts/PlayerContext';
import { useI18n } from '../../contexts/I18nContext';
import { Play, Pause, SkipBack, SkipForward, Volume2, VolumeX, X, Bookmark, BookmarkCheck, ChevronDown, Info } from 'lucide-react';
import { podcastsApi } from '../../services/api';
import { liveSync } from '../../services/liveSync';
import { getOptimizedImageSrcSet, getOptimizedImageUrl } from '../../utils/image';
import { parseChaptersJson, EpisodeChapter } from '../../utils/formatting';
import { useDialogFocus } from '../../hooks/useDialogFocus';
import ProgressiveImage from '../Common/ProgressiveImage';
import Description from '../Common/Description';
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
    const { t } = useI18n();

    const [showDescription, setShowDescription] = useState(false);
    const [isInListenLater, setIsInListenLater] = useState(false);
    const [isExpandedPlayerOpen, setIsExpandedPlayerOpen] = useState(false);
    const [isClosingExpanded, setIsClosingExpanded] = useState(false);
    const expRef = useDialogFocus(isExpandedPlayerOpen);
    const descriptionRef = useDialogFocus(showDescription);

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

    const closeExpandedPlayer = useCallback(() => {
        if (isClosingExpanded) return;
        setIsClosingExpanded(true);
        const el = expRef.current;
        const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches || document.activeElement?.matches(':focus-visible');
        if (el && !reduceMotion) {
            const onEnd = (e: AnimationEvent) => {
                // Ignore animations bubbling up from children (e.g. background fade)
                if (e.target !== el) return;
                setIsExpandedPlayerOpen(false);
                setIsClosingExpanded(false);
                el.removeEventListener('animationend', onEnd);
            };
            el.addEventListener('animationend', onEnd);
        } else {
            setIsExpandedPlayerOpen(false);
            setIsClosingExpanded(false);
        }
    }, [expRef, isClosingExpanded]);

    useEffect(() => {
        if (!isExpandedPlayerOpen) return;

        const handleEscape = (event: KeyboardEvent) => {
            if (event.key === 'Escape') {
                if (showDescription) setShowDescription(false);
                else closeExpandedPlayer();
            }
        };

        window.addEventListener('keydown', handleEscape);

        return () => {
            window.removeEventListener('keydown', handleEscape);
        };
    }, [closeExpandedPlayer, isExpandedPlayerOpen, showDescription]);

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

    const progress = duration > 0 ? Math.min(1, Math.max(0, currentTime / duration)) : 0;
    const sourceImage = currentEpisode.image_url || currentEpisode.podcast_image;
    const episodeImage = getOptimizedImageUrl(sourceImage, 160) || '/icon-192.png';
    const episodeImageLarge = getOptimizedImageUrl(sourceImage, 1200) || episodeImage;
    const episodeImageSrcSet = getOptimizedImageSrcSet(sourceImage, [56, 112, 160]);
    const episodeImageLargeSrcSet = getOptimizedImageSrcSet(sourceImage, [320, 480, 640, 800, 1200]);
    const listenLaterLabel = isInListenLater ? t('listenLater.remove') : t('listenLater.add');

    return (
        <>
            <div className="audio-player" onClick={handleMiniPlayerClick}>
                <div className="player-content">
                    <button
                        className="player-image-wrapper"
                        onClick={openExpandedPlayer}
                        title={t('player.open')}
                    >
                        <ProgressiveImage
                            src={episodeImage}
                            fallbackSrc={sourceImage || '/icon-192.png'}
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
                                aria-label={t('player.position')}
                                aria-valuetext={formatTime(currentTime)}
                                onChange={handleSeek}
                                className="progress-slider"
                            />
                            <div
                                className="progress-slider-fill"
                                style={{ transform: `translateY(-50%) scaleX(${progress})` }}
                            ></div>
                        </div>

                        <div className="player-info">
                            <button type="button"
                                className="player-title player-title-clickable"
                                onClick={openExpandedPlayer}
                            >
                                {currentEpisode.title}
                            </button>
                            <div className="player-time">
                                {formatTime(currentTime)} / {formatTime(duration)}
                            </div>
                        </div>

                        <div className="player-controls">
                            <button
                                className={`btn-icon btn-ghost listen-later-btn ${isInListenLater ? 'active' : ''}`}
                                onClick={toggleListenLater}
                                title={listenLaterLabel}
                                aria-label={listenLaterLabel}
                            >
                                {isInListenLater ? <BookmarkCheck size={20} /> : <Bookmark size={20} />}
                            </button>

                            <button className="btn-icon btn-ghost" onClick={skipBackward} title={t('player.back15')} aria-label={t('player.back15')}>
                                <SkipBack size={24} />
                            </button>

                            <button className="play-button-main" onClick={togglePlay} aria-label={isPlaying ? t('common.pause') : t('common.play')}>
                                {isPlaying ? <Pause size={32} fill="currentColor" /> : <Play size={32} fill="currentColor" />}
                            </button>

                            <button className="btn-icon btn-ghost" onClick={skipForward} title={t('player.forward30')} aria-label={t('player.forward30')}>
                                <SkipForward size={24} />
                            </button>

                            <button className="btn-icon btn-ghost speed-button" onClick={handleSpeedChange} aria-label={t('settings.defaultPlaybackRate')}>
                                {playbackRate}×
                            </button>

                            <div className="volume-control">
                                <button className="btn-icon btn-ghost" onClick={toggleMute} title={volume === 0 ? t('player.unmute') : t('player.mute')} aria-label={volume === 0 ? t('player.unmute') : t('player.mute')}>
                                    {volume === 0 ? <VolumeX size={20} /> : <Volume2 size={20} />}
                                </button>
                                <input
                                    type="range"
                                    min="0"
                                    max="1"
                                    step="0.01"
                                    value={volume}
                                    aria-label={t('player.volume')}
                                    onChange={handleVolumeChange}
                                    className="volume-slider"
                                />
                            </div>
                        </div>
                    </div>
                </div>
            </div>

            {isExpandedPlayerOpen && (
                <div ref={expRef} role="dialog" aria-modal="true" aria-label={t('common.playback')} className={`exp${isClosingExpanded ? ' exp--closing' : ''}`} onClick={closeExpandedPlayer}>
                    <div className="exp-bg" style={{ backgroundImage: `url(${episodeImageLarge})` }} />
                    <div className="exp-panel" onClick={e => e.stopPropagation()}>
                        <header className="exp-topbar">
                            <button className="exp-topbar-btn" onClick={closeExpandedPlayer} aria-label={t('common.minimize')}>
                                <ChevronDown size={24} />
                            </button>
                            <span className="exp-topbar-label">{t('common.playback')}</span>
                            <button className="exp-topbar-btn" onClick={() => setShowDescription(true)} aria-label={t('common.info')}>
                                <Info size={20} />
                            </button>
                        </header>

                        <div className="exp-stage">
                            <div className="exp-artwork" data-playing={isPlaying}>
                                <ProgressiveImage
                                    src={episodeImageLarge}
                                    fallbackSrc={sourceImage || '/icon-192.png'}
                                    alt={currentEpisode.title}
                                    className="exp-artwork-img"
                                    srcSet={episodeImageLargeSrcSet}
                                    sizes="(max-width: 600px) calc(100vw - 3rem), 520px"
                                    decoding="async"
                                    width={520}
                                    height={520}
                                />
                            </div>
                        </div>

                        <div className="exp-bottom">
                            <div className="exp-meta">
                                <h2 className="exp-title">{currentEpisode.title}</h2>
                                {currentEpisode.podcast_title && (
                                    <p className="exp-artist">{currentEpisode.podcast_title}</p>
                                )}
                            </div>

                            <div className="exp-progress">
                                <div className="exp-slider-wrap">
                                    <input
                                        type="range"
                                        min="0"
                                        max={duration || 0}
                                        value={currentTime}
                                        aria-label={t('player.position')}
                                        aria-valuetext={formatTime(currentTime)}
                                        onChange={handleSeek}
                                        className="exp-slider"
                                    />
                                    <div className="exp-slider-fill" style={{ transform: `translateY(-50%) scaleX(${progress})` }} />
                                </div>
                                <div className="exp-time">
                                    <span>{formatTime(currentTime)}</span>
                                    <span>-{formatTime(Math.max(0, duration - currentTime))}</span>
                                </div>
                            </div>

                            {chapters.length > 0 && (
                                <div className="exp-chapters">
                                    <div className="exp-chapters-header">
                                        <span>{t('common.chapters')}</span>
                                        <span className="exp-chapters-count">{chapters.length}</span>
                                    </div>
                                    <div className="exp-chapters-list">
                                        {chapters.map((chapter, index) => (
                                            <button
                                                key={`${chapter.startTime}-${chapter.title}`}
                                                type="button"
                                                className={`exp-chapter${index === activeChapterIndex ? ' is-active' : ''}`}
                                                onClick={() => handleChapterClick(chapter)}
                                                aria-label={t('player.chapterAt', { title: chapter.title, time: formatTime(chapter.startTime) })}
                                            >
                                                <span className="exp-chapter-time">{formatTime(chapter.startTime)}</span>
                                                <span className="exp-chapter-title">{chapter.title}</span>
                                            </button>
                                        ))}
                                    </div>
                                </div>
                            )}

                            <div className="exp-transport">
                                <button className="exp-skip" onClick={skipBackward} aria-label={t('player.back15Short')}>
                                    <SkipBack size={28} />
                                    <span className="exp-skip-label">15</span>
                                </button>

                                <button className="exp-play" onClick={togglePlay} aria-label={isPlaying ? t('common.pause') : t('common.play')}>
                                    {isPlaying ? <Pause size={36} fill="currentColor" /> : <Play size={36} fill="currentColor" />}
                                </button>

                                <button className="exp-skip" onClick={skipForward} aria-label={t('player.forward30Short')}>
                                    <SkipForward size={28} />
                                    <span className="exp-skip-label">30</span>
                                </button>
                            </div>

                            <div className="exp-actions">
                                <button
                                    className={`exp-action-btn ${isInListenLater ? 'is-active' : ''}`}
                                    onClick={toggleListenLater}
                                    aria-label={isInListenLater ? t('player.removeListenLater') : t('episodeModal.saveForLater')}
                                >
                                    {isInListenLater ? <BookmarkCheck size={20} /> : <Bookmark size={20} />}
                                </button>

                                <button className="exp-action-btn exp-speed-btn" onClick={handleSpeedChange} aria-label={t('settings.defaultPlaybackRate')}>
                                    {playbackRate}x
                                </button>

                                <div className="exp-vol">
                                    <button className="exp-action-btn" onClick={toggleMute} aria-label={volume === 0 ? t('player.unmute') : t('player.mute')}>
                                        {volume === 0 ? <VolumeX size={20} /> : <Volume2 size={20} />}
                                    </button>
                                    <input
                                        type="range"
                                        min="0"
                                        max="1"
                                        step="0.01"
                                        value={volume}
                                        aria-label={t('player.volume')}
                                        onChange={handleVolumeChange}
                                        className="exp-vol-slider"
                                    />
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {showDescription && (
                <div className="player-description-modal-overlay" onClick={() => setShowDescription(false)}>
                    <div ref={descriptionRef} role="dialog" aria-modal="true" aria-label={currentEpisode.title} className="player-description-modal" onClick={e => e.stopPropagation()}>
                        <button
                            className="player-description-close"
                            onClick={() => setShowDescription(false)}
                            aria-label={t('common.close')}
                        >
                            <X size={24} />
                        </button>

                        <div className="player-description-header">
                            <ProgressiveImage
                                src={episodeImageLarge}
                                fallbackSrc={sourceImage || '/icon-192.png'}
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
                                <Description>{currentEpisode.description}</Description>
                            ) : (
                                <p className="player-description-empty">{t('player.descriptionEmpty')}</p>
                            )}
                        </div>
                    </div>
                </div>
            )}
        </>
    );
}

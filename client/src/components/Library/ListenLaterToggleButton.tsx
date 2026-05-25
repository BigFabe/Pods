import { useEffect, useState, type MouseEvent } from 'react';
import { Bookmark, BookmarkCheck } from 'lucide-react';
import { podcastsApi } from '../../services/api';
import { useI18n } from '../../contexts/I18nContext';
import { liveSync } from '../../services/liveSync';

interface ListenLaterToggleButtonProps {
    episodeId: number;
    initialIsInListenLater?: boolean;
    onChange?: (isInListenLater: boolean) => void;
    className?: string;
}

export default function ListenLaterToggleButton({
    episodeId,
    initialIsInListenLater,
    onChange,
    className,
}: ListenLaterToggleButtonProps) {
    const [isInListenLater, setIsInListenLater] = useState(initialIsInListenLater ?? false);
    const [isLoading, setIsLoading] = useState(initialIsInListenLater === undefined);
    const [isSaving, setIsSaving] = useState(false);
    const { t } = useI18n();

    useEffect(() => {
        let isMounted = true;

        if (initialIsInListenLater !== undefined) {
            setIsInListenLater(initialIsInListenLater);
            setIsLoading(false);
            return () => {
                isMounted = false;
            };
        }

        podcastsApi.isInListenLater(episodeId)
            .then((response) => {
                if (!isMounted) {
                    return;
                }

                setIsInListenLater(response.data.isInListenLater);
            })
            .catch(() => {
                if (!isMounted) {
                    return;
                }

                setIsInListenLater(false);
            })
            .finally(() => {
                if (isMounted) {
                    setIsLoading(false);
                }
            });

        return () => {
            isMounted = false;
        };
    }, [episodeId, initialIsInListenLater]);

    useEffect(() => {
        return liveSync.subscribe((event) => {
            if (event.entityType !== 'listen_later' || event.episodeId !== episodeId) {
                return;
            }

            const nextValue = event.operation === 'add';
            setIsInListenLater(nextValue);
            onChange?.(nextValue);
        });
    }, [episodeId, onChange]);

    const handleToggle = async (event: MouseEvent<HTMLButtonElement>) => {
        event.stopPropagation();

        if (isLoading || isSaving) {
            return;
        }

        setIsSaving(true);

        try {
            if (isInListenLater) {
                await podcastsApi.removeFromListenLater(episodeId);
                setIsInListenLater(false);
                onChange?.(false);
            } else {
                await podcastsApi.addToListenLater(episodeId);
                setIsInListenLater(true);
                onChange?.(true);
            }
        } catch (error) {
            console.error('Failed to toggle listen later:', error);
        } finally {
            setIsSaving(false);
        }
    };

    const label = isInListenLater ? t('listenLater.remove') : t('listenLater.add');

    return (
        <button
            type="button"
            className={`btn-icon btn-ghost listen-later-toggle ${isInListenLater ? 'active' : ''}${className ? ` ${className}` : ''}`}
            onClick={handleToggle}
            disabled={isLoading || isSaving}
            aria-pressed={isInListenLater}
            aria-label={label}
            title={label}
        >
            {isInListenLater ? <BookmarkCheck size={20} /> : <Bookmark size={20} />}
        </button>
    );
}

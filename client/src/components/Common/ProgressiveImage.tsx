import { ImgHTMLAttributes, useEffect, useMemo, useRef, useState } from 'react';
import { Radio } from 'lucide-react';
import { getOriginalImageUrl } from '../../utils/image';
import './ProgressiveImage.css';

type ProgressiveImageProps = ImgHTMLAttributes<HTMLImageElement> & {
    placeholderSrc?: string;
    fallbackSrc?: string;
    fetchPriority?: 'high' | 'low' | 'auto';
    onStatusChange?: (status: 'loading' | 'loaded' | 'error') => void;
};

function buildBackgroundImage(url: string): string {
    return `url("${url.replace(/"/g, '\\"')}")`;
}

export default function ProgressiveImage({
    placeholderSrc,
    fallbackSrc,
    className,
    onLoad,
    onError,
    src,
    srcSet,
    style,
    fetchPriority,
    onStatusChange,
    ...rest
}: ProgressiveImageProps) {
    const [activeSrc, setActiveSrc] = useState<string | undefined>(src);
    const [activeSrcSet, setActiveSrcSet] = useState<string | undefined>(srcSet);
    const [isLoaded, setIsLoaded] = useState(false);
    const [isFailed, setIsFailed] = useState(false);
    const attemptRef = useRef<number>(0);
    const imageRef = useRef<HTMLImageElement | null>(null);

    // Reset when primary src changes
    useEffect(() => {
        attemptRef.current = 0;
        setActiveSrc(src);
        setActiveSrcSet(srcSet);
        setIsLoaded(false);
        setIsFailed(false);
        onStatusChange?.('loading');
    }, [src, srcSet]);

    const handleLoadSuccess = (event: React.SyntheticEvent<HTMLImageElement>) => {
        setIsLoaded(true);
        setIsFailed(false);
        onStatusChange?.('loaded');
        onLoad?.(event);
    };

    const handleLoadError = (event: React.SyntheticEvent<HTMLImageElement>) => {
        const directOriginal = src ? getOriginalImageUrl(src) : undefined;
        const currentAttempt = attemptRef.current;

        // Attempt 1: If proxy URL failed, try original direct CDN URL without proxy
        if (currentAttempt === 0 && directOriginal && directOriginal !== activeSrc) {
            attemptRef.current = 1;
            setActiveSrc(directOriginal);
            setActiveSrcSet(undefined); // Drop proxy srcSet when bypassing proxy
            return;
        }

        // Attempt 2: Try fallbackSrc if provided
        if (currentAttempt <= 1 && fallbackSrc && fallbackSrc !== activeSrc) {
            attemptRef.current = 2;
            setActiveSrc(fallbackSrc);
            setActiveSrcSet(undefined);
            return;
        }

        // All attempts failed
        setIsLoaded(true);
        setIsFailed(true);
        onStatusChange?.('error');
        onError?.(event);
    };

    const mergedStyle = useMemo(() => {
        if (!placeholderSrc || isLoaded) {
            return style;
        }

        return {
            ...style,
            backgroundImage: buildBackgroundImage(placeholderSrc),
        };
    }, [placeholderSrc, isLoaded, style]);

    if (isFailed && !activeSrc) {
        return (
            <div className={`progressive-image progressive-image-fallback flex-center ${className || ''}`} style={style}>
                <Radio size={28} className="progressive-image-fallback-icon" />
            </div>
        );
    }

    const mergedClassName = [
        'progressive-image',
        isLoaded ? 'is-loaded' : 'is-loading',
        isFailed ? 'is-failed' : '',
        className,
    ].filter(Boolean).join(' ');

    return (
        <img
            ref={imageRef}
            src={activeSrc}
            srcSet={activeSrcSet}
            className={mergedClassName}
            style={mergedStyle}
            {...(fetchPriority ? { fetchpriority: fetchPriority } : {})}
            onLoad={handleLoadSuccess}
            onError={handleLoadError}
            {...rest}
        />
    );
}

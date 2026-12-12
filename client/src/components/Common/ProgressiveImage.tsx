import { ImgHTMLAttributes, useCallback, useEffect, useMemo, useRef, useState } from 'react';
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

    // Inline callbacks change as sibling covers load. They must not restart this image's fallback chain.
    const status = useRef(onStatusChange);
    useEffect(() => { status.current = onStatusChange; }, [onStatusChange]);

    const markLoaded = useCallback(() => {
        setIsLoaded(true);
        setIsFailed(false);
        status.current?.('loaded');
    }, []);

    const checkComplete = useCallback((img: HTMLImageElement | null) => {
        if (!img) return;
        if (img.complete && img.naturalWidth > 0) {
            markLoaded();
        }
    }, [markLoaded]);

    const imageRefCallback = useCallback((img: HTMLImageElement | null) => {
        imageRef.current = img;
        checkComplete(img);
    }, [checkComplete]);

    // Reset when primary src changes
    useEffect(() => {
        attemptRef.current = 0;
        setActiveSrc(src);
        setActiveSrcSet(srcSet);

        const img = imageRef.current;
        if (img && img.complete && img.naturalWidth > 0) {
            markLoaded();
        } else {
            setIsLoaded(false);
            setIsFailed(false);
            status.current?.('loading');
        }
    }, [src, srcSet, markLoaded]);

    // Check on activeSrc change
    useEffect(() => {
        checkComplete(imageRef.current);
    }, [activeSrc, checkComplete]);

    const handleLoadSuccess = (event: React.SyntheticEvent<HTMLImageElement>) => {
        markLoaded();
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
        status.current?.('error');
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

    if (isFailed || !activeSrc) {
        return (
            <span className={`progressive-image progressive-image-fallback flex-center ${className || ''}`} style={style} aria-label={rest.alt || undefined} role={rest.alt ? "img" : undefined}>
                <Radio size={28} className="progressive-image-fallback-icon" aria-hidden="true" />
            </span>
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
            ref={imageRefCallback}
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

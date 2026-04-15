import { ImgHTMLAttributes, useEffect, useMemo, useRef, useState } from 'react';
import './ProgressiveImage.css';

type ProgressiveImageProps = ImgHTMLAttributes<HTMLImageElement> & {
    placeholderSrc?: string;
    fetchPriority?: 'high' | 'low' | 'auto';
    onStatusChange?: (status: 'loading' | 'loaded' | 'error') => void;
};

function buildBackgroundImage(url: string): string {
    return `url("${url.replace(/"/g, '\\"')}")`;
}

export default function ProgressiveImage({
    placeholderSrc,
    className,
    onLoad,
    onError,
    src,
    style,
    fetchPriority,
    onStatusChange,
    ...rest
}: ProgressiveImageProps) {
    const [isLoaded, setIsLoaded] = useState(false);
    const imageRef = useRef<HTMLImageElement | null>(null);

    useEffect(() => {
        setIsLoaded(false);

        const image = imageRef.current;
        if (!image) {
            return;
        }

        if (image.complete && image.naturalWidth > 0) {
            setIsLoaded(true);
            onStatusChange?.('loaded');
            return;
        }

        if (image.complete) {
            setIsLoaded(true);
            onStatusChange?.('error');
            return;
        }

        onStatusChange?.('loading');
    }, [src]);

    const mergedStyle = useMemo(() => {
        if (!placeholderSrc) {
            return style;
        }

        return {
            ...style,
            backgroundImage: buildBackgroundImage(placeholderSrc),
        };
    }, [placeholderSrc, style]);

    const mergedClassName = [
        'progressive-image',
        isLoaded ? 'is-loaded' : 'is-loading',
        className,
    ].filter(Boolean).join(' ');

    return (
        <img
            ref={imageRef}
            src={src}
            className={mergedClassName}
            style={mergedStyle}
            {...(fetchPriority ? { fetchpriority: fetchPriority } : {})}
            onLoad={(event) => {
                setIsLoaded(true);
                onStatusChange?.('loaded');
                onLoad?.(event);
            }}
            onError={(event) => {
                setIsLoaded(true);
                onStatusChange?.('error');
                onError?.(event);
            }}
            {...rest}
        />
    );
}

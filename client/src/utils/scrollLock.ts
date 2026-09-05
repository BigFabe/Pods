let lockCount = 0;
let originalPaddingRight = '';

/**
 * Locks document body scrolling safely with reference counting so nested modals
 * or sequential opens never permanently lock page scrolling.
 *
 * Returns an unlock cleanup function.
 */
export function lockBodyScroll(): () => void {
    if (lockCount === 0) {
        originalPaddingRight = document.body.style.paddingRight;
        const scrollbarWidth = window.innerWidth - document.documentElement.clientWidth;
        document.body.style.overflow = 'hidden';
        if (scrollbarWidth > 0) {
            document.body.style.paddingRight = `${scrollbarWidth}px`;
        }
    }
    lockCount++;

    let released = false;
    return () => {
        if (released) return;
        released = true;
        lockCount = Math.max(0, lockCount - 1);
        if (lockCount === 0) {
            document.body.style.overflow = '';
            document.body.style.paddingRight = originalPaddingRight;
        }
    };
}

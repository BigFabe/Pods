import { useEffect, useRef } from 'react';
import { lockBodyScroll } from '../utils/scrollLock';

export function useDialogFocus(open: boolean) {
    const ref = useRef<HTMLDivElement>(null);
    useEffect(() => {
        const node = ref.current;
        if (!open || !node) return;
        const previous = document.activeElement;
        const unlock = lockBodyScroll();
        node.querySelector('button')?.focus({ preventScroll: true });

        const trapTab = (event: KeyboardEvent) => {
            if (event.key !== 'Tab') return;
            const controls = Array.from(node.querySelectorAll<HTMLElement>(
                'button:enabled, a[href], input:enabled, summary, select:enabled, textarea:enabled'
            )).filter(control => control.tabIndex >= 0 && control.getClientRects().length > 0);
            const first = controls[0];
            const last = controls[controls.length - 1];
            if (first && last && event.target === (event.shiftKey ? first : last)) {
                event.preventDefault();
                (event.shiftKey ? last : first).focus();
            }
        };
        node.addEventListener('keydown', trapTab);
        return () => {
            node.removeEventListener('keydown', trapTab);
            unlock();
            if (previous instanceof HTMLElement) previous.focus({ preventScroll: true });
        };
    }, [open]);
    return ref;
}

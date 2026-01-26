// Shared formatting utilities for the podcast client

export function formatDuration(seconds: number): string {
    if (!seconds || seconds <= 0) return '0m';

    const hours = Math.floor(seconds / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);

    if (hours > 0) {
        return `${hours}h ${minutes}m`;
    }
    return `${minutes}m`;
}

export function formatTimeLeft(currentTime: number, duration: number): string {
    const remaining = Math.max(0, duration - currentTime);

    const hours = Math.floor(remaining / 3600);
    const minutes = Math.floor((remaining % 3600) / 60);

    if (hours > 0) {
        return `${hours}h ${minutes}m übrig`;
    }
    return `${minutes}m übrig`;
}

export function formatRelativeDate(dateString: string): string {
    const date = new Date(dateString);
    const now = new Date();
    const diffMs = now.getTime() - date.getTime();
    const diffDays = Math.floor(diffMs / (1000 * 3600 * 24));

    if (diffDays === 0) return 'Heute';
    if (diffDays === 1) return 'Gestern';
    if (diffDays < 7) return `Vor ${diffDays} Tagen`;

    return date.toLocaleDateString('de-DE', {
        month: 'short',
        day: 'numeric'
    });
}

export function formatFullDate(dateString: string): string {
    const date = new Date(dateString);
    return date.toLocaleDateString('de-DE', {
        day: 'numeric',
        month: 'long',
        year: 'numeric'
    });
}

export function getProgress(currentTime?: number, duration?: number): number {
    if (!currentTime || !duration || duration === 0) return 0;
    return Math.min(100, (currentTime / duration) * 100);
}

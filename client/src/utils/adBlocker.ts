import type { Episode } from '../types/episode';

/**
 * Returns true if an episode's audio has been processed and ad-cut by the adblocker.
 */
export function isAdFree(episode?: Pick<Episode, 'audio_url' | 'is_ad_free'> | null): boolean {
    if (!episode) return false;
    if (Boolean(episode.is_ad_free)) return true;
    return Boolean(episode.audio_url && episode.audio_url.includes('/api/settings/ai-ad-skipping/audio/'));
}

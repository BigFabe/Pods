// @vitest-environment jsdom
import { act, cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import { I18nProvider } from '../src/contexts/I18nContext';
import FailedEpisodeNotice from '../src/components/Library/FailedEpisodeNotice';

const jobs = vi.hoisted(() => vi.fn());
vi.mock('../src/services/api', () => ({
    aiAdSkippingSettingsApi: { jobs },
    languageSettingsApi: { get: async () => ({ language: 'de' }) },
}));
afterEach(() => { cleanup(); vi.useRealTimers(); });

const ui = <MemoryRouter><I18nProvider><FailedEpisodeNotice /></I18nProvider></MemoryRouter>;
const failed = { kind: 'publish', status: 'failed', podcast_title: 'The Daily', title: 'Interview', error: 'Transkription: HTTP 501 Not Implemented' };

it('summarizes failed publications and clears the notice after recovery', async () => {
    vi.useFakeTimers();
    jobs.mockResolvedValueOnce([failed, { ...failed, podcast_title: 'Doppelgänger' }, { ...failed, kind: 'debug' }])
        .mockResolvedValue([{ ...failed, status: 'published' }, { ...failed, kind: 'debug' }]);
    await act(async () => { render(ui); });
    const notice = screen.getByRole('status');
    expect(notice.textContent).toBe('Einige Folgen konnten nicht verarbeitet werden.');
    expect(screen.getByRole('link').getAttribute('href')).toBe('/settings#ai-jobs');
    await act(async () => { await vi.advanceTimersByTimeAsync(60000); });
    expect(screen.queryByRole('status')).toBeNull();
});

it('shows only a short message for a single failure', async () => {
    jobs.mockResolvedValue([{ ...failed, error: 'Transkription: llama-server private details HTTP 501' }]);
    render(ui);
    const notice = await screen.findByRole('status');
    expect(notice.textContent).toBe('Eine Folge konnte nicht verarbeitet werden.');
});

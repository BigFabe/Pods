// @vitest-environment jsdom
import { act, cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { PlayerProvider, usePlayer, useEpisodePlayback } from '../src/contexts/PlayerContext';

const mocks = vi.hoisted(() => ({
    settings: { completionThresholdPercent: 95, defaultPlaybackRate: 1 },
    get: vi.fn(), save: vi.fn(),
}));
vi.mock('../src/contexts/ServerSettingsContext', () => ({ useServerSettings: () => mocks.settings }));
vi.mock('../src/services/api', () => ({ progressApi: { get: mocks.get, save: mocks.save } }));
vi.mock('../src/services/liveSync', () => ({ liveSync: { subscribe: () => () => {} } }));

class FakeAudio extends EventTarget {
    static instances: FakeAudio[] = [];
    src = ''; currentTime = 0; duration = 100; volume = 1; playbackRate = 1;
    play = vi.fn(async () => { this.dispatchEvent(new Event('play')); });
    pause = vi.fn(() => { this.dispatchEvent(new Event('pause')); });
    constructor() { super(); FakeAudio.instances.push(this); }
}
let player: ReturnType<typeof usePlayer>;
function Controls() { player = usePlayer(); return null; }
const ui = () => <PlayerProvider><Controls /></PlayerProvider>;
const episode = { id: 1, title: 'Episode', audio_url: 'https://example.com/1.mp3', duration: 100 };

beforeEach(() => {
    FakeAudio.instances = [];
    vi.stubGlobal('Audio', FakeAudio);
    const storage = new Map<string, string>();
    vi.stubGlobal('localStorage', {
        getItem: (key: string) => storage.get(key) ?? null,
        setItem: (key: string, value: string) => { storage.set(key, value); },
        clear: () => storage.clear(),
    });
    mocks.settings.completionThresholdPercent = 95;
    mocks.get.mockReset().mockResolvedValue({ data: null });
    mocks.save.mockReset().mockResolvedValue({});
    localStorage.clear();
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it('keeps the audio element and playback when server settings change', async () => {
    const view = render(ui());
    await act(async () => player.play(episode));
    const audio = FakeAudio.instances[0];
    expect(player.isPlaying).toBe(true);
    mocks.settings.completionThresholdPercent = 80;
    view.rerender(ui());
    expect(FakeAudio.instances).toHaveLength(1);
    expect(audio.src).toBe(episode.audio_url);
    await act(async () => { audio.currentTime = 85; audio.dispatchEvent(new Event('timeupdate')); });
    expect(mocks.save).toHaveBeenCalledWith(1, 85, 100, true, expect.anything());
});

it('saves the previous episode on switch and does not report rejected playback as playing', async () => {
    render(ui());
    await act(async () => player.play(episode));
    const audio = FakeAudio.instances[0];
    audio.currentTime = 42;
    await act(async () => player.play({ ...episode, id: 2 }));
    expect(mocks.save).toHaveBeenCalledWith(1, 42, 100, false, expect.anything());
    audio.play.mockRejectedValueOnce(new Error('autoplay denied'));
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    await act(async () => player.play({ ...episode, id: 3 }));
    expect(player.isPlaying).toBe(false);
    error.mockRestore();
});

it('pause cancels a pending episode start', async () => {
    let resolve!: (value: unknown) => void;
    mocks.get.mockReturnValueOnce(new Promise(done => { resolve = done; }));
    render(ui());
    act(() => { player.play(episode); player.pause(); });
    await act(async () => resolve({ data: null }));
    expect(FakeAudio.instances[0].play).not.toHaveBeenCalled();
});

it('ignores corrupt persisted volume values', () => {
    localStorage.setItem('podcast-volume', 'NaN');
    render(ui());
    expect(FakeAudio.instances[0].volume).toBe(1);
    expect(player.volume).toBe(1);
});

it('toggles the current episode from the feed without restarting playback', async () => {
    let feed!: ReturnType<typeof useEpisodePlayback>;
    function Feed() { feed = useEpisodePlayback(); return null; }
    render(<PlayerProvider><Feed /></PlayerProvider>);
    await act(async () => feed.handlePlay(episode));
    const audio = FakeAudio.instances[0];
    audio.currentTime = 31;
    expect(feed.playingId).toBe(episode.id);
    await act(async () => feed.handlePlay(episode));
    expect(feed.playingId).toBeUndefined();
    await act(async () => feed.handlePlay(episode));
    expect(feed.playingId).toBe(episode.id);
    expect(audio.currentTime).toBe(31);
    expect(mocks.get).toHaveBeenCalledTimes(1);
});

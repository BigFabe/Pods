import { Suspense, lazy } from 'react';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { I18nProvider } from './contexts/I18nContext';
import { PlayerProvider } from './contexts/PlayerContext';
import { PodcastLibraryProvider } from './contexts/PodcastLibraryContext';
import { ServerSettingsProvider } from './contexts/ServerSettingsContext';
import { ThemeProvider } from './contexts/ThemeContext';
import AudioPlayer from './components/Player/AudioPlayer';
import AppShell from './components/Layout/AppShell';
import './styles/index.css';
import './styles/app.css';

const HomePage = lazy(() => import('./pages/HomePage'));
const PodcastPage = lazy(() => import('./pages/PodcastPage'));
const PodcastPreviewPage = lazy(() => import('./pages/PodcastPreviewPage'));
const AddPodcastPage = lazy(() => import('./pages/AddPodcastPage'));
const RecentsPage = lazy(() => import('./pages/RecentsPage'));
const SearchPage = lazy(() => import('./pages/SearchPage'));
const ContinueListeningPage = lazy(() => import('./pages/ContinueListeningPage'));
const ListenLaterPage = lazy(() => import('./pages/ListenLaterPage'));
const CompletedEpisodesPage = lazy(() => import('./pages/CompletedEpisodesPage'));
const PodcastsPage = lazy(() => import('./pages/PodcastsPage'));
const SettingsPage = lazy(() => import('./pages/SettingsPage'));

function RouteLoadingFallback() {
    return (
        <main className="main-content">
            <div style={{ display: 'flex', justifyContent: 'center', padding: '3rem 1rem' }}>
                <div className="spinner"></div>
            </div>
        </main>
    );
}

function App() {
    return (
        <I18nProvider>
            <ThemeProvider>
                <ServerSettingsProvider>
                    <PlayerProvider>
                        <PodcastLibraryProvider>
                            <BrowserRouter
                                future={{
                                    v7_startTransition: true,
                                    v7_relativeSplatPath: true,
                                }}
                            >
                                <div className="app">
                                    <Suspense fallback={<RouteLoadingFallback />}>
                                        <Routes>
                                            <Route element={<AppShell />}>
                                                <Route path="/" element={<HomePage />} />
                                                <Route path="/search" element={<SearchPage />} />
                                                <Route path="/recents" element={<RecentsPage />} />
                                                <Route path="/continue" element={<ContinueListeningPage />} />
                                                <Route path="/listen-later" element={<ListenLaterPage />} />
                                                <Route path="/podcasts" element={<PodcastsPage />} />
                                                <Route path="/settings" element={<SettingsPage />} />
                                                <Route path="/completed" element={<CompletedEpisodesPage />} />
                                                <Route path="/podcast/:podcastId" element={<PodcastPage />} />
                                                <Route path="/add/podcast" element={<PodcastPreviewPage />} />
                                                <Route path="/add" element={<AddPodcastPage />} />
                                            </Route>
                                        </Routes>
                                    </Suspense>
                                    <AudioPlayer />
                                </div>
                            </BrowserRouter>
                        </PodcastLibraryProvider>
                    </PlayerProvider>
                </ServerSettingsProvider>
            </ThemeProvider>
        </I18nProvider>
    );
}

export default App;


import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { PlayerProvider } from './contexts/PlayerContext';
import { ThemeProvider } from './contexts/ThemeContext';
import HomePage from './pages/HomePage';
import PodcastPage from './pages/PodcastPage';
import AddPodcastPage from './pages/AddPodcastPage';
import RecentsPage from './pages/RecentsPage';
import ContinueListeningPage from './pages/ContinueListeningPage';
import ListenLaterPage from './pages/ListenLaterPage';
import CompletedEpisodesPage from './pages/CompletedEpisodesPage';
import AudioPlayer from './components/Player/AudioPlayer';
import './styles/index.css';
import './styles/app.css';

function App() {
    return (
        <ThemeProvider>
            <PlayerProvider>
                <BrowserRouter>
                    <div className="app">
                        <Routes>
                            <Route path="/" element={<HomePage />} />
                            <Route path="/recents" element={<RecentsPage />} />
                            <Route path="/continue" element={<ContinueListeningPage />} />
                            <Route path="/listen-later" element={<ListenLaterPage />} />
                            <Route path="/completed" element={<CompletedEpisodesPage />} />
                            <Route path="/podcast/:podcastId" element={<PodcastPage />} />
                            <Route path="/add" element={<AddPodcastPage />} />
                        </Routes>
                        <AudioPlayer />
                    </div>
                </BrowserRouter>
            </PlayerProvider>
        </ThemeProvider>
    );
}

export default App;

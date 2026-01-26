import PodcastGrid from '../components/Library/PodcastGrid';
import RecentEpisodesList from '../components/Library/RecentEpisodesList';
import ContinueListening from '../components/Library/ContinueListening';
import ListenLater from '../components/Library/ListenLater';
import CompletedEpisodes from '../components/Library/CompletedEpisodes';
import Navbar from '../components/Navbar/Navbar';

export default function HomePage() {

    return (
        <>
            <Navbar />
            <main className="main-content">
                <div className="container" style={{ paddingTop: '2rem' }}>


                    <ContinueListening />

                    <RecentEpisodesList />

                    <ListenLater />

                    <CompletedEpisodes />

                    <h3 style={{ marginBottom: '1rem', marginTop: '2rem' }}>Alle Abos</h3>
                    <PodcastGrid />
                </div>
            </main>
        </>
    );
}

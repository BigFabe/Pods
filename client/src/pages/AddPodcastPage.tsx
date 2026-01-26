
import AddPodcast from '../components/Discover/AddPodcast';
import Navbar from '../components/Navbar/Navbar';
import ThemeSwitcher from '../components/Settings/ThemeSwitcher';

export default function AddPodcastPage() {
    return (
        <>
            <Navbar />
            <main className="main-content">
                <div className="container">
                    <ThemeSwitcher />
                    <AddPodcast />
                </div>
            </main>
        </>
    );
}

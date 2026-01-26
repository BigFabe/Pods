import { useNavigate } from 'react-router-dom';
import { Headphones, Plus } from 'lucide-react';
import './Navbar.css';

export default function Navbar() {
    const navigate = useNavigate();

    return (
        <nav className="navbar glass">
            <div className="navbar-content container">
                <div className="navbar-brand" onClick={() => navigate('/')}>
                    <span className="navbar-logo">
                        <Headphones size={24} />
                    </span>
                    <h1 className="navbar-title">Podsi</h1>
                </div>

                <div className="navbar-actions">
                    <button
                        className="btn btn-icon btn-ghost"
                        onClick={() => navigate('/add')}
                        title="Podcast hinzufügen"
                    >
                        <Plus size={22} />
                    </button>
                </div>
            </div>
        </nav>
    );
}

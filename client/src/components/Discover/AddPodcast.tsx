import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { podcastsApi } from '../../services/api';
import { parseOPML } from '../../utils/opmlParser';
import { Upload } from 'lucide-react';
import './Discover.css';

export default function AddPodcast() {
    const [feedUrl, setFeedUrl] = useState('');
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');
    const [importing, setImporting] = useState(false);
    const [importProgress, setImportProgress] = useState({ current: 0, total: 0, success: 0, failed: 0 });
    const navigate = useNavigate();

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setError('');

        if (!feedUrl.trim()) {
            setError('Bitte gib eine RSS Feed URL ein');
            return;
        }

        setLoading(true);

        try {
            await podcastsApi.subscribe(feedUrl);
            navigate('/');
        } catch (err: any) {
            setError(err.response?.data?.error || 'Podcast konnte nicht hinzugefügt werden');
        } finally {
            setLoading(false);
        }
    };

    const handleOPMLUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;

        setError('');
        setImporting(true);
        setImportProgress({ current: 0, total: 0, success: 0, failed: 0 });

        try {
            // Read file content
            const content = await file.text();

            // Parse OPML
            const feeds = parseOPML(content);
            setImportProgress({ current: 0, total: feeds.length, success: 0, failed: 0 });

            // Subscribe to each feed
            let success = 0;
            let failed = 0;

            for (let i = 0; i < feeds.length; i++) {
                const feed = feeds[i];
                try {
                    await podcastsApi.subscribe(feed.feedUrl);
                    success++;
                } catch (err: any) {
                    // Ignore "already subscribed" errors
                    if (err.response?.status === 409) {
                        success++;
                    } else {
                        failed++;
                        console.error(`Failed to import ${feed.title}:`, err);
                    }
                }
                setImportProgress({ current: i + 1, total: feeds.length, success, failed });
            }

            // Redirect after successful import
            setTimeout(() => {
                navigate('/');
            }, 2000);

        } catch (err: any) {
            setError(err.message || 'OPML-Datei konnte nicht gelesen werden');
            setImporting(false);
        }
    };

    const isDisabled = loading || importing;

    return (
        <div className="add-podcast-page">
            <div className="container">
                <div className="add-podcast-card glass fade-in">
                    <div className="add-podcast-header">
                        <h2>🎙️ Podcast hinzufügen</h2>
                        <p>Füge einen Podcast per RSS Feed URL hinzu oder importiere per OPML</p>
                    </div>

                    <form onSubmit={handleSubmit} className="add-podcast-form">
                        {error && (
                            <div className="error-message">
                                {error}
                            </div>
                        )}

                        {importing && (
                            <div className="import-progress">
                                <h4>📦 Importiere Podcasts...</h4>
                                <div className="progress-bar">
                                    <div
                                        className="progress-fill"
                                        style={{ width: `${(importProgress.current / importProgress.total) * 100}%` }}
                                    />
                                </div>
                                <p className="progress-text">
                                    {importProgress.current} / {importProgress.total}
                                    {' '} - ✅ {importProgress.success} erfolgreich
                                    {importProgress.failed > 0 && `, ❌ ${importProgress.failed} fehlgeschlagen`}
                                </p>
                            </div>
                        )}

                        <div className="form-group">
                            <label htmlFor="feedUrl">RSS Feed URL</label>
                            <input
                                id="feedUrl"
                                type="url"
                                className="input"
                                value={feedUrl}
                                onChange={(e) => setFeedUrl(e.target.value)}
                                placeholder="https://example.com/feed.xml"
                                disabled={isDisabled}
                            />
                            <span className="input-hint">
                                Beispiel Podcasts:
                                <button
                                    type="button"
                                    className="example-link"
                                    onClick={() => setFeedUrl('https://feeds.feedburner.com/blogspot/GJoh')}
                                    disabled={isDisabled}
                                >
                                    Chaosradio
                                </button>
                            </span>
                        </div>

                        <div className="form-divider">
                            <span>oder</span>
                        </div>

                        <div className="form-group">
                            <label htmlFor="opmlFile">OPML-Datei importieren</label>
                            <div className="file-upload-wrapper">
                                <input
                                    id="opmlFile"
                                    type="file"
                                    accept=".opml,.xml"
                                    onChange={handleOPMLUpload}
                                    disabled={isDisabled}
                                    className="file-input"
                                />
                                <label htmlFor="opmlFile" className={`file-upload-button ${isDisabled ? 'disabled' : ''}`}>
                                    <Upload size={20} />
                                    <span>OPML-Datei wählen</span>
                                </label>
                            </div>
                            <span className="input-hint">
                                Importiere alle deine Podcast-Abos aus einer OPML-Datei
                            </span>
                        </div>

                        <div className="form-actions">
                            <button
                                type="button"
                                className="btn btn-secondary"
                                onClick={() => navigate('/')}
                                disabled={isDisabled}
                            >
                                Abbrechen
                            </button>
                            <button
                                type="submit"
                                className="btn btn-primary"
                                disabled={isDisabled}
                            >
                                {loading ? 'Wird hinzugefügt...' : 'Hinzufügen'}
                            </button>
                        </div>
                    </form>
                </div>
            </div>
        </div>
    );
}

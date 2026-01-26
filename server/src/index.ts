import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import { initDatabase } from './db/database';
import podcastRoutes from './routes/podcasts';
import progressRoutes from './routes/progress';
import { startAutoRefresh } from './services/podcastRefresher';

dotenv.config();

const app = express();
const PORT = parseInt(process.env.PORT || '3001', 10);

// Middleware
app.use(cors());
app.use(express.json());

// Routes
app.use('/api/podcasts', podcastRoutes);
app.use('/api/progress', progressRoutes);

// Health check
app.get('/api/health', (req, res) => {
    res.json({ status: 'ok' });
});

// Initialize database and start server
try {
    initDatabase();

    app.listen(PORT, '0.0.0.0', () => {
        console.log(`Server running on port ${PORT}`);
        console.log(`Network: http://192.168.1.100:${PORT}`);

        // Start automatic podcast refresh
        startAutoRefresh();
    });
} catch (error) {
    console.error('Failed to initialize database:', error);
    process.exit(1);
}

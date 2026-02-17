import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import config from './config.js';
import { initDb } from './db/queries.js';
import { initStore } from './services/openfga.js';
import authRoutes from './routes/auth.js';
import orgRoutes from './routes/orgs.js';
import folderRoutes from './routes/folders.js';
import documentRoutes from './routes/documents.js';

const app = express();

app.use(helmet());
app.use(cors());
app.use(morgan('combined'));
app.use(express.json());

app.get('/health', (_req, res) => {
  res.json({ status: 'ok' });
});

app.use('/api/auth', authRoutes);
app.use('/api/orgs', orgRoutes);
app.use('/api/orgs', folderRoutes);
app.use('/api/orgs', documentRoutes);

app.use((err, _req, res, _next) => {
  const status = err.status || 500;
  const message = config.nodeEnv === 'development' ? err.message : 'Internal server error';
  console.error(`[error] ${err.stack || err.message}`);
  res.status(status).json({ error: message });
});

async function start() {
  try {
    await initDb();
    console.log('[startup] Database initialized');
  } catch (err) {
    console.error('[startup] Database init failed, will retry on first request:', err.message);
  }

  try {
    await initStore();
    console.log('[startup] OpenFGA store ready');
  } catch (err) {
    console.error('[startup] OpenFGA init failed, will retry on first request:', err.message);
  }

  app.listen(config.port, () => {
    console.log(`[startup] VaultDrive API listening on port ${config.port}`);
  });
}

start();

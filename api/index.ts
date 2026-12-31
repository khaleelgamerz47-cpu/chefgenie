import 'dotenv/config';
import express from 'express';
import helmet from 'helmet';
import { config } from '../backend/config.ts';
import { apiRouter } from '../backend/routes/api.ts';
import { db } from '../backend/services/db.ts';

const app = express();
app.set('trust proxy', 1);

app.use(
  helmet({
    contentSecurityPolicy: false,
    crossOriginEmbedderPolicy: false,
  })
);

app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: true, limit: '2mb' }));

app.use('/api', apiRouter);

// Centralized API error handler
app.use('/api', (err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  const msg = err instanceof Error ? err.message : 'Unexpected server error.';
  if (msg.includes('File too large')) {
    res.status(413).json({
      error: `File exceeds the ${Math.round(config.maxUploadBytes / (1024 * 1024))} MB limit.`,
    });
    return;
  }
  console.error('Vercel API Error:', err);
  res.status(500).json({ error: msg });
});

let dbReadyPromise: Promise<void> | null = null;
function ensureDbReady(): Promise<void> {
  if (!dbReadyPromise) {
    dbReadyPromise = db.initFromDatabase().catch((err) => {
      dbReadyPromise = null;
      console.error('Database init warning (continuing with in-memory store):', err);
    });
  }
  return dbReadyPromise;
}

export default async function handler(req: express.Request, res: express.Response) {
  await ensureDbReady();

  // Reconstruct `/api/*` path when routed via Vercel rewrite `/api/(.*)` -> `/api?__vercel_path=$1`
  try {
    const parsed = new URL(req.url || '/api', 'http://localhost');
    const vercelPath = parsed.searchParams.get('__vercel_path');
    if (vercelPath !== null) {
      parsed.searchParams.delete('__vercel_path');
      const cleaned = vercelPath.replace(/^\/+/, '');
      const qs = parsed.searchParams.toString();
      req.url = `/api${cleaned ? `/${cleaned}` : ''}${qs ? `?${qs}` : ''}`;
    } else if (!req.url?.startsWith('/api')) {
      req.url = `/api${req.url?.startsWith('/') ? req.url : `/${req.url || ''}`}`;
    }
  } catch {
    // Keep original req.url if URL parsing fails
  }

  return app(req, res);
}

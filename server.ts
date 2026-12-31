import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import helmet from 'helmet';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import { config } from './backend/config.ts';
import { apiRouter } from './backend/routes/api.ts';
import { db } from './backend/services/db.ts';

async function startServer() {
  await db.initFromDatabase();

  const app = express();
  app.set('trust proxy', 1);

  // Relax CSP in dev/iFrame preview while preserving strong baseline security headers
  app.use(
    helmet({
      contentSecurityPolicy: false,
      crossOriginEmbedderPolicy: false,
    })
  );

  app.use(express.json({ limit: '2mb' }));
  app.use(express.urlencoded({ extended: true, limit: '2mb' }));

  app.use('/api', apiRouter);

  // Centralized error handler for API routes
  app.use('/api', (err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    const msg = err instanceof Error ? err.message : 'Unexpected server error.';
    if (msg.includes('File too large')) {
      res.status(413).json({ error: `File exceeds the ${Math.round(config.maxUploadBytes / (1024 * 1024))} MB limit.` });
      return;
    }
    console.error('API Error:', err);
    res.status(500).json({ error: msg });
  });

  if (config.nodeEnv !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    const assetsDir = path.join(distDir, 'assets');
    if (fs.existsSync(assetsDir)) {
      app.use('/assets', express.static(assetsDir));
    }
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(config.port, '0.0.0.0', () => {
    console.log(`ChefGenie server running on http://0.0.0.0:${config.port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start ChefGenie server:', err);
  process.exit(1);
});

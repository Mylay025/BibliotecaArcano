import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createApiApp } from './server/app.ts';
import { getBrazilDateInfo } from './server/adminAuth.ts';
import {
  cleanupExpiredVisitorRecords,
  isDatabaseConfigured,
} from './server/db.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function startVisitorCleanupScheduler() {
  const runCleanup = () => {
    if (!isDatabaseConfigured()) return;
    cleanupExpiredVisitorRecords(getBrazilDateInfo()).catch((err) => {
      console.error('Erro na rotina agendada de limpeza de visitantes:', err);
    });
  };
  const intervalMs = 6 * 60 * 60 * 1000;
  const timer = setInterval(runCleanup, intervalMs);
  if (typeof timer.unref === 'function') {
    timer.unref();
  }
}

async function startServer() {
  const app = createApiApp();
  const port = Number(process.env.PORT || 3000);
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    const srcAssets = path.resolve(distDir, 'src/assets');
    if (fs.existsSync(srcAssets)) {
      app.use('/src/assets', express.static(srcAssets));
    }
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`Biblioteca Arcano rodando na porta ${port}`);
    startVisitorCleanupScheduler();
  });
}

startServer().catch((err) => {
  console.error('Falha ao iniciar servidor:', err);
  process.exit(1);
});

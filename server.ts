import http from 'node:http';
import path from 'node:path';
import express from 'express';
import { createApp } from './server/app.js';

const PORT = Number(process.env.PORT ?? 3000);
const IS_PROD = process.env.NODE_ENV === 'production';
const IS_DESKTOP_PACKAGED = IS_PROD || Boolean(process.env.USER_DATA_DIR);
const DEFAULT_HOST = IS_DESKTOP_PACKAGED ? '127.0.0.1' : '0.0.0.0';
const HOST = process.env.HOST || DEFAULT_HOST;
const LAUNCH_SECRET = process.env.TPB_LAUNCH_SECRET || '';

async function startServer() {
  const handle = createApp({
    launchSecret: LAUNCH_SECRET || undefined,
    strictLocalSecurity: Boolean(LAUNCH_SECRET),
    isDesktopPackaged: IS_DESKTOP_PACKAGED,
  });

  // Main-process reference for Electron before-quit synchronous flush and pre-update backup
  (globalThis as Record<string, unknown>).__TPB_HANDLE__ = handle;

  const { app } = handle;

  // Mount Vite dev server or production static bundle
  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('/{*path}', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const server = http.createServer(app);

  let shuttingDown = false;
  const gracefulShutdown = (signal: string, exitCode = 0) => {
    if (shuttingDown) return;
    shuttingDown = true;
    try {
      handle.flushNow();
    } catch (err) {
      console.error(`[Server] Synchronous flush failed on ${signal}:`, err);
    }
    try {
      handle.close();
    } catch {
      // ignore close errors
    }
    server.close(() => {
      process.exit(exitCode);
    });
    // Ensure process exits even with open SSE connections
    setTimeout(() => process.exit(exitCode), 1500).unref();
  };

  process.on('SIGINT', () => gracefulShutdown('SIGINT', 0));
  process.on('SIGTERM', () => gracefulShutdown('SIGTERM', 0));
  process.on('beforeExit', () => {
    try {
      handle.flushNow();
    } catch {
      // ignore
    }
  });
  process.on('uncaughtException', (err) => {
    console.error('[Server] Uncaught exception:', err);
    gracefulShutdown('uncaughtException', 1);
  });
  process.on('unhandledRejection', (reason) => {
    console.error('[Server] Unhandled rejection:', reason);
    try {
      handle.flushNow();
    } catch {
      // ignore
    }
  });

  // Allow parent Electron process to request synchronous flush or pre-update SQLite backup
  if (typeof process.send === 'function') {
    process.on('message', async (msg: any) => {
      if (!msg || typeof msg !== 'object') return;
      if (msg.type === 'tpb:flush') {
        try {
          handle.flushNow();
          process.send?.({ type: 'tpb:flushed', ok: true, id: msg.id });
        } catch (err: any) {
          process.send?.({ type: 'tpb:flushed', ok: false, id: msg.id, error: err?.message });
        }
      } else if (msg.type === 'tpb:pre-update-backup') {
        try {
          const filename = await handle.createPreUpdateBackup();
          process.send?.({ type: 'tpb:pre-update-backup-done', ok: true, filename, id: msg.id });
        } catch (err: any) {
          process.send?.({ type: 'tpb:pre-update-backup-done', ok: false, error: err?.message, id: msg.id });
        }
      }
    });
  }

  server.listen(PORT, HOST, () => {
    const addr = server.address();
    const actualPort = typeof addr === 'object' && addr ? addr.port : PORT;
    process.env.PORT = String(actualPort);
    process.env.HOST = HOST;
    console.log(`The Planning Bord server running at http://${HOST}:${actualPort}`);
    if (typeof process.send === 'function') {
      process.send({
        type: 'tpb:ready',
        port: actualPort,
        host: HOST,
        dbPath: handle.db.dbPath,
        backupDir: handle.db.backupDir,
      });
    }
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});

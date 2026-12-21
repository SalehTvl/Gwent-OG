import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { GameServer, type GameServerOptions } from './GameServer.js';

export interface ServerBundle {
  app: express.Express;
  httpServer: http.Server;
  gameServer: GameServer;
}

export function createServerApp(options: {
  staticDir?: string;
  gameOptions?: GameServerOptions;
  corsOrigin?: string | boolean;
} = {}): ServerBundle {
  const app = express();

  // Trust reverse proxy (Cloudflare Tunnel / Caddy / Nginx) for accurate rate limiting
  app.set('trust proxy', 1);

  // Security headers
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
          fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
          imgSrc: ["'self'", 'data:', 'blob:'],
          mediaSrc: ["'self'", 'blob:'],
          connectSrc: ["'self'", 'ws:', 'wss:'],
          objectSrc: ["'none'"],
          frameAncestors: ["'none'"],
        },
      },
      crossOriginEmbedderPolicy: false,
    }),
  );

  app.use(
    cors({
      origin: options.corsOrigin ?? false,
      methods: ['GET', 'POST'],
    }),
  );

  app.use(express.json({ limit: '64kb' }));

  const apiLimiter = rateLimit({
    windowMs: 60_000,
    limit: 120,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
  });

  const httpServer = http.createServer(app);
  const gameServer = new GameServer(httpServer, options.gameOptions);

  app.get('/api/health', apiLimiter, (_req, res) => {
    res.json({
      status: 'ok',
      uptimeSeconds: Math.floor(process.uptime()),
      ...gameServer.getStats(),
    });
  });

  // Serve built React frontend in production if directory exists
  if (options.staticDir && fs.existsSync(options.staticDir)) {
    app.use(
      express.static(options.staticDir, {
        maxAge: '1d',
        index: 'index.html',
        setHeaders: (res, filePath) => {
          if (filePath.endsWith('.html')) {
            res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
          }
        },
      }),
    );

    app.get('*', (_req, res) => {
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.sendFile(path.join(options.staticDir!, 'index.html'));
    });
  }

  return { app, httpServer, gameServer };
}

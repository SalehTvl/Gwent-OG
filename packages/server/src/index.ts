import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServerApp } from './app.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT ?? 3000);
// Default to 127.0.0.1 so the laptop never exposes an unprotected LAN/WAN port;
// Cloudflare Tunnel connects locally to 127.0.0.1:3000 over zero-trust outbound HTTPS.
const HOST = process.env.HOST ?? '127.0.0.1';
const staticDir = path.resolve(__dirname, '../../client/dist');

const { httpServer, gameServer } = createServerApp({
  staticDir,
  corsOrigin: process.env.NODE_ENV === 'development' ? 'http://localhost:5173' : false,
});

httpServer.listen(PORT, HOST, () => {
  console.log(`\n⚔️  GWENT-OG Server listening on http://${HOST}:${PORT}`);
  console.log(`   WebSocket endpoint: ws://${HOST}:${PORT}/ws`);
  console.log(`   Health check:       http://${HOST}:${PORT}/api/health\n`);
});

function shutdown(signal: string): void {
  console.log(`\nReceived ${signal}. Shutting down gracefully...`);
  gameServer.close();
  httpServer.close(() => {
    process.exit(0);
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

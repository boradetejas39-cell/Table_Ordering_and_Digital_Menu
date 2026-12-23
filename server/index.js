import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { createRestaurantApiHandler } from './apiHandler.js';

const PORT = Number(process.env.PORT || 3001);
const DIST_DIR = path.resolve(process.cwd(), 'dist');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};

const apiHandler = createRestaurantApiHandler();

const server = http.createServer(async (req, res) => {
  // 1. Handle all /api/* REST & SSE routes
  if (req.url && req.url.startsWith('/api/')) {
    await apiHandler(req, res);
    return;
  }

  // 2. Root health endpoint when running as standalone Render API service
  const urlObj = new URL(req.url || '/', 'http://localhost');
  if (urlObj.pathname === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ status: 'ok', service: 'restaurant-qr-backend' }));
    return;
  }

  // 3. Optional: if dist/ exists on Render, serve static SPA assets too
  if (fs.existsSync(DIST_DIR)) {
    const safePath = path
      .normalize(decodeURIComponent(urlObj.pathname))
      .replace(/^(\.\.[\/\\])+/, '');
    let filePath = path.join(DIST_DIR, safePath);

    if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
      const ext = path.extname(filePath).toLowerCase();
      res.writeHead(200, {
        'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
      });
      fs.createReadStream(filePath).pipe(res);
      return;
    }

    const indexHtml = path.join(DIST_DIR, 'index.html');
    if (fs.existsSync(indexHtml)) {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      fs.createReadStream(indexHtml).pipe(res);
      return;
    }
  }

  res.writeHead(200, { 'Content-Type': 'application/json' });
  res.end(
    JSON.stringify({
      service: 'Restaurant QR Backend API is running',
      endpoints: ['/api/health', '/api/state', '/api/events', '/api/orders'],
    })
  );
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`Restaurant QR Backend listening on http://0.0.0.0:${PORT}`);
});

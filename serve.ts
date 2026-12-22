/**
 * serve.ts - Tiny Node stdlib static file server and headless screenshot generator for Turbo Tumble GP.
 */

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFileSync } from 'node:child_process';

const PORT = process.env.PORT ? parseInt(process.env.PORT, 10) : 8080;
const GAME_DIR = path.resolve(process.cwd(), 'game');
const SHOTS_FILE = path.resolve(process.cwd(), 'shots.json');
const SCREENSHOTS_DIR = path.resolve(process.cwd(), 'screenshots');

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html',
  '.htm': 'text/html',
  '.css': 'text/css',
  '.js': 'application/javascript',
  '.mjs': 'application/javascript',
  '.json': 'application/json',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};

function handleRequest(req: http.IncomingMessage, res: http.ServerResponse) {
  try {
    const urlObj = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    let pathname = urlObj.pathname;
    if (pathname === '/') {
      pathname = '/index.html';
    }

    // Path traversal protection
    const safePath = path.normalize(pathname).replace(/^(\.\.[\/\\])+/, '');
    const fullPath = path.join(GAME_DIR, safePath);

    if (!fullPath.startsWith(GAME_DIR)) {
      res.writeHead(403, { 'Content-Type': 'text/plain' });
      res.end('403 Forbidden');
      return;
    }

    fs.stat(fullPath, (err, stats) => {
      if (err || !stats.isFile()) {
        res.writeHead(404, { 'Content-Type': 'text/plain' });
        res.end('404 Not Found');
        return;
      }

      const ext = path.extname(fullPath).toLowerCase();
      const contentType = MIME_TYPES[ext] || 'application/octet-stream';

      res.writeHead(200, { 'Content-Type': contentType });
      const stream = fs.createReadStream(fullPath);
      stream.on('error', () => {
        if (!res.headersSent) {
          res.writeHead(500, { 'Content-Type': 'text/plain' });
          res.end('500 Internal Server Error');
        }
      });
      stream.pipe(res);
    });
  } catch (e) {
    res.writeHead(400, { 'Content-Type': 'text/plain' });
    res.end('400 Bad Request');
  }
}

function findChromeBin(): string {
  if (process.env.CHROME_BIN) {
    return process.env.CHROME_BIN;
  }
  const home = os.homedir();
  const pwCacheDir = path.join(home, '.cache', 'ms-playwright');
  if (fs.existsSync(pwCacheDir)) {
    try {
      const entries = fs.readdirNames ? [] : fs.readdirSync(pwCacheDir);
      for (const entry of entries) {
        if (entry.startsWith('chromium-')) {
          const candidate = path.join(pwCacheDir, entry, 'chrome-linux64', 'chrome');
          if (fs.existsSync(candidate)) return candidate;
        }
      }
    } catch (e) {}
  }

  // Common fallbacks
  const fallbacks = ['chromium', 'chromium-browser', 'google-chrome', '/usr/bin/chromium', '/usr/bin/google-chrome'];
  for (const bin of fallbacks) {
    try {
      execFileSync(bin, ['--version'], { stdio: 'ignore' });
      return bin;
    } catch (e) {}
  }

  return 'chromium';
}

async function runShots() {
  if (!fs.existsSync(SHOTS_FILE)) {
    console.error(`Error: shots.json not found at ${SHOTS_FILE}`);
    process.exit(1);
  }

  let shotsData: Array<{ name: string; query: string }>;
  try {
    shotsData = JSON.parse(fs.readFileSync(SHOTS_FILE, 'utf-8'));
  } catch (e) {
    console.error('Error parsing shots.json:', e);
    process.exit(1);
  }

  fs.mkdirSync(SCREENSHOTS_DIR, { recursive: true });

  // Start temporary server on a random port
  const server = http.createServer(handleRequest);
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      resolve();
    });
  });

  const address = server.address() as import('net').AddressInfo;
  const serverPort = address.port;
  const chromeBin = findChromeBin();
  console.log(`Using Chrome binary: ${chromeBin}`);
  console.log(`Temporary server running at http://127.0.0.1:${serverPort}`);

  for (const shot of shotsData) {
    const targetUrl = `http://127.0.0.1:${serverPort}/${shot.query.startsWith('?') ? shot.query : '?' + shot.query}`;
    const outPath = path.join(SCREENSHOTS_DIR, shot.name);
    console.log(`Capturing ${shot.name} from ${targetUrl} ...`);

    try {
      const args = [
        '--headless',
        '--disable-gpu',
        '--no-sandbox',
        '--window-size=1280,720',
        '--virtual-time-budget=3500',
        `--screenshot=${outPath}`,
        targetUrl
      ];
      execFileSync(chromeBin, args, { stdio: 'inherit' });
      console.log(`Saved ${shot.name}`);
    } catch (e) {
      console.error(`Failed to capture ${shot.name}:`, e);
    }
  }

  server.close();
  console.log('All screenshots captured successfully.');
}

function startServer() {
  const server = http.createServer(handleRequest);
  server.listen(PORT, () => {
    console.log(`Turbo Tumble GP static server running at http://localhost:${PORT}`);
  });
}

if (process.argv[2] === 'shots') {
  runShots().catch((err) => {
    console.error('Error running shots:', err);
    process.exit(1);
  });
} else {
  startServer();
}

import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildSite } from './build.mjs';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PREVIEW_ROOT = path.join(ROOT_DIR, '.preview');
const PORT = Number(process.env.PORT || 4321);

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
};

let activeBuildDir = null;
let buildSequence = 0;
let activeBuildPromise = null;
let queuedRebuild = false;

async function runAtomicBuild() {
  buildSequence += 1;
  const nextDir = path.join(PREVIEW_ROOT, `build-${buildSequence}`);
  await buildSite({ includeDrafts: true, outDir: nextDir });
  const previousDir = activeBuildDir;
  activeBuildDir = nextDir;
  if (previousDir && previousDir !== nextDir) {
    setTimeout(() => {
      fs.rm(previousDir, { recursive: true, force: true }).catch(() => {});
    }, 5000);
  }
}

function scheduleBuild() {
  if (activeBuildPromise) {
    queuedRebuild = true;
    return activeBuildPromise;
  }

  activeBuildPromise = (async () => {
    try {
      await runAtomicBuild();
      while (queuedRebuild) {
        queuedRebuild = false;
        await runAtomicBuild();
      }
    } finally {
      activeBuildPromise = null;
    }
  })();

  return activeBuildPromise;
}

function isDocumentRequest(urlPath) {
  const cleanPath = decodeURIComponent(urlPath.split('?')[0]);
  return cleanPath === '/' || cleanPath.endsWith('/') || cleanPath.endsWith('.html');
}

function resolveRequestPath(baseDir, urlPath) {
  const cleanPath = decodeURIComponent(urlPath.split('?')[0]);
  const relativePath = cleanPath === '/' ? 'index.html' : cleanPath.replace(/^\/+/, '');
  const fullPath = path.resolve(baseDir, relativePath);
  if (!fullPath.startsWith(baseDir)) {
    return null;
  }
  return fullPath;
}

await fs.rm(PREVIEW_ROOT, { recursive: true, force: true });
await fs.mkdir(PREVIEW_ROOT, { recursive: true });
await scheduleBuild();

const server = http.createServer(async (req, res) => {
  try {
    const requestUrl = req.url || '/';
    if (isDocumentRequest(requestUrl)) {
      await scheduleBuild();
    }

    const baseDir = activeBuildDir;
    if (!baseDir) {
      res.writeHead(503, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Preview building');
      return;
    }

    const filePath = resolveRequestPath(baseDir, requestUrl);
    if (!filePath) {
      res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Forbidden');
      return;
    }

    const content = await fs.readFile(filePath);
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
      'Cache-Control': 'no-store',
    });
    res.end(content);
  } catch (error) {
    const status = error && error.code === 'ENOENT' ? 404 : 500;
    res.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end(status === 404 ? 'Not Found' : 'Internal Server Error');
  }
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`Preview server running at http://127.0.0.1:${PORT}`);
});

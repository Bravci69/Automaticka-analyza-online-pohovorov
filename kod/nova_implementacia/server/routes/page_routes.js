// =============================================================================
// Cesty pre HTML podstránky, statické súbory a bezpečnostný filter priečinkov
// =============================================================================

const fs = require('node:fs');
const path = require('node:path');
const dbModule = require('../../database/db');
const { resolveMeetingHost, isAutomatedProbeRequest } = require('./http_utils');

const SERVER_ROOT = path.resolve(__dirname, '..');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
};

function serveFile(res, filePath) {
  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' });
      return res.end(`
        <!DOCTYPE html><html lang="sk"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1.0"><title>404 · On Call</title><link rel="icon" type="image/svg+xml" href="/assets/logo.svg"><link rel="icon" href="/favicon.ico" sizes="any"><script src="/scripts/theme.js"></script><link rel="stylesheet" href="/styles/base.css"></head><body style="align-items:center;justify-content:center;padding:24px;text-align:center;">
        <div class="card" style="max-width:440px;width:100%;padding:36px 28px;">
          <img src="/assets/logo.svg" alt="Logo" width="52" height="52" class="login-brand-logo">
          <h1 style="font-size:1.35rem;font-weight:800;margin-bottom:8px;">404 · Stránka nenájdená</h1>
          <p style="font-size:0.9rem;color:var(--text-muted);margin-bottom:22px;">Požadovaná adresa neexistuje alebo bola presunutá.</p>
          <a href="/" class="btn-primary" style="text-decoration:none;">Späť na hlavnú stránku</a>
        </div>
        </body></html>
      `);
    }
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
      'Cache-Control': 'no-cache',
    });
    res.end(data);
  });
}

function handlePageRoutes({ req, res, pathname, url, isHttps, host, port }) {
  if (pathname.startsWith('/meeting/')) {
    const roomId = decodeURIComponent(pathname.split('/meeting/')[1] || '').split('/')[0].trim();
    if (roomId && !isAutomatedProbeRequest(req)) {
      const existing = dbModule.getInterviewByRoomId(roomId);
      if (!existing) {
        const adminUser = dbModule.getAllUsers()[0];
        const link_meeting = `${isHttps ? 'https' : 'http'}://${resolveMeetingHost(req, host, port)}/meeting/${roomId}`;
        try {
          dbModule.createInterview({
            datum: new Date().toISOString().replace('T', ' ').substring(0, 16),
            hr_id: adminUser.id,
            meno_respondenta: 'Kandidát',
            mail_respondenta: 'kandidat@example.com',
            link_meeting,
            room_id: roomId,
            titul_pozicia: 'Priamy pohovor',
            vyhodnotenie: 'rozpracovane',
            poznamky: 'Vytvorené priamym vstupom cez link',
          }, 'SYSTEM');
        } catch (_) {}
      }
    }
    return serveFile(res, path.join(SERVER_ROOT, 'meeting.html'));
  }

  if (pathname.match(/^\/interview\/\d+\/?$/)) {
    return serveFile(res, path.join(SERVER_ROOT, 'interview_detail.html'));
  }

  if (pathname === '/join-interview' || pathname === '/join-interview/' || pathname === '/join' || pathname === '/join_interview.html') {
    return serveFile(res, path.join(SERVER_ROOT, 'join_interview.html'));
  }

  if (pathname === '/o-nas' || pathname === '/o-nas/') {
    return serveFile(res, path.join(SERVER_ROOT, 'o_nas.html'));
  }

  if (pathname === '/pohovory' || pathname === '/pohovory/' || pathname === '/admin' || pathname === '/admin/') {
    return serveFile(res, path.join(SERVER_ROOT, 'admin.html'));
  }

  if (pathname === '/' || pathname === '/index.html') {
    const legacyCode = url.searchParams.get('code') || url.searchParams.get('meeting');
    if (legacyCode) {
      res.writeHead(302, { Location: `/join-interview?code=${encodeURIComponent(legacyCode)}` });
      return res.end();
    }
    return serveFile(res, path.join(SERVER_ROOT, 'index.html'));
  }

  const safePath = path.normalize(pathname).replace(/^(\.\.[/\\])+/, '');
  const normalizedRel = safePath.replace(/^[\\/]+/, '').replace(/\\/g, '/').toLowerCase();
  const forbiddenPrefixes = ['recording/', 'modules/', 'routes/', 'ssl/'];
  const forbiddenExact = new Set(['recording', '.env', 'config.json', 'server.js']);

  if (forbiddenExact.has(normalizedRel) || forbiddenPrefixes.some(p => normalizedRel.startsWith(p))) {
    res.writeHead(403);
    return res.end('Forbidden');
  }

  const filePath = path.join(SERVER_ROOT, safePath);
  if (!filePath.startsWith(SERVER_ROOT)) {
    res.writeHead(403);
    return res.end('Forbidden');
  }

  return serveFile(res, filePath);
}

module.exports = { handlePageRoutes };

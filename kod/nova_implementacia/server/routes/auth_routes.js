// =============================================================================
// Cesty pre autentifikáciu, registráciu bežného účtu (USER) a SSE stream zmien
// =============================================================================

const crypto = require('node:crypto');
const dbModule = require('../../database/db');
const { sendJson, parseJsonBody, getAuthUser, isRateLimited } = require('./http_utils');

async function handleAuthRoutes({ req, res, pathname, sseClients }) {
  if (pathname === '/api/db/stream' && req.method === 'GET') {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      'Connection': 'keep-alive',
      'Access-Control-Allow-Origin': '*',
    });
    res.write(': stream pripojený\n\n');
    sseClients.add(res);
    req.on('close', () => sseClients.delete(res));
    return true;
  }

  if (pathname === '/api/auth/login' && req.method === 'POST') {
    const { username, password } = await parseJsonBody(req);
    if (!username || !password) {
      sendJson(res, 400, { error: 'Zadajte používateľské meno a heslo.' });
      return true;
    }
    const user = dbModule.authenticateUser(username, password);
    if (!user) {
      sendJson(res, 401, { error: 'Nesprávne používateľské meno alebo heslo.' });
      return true;
    }
    const token = crypto.randomBytes(32).toString('hex');
    const expiresAt = dbModule.createSession(user.id, token, 30);
    sendJson(res, 200, { ok: true, token, user, expiresAt });
    return true;
  }

  if (pathname === '/api/auth/register' && req.method === 'POST') {
    const clientIp = req.socket?.remoteAddress || 'unknown';
    if (isRateLimited(`reg:${clientIp}`, 15, 10 * 60 * 1000)) {
      sendJson(res, 429, { error: 'Príliš veľa pokusov o registráciu. Skúste to neskôr.' });
      return true;
    }
    const body = await parseJsonBody(req);
    try {
      const newUser = dbModule.registerRegularUser(body);
      const token = crypto.randomBytes(32).toString('hex');
      const expiresAt = dbModule.createSession(newUser.id, token, 30);
      sendJson(res, 201, { ok: true, token, user: newUser, expiresAt });
    } catch (err) {
      sendJson(res, 400, { error: err.message });
    }
    return true;
  }

  if (pathname === '/api/auth/me' && req.method === 'GET') {
    const user = getAuthUser(req);
    if (!user) {
      sendJson(res, 401, { error: 'Neprihlásený používateľ alebo relácia vypršala.' });
      return true;
    }
    sendJson(res, 200, { ok: true, user });
    return true;
  }

  if (pathname === '/api/auth/logout' && req.method === 'POST') {
    const authHeader = req.headers['authorization'];
    if (authHeader) {
      dbModule.deleteSession(authHeader.replace(/^Bearer\s+/i, '').trim());
    }
    sendJson(res, 200, { ok: true });
    return true;
  }

  return false;
}

module.exports = { handleAuthRoutes };

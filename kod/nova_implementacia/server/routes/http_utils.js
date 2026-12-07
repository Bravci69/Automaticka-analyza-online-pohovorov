// =============================================================================
// Zdieľané HTTP utility, autentifikácia tokenov, oprávnenia a rate-limiting
// =============================================================================

const dbModule = require('../../database/db');

function sendJson(res, statusCode, data) {
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
  });
  res.end(JSON.stringify(data));
}

function parseJsonBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', chunk => {
      body += chunk;
      if (body.length > 5 * 1024 * 1024) reject(new Error('Payload príliš veľký'));
    });
    req.on('end', () => {
      try {
        resolve(body ? JSON.parse(body) : {});
      } catch (_) {
        reject(new Error('Neplatný JSON formát'));
      }
    });
    req.on('error', reject);
  });
}

function parseRawBody(req, maxBytes = 25 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', chunk => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(Object.assign(new Error('Dátový blok nahrávky je príliš veľký.'), { statusCode: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function getAuthUser(req) {
  const authHeader = req.headers['authorization'];
  if (!authHeader) return null;
  const token = authHeader.replace(/^Bearer\s+/i, '').trim();
  return dbModule.getSessionUser(token);
}

function isStaffUser(caller) {
  return !!(caller && (caller.ures_tag === 'SUPERADMIN' || caller.ures_tag === 'HR_ADMIN'));
}

function canManageInterview(caller, interview) {
  if (!caller || !isStaffUser(caller)) return false;
  if (caller.ures_tag === 'SUPERADMIN') return true;
  if (interview && (caller.id === interview.hr_id || caller.username === interview.hr_username)) return true;
  return false;
}

function requireStaffCaller(req, res) {
  const caller = getAuthUser(req);
  if (!caller) {
    sendJson(res, 401, { error: 'Pre túto akciu sa musíte prihlásiť.' });
    return null;
  }
  if (!isStaffUser(caller)) {
    sendJson(res, 403, { error: 'Prístup je povolený iba pre HR alebo Superadmina.' });
    return null;
  }
  return caller;
}

function requireSuperadminCaller(req, res, errorMsg = 'Prístup povolený iba pre SUPERADMINA.') {
  const caller = getAuthUser(req);
  if (!caller) {
    sendJson(res, 401, { error: 'Pre túto akciu sa musíte prihlásiť.' });
    return null;
  }
  if (caller.ures_tag !== 'SUPERADMIN') {
    sendJson(res, 403, { error: errorMsg });
    return null;
  }
  return caller;
}

function generateRoomId() {
  const chars = 'abcdefghijklmnopqrstuvwxyz';
  const segments = [];
  for (let i = 0; i < 3; i++) {
    let seg = '';
    for (let j = 0; j < 4; j++) seg += chars[Math.floor(Math.random() * chars.length)];
    segments.push(seg);
  }
  return 'bp-' + segments.join('-');
}

function resolveMeetingHost(req, defaultHost, defaultPort) {
  const reqHost = (req.headers.host || '').trim();
  const isLoopbackIp = /^127\.0\.0\.1(:\d+)?$/i.test(reqHost);
  if (isLoopbackIp && defaultHost && !/^(0\.0\.0\.0|127\.0\.0\.1|localhost)$/i.test(defaultHost)) {
    return `${defaultHost}:${defaultPort}`;
  }
  return reqHost || `${defaultHost}:${defaultPort}`;
}

function isAutomatedProbeRequest(req) {
  const reqHost = (req.headers.host || '').trim();
  const ua = (req.headers['user-agent'] || '').toLowerCase();
  if (/^127\.0\.0\.1(:\d+)?$/i.test(reqHost)) return true;
  return !ua || /(curl|wget|python-requests|powershell|invoke-webrequest|healthcheck)/i.test(ua);
}

const publicLookupBuckets = new Map();
function isRateLimited(bucketKey, maxHits, windowMs) {
  const now = Date.now();
  const timestamps = (publicLookupBuckets.get(bucketKey) || []).filter(ts => now - ts < windowMs);
  if (timestamps.length >= maxHits) {
    publicLookupBuckets.set(bucketKey, timestamps);
    return true;
  }
  timestamps.push(now);
  publicLookupBuckets.set(bucketKey, timestamps);
  return false;
}

module.exports = {
  sendJson,
  parseJsonBody,
  parseRawBody,
  getAuthUser,
  isStaffUser,
  canManageInterview,
  requireStaffCaller,
  requireSuperadminCaller,
  generateRoomId,
  resolveMeetingHost,
  isAutomatedProbeRequest,
  isRateLimited,
};

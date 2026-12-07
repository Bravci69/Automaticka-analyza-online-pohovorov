// =============================================================================
// Server pre Automatickú analýzu online pohovorov s SQLite databázou
// Bakalárska práca - FIIT STU Bratislava
// Jakub Chmura
// =============================================================================

const https = require('node:https');
const http = require('node:http');
const net = require('node:net');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

// Načítanie databázového modulu
const dbModule = require('../database/db');

// Načítanie emailového a plánovacieho modulu
const mailer = require('./modules/mailer');
const reminderCron = require('./modules/reminder_cron');
const { createRecordingManager } = require('./modules/recording_manager');
const { handleRecordingRoutes } = require('./modules/recording_routes');

// Inicializácia DB schémy a seed admin účtu
dbModule.initDatabase();

// Manažér nahrávania pohovorov do priečinka ./recording
const recordingManager = createRecordingManager({ dbModule });

// Načítanie konfigurácie z config.json
let loadedConfigPath = null;
function loadConfig() {
  const possiblePaths = [
    path.join(__dirname, 'config.json'),
    path.join(__dirname, '..', 'config.json'),
    path.join(process.cwd(), 'config.json'),
    path.join(process.cwd(), 'kod/nova_implementacia/server/config.json'),
  ];
  for (const p of possiblePaths) {
    try {
      if (fs.existsSync(p)) {
        loadedConfigPath = p;
        let content = fs.readFileSync(p, 'utf8');
        if (content.charCodeAt(0) === 0xFEFF) content = content.slice(1);
        return JSON.parse(content);
      }
    } catch (_) { }
  }
  return {};
}

const config = loadConfig();
const HOST = config.host || process.env.HOST || 'host2.fxcomputers.net';
const PORT = parseInt(config.port || process.env.PORT || 13191, 10);
console.log(`[Config] Konfigurácia načítaná z: ${loadedConfigPath || 'predvolené'}`);
console.log(`[Config] HOST: ${HOST}, PORT: ${PORT}`);

// Cesty k SSL certifikátom (vlastné certifikáty v priečinku ssl/ alebo Caddy)
const localKeyPath = path.join(__dirname, 'ssl', 'server.key');
const localCertPath = path.join(__dirname, 'ssl', 'server.crt');
const configKeyPath = config.ssl?.key ? (path.isAbsolute(config.ssl.key) ? config.ssl.key : path.join(__dirname, config.ssl.key)) : null;
const configCertPath = config.ssl?.cert ? (path.isAbsolute(config.ssl.cert) ? config.ssl.cert : path.join(__dirname, config.ssl.cert)) : null;
const SSL_KEY_PATH = process.env.SSL_KEY_PATH || (configKeyPath && fs.existsSync(configKeyPath) ? configKeyPath : (fs.existsSync(localKeyPath) ? localKeyPath : `C:/ProgramData/caddy/storage/certificates/local/${HOST}/${HOST}.key`));
const SSL_CERT_PATH = process.env.SSL_CERT_PATH || (configCertPath && fs.existsSync(configCertPath) ? configCertPath : (fs.existsSync(localCertPath) ? localCertPath : `C:/ProgramData/caddy/storage/certificates/local/${HOST}/${HOST}.crt`));

// MIME typy pre statické súbory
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

// Jednoduché in-memory úložisko aktívnych auth session tokenov
const activeSessions = new Map();

// SSE (Server-Sent Events) aktívni klienti pre real-time DB zmeny
const sseClients = new Set();

dbModule.dbEvents.on('change', eventData => {
  const payload = `data: ${JSON.stringify(eventData)}\n\n`;
  for (const client of sseClients) {
    try {
      client.write(payload);
    } catch (err) {
      sseClients.delete(client);
    }
  }
});

// =============================================================================
// Pomocné funkcie pre Request & Response
// =============================================================================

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
      if (body.length > 5 * 1024 * 1024) {
        // limit 5MB
        reject(new Error('Payload príliš veľký'));
      }
    });
    req.on('end', () => {
      try {
        resolve(body ? JSON.parse(body) : {});
      } catch (err) {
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
  // Získanie používateľa z 30-dňovej perzistentnej session v SQLite databáze
  return dbModule.getSessionUser(token);
}

function isStaffUser(caller) {
  return !!(caller && (caller.ures_tag === 'SUPERADMIN' || caller.ures_tag === 'HR_ADMIN'));
}

function canManageInterview(caller, interview) {
  if (!caller || !isStaffUser(caller)) return false;
  // Superadmin môže spravovať všetky pohovory
  if (caller.ures_tag === 'SUPERADMIN') return true;
  // HR konzultant môže spravovať svoje vlastné pohovory
  if (interview && (caller.id === interview.hr_id || caller.username === interview.hr_username)) return true;
  return false;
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

function generateRoomId() {
  const chars = 'abcdefghijklmnopqrstuvwxyz';
  const segments = [];
  for (let i = 0; i < 3; i++) {
    let seg = '';
    for (let j = 0; j < 4; j++) {
      seg += chars[Math.floor(Math.random() * chars.length)];
    }
    segments.push(seg);
  }
  return 'bp-' + segments.join('-');
}

function resolveMeetingHost(req) {
  const reqHost = (req.headers.host || '').trim();
  const isLoopbackIp = /^127\.0\.0\.1(:\d+)?$/i.test(reqHost);
  if (isLoopbackIp && HOST && !/^(0\.0\.0\.0|127\.0\.0\.1|localhost)$/i.test(HOST)) {
    return `${HOST}:${PORT}`;
  }
  return reqHost || `${HOST}:${PORT}`;
}

function isAutomatedProbeRequest(req) {
  const reqHost = (req.headers.host || '').trim();
  const ua = (req.headers['user-agent'] || '').toLowerCase();
  if (/^127\.0\.0\.1(:\d+)?$/i.test(reqHost)) return true;
  if (!ua || /(curl|wget|python-requests|powershell|invoke-webrequest|healthcheck)/i.test(ua)) return true;
  return false;
}

// =============================================================================
// Hlavný request handler
// =============================================================================

async function handleRequest(req, res) {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const pathname = url.pathname;

  // CORS podpora
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    });
    return res.end();
  }

  try {
    // ---- REAL-TIME SSE STREAM ----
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
      return;
    }

    // ---- AUTENTIFIKÁCIA ----
    // POST /api/auth/login
    if (pathname === '/api/auth/login' && req.method === 'POST') {
      const { username, password } = await parseJsonBody(req);
      if (!username || !password) {
        return sendJson(res, 400, { error: 'Zadajte používateľské meno a heslo.' });
      }

      const user = dbModule.authenticateUser(username, password);
      if (!user) {
        return sendJson(res, 401, { error: 'Nesprávne používateľské meno alebo heslo.' });
      }

      const token = crypto.randomBytes(32).toString('hex');
      // Uloženie trvalej prihlasovacej session na 30 dní do databázy
      const expiresAt = dbModule.createSession(user.id, token, 30);

      return sendJson(res, 200, {
        ok: true,
        token,
        user,
        expiresAt,
      });
    }

    // POST /api/auth/register - Verejná registrácia bežného účtu (výhradne rola USER)
    if (pathname === '/api/auth/register' && req.method === 'POST') {
      const clientIp = req.socket?.remoteAddress || 'unknown';
      if (isRateLimited(`reg:${clientIp}`, 15, 10 * 60 * 1000)) {
        return sendJson(res, 429, { error: 'Príliš veľa pokusov o registráciu. Skúste to neskôr.' });
      }
      const body = await parseJsonBody(req);
      try {
        const newUser = dbModule.registerRegularUser(body);
        const token = crypto.randomBytes(32).toString('hex');
        const expiresAt = dbModule.createSession(newUser.id, token, 30);
        return sendJson(res, 201, {
          ok: true,
          token,
          user: newUser,
          expiresAt,
        });
      } catch (err) {
        return sendJson(res, 400, { error: err.message });
      }
    }

    // POST /api/interviews/check-status - Rýchle overenie pre uchádzača bez HR/Superadmin účtu (len dátum a pozícia)
    if (pathname === '/api/interviews/check-status' && req.method === 'POST') {
      const clientIp = req.socket?.remoteAddress || 'unknown';
      if (isRateLimited(`chk:${clientIp}`, 25, 60 * 1000)) {
        return sendJson(res, 429, { error: 'Príliš veľa dopytov za minútu. Skúste to o chvíľu znova.' });
      }
      const body = await parseJsonBody(req);
      try {
        const result = dbModule.getCandidateInterviewOverview(body.email);
        return sendJson(res, 200, {
          ok: true,
          ...result,
        });
      } catch (err) {
        return sendJson(res, 400, { error: err.message });
      }
    }

    // GET /api/my-interviews - Prehľad vlastných naplánovaných pohovorov pre prihláseného bežného používateľa (USER)
    if (pathname === '/api/my-interviews' && req.method === 'GET') {
      const caller = getAuthUser(req);
      if (!caller) {
        return sendJson(res, 401, { error: 'Pre zobrazenie pohovorov sa musíte prihlásiť.' });
      }
      try {
        const result = dbModule.getCandidateInterviewOverview(caller.mail);
        return sendJson(res, 200, {
          ok: true,
          email: caller.mail,
          ...result,
        });
      } catch (err) {
        return sendJson(res, 400, { error: err.message });
      }
    }

    // GET /api/auth/me
    if (pathname === '/api/auth/me' && req.method === 'GET') {
      const user = getAuthUser(req);
      if (!user) {
        return sendJson(res, 401, { error: 'Neprihlásený používateľ alebo relácia vypršala.' });
      }
      return sendJson(res, 200, { ok: true, user });
    }

    // POST /api/auth/logout
    if (pathname === '/api/auth/logout' && req.method === 'POST') {
      const authHeader = req.headers['authorization'];
      if (authHeader) {
        const token = authHeader.replace(/^Bearer\s+/i, '').trim();
        dbModule.deleteSession(token);
      }
      return sendJson(res, 200, { ok: true });
    }

    // ---- LIVE DATABASE INSPECTOR API ----
    // GET /api/db/live - Vráti stav podľa roly (iba HR_ADMIN alebo SUPERADMIN; plný snapshot iba pre SUPERADMINA)
    if (pathname === '/api/db/live' && req.method === 'GET') {
      const caller = getAuthUser(req);
      if (!caller) {
        return sendJson(res, 401, { error: 'Pre prístup k prehľadu pohovorov sa musíte prihlásiť.' });
      }
      if (!isStaffUser(caller)) {
        return sendJson(res, 403, { error: 'Prístup do HR správy pohovorov je vyhradený iba pre roly HR_ADMIN a SUPERADMIN.' });
      }
      if (caller.ures_tag === 'SUPERADMIN') {
        const snapshot = dbModule.getLiveDatabaseSnapshot();
        return sendJson(res, 200, snapshot);
      }

      const myInterviews = dbModule.getInterviewsByHr(caller.id);
      const vyhodnotenie = dbModule.getAllVyhodnotenia();
      const safeColleagues = dbModule.getAllHrAdmins().map(h => ({
        id: h.user_id,
        username: h.username,
        meno: h.meno,
        priezvisko: h.priezvisko,
        mail: h.mail,
        ures_tag: h.ures_tag,
      }));
      const todayStr = new Date().toISOString().substring(0, 10);
      const myToday = myInterviews.filter(i => i.datum && i.datum.startsWith(todayStr)).length;
      return sendJson(res, 200, {
        scoped: true,
        tables: {
          users: safeColleagues,
          hr_admin: [],
          interview: myInterviews,
          vyhodnotenie,
          interview_analyza: [],
          audit_logs: [],
        },
        stats: {
          totalUsers: myInterviews.length,
          totalHrAdmins: myToday,
          totalInterviews: myInterviews.length,
          postupili: myInterviews.filter(i => i.vyhodnotenie === 'postupil').length,
          nepostupili: myInterviews.filter(i => i.vyhodnotenie === 'nepostupil').length,
          rozpracovane: myInterviews.filter(i => i.vyhodnotenie === 'rozpracovane').length,
          neprebehlo: myInterviews.filter(i => i.vyhodnotenie === 'neprebehlo').length,
          dbSize: '',
          timestamp: new Date().toISOString(),
        },
      });
    }

    // ---- POUŽÍVATELIA (users) ----
    // GET /api/users - Zoznam používateľov (len pre SUPERADMINA)
    if (pathname === '/api/users' && req.method === 'GET') {
      const caller = getAuthUser(req);
      if (!caller) {
        return sendJson(res, 401, { error: 'Pre zobrazenie používateľov sa musíte prihlásiť.' });
      }
      if (caller.ures_tag !== 'SUPERADMIN') {
        return sendJson(res, 403, { error: 'Iba používateľ s rolou SUPERADMIN má prístup k správe používateľov.' });
      }
      const users = dbModule.getAllUsers();
      return sendJson(res, 200, users);
    }

    // POST /api/users - Vytvorenie nového HR alebo Superadmina (len pre Superadmina)
    if (pathname === '/api/users' && req.method === 'POST') {
      const caller = getAuthUser(req);
      if (!caller) {
        return sendJson(res, 401, { error: 'Pre vytvorenie používateľa musíte byť prihlásený.' });
      }
      if (caller.ures_tag !== 'SUPERADMIN') {
        return sendJson(res, 403, { error: 'Iba používateľ s rolou SUPERADMIN má právo vytvárať nových používateľov!' });
      }
      const body = await parseJsonBody(req);
      try {
        const newUser = dbModule.createUser(body, caller.username);
        return sendJson(res, 201, { ok: true, user: newUser });
      } catch (err) {
        return sendJson(res, 400, { error: err.message });
      }
    }

    // DELETE /api/users/:id - Odstránenie používateľa (len pre Superadmina)
    if (pathname.startsWith('/api/users/') && req.method === 'DELETE') {
      const caller = getAuthUser(req);
      if (!caller) {
        return sendJson(res, 401, { error: 'Pre zmazanie používateľa musíte byť prihlásený.' });
      }
      if (caller.ures_tag !== 'SUPERADMIN') {
        return sendJson(res, 403, { error: 'Iba používateľ s rolou SUPERADMIN má právo odstrániť iného používateľa!' });
      }
      const userId = parseInt(pathname.split('/api/users/')[1]);
      try {
        dbModule.deleteUser(userId, caller.username);
        return sendJson(res, 200, { ok: true });
      } catch (err) {
        return sendJson(res, 400, { error: err.message });
      }
    }

    // ---- HR ADMINI (hr_admin) ----
    // GET /api/hr-admins
    if (pathname === '/api/hr-admins' && req.method === 'GET') {
      const caller = getAuthUser(req);
      if (!caller) {
        return sendJson(res, 401, { error: 'Pre zobrazenie zoznamu HR administrátorov sa musíte prihlásiť.' });
      }
      if (!isStaffUser(caller)) {
        return sendJson(res, 403, { error: 'Prístup je vyhradený iba pre HR alebo Superadmina.' });
      }
      const hrList = dbModule.getAllHrAdmins();
      return sendJson(res, 200, hrList);
    }

    // ---- VYHODNOTENIE ENUM (vyhodnotenie) ----
    // GET /api/vyhodnotenia
    if (pathname === '/api/vyhodnotenia' && req.method === 'GET') {
      const list = dbModule.getAllVyhodnotenia();
      return sendJson(res, 200, list);
    }

    // ---- POHOVORY (interview & meetings) ----
    // GET /api/meetings/:roomId/participant - Zistenie identity prihláseného HR alebo pozvaného účastníka z e-mailu
    if (pathname.match(/^\/api\/meetings\/[^/]+\/participant$/) && req.method === 'GET') {
      const rawRoom = pathname.split('/api/meetings/')[1].replace(/\/participant$/, '');
      const roomId = decodeURIComponent(rawRoom).trim();
      const authUser = getAuthUser(req);
      const inviteeEmail = url.searchParams.get('invitee') || '';
      const autoJoin = url.searchParams.get('autojoin') === '1';

      const resolved = dbModule.resolveMeetingParticipant(roomId, {
        authUser,
        inviteeEmail,
        autoJoin,
      });
      return sendJson(res, 200, resolved);
    }

    // ---- NAHRÁVANIE POHOVOROV & PREZENCIA (modules/recording_routes.js) ----
    const recordingHandled = await handleRecordingRoutes({
      req,
      res,
      pathname,
      url,
      getAuthUser,
      sendJson,
      parseJsonBody,
      parseRawBody,
      recordingManager,
      dbModule,
    });
    if (recordingHandled) return;

    // GET /api/interviews alebo /api/meetings
    if ((pathname === '/api/interviews' || pathname === '/api/meetings') && req.method === 'GET') {
      const caller = getAuthUser(req);
      if (!caller) {
        return sendJson(res, 401, { error: 'Pre zobrazenie zoznamu pohovorov sa musíte prihlásiť.' });
      }
      if (!isStaffUser(caller)) {
        return sendJson(res, 403, { error: 'Bežný používateľ nemá prístup k internému zoznamu pohovorov. Použite /api/my-interviews.' });
      }
      const mine = url.searchParams.get('mine');
      const hrIdParam = url.searchParams.get('hr_id');

      let list;
      if (caller.ures_tag !== 'SUPERADMIN') {
        list = dbModule.getInterviewsByHr(caller.id);
      } else if (mine === '1' || mine === 'true') {
        list = dbModule.getInterviewsByHr(caller.id);
      } else if (hrIdParam) {
        list = dbModule.getInterviewsByHr(parseInt(hrIdParam));
      } else {
        list = dbModule.getAllInterviews();
      }

      const mapped = list.map(item => ({
        ...item,
        title: item.titul_pozicia,
        hrName: item.meno_hr,
        meetingUrl: item.link_meeting,
        createdAt: item.created_at,
      }));
      return sendJson(res, 200, mapped);
    }

    // POST /api/interviews alebo /api/meetings - Vytvoriť pohovor
    if ((pathname === '/api/interviews' || pathname === '/api/meetings') && req.method === 'POST') {
      const caller = getAuthUser(req);
      if (!caller) {
        return sendJson(res, 401, { error: 'Pre vytvorenie pohovoru sa musíte prihlásiť ako HR alebo Superadmin.' });
      }
      if (!isStaffUser(caller)) {
        return sendJson(res, 403, { error: 'Iba HR personalista alebo Superadmin môže plánovať nové pohovory.' });
      }
      const body = await parseJsonBody(req);

      const roomId = body.roomId || body.room_id || generateRoomId();
      const protocol = isHttps ? 'https' : 'http';
      const host = resolveMeetingHost(req);
      const link_meeting = body.link_meeting || `${protocol}://${host}/meeting/${roomId}`;

      // PRIRAĎOVANIE HR:
      // Iba SUPERADMIN môže priraďovať, kto bude ako HR na pohovore.
      // HR admin si nemôže meniť kto tam bude, ale je nastavený automaticky na seba!
      let hr_id;
      if (caller.ures_tag === 'SUPERADMIN') {
        if (body.hr_id) {
          hr_id = parseInt(body.hr_id);
        } else {
          const allUsers = dbModule.getAllUsers();
          hr_id = allUsers[0]?.id || caller.id || 1;
        }
      } else {
        // Pre HR_ADMIN sa ignoruje akékoľvek poslané hr_id a nastaví sa automaticky na prihláseného HR
        hr_id = caller.id;
      }

      const rawDatum = body.datum || body.date;
      if (!rawDatum) {
        return sendJson(res, 400, { error: 'Zadajte termín pohovoru (dátum a čas).' });
      }

      const datum = String(rawDatum).trim().replace('T', ' ');
      const parsedDate = new Date(datum.replace(' ', 'T'));
      if (isNaN(parsedDate.getTime())) {
        return sendJson(res, 400, { error: 'Neplatný formát dátumu a času.' });
      }

      // Kontrola, aby termín pohovoru nebol nastavený do minulosti (tolerancia 60 sekúnd na odoslanie požiadavky)
      if (parsedDate.getTime() < Date.now() - 60000) {
        return sendJson(res, 400, {
          error: 'Termín pohovoru nemôže byť nastavený do minulosti. Zadajte prosím aktuálny alebo budúci dátum a čas (24-hodinový formát).'
        });
      }

      const meno_respondenta = body.meno_respondenta || body.respondentName || 'Uchádzač';
      const mail_respondenta = body.mail_respondenta || body.respondentEmail || 'uchadzac@example.com';
      const titul_pozicia = body.titul_pozicia || body.title || 'Pohovor';
      const vyhodnotenie = body.vyhodnotenie || 'neprebehlo';
      const poznamky = body.poznamky || '';
      const dalsie_maily = body.dalsie_maily || body.colleagues || '';

      try {
        const interview = dbModule.createInterview(
          {
            datum,
            hr_id,
            meno_respondenta,
            mail_respondenta,
            link_meeting,
            room_id: roomId,
            titul_pozicia,
            vyhodnotenie,
            poznamky,
            dalsie_maily,
          },
          caller.username
        );

        // Automatické okamžité odoslanie e-mailovej pozvánky uchádzačovi pri naplánovaní pohovoru
        mailer.sendInterviewConfirmation(interview).catch(mailErr => {
          console.error('[Server] Chyba pri asynchrónnom odosielaní pozvánky:', mailErr);
        });

        // Ak boli zadaní ďalší zamestnanci / teamleader, automaticky odošleme pozvánku aj im
        if (interview.dalsie_maily) {
          const colleagueEmails = dbModule.parseEmailList(interview.dalsie_maily);
          for (const cEmail of colleagueEmails) {
            mailer.sendColleagueInvitation(interview, cEmail, {
              role: 'Team Leader / Pozorovateľ',
              author: caller.username,
              note: 'Boli ste priradený ako člen tímu / pozorovateľ na tento online pohovor.',
            }).catch(colleagueErr => {
              console.error(`[Server] Chyba pri asynchrónnom odosielaní pozvánky kolegovi ${cEmail}:`, colleagueErr);
            });
          }
        }

        return sendJson(res, 201, {
          ...interview,
          roomId: interview.room_id,
          title: interview.titul_pozicia,
          hrName: interview.meno_hr,
          meetingUrl: interview.link_meeting,
          createdAt: interview.created_at,
          invitation: interview.invitation,
        });
      } catch (err) {
        return sendJson(res, 400, { error: err.message });
      }
    }

    // GET /api/interviews/:id/invitation - Získanie detailu vygenerovanej pozvánky
    if (pathname.match(/^\/api\/interviews\/\d+\/invitation$/) && req.method === 'GET') {
      const caller = getAuthUser(req);
      if (!caller) {
        return sendJson(res, 401, { error: 'Pre zobrazenie pozvánky sa musíte prihlásiť.' });
      }
      if (!isStaffUser(caller)) {
        return sendJson(res, 403, { error: 'Prístup je povolený iba pre HR alebo Superadmina.' });
      }
      const id = parseInt(pathname.split('/api/interviews/')[1].split('/')[0]);
      const interview = dbModule.getInterviewById(id);
      if (!interview) {
        return sendJson(res, 404, { error: 'Pohovor s daným ID neexistuje.' });
      }
      if (!canManageInterview(caller, interview)) {
        return sendJson(res, 403, { error: 'Nemáte oprávnenie zobraziť pozvánku tohto pohovoru.' });
      }
      const invitation = dbModule.generateInterviewInvitation(interview);
      return sendJson(res, 200, { ok: true, interview, invitation });
    }

    // GET /api/interviews/:id/ics - Stiahnutie iCalendar (.ics) súboru pre kalendár
    if (pathname.match(/^\/api\/interviews\/\d+\/ics$/) && req.method === 'GET') {
      const id = parseInt(pathname.split('/api/interviews/')[1].split('/')[0]);
      const interview = dbModule.getInterviewById(id);
      if (!interview) {
        return sendJson(res, 404, { error: 'Pohovor s daným ID neexistuje.' });
      }
      const ics = dbModule.generateIcsContent(interview);
      res.writeHead(200, {
        'Content-Type': 'text/calendar; charset=utf-8',
        'Content-Disposition': `attachment; filename="pohovor-${interview.room_id || id}.ics"`,
        'Access-Control-Allow-Origin': '*',
      });
      return res.end(ics);
    }

    // POST /api/interviews/:id/resend-invitation - Opätovné odoslanie pozvánky uchádzačovi
    if (pathname.match(/^\/api\/interviews\/\d+\/resend-invitation$/) && req.method === 'POST') {
      const caller = getAuthUser(req);
      if (!caller) {
        return sendJson(res, 401, { error: 'Pre odoslanie pozvánky sa musíte prihlásiť.' });
      }
      if (!isStaffUser(caller)) {
        return sendJson(res, 403, { error: 'Prístup je povolený iba pre HR alebo Superadmina.' });
      }
      const id = parseInt(pathname.split('/api/interviews/')[1].split('/')[0]);
      const interview = dbModule.getInterviewById(id);
      if (!interview) {
        return sendJson(res, 404, { error: 'Pohovor neexistuje.' });
      }
      if (!canManageInterview(caller, interview)) {
        return sendJson(res, 403, { error: 'Nemáte oprávnenie odoslať pozvánku k tomuto pohovoru.' });
      }
      const invitation = dbModule.generateInterviewInvitation(interview);

      // Skutočné odoslanie emailu cez SMTP
      const sendResult = await mailer.sendInterviewConfirmation(interview);

      return sendJson(res, 200, {
        ok: true,
        message: sendResult.ok ? 'Pozvánka bola úspešne odoslaná na e-mail uchádzača.' : `Pozvánka vygenerovaná, ale odoslanie zlyhalo: ${sendResult.error}`,
        invitation,
        emailSent: sendResult.ok,
        emailError: sendResult.error || null,
      });
    }

    // POST /api/interviews/:id/send-reminder - Manuálne odoslanie pripomienky na pohovor
    if (pathname.match(/^\/api\/interviews\/\d+\/send-reminder$/) && req.method === 'POST') {
      const caller = getAuthUser(req);
      if (!caller) {
        return sendJson(res, 401, { error: 'Pre odoslanie pripomienky sa musíte prihlásiť.' });
      }
      if (!isStaffUser(caller)) {
        return sendJson(res, 403, { error: 'Prístup je povolený iba pre HR alebo Superadmina.' });
      }
      const id = parseInt(pathname.split('/api/interviews/')[1].split('/')[0]);
      const interview = dbModule.getInterviewById(id);
      if (!interview) {
        return sendJson(res, 404, { error: 'Pohovor neexistuje.' });
      }
      if (!canManageInterview(caller, interview)) {
        return sendJson(res, 403, { error: 'Nemáte oprávnenie odoslať pripomienku k tomuto pohovoru.' });
      }

      const sendResult = await mailer.sendInterviewReminder(interview);
      if (sendResult.ok) {
        dbModule.markReminderSent(id, caller.username);
        return sendJson(res, 200, {
          ok: true,
          message: `Pripomienka na pohovor o ${sendResult.reminderTime} bola úspešne odoslaná na e-mail ${interview.mail_respondenta}.`,
          time: sendResult.reminderTime,
        });
      } else {
        return sendJson(res, 500, {
          ok: false,
          error: `Zlyhalo odoslanie pripomienky: ${sendResult.error}`,
        });
      }
    }

    // POST /api/interviews/:id/invite-colleague - Odoslanie pozvánky na pohovor ďalšiemu zamestnancovi / teamleaderovi
    if (pathname.match(/^\/api\/interviews\/\d+\/invite-colleague$/) && req.method === 'POST') {
      const caller = getAuthUser(req);
      if (!caller) {
        return sendJson(res, 401, { error: 'Pre pozvanie kolegu sa musíte prihlásiť.' });
      }
      if (!isStaffUser(caller)) {
        return sendJson(res, 403, { error: 'Prístup je povolený iba pre HR alebo Superadmina.' });
      }
      const id = parseInt(pathname.split('/api/interviews/')[1].split('/')[0], 10);
      const interview = dbModule.getInterviewById(id);
      if (!interview) {
        return sendJson(res, 404, { error: 'Pohovor neexistuje.' });
      }

      if (!canManageInterview(caller, interview)) {
        return sendJson(res, 403, { error: 'Nemáte oprávnenie posielať pozvánky k tomuto pohovoru. Môžete upravovať iba svoje vlastné pohovory.' });
      }

      const body = await parseJsonBody(req);
      const rawEmails = body.emails || body.email || '';
      const emailList = dbModule.parseEmailList(rawEmails);

      if (emailList.length === 0) {
        return sendJson(res, 400, { error: 'Zadajte aspoň jednu platnú e-mailovú adresu zamestnanca (napr. teamleader@firma.sk).' });
      }

      // Kontrola: Nemôžete pozvať samého seba
      let callerMail = (caller.mail || '').trim().toLowerCase();
      if (!callerMail && (caller.id || caller.username)) {
        const allUsers = dbModule.getAllUsers();
        const found = allUsers.find(u => (caller.id && u.id === caller.id) || (caller.username && u.username === caller.username));
        if (found && found.mail) callerMail = found.mail.trim().toLowerCase();
      }

      if (callerMail && emailList.some(email => email.toLowerCase() === callerMail)) {
        return sendJson(res, 400, {
          ok: false,
          error: 'Nemôžete pozvať samého seba na pohovor.'
        });
      }

      // Kontrola: Nemôžete pozvať kandidáta ako kolegu
      if (interview.mail_respondenta && emailList.some(email => email.toLowerCase() === interview.mail_respondenta.trim().toLowerCase())) {
        return sendJson(res, 400, {
          ok: false,
          error: 'Zadaná e-mailová adresa patrí uchádzačovi. Uchádzač dostáva pozvánku automaticky.'
        });
      }

      const note = body.note || body.poznamka || 'Účasť na online výberovom pohovore (počúvanie a sledovanie reakcií kandidáta)';
      const role = body.role || 'Pozorovateľ / Člen tímu';
      const saveToInterview = body.saveToInterview !== false;

      const sentTo = [];
      const errors = [];

      for (const recipientEmail of emailList) {
        try {
          const mailRes = await mailer.sendColleagueInvitation(interview, recipientEmail, {
            note,
            role,
            author: caller.username,
          });
          if (mailRes.ok) {
            sentTo.push(recipientEmail);
          } else {
            errors.push(`${recipientEmail}: ${mailRes.error || 'Chyba odoslania'}`);
          }
        } catch (mErr) {
          errors.push(`${recipientEmail}: ${mErr.message}`);
        }
      }

      let updatedInterview = interview;
      if (saveToInterview && sentTo.length > 0) {
        dbModule.addInterviewColleague(id, sentTo, caller.username);
        updatedInterview = dbModule.getInterviewById(id);
      }

      if (sentTo.length === 0 && errors.length > 0) {
        return sendJson(res, 500, {
          ok: false,
          error: `Nepodarilo sa odoslať pozvánku: ${errors.join('; ')}`,
        });
      }

      return sendJson(res, 200, {
        ok: true,
        sentTo,
        errors: errors.length > 0 ? errors : undefined,
        message: `Pozvánka na online pohovor bola úspešne odoslaná ${sentTo.length} zamestnancovi / zamestnancom: ${sentTo.join(', ')}.`,
        interview: updatedInterview,
      });
    }

    // POST /api/interviews/:id/reschedule - Presun pohovoru na iný dátum alebo čas
    if (pathname.match(/^\/api\/interviews\/\d+\/reschedule$/) && req.method === 'POST') {
      const caller = getAuthUser(req);
      if (!caller) {
        return sendJson(res, 401, { error: 'Pre presun termínu sa musíte prihlásiť.' });
      }
      if (!isStaffUser(caller)) {
        return sendJson(res, 403, { error: 'Prístup je povolený iba pre HR alebo Superadmina.' });
      }
      const id = parseInt(pathname.split('/api/interviews/')[1].split('/')[0], 10);
      const interview = dbModule.getInterviewById(id);
      if (!interview) {
        return sendJson(res, 404, { error: 'Pohovor neexistuje.' });
      }

      if (!canManageInterview(caller, interview)) {
        return sendJson(res, 403, { error: 'Nemáte oprávnenie presunúť tento pohovor. Môžete upravovať iba svoje vlastné pohovory.' });
      }

      const body = await parseJsonBody(req);
      const { datum, reason, notifyCandidate } = body;
      if (!datum) {
        return sendJson(res, 400, { error: 'Zadajte nový dátum a čas pohovoru.' });
      }

      const cleanDatum = String(datum).trim().replace('T', ' ');
      const parsedDate = new Date(cleanDatum.replace(' ', 'T'));
      if (isNaN(parsedDate.getTime())) {
        return sendJson(res, 400, { error: 'Neplatný formát dátumu a času.' });
      }

      // Kontrola, aby nový termín nebol v minulosti
      if (parsedDate.getTime() < Date.now() - 60000) {
        return sendJson(res, 400, {
          error: 'Nový termín pohovoru nemôže byť v minulosti. Zadajte prosím aktuálny alebo budúci dátum a čas (24-hodinový formát).'
        });
      }

      try {
        const updated = dbModule.rescheduleInterview(id, cleanDatum, caller.username);
        let emailResult = { ok: false };
        if (notifyCandidate !== false) {
          emailResult = await mailer.sendInterviewRescheduled(updated, updated.oldDatum, reason || '');
        }

        return sendJson(res, 200, {
          ok: true,
          interview: updated,
          emailSent: emailResult.ok,
          emailError: emailResult.error || null,
          message: `Pohovor bol úspešne presunutý na termín ${updated.datum}.${emailResult.ok ? ' Uchádzačovi bol odoslaný aktualizovaný e-mail s novým .ics kalendárom.' : ''}`,
        });
      } catch (err) {
        return sendJson(res, 400, { error: err.message });
      }
    }

    // POST /api/interviews/:id/cancel - Zrušenie pohovoru
    if (pathname.match(/^\/api\/interviews\/\d+\/cancel$/) && req.method === 'POST') {
      const caller = getAuthUser(req);
      if (!caller) {
        return sendJson(res, 401, { error: 'Pre zrušenie pohovoru sa musíte prihlásiť.' });
      }
      if (!isStaffUser(caller)) {
        return sendJson(res, 403, { error: 'Prístup je povolený iba pre HR alebo Superadmina.' });
      }
      const id = parseInt(pathname.split('/api/interviews/')[1].split('/')[0], 10);
      const interview = dbModule.getInterviewById(id);
      if (!interview) {
        return sendJson(res, 404, { error: 'Pohovor neexistuje.' });
      }

      if (!canManageInterview(caller, interview)) {
        return sendJson(res, 403, { error: 'Nemáte oprávnenie zrušiť tento pohovor. Môžete rušiť iba svoje vlastné pohovory.' });
      }

      const body = await parseJsonBody(req);
      const { reason, notifyCandidate } = body;

      try {
        const cancelled = dbModule.cancelInterview(id, caller.username, reason || '');
        let emailResult = { ok: false };
        if (notifyCandidate !== false) {
          emailResult = await mailer.sendInterviewCancelled(cancelled, reason || '');
        }

        return sendJson(res, 200, {
          ok: true,
          interview: cancelled,
          emailSent: emailResult.ok,
          emailError: emailResult.error || null,
          message: `Pohovor #${id} bol úspešne zrušený.${emailResult.ok ? ' Uchádzačovi bol odoslaný e-mail o zrušení pohovoru.' : ''}`,
        });
      } catch (err) {
        return sendJson(res, 400, { error: err.message });
      }
    }

    // GET /api/email/status - Overenie stavu e-mailovej konfigurácie a SMTP (len SUPERADMIN)
    if (pathname === '/api/email/status' && req.method === 'GET') {
      const caller = getAuthUser(req);
      if (!caller) {
        return sendJson(res, 401, { error: 'Pre prístup k nastaveniam systému sa musíte prihlásiť.' });
      }
      if (caller.ures_tag !== 'SUPERADMIN') {
        return sendJson(res, 403, { error: 'Iba SUPERADMIN má prístup k nastaveniam SMTP.' });
      }
      const cfg = mailer.getEmailConfig();
      const smtpVerify = await mailer.verifySmtp();
      return sendJson(res, 200, {
        ok: true,
        user: cfg.user,
        host: cfg.host,
        port: cfg.port,
        secure: cfg.secure,
        smtp: smtpVerify,
      });
    }

    // POST /api/email/test - Odoslanie testovacieho emailu (len SUPERADMIN)
    if (pathname === '/api/email/test' && req.method === 'POST') {
      const caller = getAuthUser(req);
      if (!caller) {
        return sendJson(res, 401, { error: 'Pre odoslanie testovacieho e-mailu sa musíte prihlásiť.' });
      }
      if (caller.ures_tag !== 'SUPERADMIN') {
        return sendJson(res, 403, { error: 'Iba SUPERADMIN môže spustiť test SMTP.' });
      }
      const body = await parseJsonBody(req);
      const recipient = body.to || body.recipient;
      const testResult = await mailer.sendTestEmail(recipient);
      if (testResult.ok) {
        return sendJson(res, 200, { ok: true, message: `Testovací e-mail úspešne odoslaný na ${testResult.to}` });
      } else {
        return sendJson(res, 500, { ok: false, error: testResult.error });
      }
    }

    // POST /api/email/config - Uloženie nového hesla / odosielateľa (len SUPERADMIN)
    if (pathname === '/api/email/config' && req.method === 'POST') {
      const caller = getAuthUser(req);
      if (!caller) {
        return sendJson(res, 401, { error: 'Pre zmenu SMTP konfigurácie sa musíte prihlásiť.' });
      }
      if (caller.ures_tag !== 'SUPERADMIN') {
        return sendJson(res, 403, { error: 'Iba SUPERADMIN môže upravovať konfiguráciu SMTP.' });
      }
      const body = await parseJsonBody(req);
      if (!body.pass && !body.user) {
        return sendJson(res, 400, { error: 'Zadajte heslo (App Password) alebo email.' });
      }

      const updated = mailer.updateEmailConfig({ user: body.user, pass: body.pass });
      const verifyResult = await mailer.verifySmtp();

      dbModule.logAudit(
        'EMAIL_KONFIGURACIA_ZMENENA',
        caller.username,
        `Zmenené nastavenia odosielateľa e-mailov (${updated.user}). Výsledok overenia SMTP: ${verifyResult.ok ? 'ÚSPEŠNÉ' : verifyResult.error}`
      );

      return sendJson(res, 200, {
        ok: true,
        user: updated.user,
        smtp: verifyResult,
        message: verifyResult.ok
          ? 'Heslo aplikácie bolo úspešne uložené a overené s Google SMTP!'
          : `Heslo bolo uložené, ale Google hlási: ${verifyResult.error}`,
      });
    }

    // PATCH /api/interviews/:id/vyhodnotenie - Zmena statusu vyhodnotenia
    if (pathname.match(/^\/api\/interviews\/\d+\/vyhodnotenie$/) && req.method === 'PATCH') {
      const caller = getAuthUser(req);
      if (!caller) {
        return sendJson(res, 401, { error: 'Pre úpravu vyhodnotenia sa musíte prihlásiť.' });
      }
      if (!isStaffUser(caller)) {
        return sendJson(res, 403, { error: 'Prístup je povolený iba pre HR alebo Superadmina.' });
      }
      const id = parseInt(pathname.split('/api/interviews/')[1].split('/')[0], 10);
      const interview = dbModule.getInterviewById(id);
      if (interview && !canManageInterview(caller, interview)) {
        return sendJson(res, 403, { error: 'Nemáte oprávnenie upravovať vyhodnotenie tohto pohovoru.' });
      }

      const { vyhodnotenie } = await parseJsonBody(req);
      try {
        dbModule.updateInterviewEvaluation(id, vyhodnotenie, caller.username);
        return sendJson(res, 200, { ok: true, id, vyhodnotenie });
      } catch (err) {
        return sendJson(res, 400, { error: err.message });
      }
    }

    // PATCH /api/interviews/:id/notes - Úprava poznámok k pohovoru
    if (pathname.match(/^\/api\/interviews\/\d+\/notes$/) && req.method === 'PATCH') {
      const caller = getAuthUser(req);
      if (!caller || (caller.ures_tag !== 'SUPERADMIN' && caller.ures_tag !== 'HR_ADMIN')) {
        return sendJson(res, 401, { error: 'Pre úpravu poznámok sa musíte prihlásiť ako HR alebo Superadmin.' });
      }
      const id = parseInt(pathname.split('/api/interviews/')[1].split('/')[0], 10);
      const interview = dbModule.getInterviewById(id);
      if (!interview) {
        return sendJson(res, 404, { error: 'Pohovor neexistuje.' });
      }
      if (!canManageInterview(caller, interview)) {
        return sendJson(res, 403, { error: 'Nemáte oprávnenie upravovať poznámky tohto pohovoru.' });
      }
      const { poznamky } = await parseJsonBody(req);
      const updated = dbModule.updateInterviewNotes(id, poznamky, caller.username);
      return sendJson(res, 200, { ok: true, interview: updated });
    }

    // DELETE /api/interviews/:id alebo /api/meetings/:id
    if (
      (pathname.startsWith('/api/interviews/') || pathname.startsWith('/api/meetings/')) &&
      req.method === 'DELETE'
    ) {
      const caller = getAuthUser(req);
      if (!caller) {
        return sendJson(res, 401, { error: 'Pre zmazanie pohovoru sa musíte prihlásiť.' });
      }
      if (!isStaffUser(caller)) {
        return sendJson(res, 403, { error: 'Prístup je povolený iba pre HR alebo Superadmina.' });
      }
      const rawId = pathname.replace(/^\/api\/(interviews|meetings)\//, '');
      const numId = parseInt(rawId);
      const targetId = isNaN(numId) ? rawId : numId;

      const interview = dbModule.getInterviewById(targetId);
      if (interview && !canManageInterview(caller, interview)) {
        return sendJson(res, 403, { error: 'Nemáte oprávnenie vymazať tento pohovor.' });
      }

      dbModule.deleteInterview(targetId, caller.username);
      return sendJson(res, 200, { ok: true });
    }

    // ---- STRÁNKY ----

    // Meeting stránka: /meeting/:roomId
    if (pathname.startsWith('/meeting/')) {
      const roomId = decodeURIComponent(pathname.split('/meeting/')[1] || '').split('/')[0].trim();
      if (roomId && !isAutomatedProbeRequest(req)) {
        const existing = dbModule.getInterviewByRoomId(roomId);
        if (!existing) {
          const adminUser = dbModule.getAllUsers()[0];
          const protocol = isHttps ? 'https' : 'http';
          const host = resolveMeetingHost(req);
          const link_meeting = `${protocol}://${host}/meeting/${roomId}`;
          try {
            dbModule.createInterview(
              {
                datum: new Date().toISOString().replace('T', ' ').substring(0, 16),
                hr_id: adminUser.id,
                meno_respondenta: 'Kandidát',
                mail_respondenta: 'kandidat@example.com',
                link_meeting,
                room_id: roomId,
                titul_pozicia: 'Priamy pohovor',
                vyhodnotenie: 'rozpracovane',
                poznamky: 'Vytvorené priamym vstupom cez link',
              },
              'SYSTEM'
            );
          } catch (e) {
            // Ignorujeme, ak už bol medzitým vytvorený
          }
        }
      }
      return serveFile(res, path.join(__dirname, 'meeting.html'));
    }

    // Detail pohovoru & nahrávka: /interview/:id
    if (pathname.match(/^\/interview\/\d+\/?$/)) {
      return serveFile(res, path.join(__dirname, 'interview_detail.html'));
    }

    // Podstránka vstupu do pohovoru: /join-interview (aj aliasy /join, /join_interview.html)
    if (
      pathname === '/join-interview'
      || pathname === '/join-interview/'
      || pathname === '/join'
      || pathname === '/join_interview.html'
    ) {
      return serveFile(res, path.join(__dirname, 'join_interview.html'));
    }

    // Podstránka O nás: /o-nas
    if (pathname === '/o-nas' || pathname === '/o-nas/') {
      return serveFile(res, path.join(__dirname, 'o_nas.html'));
    }

    // Sekcia Pohovory: /pohovory (aj spätná kompatibilita /admin)
    if (
      pathname === '/pohovory'
      || pathname === '/pohovory/'
      || pathname === '/admin'
      || pathname === '/admin/'
    ) {
      return serveFile(res, path.join(__dirname, 'admin.html'));
    }

    // Hlavná reprezentatívna stránka (ak príde starý query ?code=..., presmeruje na /join-interview)
    if (pathname === '/' || pathname === '/index.html') {
      const legacyCode = url.searchParams.get('code') || url.searchParams.get('meeting');
      if (legacyCode) {
        res.writeHead(302, { Location: `/join-interview?code=${encodeURIComponent(legacyCode)}` });
        return res.end();
      }
      return serveFile(res, path.join(__dirname, 'index.html'));
    }

    // Statické súbory (s blokovaním súkromných priečinkov nahrávok a backend modulov)
    const safePath = path.normalize(pathname).replace(/^(\.\.[/\\])+/, '');
    const normalizedRel = safePath.replace(/^[\\/]+/, '').replace(/\\/g, '/').toLowerCase();
    if (
      normalizedRel.startsWith('recording/')
      || normalizedRel === 'recording'
      || normalizedRel.startsWith('modules/')
      || normalizedRel.startsWith('ssl/')
      || normalizedRel === '.env'
      || normalizedRel === 'config.json'
    ) {
      res.writeHead(403);
      return res.end('Forbidden');
    }

    const filePath = path.join(__dirname, safePath);

    if (!filePath.startsWith(__dirname)) {
      res.writeHead(403);
      return res.end('Forbidden');
    }

    serveFile(res, filePath);
  } catch (err) {
    console.error('Chyba požiadavky:', err);
    sendJson(res, 500, { error: 'Interná chyba servera: ' + err.message });
  }
}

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
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';
    res.writeHead(200, {
      'Content-Type': contentType,
      'Cache-Control': 'no-cache',
    });
    res.end(data);
  });
}

// =============================================================================
// Spustenie servera
// =============================================================================

let server;
let isHttps = false;

if (fs.existsSync(SSL_KEY_PATH) && fs.existsSync(SSL_CERT_PATH)) {
  const options = {
    key: fs.readFileSync(SSL_KEY_PATH),
    cert: fs.readFileSync(SSL_CERT_PATH),
  };
  const httpsServer = https.createServer(options, handleRequest);
  isHttps = true;

  // HTTP fallback / redirect server: ak používateľ zadá http:// namiesto https://
  const httpServer = http.createServer((req, res) => {
    const rawHost = req.headers.host || HOST;
    const host = rawHost.split(':')[0];
    const target = `https://${host}:${PORT}${req.url}`;
    res.writeHead(302, {
      'Location': target,
      'Content-Type': 'text/html; charset=utf-8'
    });
    res.end(`<!DOCTYPE html><html><head><meta http-equiv="refresh" content="0;url=${target}"></head><body>Presmerovanie na zabezpečenú verziu: <a href="${target}">${target}</a></body></html>`);
  });

  // Inteligentný TCP multiplexer: deteguje TLS handshake (0x16) vs bežný HTTP request
  server = net.createServer(socket => {
    socket.on('error', () => { });
    socket.once('data', chunk => {
      if (!chunk || chunk.length === 0) return;
      socket.pause();
      socket.unshift(chunk);
      if (chunk[0] === 0x16) {
        httpsServer.emit('connection', socket);
      } else {
        httpServer.emit('connection', socket);
      }
      process.nextTick(() => socket.resume());
    });
  });
} else {
  server = http.createServer(handleRequest);
  console.log('⚠️  SSL certifikáty nenájdené, server beží v HTTP móde');
}

server.listen(PORT, '0.0.0.0', () => {
  const protocol = isHttps ? 'https' : 'http';
  const emailCfg = mailer.getEmailConfig();
  console.log(`
╔══════════════════════════════════════════════════════════╗
║  Analýza Online Pohovorov - Server & SQLite DB           ║
║  ${protocol}://0.0.0.0:${PORT}                                  ║
║  (Automatický redirect HTTP -> HTTPS aktívny)            ║
║                                                          ║
║  E-mail & Pripomienky:                                   ║
║    Odosielateľ: ${emailCfg.user.padEnd(41)}║
║    SMTP Server: ${(emailCfg.host + ':' + emailCfg.port).padEnd(41)}║
║    Pripomienky: Automatické (1 deň pred pohovorom)       ║
║                                                          ║
║  Stránky:                                                ║
║    /           - Hlavná stránka                          ║
║    /pohovory   - Pohovory (overenie uchádzača & HR správa) ║
║    /meeting/:id - Meeting stránka s Jitsi + eye-tracking ║
║                                                          ║
║  Databáza:                                               ║
║    Umiestnenie: ../database/pohovory.db                  ║
║    Predvolený účet: admin / admin (SUPERADMIN)           ║
╚══════════════════════════════════════════════════════════╝
  `);

  // Spustenie automatického plánovača pripomienok (deň pred pohovorom)
  reminderCron.startReminderScheduler(60000);

  // Pravidelná kontrola termínov a prezenčných stavov pre automatické nahrávanie
  setInterval(() => recordingManager.tickAllRooms(), 1000);
});

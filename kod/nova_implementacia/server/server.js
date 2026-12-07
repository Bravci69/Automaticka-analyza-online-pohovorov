// =============================================================================
// Server pre Automatickú analýzu online pohovorov s SQLite databázou
// Bakalárska práca - FIIT STU Bratislava | Jakub Chmura
// =============================================================================

const https = require('node:https');
const http = require('node:http');
const net = require('node:net');
const fs = require('node:fs');
const path = require('node:path');

const dbModule = require('../database/db');
const mailer = require('./modules/mailer');
const reminderCron = require('./modules/reminder_cron');
const { createRecordingManager } = require('./modules/recording_manager');
const { handleRecordingRoutes } = require('./modules/recording_routes');

const { sendJson, parseJsonBody, parseRawBody, getAuthUser } = require('./routes/http_utils');
const { handleAuthRoutes } = require('./routes/auth_routes');
const { handleAdminRoutes } = require('./routes/admin_routes');
const { handleInterviewRoutes } = require('./routes/interview_routes');
const { handlePageRoutes } = require('./routes/page_routes');

dbModule.initDatabase();
const recordingManager = createRecordingManager({ dbModule });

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
    } catch (_) {}
  }
  return {};
}

const config = loadConfig();
const HOST = config.host || process.env.HOST || 'host2.fxcomputers.net';
const PORT = parseInt(config.port || process.env.PORT || 13191, 10);
console.log(`[Config] Konfigurácia načítaná z: ${loadedConfigPath || 'predvolené'}`);
console.log(`[Config] HOST: ${HOST}, PORT: ${PORT}`);

const localKeyPath = path.join(__dirname, 'ssl', 'server.key');
const localCertPath = path.join(__dirname, 'ssl', 'server.crt');
const configKeyPath = config.ssl?.key ? (path.isAbsolute(config.ssl.key) ? config.ssl.key : path.join(__dirname, config.ssl.key)) : null;
const configCertPath = config.ssl?.cert ? (path.isAbsolute(config.ssl.cert) ? config.ssl.cert : path.join(__dirname, config.ssl.cert)) : null;
const SSL_KEY_PATH = process.env.SSL_KEY_PATH || (configKeyPath && fs.existsSync(configKeyPath) ? configKeyPath : (fs.existsSync(localKeyPath) ? localKeyPath : `C:/ProgramData/caddy/storage/certificates/local/${HOST}/${HOST}.key`));
const SSL_CERT_PATH = process.env.SSL_CERT_PATH || (configCertPath && fs.existsSync(configCertPath) ? configCertPath : (fs.existsSync(localCertPath) ? localCertPath : `C:/ProgramData/caddy/storage/certificates/local/${HOST}/${HOST}.crt`));

const sseClients = new Set();
dbModule.dbEvents.on('change', eventData => {
  const payload = `data: ${JSON.stringify(eventData)}\n\n`;
  for (const client of sseClients) {
    try {
      client.write(payload);
    } catch (_) {
      sseClients.delete(client);
    }
  }
});

let isHttps = false;

async function handleRequest(req, res) {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const pathname = url.pathname;

  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    });
    return res.end();
  }

  try {
    if (await handleAuthRoutes({ req, res, pathname, sseClients })) return;
    if (await handleAdminRoutes({ req, res, pathname })) return;
    if (await handleRecordingRoutes({ req, res, pathname, url, getAuthUser, sendJson, parseJsonBody, parseRawBody, recordingManager, dbModule })) return;
    if (await handleInterviewRoutes({ req, res, pathname, url, isHttps, host: HOST, port: PORT })) return;
    handlePageRoutes({ req, res, pathname, url, isHttps, host: HOST, port: PORT });
  } catch (err) {
    console.error('Chyba požiadavky:', err);
    sendJson(res, 500, { error: 'Interná chyba servera: ' + err.message });
  }
}

let server;
if (fs.existsSync(SSL_KEY_PATH) && fs.existsSync(SSL_CERT_PATH)) {
  const httpsServer = https.createServer({ key: fs.readFileSync(SSL_KEY_PATH), cert: fs.readFileSync(SSL_CERT_PATH) }, handleRequest);
  isHttps = true;

  const httpServer = http.createServer((req, res) => {
    const rawHost = req.headers.host || HOST;
    const target = `https://${rawHost.split(':')[0]}:${PORT}${req.url}`;
    res.writeHead(302, { 'Location': target, 'Content-Type': 'text/html; charset=utf-8' });
    res.end(`<!DOCTYPE html><html><head><meta http-equiv="refresh" content="0;url=${target}"></head><body>Presmerovanie na HTTPS: <a href="${target}">${target}</a></body></html>`);
  });

  server = net.createServer(socket => {
    socket.on('error', () => {});
    socket.once('data', chunk => {
      if (!chunk || chunk.length === 0) return;
      socket.pause();
      socket.unshift(chunk);
      (chunk[0] === 0x16 ? httpsServer : httpServer).emit('connection', socket);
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
║  On Call · Analýza Online Pohovorov - Server & SQLite DB ║
║  ${protocol}://0.0.0.0:${PORT}                                  ║
║  Odosielateľ: ${emailCfg.user.padEnd(43)}║
║  / | /join-interview | /pohovory | /o-nas | /meeting/:id ║
╚══════════════════════════════════════════════════════════╝
  `);

  reminderCron.startReminderScheduler(60000);
  setInterval(() => recordingManager.tickAllRooms(), 1000);
});

// =============================================================================
// Databázové pripojenie SQLite WAL, konfigurácia a scrypt kryptografia
// =============================================================================

const { DatabaseSync } = require('node:sqlite');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { EventEmitter } = require('node:events');

const DB_DIR = path.resolve(__dirname, '..');
const DB_PATH = path.join(DB_DIR, 'pohovory.db');
const SCHEMA_PATH = path.join(DB_DIR, 'schema.sql');

const dbEvents = new EventEmitter();

function loadConfig() {
  const possiblePaths = [
    path.join(DB_DIR, '../server/config.json'),
    path.join(DB_DIR, 'config.json'),
    path.join(DB_DIR, '..', 'config.json'),
    path.join(process.cwd(), 'config.json'),
    path.join(process.cwd(), 'kod/nova_implementacia/server/config.json'),
  ];
  for (const p of possiblePaths) {
    try {
      if (fs.existsSync(p)) {
        let content = fs.readFileSync(p, 'utf8');
        if (content.charCodeAt(0) === 0xFEFF) content = content.slice(1);
        return JSON.parse(content);
      }
    } catch (_) {}
  }
  return {};
}

const appConfig = loadConfig();
const APP_HOST = appConfig.host || process.env.HOST || 'host2.fxcomputers.net';
const APP_PORT = parseInt(appConfig.port || process.env.PORT || 13191, 10);

if (!fs.existsSync(DB_DIR)) {
  fs.mkdirSync(DB_DIR, { recursive: true });
}

const db = new DatabaseSync(DB_PATH);
db.exec('PRAGMA foreign_keys = ON;');
db.exec('PRAGMA journal_mode = WAL;');

function generateSalt() {
  return crypto.randomBytes(16).toString('hex');
}

function hashPassword(password, salt) {
  return crypto.scryptSync(password, salt, 64).toString('hex');
}

function verifyPassword(password, storedHash, salt) {
  const calculatedHash = hashPassword(password, salt);
  return crypto.timingSafeEqual(
    Buffer.from(calculatedHash, 'hex'),
    Buffer.from(storedHash, 'hex')
  );
}

function notifyDbChange(action, details = {}) {
  dbEvents.emit('change', {
    timestamp: new Date().toISOString(),
    action,
    details,
  });
}

module.exports = {
  db,
  DB_DIR,
  DB_PATH,
  SCHEMA_PATH,
  APP_HOST,
  APP_PORT,
  dbEvents,
  generateSalt,
  hashPassword,
  verifyPassword,
  notifyDbChange,
};

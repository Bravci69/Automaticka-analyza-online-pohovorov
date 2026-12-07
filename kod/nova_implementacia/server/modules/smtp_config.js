// =============================================================================
// Konfigurácia SMTP, správa .env/config.json a overenie spojenia
// =============================================================================

const fs = require('node:fs');
const path = require('node:path');
let nodemailer;
try {
  nodemailer = require('nodemailer');
} catch (_) {
  console.warn('[Mailer] Knižnica nodemailer nie je nainštalovaná. Pre inštaláciu: npm install nodemailer');
}

const SERVER_DIR = path.resolve(__dirname, '..');

function loadEnv() {
  const envPaths = [
    path.join(__dirname, '.env'),
    path.join(SERVER_DIR, '.env'),
    path.join(process.cwd(), '.env'),
    path.join(process.cwd(), 'kod/nova_implementacia/server/.env'),
  ];
  for (const envPath of envPaths) {
    if (!fs.existsSync(envPath)) continue;
    try {
      let content = fs.readFileSync(envPath, 'utf8');
      if (content.charCodeAt(0) === 0xFEFF) content = content.slice(1);
      for (const line of content.split('\n')) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith('#') || !trimmed.includes('=')) continue;
        const idx = trimmed.indexOf('=');
        const key = trimmed.substring(0, idx).trim();
        const val = trimmed.substring(idx + 1).trim().replace(/^["']|["']$/g, '');
        if (!process.env[key]) process.env[key] = val;
      }
    } catch (_) {}
    break;
  }
}
loadEnv();

function loadConfig() {
  const possiblePaths = [
    path.join(__dirname, 'config.json'),
    path.join(SERVER_DIR, 'config.json'),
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

function normalizeAppPassword(pass) {
  if (typeof pass !== 'string') return pass;
  const trimmed = pass.trim();
  if (trimmed.replace(/\s+/g, '').length === 16 && !trimmed.includes('@')) {
    return trimmed.replace(/\s+/g, '');
  }
  return trimmed;
}

function getEmailConfig() {
  const cfg = loadConfig();
  const emailCfg = cfg.email || {};

  const host = emailCfg.host || process.env.EMAIL_HOST || 'smtp.gmail.com';
  const port = parseInt(emailCfg.port || process.env.EMAIL_PORT || '465', 10);
  const secure = emailCfg.secure !== undefined
    ? emailCfg.secure
    : (process.env.EMAIL_SECURE !== undefined ? process.env.EMAIL_SECURE === 'true' : (port === 465));

  const user = emailCfg.user || process.env.EMAIL_USER || 'oncall.noreply@gmail.com';
  const pass = normalizeAppPassword(emailCfg.pass || process.env.EMAIL_PASS || 'Captain99@');
  const from = emailCfg.from || process.env.EMAIL_FROM || `"Automatická analýza pohovorov (FIIT STU)" <${user}>`;

  return { host, port, secure, user, pass, from };
}

function updateEmailConfig({ user, pass }) {
  const configPath = path.join(SERVER_DIR, 'config.json');
  let current = {};
  try {
    if (fs.existsSync(configPath)) {
      let raw = fs.readFileSync(configPath, 'utf8');
      if (raw.charCodeAt(0) === 0xFEFF) raw = raw.slice(1);
      current = JSON.parse(raw);
    }
  } catch (_) {}

  current.email = current.email || {};
  if (user) {
    current.email.user = user.trim();
    process.env.EMAIL_USER = user.trim();
  }
  if (pass) {
    const cleanPass = normalizeAppPassword(pass);
    current.email.pass = cleanPass;
    process.env.EMAIL_PASS = cleanPass;
  }
  fs.writeFileSync(configPath, JSON.stringify(current, null, 2), 'utf8');

  const envPath = path.join(SERVER_DIR, '.env');
  try {
    let envContent = '';
    if (fs.existsSync(envPath)) {
      envContent = fs.readFileSync(envPath, 'utf8');
      if (pass) {
        envContent = /^EMAIL_PASS=.*/m.test(envContent)
          ? envContent.replace(/^EMAIL_PASS=.*/m, `EMAIL_PASS=${current.email.pass}`)
          : `${envContent}\nEMAIL_PASS=${current.email.pass}`;
      }
      if (user) {
        envContent = /^EMAIL_USER=.*/m.test(envContent)
          ? envContent.replace(/^EMAIL_USER=.*/m, `EMAIL_USER=${current.email.user}`)
          : `${envContent}\nEMAIL_USER=${current.email.user}`;
      }
    } else {
      envContent = `EMAIL_USER=${current.email.user || 'oncall.noreply@gmail.com'}\nEMAIL_PASS=${current.email.pass}\n`;
    }
    fs.writeFileSync(envPath, envContent.trim() + '\n', 'utf8');
  } catch (_) {}

  return getEmailConfig();
}

function createTransporter() {
  if (!nodemailer) {
    throw new Error('Knižnica nodemailer nie je dostupná. Spustite: npm install nodemailer');
  }
  const cfg = getEmailConfig();
  return nodemailer.createTransport({
    host: cfg.host,
    port: cfg.port,
    secure: cfg.secure,
    auth: { user: cfg.user, pass: cfg.pass },
    tls: { rejectUnauthorized: false },
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 15000,
  });
}

async function verifySmtp() {
  try {
    await createTransporter().verify();
    return { ok: true, message: 'SMTP spojenie a autentifikácia sú v poriadku.' };
  } catch (err) {
    const tip = err.message?.includes('BadCredentials')
      ? ' Google vyžaduje namiesto bežného hesla 16-miestne Heslo aplikácie (App Password) vygenerované na myaccount.google.com -> Zabezpečenie.'
      : '';
    return { ok: false, error: err.message + tip };
  }
}

module.exports = {
  getEmailConfig,
  updateEmailConfig,
  createTransporter,
  verifySmtp,
};

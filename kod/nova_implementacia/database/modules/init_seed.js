// =============================================================================
// Inicializácia schémy SQLite, migrácie stĺpcov a predvolené testovacie dáta
// =============================================================================

const fs = require('node:fs');
const { db, SCHEMA_PATH, APP_HOST, APP_PORT, generateSalt, hashPassword } = require('./connection');
const { updateHrInterviewStats } = require('./users_repo');

function seedEvaluationEnum() {
  const enumValues = [
    { kod: 'rozpracovane', nazov: 'Rozpracované', farba: '#38bdf8', popis: 'Pohovor momentálne prebieha alebo sa spracúva analýza.' },
    { kod: 'neprebehlo', nazov: 'Neprebehlo', farba: '#94a3b8', popis: 'Pohovor je naplánovaný a čaká na začiatok.' },
    { kod: 'postupil', nazov: 'Postúpil', farba: '#10b981', popis: 'Kandidát úspešne splnil požiadavky a postupuje do ďalšieho kola.' },
    { kod: 'nepostupil', nazov: 'Nepostúpil', farba: '#ef4444', popis: 'Kandidát na základe vyhodnotenia nepostupuje.' },
    { kod: 'zruseny', nazov: 'Zrušený', farba: '#dc2626', popis: 'Pohovor bol zrušený HR konzultantom alebo administrátorom.' },
  ];
  const stmt = db.prepare(`INSERT OR REPLACE INTO vyhodnotenie (kod, nazov, farba, popis) VALUES (?, ?, ?, ?)`);
  for (const item of enumValues) {
    stmt.run(item.kod, item.nazov, item.farba, item.popis);
  }
}

function runSchemaMigrations() {
  try { db.exec('ALTER TABLE interview ADD COLUMN reminder_sent INTEGER NOT NULL DEFAULT 0;'); } catch (_) {}
  try { db.exec('ALTER TABLE interview ADD COLUMN reminder_sent_at TEXT;'); } catch (_) {}
  try { db.exec('CREATE INDEX IF NOT EXISTS idx_interview_reminder ON interview(reminder_sent, datum);'); } catch (_) {}

  try {
    const cols = db.prepare('PRAGMA table_info(interview)').all();
    if (!cols.some(c => c.name === 'dalsie_maily')) {
      db.prepare('ALTER TABLE interview ADD COLUMN dalsie_maily TEXT').run();
      console.log('✅ Doplnený stĺpec dalsie_maily do tabuľky interview');
    }
  } catch (err) {
    console.error('Chyba kontroly stĺpca dalsie_maily:', err.message);
  }
}

function seedDefaultAccounts() {
  const existingAdmin = db.prepare('SELECT id FROM users WHERE username = ?').get('admin');
  if (!existingAdmin) {
    const salt = generateSalt();
    const hash = hashPassword('admin', salt);
    const ins = db.prepare(`
      INSERT INTO users (username, meno, priezvisko, mail, password_hash, password_salt, ures_tag)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run('admin', 'Admin', 'Systému', 'admin@fiit.stuba.sk', hash, salt, 'SUPERADMIN');
    db.prepare(`INSERT OR REPLACE INTO hr_admin (user_id, pocet_interviews, datum_interview) VALUES (?, 0, NULL)`)
      .run(Number(ins.lastInsertRowid));
    db.prepare(`INSERT INTO audit_logs (akcia, autor, detaily) VALUES (?, ?, ?)`)
      .run('INICIALIZACIA', 'SYSTEM', 'Systém inicializovaný: Vytvorený hlavný účet "admin" s rolou SUPERADMIN.');
    console.log('✅ Databáza inicializovaná. Vytvorený predvolený používateľ admin / admin');
  }

  const existingAutworld = db.prepare('SELECT id FROM users WHERE username = ?').get('autworld');
  const autSalt = generateSalt();
  const autHash = hashPassword('Captain99@', autSalt);
  if (!existingAutworld) {
    const autIns = db.prepare(`
      INSERT INTO users (username, meno, priezvisko, mail, password_hash, password_salt, ures_tag)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run('autworld', 'Jakub', 'Chmura', 'jakubchmura9@gmail.com', autHash, autSalt, 'SUPERADMIN');
    db.prepare(`INSERT OR REPLACE INTO hr_admin (user_id, pocet_interviews, datum_interview) VALUES (?, 0, NULL)`)
      .run(Number(autIns.lastInsertRowid));
    db.prepare(`INSERT INTO audit_logs (akcia, autor, detaily) VALUES (?, ?, ?)`)
      .run('INICIALIZACIA', 'SYSTEM', 'Vytvorený účet "autworld" (Jakub Chmura) s rolou SUPERADMIN.');
    console.log('✅ Vytvorený superadmin používateľ autworld (Jakub Chmura) s heslom');
  } else {
    db.prepare(`
      UPDATE users 
      SET meno = 'Jakub', priezvisko = 'Chmura', mail = COALESCE(mail, 'jakubchmura9@gmail.com'),
          password_hash = ?, password_salt = ?, ures_tag = 'SUPERADMIN'
      WHERE username = 'autworld'
    `).run(autHash, autSalt);
    db.prepare(`INSERT OR IGNORE INTO hr_admin (user_id, pocet_interviews, datum_interview) VALUES (?, 0, NULL)`)
      .run(existingAutworld.id);
  }
}

function seedDemoInterview() {
  const count = db.prepare('SELECT COUNT(*) AS cnt FROM interview').get().cnt;
  if (count > 0) return;

  const adminUser = db.prepare('SELECT id, meno, priezvisko FROM users WHERE username = ?').get('admin');
  if (!adminUser) return;

  const sampleDatum = new Date(Date.now() + 24 * 3600 * 1000).toISOString().replace('T', ' ').substring(0, 16);
  const ins = db.prepare(`
    INSERT INTO interview (datum, hr_id, meno_hr, meno_respondenta, mail_respondenta, link_meeting, room_id, titul_pozicia, vyhodnotenie, poznamky)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    sampleDatum,
    adminUser.id,
    `${adminUser.meno} ${adminUser.priezvisko}`,
    'Ján Ukážkový',
    'jan.ukazkovy@example.com',
    `https://${APP_HOST}:${APP_PORT}/meeting/bp-demo-pohovor`,
    'bp-demo-pohovor',
    'Frontend / AI Developer',
    'rozpracovane',
    'Ukážkový pohovor pre testovanie vyhodnocovacieho a eye-tracking systému.'
  );

  db.prepare(`
    INSERT INTO interview_analyza (interview_id, skore_pozornosti, dominantna_emocia, pocet_vyplnovych_slov, stav_analyzy)
    VALUES (?, ?, ?, ?, ?)
  `).run(Number(ins.lastInsertRowid), 88.5, 'sústredená', 4, 'prebieha');

  updateHrInterviewStats(adminUser.id);
}

function initDatabase() {
  const schemaSql = fs.readFileSync(SCHEMA_PATH, 'utf-8');
  db.exec(schemaSql);
  runSchemaMigrations();
  seedEvaluationEnum();
  seedDefaultAccounts();
  seedDemoInterview();
}

module.exports = { initDatabase };

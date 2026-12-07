// =============================================================================
// Repozitár používateľov, rolí (SUPERADMIN, HR_ADMIN, USER), sessions a HR štatistík
// =============================================================================

const { db, generateSalt, hashPassword, verifyPassword, notifyDbChange } = require('./connection');
const { logAudit } = require('./audit_repo');

function isStaffRole(role) {
  return role === 'SUPERADMIN' || role === 'HR_ADMIN';
}

function authenticateUser(username, password) {
  const cleanIdentifier = String(username || '').trim();
  if (!cleanIdentifier || !password) return null;
  const user = db.prepare(`
    SELECT * FROM users
    WHERE username = ? OR LOWER(TRIM(mail)) = LOWER(?)
    LIMIT 1
  `).get(cleanIdentifier, cleanIdentifier);
  if (!user) return null;

  const valid = verifyPassword(password, user.password_hash, user.password_salt);
  if (!valid) return null;

  logAudit('PRIHLASENIE', user.username, `Úspešné prihlásenie používateľa (${user.ures_tag})`);

  return {
    id: user.id,
    username: user.username,
    meno: user.meno,
    priezvisko: user.priezvisko,
    mail: user.mail,
    ures_tag: user.ures_tag,
    created_at: user.created_at,
  };
}

function createUser({ username, meno, priezvisko, mail, password, ures_tag }, author = 'admin') {
  const cleanUsername = String(username || '').trim();
  const cleanMeno = String(meno || '').trim();
  const cleanPriezvisko = String(priezvisko || '').trim();
  const cleanMail = String(mail || '').trim();
  const cleanRole = String(ures_tag || '').trim().toUpperCase();

  if (!cleanUsername || !cleanMeno || !cleanPriezvisko || !cleanMail || !password || !cleanRole) {
    throw new Error('Všetky polia sú povinné!');
  }
  if (!['SUPERADMIN', 'HR_ADMIN', 'USER'].includes(cleanRole)) {
    throw new Error('Neplatná rola používateľa. Povolené sú: SUPERADMIN, HR_ADMIN, USER.');
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanMail)) {
    throw new Error('Zadajte platnú e-mailovú adresu.');
  }
  if (String(password).length < 6) {
    throw new Error('Heslo musí mať aspoň 6 znakov.');
  }

  const existing = db.prepare(`
    SELECT id FROM users WHERE LOWER(username) = LOWER(?) OR LOWER(TRIM(mail)) = LOWER(?)
  `).get(cleanUsername, cleanMail.toLowerCase());
  if (existing) {
    throw new Error('Používateľ s týmto menom alebo emailom už existuje!');
  }

  const salt = generateSalt();
  const hash = hashPassword(password, salt);

  const res = db.prepare(`
    INSERT INTO users (username, meno, priezvisko, mail, password_hash, password_salt, ures_tag)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(cleanUsername, cleanMeno, cleanPriezvisko, cleanMail, hash, salt, cleanRole);

  const userId = Number(res.lastInsertRowid);

  if (isStaffRole(cleanRole)) {
    db.prepare(`
      INSERT INTO hr_admin (user_id, pocet_interviews, datum_interview)
      VALUES (?, 0, NULL)
    `).run(userId);
  }

  logAudit(
    'VYTVORENIE_POUZIVATELA',
    author || cleanUsername,
    `Vytvorený používateľ "${cleanUsername}" (${cleanMeno} ${cleanPriezvisko}, rola: ${cleanRole})`
  );

  notifyDbChange('USER_CREATED', { userId, username: cleanUsername, ures_tag: cleanRole });

  return {
    id: userId,
    username: cleanUsername,
    meno: cleanMeno,
    priezvisko: cleanPriezvisko,
    mail: cleanMail,
    ures_tag: cleanRole,
    created_at: new Date().toISOString(),
  };
}

function registerRegularUser({ username, meno, priezvisko, mail, password }) {
  const cleanUsername = String(username || '').trim();
  if (!/^[a-zA-Z0-9._-]{3,32}$/.test(cleanUsername)) {
    throw new Error('Používateľské meno musí mať 3 až 32 znakov (písmená, čísla, bodka, pomlčka alebo podčiarkovník).');
  }
  return createUser(
    {
      username: cleanUsername,
      meno,
      priezvisko,
      mail,
      password,
      ures_tag: 'USER',
    },
    cleanUsername
  );
}

function getAllUsers() {
  return db.prepare(`
    SELECT 
      u.id, u.username, u.meno, u.priezvisko, u.mail,
      u.password_hash, u.password_salt, u.ures_tag, u.created_at,
      ha.pocet_interviews, ha.datum_interview
    FROM users u
    LEFT JOIN hr_admin ha ON ha.user_id = u.id
    ORDER BY u.id ASC
  `).all();
}

function getUserByEmail(email) {
  const clean = String(email || '').trim().toLowerCase();
  if (!clean || !clean.includes('@')) return null;
  return db.prepare(`
    SELECT id, username, meno, priezvisko, mail, ures_tag
    FROM users
    WHERE LOWER(TRIM(mail)) = ?
    LIMIT 1
  `).get(clean) || null;
}

function getAllHrAdmins() {
  return db.prepare(`
    SELECT 
      ha.id, ha.user_id, u.username, u.meno, u.priezvisko,
      u.mail, u.ures_tag, ha.pocet_interviews, ha.datum_interview, ha.updated_at
    FROM hr_admin ha
    JOIN users u ON u.id = ha.user_id
    ORDER BY ha.id ASC
  `).all();
}

function updateHrInterviewStats(hrUserId) {
  const stats = db.prepare(`
    SELECT 
      COUNT(*) AS cnt,
      COALESCE(
        MIN(CASE WHEN datum >= datetime('now', 'localtime') AND vyhodnotenie != 'zruseny' THEN datum END),
        MIN(CASE WHEN vyhodnotenie != 'zruseny' THEN datum END),
        MIN(datum)
      ) AS najblizsi_datum
    FROM interview
    WHERE hr_id = ?
  `).get(hrUserId);

  db.prepare(`
    UPDATE hr_admin 
    SET pocet_interviews = ?, datum_interview = ?, updated_at = datetime('now', 'localtime')
    WHERE user_id = ?
  `).run(stats.cnt || 0, stats.najblizsi_datum || null, hrUserId);
}

function deleteUser(userId, author = 'admin') {
  const user = db.prepare('SELECT id, username, meno, priezvisko, ures_tag FROM users WHERE id = ?').get(userId);
  if (!user) throw new Error('Používateľ s daným ID neexistuje.');
  if (author === user.username) throw new Error('Nemôžete zmazať svoj vlastný účet, pod ktorým ste aktuálne prihlásený!');

  if (user.ures_tag === 'SUPERADMIN') {
    const superadminCount = db.prepare("SELECT COUNT(*) AS cnt FROM users WHERE ures_tag = 'SUPERADMIN'").get().cnt;
    if (superadminCount <= 1) {
      throw new Error('Nie je možné zmazať tohto administrátora! V databáze musí zostať aspoň jeden aktívny SUPERADMIN.');
    }
  }

  let targetAdmin = db.prepare('SELECT id, meno, priezvisko FROM users WHERE username = ?').get(author);
  if (!targetAdmin || targetAdmin.id === userId) {
    targetAdmin = db.prepare("SELECT id, meno, priezvisko FROM users WHERE ures_tag = 'SUPERADMIN' AND id != ? LIMIT 1").get(userId);
  }

  if (targetAdmin) {
    db.prepare(`UPDATE interview SET hr_id = ?, meno_hr = ? WHERE hr_id = ?`)
      .run(targetAdmin.id, `${targetAdmin.meno} ${targetAdmin.priezvisko}`, userId);
    updateHrInterviewStats(targetAdmin.id);
  }

  db.prepare('DELETE FROM users WHERE id = ?').run(userId);

  const actionName = user.ures_tag === 'SUPERADMIN' ? 'ZMAZANIE_SUPERADMINA' : 'ZMAZANIE_POUZIVATELA';
  logAudit(
    actionName,
    author,
    `Superadmin "${author}" odstránil používateľa "${user.username}" (${user.meno} ${user.priezvisko}, rola: ${user.ures_tag})`
  );
  notifyDbChange('USER_DELETED', { userId, username: user.username, role: user.ures_tag });
  return true;
}

function createSession(userId, token, days = 30) {
  try {
    db.prepare("DELETE FROM sessions WHERE datetime(expires_at) <= datetime('now', 'localtime')").run();
  } catch (_) {}

  const expiresDate = new Date(Date.now() + days * 24 * 3600 * 1000);
  const pad = n => String(n).padStart(2, '0');
  const expiresAt = `${expiresDate.getFullYear()}-${pad(expiresDate.getMonth() + 1)}-${pad(expiresDate.getDate())} ${pad(expiresDate.getHours())}:${pad(expiresDate.getMinutes())}:${pad(expiresDate.getSeconds())}`;

  db.prepare(`INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)`).run(token, userId, expiresAt);
  return expiresAt;
}

function getSessionUser(token) {
  if (!token) return null;
  try {
    return db.prepare(`
      SELECT 
        u.id, u.username, u.meno, u.priezvisko, u.mail, u.ures_tag, u.created_at, s.expires_at
      FROM sessions s
      JOIN users u ON u.id = s.user_id
      WHERE s.token = ? AND datetime(s.expires_at) > datetime('now', 'localtime')
    `).get(token) || null;
  } catch (_) {
    return null;
  }
}

function deleteSession(token) {
  if (!token) return;
  try {
    db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
  } catch (_) {}
}

module.exports = {
  isStaffRole,
  authenticateUser,
  createUser,
  registerRegularUser,
  getAllUsers,
  getUserByEmail,
  deleteUser,
  getAllHrAdmins,
  updateHrInterviewStats,
  createSession,
  getSessionUser,
  deleteSession,
};

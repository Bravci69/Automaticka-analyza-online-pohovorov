// =============================================================================
// Repozitár pohovorov, účastníkov miestností a pripomienok
// =============================================================================

const { db, notifyDbChange } = require('./connection');
const { logAudit } = require('./audit_repo');
const { isStaffRole, getUserByEmail, updateHrInterviewStats } = require('./users_repo');
const { createEmailTemplates } = require('../email_templates');

const templates = createEmailTemplates({ getUserByEmail });
const {
  parseEmailList,
  generateInterviewInvitation,
} = templates;

function getAllInterviews() {
  return db.prepare(`
    SELECT i.*, v.nazov AS vyhodnotenie_nazov, v.farba AS vyhodnotenie_farba,
           u.username AS hr_username, u.mail AS hr_mail
    FROM interview i
    LEFT JOIN vyhodnotenie v ON v.kod = i.vyhodnotenie
    LEFT JOIN users u ON u.id = i.hr_id
    ORDER BY i.datum DESC, i.id DESC
  `).all();
}

function getInterviewById(id) {
  return db.prepare(`
    SELECT i.*, v.nazov AS vyhodnotenie_nazov, v.farba AS vyhodnotenie_farba,
           u.meno AS hr_meno, u.priezvisko AS hr_priezvisko, u.username AS hr_username, u.mail AS hr_mail
    FROM interview i
    LEFT JOIN vyhodnotenie v ON v.kod = i.vyhodnotenie
    LEFT JOIN users u ON u.id = i.hr_id
    WHERE i.id = ?
  `).get(id);
}

function getInterviewByRoomId(roomId) {
  return db.prepare(`
    SELECT i.*, v.nazov AS vyhodnotenie_nazov, v.farba AS vyhodnotenie_farba,
           u.meno AS hr_meno, u.priezvisko AS hr_priezvisko, u.username AS hr_username, u.mail AS hr_mail
    FROM interview i
    LEFT JOIN vyhodnotenie v ON v.kod = i.vyhodnotenie
    LEFT JOIN users u ON u.id = i.hr_id
    WHERE i.room_id = ?
  `).get(roomId);
}

function getInterviewsByHr(hrId) {
  return db.prepare(`
    SELECT i.*, v.nazov AS vyhodnotenie_nazov, v.farba AS vyhodnotenie_farba,
           u.meno AS hr_meno, u.priezvisko AS hr_priezvisko, u.username AS hr_username, u.mail AS hr_mail
    FROM interview i
    LEFT JOIN vyhodnotenie v ON v.kod = i.vyhodnotenie
    LEFT JOIN users u ON u.id = i.hr_id
    WHERE i.hr_id = ?
    ORDER BY i.datum ASC, i.id ASC
  `).all(hrId);
}

function resolveMeetingParticipant(roomId, { authUser = null, inviteeEmail = '', autoJoin = false } = {}) {
  const cleanInvitee = String(inviteeEmail || '').trim().toLowerCase();
  const interview = roomId ? getInterviewByRoomId(roomId) : null;
  const isStaffAuth = !!(authUser && isStaffRole(authUser.ures_tag));
  const formatUserName = (u) => {
    if (!u) return '';
    return `${u.meno || ''} ${u.priezvisko || ''}`.trim() || u.username || '';
  };

  if (autoJoin && isStaffAuth) {
    const fullName = formatUserName(authUser);
    return {
      matched: !!fullName,
      source: 'staff_autojoin',
      autoJoin: true,
      canControlRecording: true,
      name: fullName,
      email: String(authUser.mail || '').trim(),
      role: authUser.ures_tag || 'HR_ADMIN',
    };
  }

  if (cleanInvitee && cleanInvitee.includes('@')) {
    const candEmail = interview ? String(interview.mail_respondenta || '').trim().toLowerCase() : '';
    const candName = interview ? String(interview.meno_respondenta || '').trim() : '';
    const isPlaceholder = !candName || candName === 'Kandidát' || (interview && interview.poznamky === 'Vytvorené priamym vstupom cez link');

    if (interview && candEmail === cleanInvitee && !isPlaceholder) {
      return { matched: true, source: 'candidate_invite', autoJoin: false, canControlRecording: false, name: candName, email: cleanInvitee, role: 'candidate' };
    }

    const accountUser = getUserByEmail(cleanInvitee);
    if (accountUser) {
      const accountIsStaff = isStaffRole(accountUser.ures_tag);
      return {
        matched: true,
        source: 'colleague_account',
        autoJoin: false,
        canControlRecording: isStaffAuth && accountIsStaff,
        name: formatUserName(accountUser),
        email: String(accountUser.mail || cleanInvitee).trim(),
        role: accountUser.ures_tag || 'colleague',
      };
    }

    return { matched: true, source: 'external_invitee', autoJoin: false, canControlRecording: false, name: '', email: cleanInvitee, role: 'guest' };
  }

  if (authUser) {
    return {
      matched: true,
      source: isStaffAuth ? 'staff_logged_in' : 'user_logged_in',
      autoJoin: false,
      canControlRecording: isStaffAuth,
      name: formatUserName(authUser),
      email: String(authUser.mail || '').trim(),
      role: authUser.ures_tag || 'USER',
    };
  }

  if (interview) {
    const candName = String(interview.meno_respondenta || '').trim();
    const candEmail = String(interview.mail_respondenta || '').trim();
    const isPlaceholder = !candName || candName === 'Kandidát' || interview.poznamky === 'Vytvorené priamym vstupom cez link';
    if (!isPlaceholder) {
      return { matched: true, source: 'interview_candidate', autoJoin: false, canControlRecording: false, name: candName, email: candEmail, role: 'candidate' };
    }
  }

  return { matched: false, source: 'anonymous', autoJoin: false, canControlRecording: false, name: '', email: '', role: 'guest' };
}

function getCandidateInterviewOverview(email) {
  const cleanEmail = String(email || '').trim().toLowerCase();
  if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    throw new Error('Zadajte platnú e-mailovú adresu.');
  }

  const rows = db.prepare(`
    SELECT datum, titul_pozicia, vyhodnotenie, mail_respondenta, dalsie_maily, poznamky
    FROM interview
    WHERE vyhodnotenie NOT IN ('zruseny', 'postupil', 'nepostupil')
    ORDER BY datum ASC, id ASC
  `).all();

  const cutoffMs = Date.now() - 3 * 3600 * 1000;
  const upcoming = [];

  for (const row of rows) {
    if (row.poznamky === 'Vytvorené priamym vstupom cez link') continue;
    const candMail = String(row.mail_respondenta || '').trim().toLowerCase();
    const isCandidate = candMail === cleanEmail;
    const isColleague = !isCandidate && row.dalsie_maily
      ? parseEmailList(row.dalsie_maily).includes(cleanEmail)
      : false;
    if (!isCandidate && !isColleague) continue;

    const parsedDate = new Date(String(row.datum || '').trim().replace(' ', 'T'));
    if (!isNaN(parsedDate.getTime()) && parsedDate.getTime() < cutoffMs) continue;

    upcoming.push({ datum: row.datum, titul_pozicia: row.titul_pozicia || 'Pohovor' });
  }

  return { hasInterview: upcoming.length > 0, count: upcoming.length, interviews: upcoming };
}

function createInterview({
  datum, hr_id, meno_respondenta, mail_respondenta, link_meeting,
  room_id, titul_pozicia, vyhodnotenie = 'neprebehlo', poznamky = '', dalsie_maily = '',
}, author = 'admin', options = {}) {
  if (!datum || !hr_id || !meno_respondenta || !mail_respondenta || !link_meeting || !room_id) {
    throw new Error('Chýbajú povinné údaje pre pohovor!');
  }

  const cleanDatum = String(datum).trim().replace('T', ' ');
  const parsedDate = new Date(cleanDatum.replace(' ', 'T'));
  if (isNaN(parsedDate.getTime())) throw new Error('Neplatný formát dátumu a času.');
  if (!options?.allowPast && parsedDate.getTime() < Date.now() - 60000) {
    throw new Error('Termín pohovoru nemôže byť v minulosti. Zadajte prosím aktuálny alebo budúci dátum a čas.');
  }

  const hrUser = db.prepare('SELECT meno, priezvisko FROM users WHERE id = ?').get(hr_id);
  if (!hrUser) throw new Error('Zadaný HR používateľ neexistuje!');

  const meno_hr = `${hrUser.meno} ${hrUser.priezvisko}`;
  const cleanDalsieMaily = dalsie_maily ? parseEmailList(dalsie_maily).join(', ') : null;

  const res = db.prepare(`
    INSERT INTO interview (
      datum, hr_id, meno_hr, meno_respondenta, mail_respondenta,
      link_meeting, room_id, titul_pozicia, vyhodnotenie, poznamky, dalsie_maily,
      reminder_sent, reminder_sent_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, NULL)
  `).run(datum, hr_id, meno_hr, meno_respondenta, mail_respondenta, link_meeting, room_id, titul_pozicia || 'Pohovor', vyhodnotenie, poznamky, cleanDalsieMaily);

  const interviewId = Number(res.lastInsertRowid);
  db.prepare(`
    INSERT INTO interview_analyza (interview_id, skore_pozornosti, dominantna_emocia, pocet_vyplnovych_slov, stav_analyzy)
    VALUES (?, 0.0, 'čaká na vyhodnotenie', 0, 'cakajuce')
  `).run(interviewId);

  updateHrInterviewStats(hr_id);
  logAudit('VYTVORENIE_INTERVIEW', author, `Vytvorený pohovor "${titul_pozicia || 'Pohovor'}" pre kandidáta "${meno_respondenta}" (HR: ${meno_hr}, Kód: ${room_id})${cleanDalsieMaily ? ' [Pozvaní kolegovia: ' + cleanDalsieMaily + ']' : ''}`);

  const createdData = {
    id: interviewId, datum, hr_id, meno_hr, meno_respondenta, mail_respondenta,
    link_meeting, room_id, titul_pozicia: titul_pozicia || 'Pohovor', vyhodnotenie,
    poznamky, dalsie_maily: cleanDalsieMaily, reminder_sent: 0, reminder_sent_at: null,
  };
  const invitation = generateInterviewInvitation(createdData);
  logAudit('POZVANKA_ODOSLANA', author, `Automatická pozvánka na pohovor "${titul_pozicia || 'Pohovor'}" úspešne odoslaná na email kandidáta ${meno_respondenta} (${mail_respondenta}) na termín ${datum}. Link: ${link_meeting}`);
  notifyDbChange('INTERVIEW_CREATED', { interviewId, room_id, meno_respondenta });

  return { ...createdData, invitation };
}

function addInterviewColleague(id, emails, author = 'admin') {
  const existing = db.prepare('SELECT id, room_id, meno_respondenta, titul_pozicia, dalsie_maily FROM interview WHERE id = ?').get(id);
  if (!existing) throw new Error('Pohovor neexistuje.');
  const toAdd = parseEmailList(emails);
  const combined = Array.from(new Set([...parseEmailList(existing.dalsie_maily), ...toAdd]));
  const updatedStr = combined.length > 0 ? combined.join(', ') : null;

  db.prepare('UPDATE interview SET dalsie_maily = ? WHERE id = ?').run(updatedStr, id);
  logAudit('POZVANKA_KOLEGOVI_PRIDANA', author, `K pohovoru #${id} (${existing.titul_pozicia}) boli priradení ďalší zamestnanci / pozorovatelia: ${toAdd.join(', ')}`);
  notifyDbChange('INTERVIEW_COLLEAGUES_UPDATED', { interviewId: id, dalsie_maily: updatedStr });
  return { id, dalsie_maily: updatedStr, added: toAdd };
}

function updateInterviewEvaluation(id, vyhodnotenie, author = 'admin') {
  const existing = db.prepare('SELECT id, meno_respondenta, vyhodnotenie FROM interview WHERE id = ?').get(id);
  if (!existing) throw new Error('Pohovor s daným ID neexistuje!');
  if (!db.prepare('SELECT kod FROM vyhodnotenie WHERE kod = ?').get(vyhodnotenie)) {
    throw new Error(`Neplatný status vyhodnotenia: ${vyhodnotenie}`);
  }
  db.prepare('UPDATE interview SET vyhodnotenie = ? WHERE id = ?').run(vyhodnotenie, id);
  logAudit('ZMENA_VYHODNOTENIA', author, `Vyhodnotenie pohovoru #${id} (${existing.meno_respondenta}) zmenené z "${existing.vyhodnotenie}" na "${vyhodnotenie}"`);
  notifyDbChange('EVALUATION_UPDATED', { interviewId: id, vyhodnotenie });
  return true;
}

function updateInterviewNotes(id, poznamky, author = 'admin') {
  const existing = getInterviewById(id);
  if (!existing) throw new Error('Pohovor s daným ID neexistuje!');
  const cleanNotes = String(poznamky || '').trim();
  db.prepare('UPDATE interview SET poznamky = ? WHERE id = ?').run(cleanNotes, id);
  logAudit('UPRAVA_POZNAMOK', author, `Upravené poznámky k pohovoru #${id} (${existing.meno_respondenta}).`);
  notifyDbChange('INTERVIEW_NOTES_UPDATED', { interviewId: id });
  return getInterviewById(id);
}

function rescheduleInterview(id, newDatum, author = 'admin', options = {}) {
  const existing = db.prepare('SELECT * FROM interview WHERE id = ?').get(id);
  if (!existing) throw new Error('Pohovor s daným ID neexistuje!');

  const cleanDatum = String(newDatum).trim().replace('T', ' ');
  if (!cleanDatum) throw new Error('Zadajte platný nový dátum a čas pohovoru.');
  const parsedDate = new Date(cleanDatum.replace(' ', 'T'));
  if (isNaN(parsedDate.getTime())) throw new Error('Neplatný formát dátumu a času.');
  if (!options?.allowPast && parsedDate.getTime() < Date.now() - 60000) {
    throw new Error('Nový termín pohovoru nemôže byť v minulosti. Zadajte prosím budúci dátum a čas.');
  }

  db.prepare(`
    UPDATE interview 
    SET datum = ?, vyhodnotenie = CASE WHEN vyhodnotenie = 'zruseny' THEN 'neprebehlo' ELSE vyhodnotenie END,
        reminder_sent = 0, reminder_sent_at = NULL
    WHERE id = ?
  `).run(cleanDatum, id);

  updateHrInterviewStats(existing.hr_id);
  logAudit('PRESUN_POHOVORU', author, `Pohovor #${id} (${existing.meno_respondenta}) presunutý z "${existing.datum}" na nový termín "${cleanDatum}"`);
  notifyDbChange('INTERVIEW_RESCHEDULED', { interviewId: id, oldDatum: existing.datum, newDatum: cleanDatum });

  return { ...getInterviewById(id), oldDatum: existing.datum };
}

function cancelInterview(id, author = 'admin', reason = '') {
  const existing = db.prepare('SELECT * FROM interview WHERE id = ?').get(id);
  if (!existing) throw new Error('Pohovor s daným ID neexistuje!');

  let note = existing.poznamky || '';
  if (reason) {
    const timestamp = new Date().toISOString().replace('T', ' ').substring(0, 16);
    note = note ? `${note}\n[Zrušené ${timestamp}]: ${reason}` : `[Zrušené ${timestamp}]: ${reason}`;
  }

  db.prepare(`
    UPDATE interview 
    SET vyhodnotenie = 'zruseny', poznamky = ?, reminder_sent = 1, reminder_sent_at = datetime('now', 'localtime')
    WHERE id = ?
  `).run(note, id);

  updateHrInterviewStats(existing.hr_id);
  logAudit('ZRUSENIE_POHOVORU', author, `Pohovor #${id} (${existing.meno_respondenta}) bol zrušený.${reason ? ' Dôvod: ' + reason : ''}`);
  notifyDbChange('INTERVIEW_CANCELLED', { interviewId: id, reason });
  return getInterviewById(id);
}

function deleteInterview(id, author = 'admin') {
  const interview = db.prepare('SELECT id, hr_id, room_id, meno_respondenta FROM interview WHERE id = ? OR room_id = ?').get(id, id);
  if (!interview) return false;

  db.prepare('DELETE FROM interview WHERE id = ?').run(interview.id);
  updateHrInterviewStats(interview.hr_id);
  logAudit('ZMAZANIE_INTERVIEW', author, `Pohovor #${interview.id} pre kandidáta "${interview.meno_respondenta}" bol odstránený`);
  notifyDbChange('INTERVIEW_DELETED', { interviewId: interview.id, roomId: interview.room_id });
  return true;
}

function getInterviewsNeedingReminder() {
  const rows = db.prepare(`
    SELECT i.*, u.username as hr_username, u.mail as hr_mail
    FROM interview i
    JOIN users u ON i.hr_id = u.id
    WHERE (i.reminder_sent = 0 OR i.reminder_sent IS NULL)
      AND i.vyhodnotenie NOT IN ('nepostupil', 'postupil', 'zruseny')
    ORDER BY i.datum ASC
  `).all();

  const now = new Date();
  const tomorrow = new Date(now);
  tomorrow.setDate(tomorrow.getDate() + 1);

  return rows.filter(item => {
    if (!item.datum) return false;
    const itemDate = new Date(item.datum.replace(' ', 'T'));
    if (isNaN(itemDate.getTime())) return false;
    const diffMs = itemDate.getTime() - now.getTime();
    const diffHours = diffMs / (1000 * 60 * 60);
    if (diffMs < 10 * 60 * 1000 || diffHours > 26) return false;

    const isTomorrow = itemDate.getFullYear() === tomorrow.getFullYear()
      && itemDate.getMonth() === tomorrow.getMonth()
      && itemDate.getDate() === tomorrow.getDate();
    return (isTomorrow && diffHours <= 26) || (diffHours <= 24 && diffHours >= 0.5);
  });
}

function markReminderSent(id, author = 'system') {
  const existing = db.prepare('SELECT id, meno_respondenta, mail_respondenta, datum, link_meeting, titul_pozicia FROM interview WHERE id = ?').get(id);
  if (!existing) return false;

  db.prepare(`UPDATE interview SET reminder_sent = 1, reminder_sent_at = datetime('now', 'localtime') WHERE id = ?`).run(id);
  logAudit('EMAIL_PRIPOMIENKA_ODOSLANA', author, `Pripomienka na online pohovor "${existing.titul_pozicia}" (termín: ${existing.datum}) bola úspešne odoslaná na email ${existing.meno_respondenta} (${existing.mail_respondenta}). Link: ${existing.link_meeting}`);
  notifyDbChange('INTERVIEW_REMINDER_SENT', { interviewId: id, datum: existing.datum });
  return true;
}

module.exports = {
  templates,
  getAllInterviews,
  getInterviewById,
  getInterviewByRoomId,
  getInterviewsByHr,
  resolveMeetingParticipant,
  getCandidateInterviewOverview,
  createInterview,
  addInterviewColleague,
  updateInterviewEvaluation,
  updateInterviewNotes,
  rescheduleInterview,
  cancelInterview,
  deleteInterview,
  getInterviewsNeedingReminder,
  markReminderSent,
};

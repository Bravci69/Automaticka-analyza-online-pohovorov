// =============================================================================
// Číselník vyhodnotení, audit logy, záznamy analýzy a live databázový snapshot
// =============================================================================

const fs = require('node:fs');
const { db, DB_PATH, notifyDbChange } = require('./connection');

function getAllVyhodnotenia() {
  return db.prepare('SELECT * FROM vyhodnotenie').all();
}

function logAudit(akcia, autor, detaily) {
  db.prepare(`
    INSERT INTO audit_logs (akcia, autor, detaily)
    VALUES (?, ?, ?)
  `).run(akcia, autor, detaily);
}

function getAuditLogs(limit = 50) {
  return db.prepare(`
    SELECT * FROM audit_logs 
    ORDER BY id DESC 
    LIMIT ?
  `).all(limit);
}

function setInterviewRecordingPath(interviewId, recordingPath) {
  if (!interviewId || !recordingPath) return false;
  const existing = db.prepare('SELECT id, zaznam_cesta FROM interview_analyza WHERE interview_id = ?').get(interviewId);
  if (existing) {
    if (existing.zaznam_cesta === recordingPath) return true;
    db.prepare('UPDATE interview_analyza SET zaznam_cesta = ? WHERE interview_id = ?').run(recordingPath, interviewId);
  } else {
    db.prepare(`
      INSERT INTO interview_analyza (interview_id, skore_pozornosti, dominantna_emocia, pocet_vyplnovych_slov, stav_analyzy, zaznam_cesta)
      VALUES (?, 0.0, 'čaká na vyhodnotenie', 0, 'cakajuce', ?)
    `).run(interviewId, recordingPath);
  }
  notifyDbChange('INTERVIEW_RECORDING_PATH', { interviewId, zaznam_cesta: recordingPath });
  return true;
}

function getInterviewAnalysis(interviewId) {
  if (!interviewId) return null;
  return db.prepare('SELECT * FROM interview_analyza WHERE interview_id = ?').get(interviewId) || null;
}

function getInterviewAuditLogs(interview, limit = 30) {
  if (!interview) return [];
  const idToken = `#${interview.id}`;
  const roomToken = interview.room_id || '';
  const nameToken = interview.meno_respondenta || '';
  return db.prepare(`
    SELECT * FROM audit_logs
    WHERE detaily LIKE ?
       OR (? != '' AND detaily LIKE ?)
       OR (? != '' AND detaily LIKE ?)
    ORDER BY id DESC
    LIMIT ?
  `).all(
    `%${idToken}%`,
    roomToken,
    `%${roomToken}%`,
    nameToken,
    `%${nameToken}%`,
    limit
  );
}

function createSnapshotReader({ getAllUsers, getAllHrAdmins, getAllInterviews }) {
  return function getLiveDatabaseSnapshot() {
    const users = getAllUsers();
    const hrAdmin = getAllHrAdmins();
    const interview = getAllInterviews();
    const vyhodnotenie = getAllVyhodnotenia();
    const auditLogs = getAuditLogs(100);
    const interviewAnalyza = db.prepare('SELECT * FROM interview_analyza ORDER BY id DESC').all();

    const stats = {
      totalUsers: users.length,
      totalHrAdmins: hrAdmin.length,
      totalInterviews: interview.length,
      postupili: interview.filter(i => i.vyhodnotenie === 'postupil').length,
      nepostupili: interview.filter(i => i.vyhodnotenie === 'nepostupil').length,
      rozpracovane: interview.filter(i => i.vyhodnotenie === 'rozpracovane').length,
      neprebehlo: interview.filter(i => i.vyhodnotenie === 'neprebehlo').length,
      dbPath: DB_PATH,
      dbSize: fs.existsSync(DB_PATH) ? `${(fs.statSync(DB_PATH).size / 1024).toFixed(1)} KB` : '0 KB',
      timestamp: new Date().toISOString(),
    };

    return {
      tables: {
        users,
        hr_admin: hrAdmin,
        interview,
        vyhodnotenie,
        interview_analyza: interviewAnalyza,
        audit_logs: auditLogs,
      },
      stats,
    };
  };
}

module.exports = {
  getAllVyhodnotenia,
  logAudit,
  getAuditLogs,
  setInterviewRecordingPath,
  getInterviewAnalysis,
  getInterviewAuditLogs,
  createSnapshotReader,
};

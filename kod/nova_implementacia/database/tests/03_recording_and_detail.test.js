// =============================================================================
// Testy automatického a manuálneho nahrávania, oprávnení a detailu pohovoru
// =============================================================================

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pad2 } = require('./test_helpers');
const { createRecordingManager, parseInterviewDatumMs } = require('../../server/modules/recording_manager');

async function runRecordingAndDetailTests(dbModule, { adminAuth }) {
  console.log('\n1️⃣3️⃣ Test automatického/manuálneho nahrávania a detailu pohovoru...');
  const tmpRecDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bp-rec-test-'));
  const schedDate = new Date(Date.now() + 2 * 3600 * 1000);
  const schedStr = `${schedDate.getFullYear()}-${pad2(schedDate.getMonth() + 1)}-${pad2(schedDate.getDate())} ${pad2(schedDate.getHours())}:${pad2(schedDate.getMinutes())}`;
  const scheduledMs = parseInterviewDatumMs(schedStr);
  let mockNowMs = scheduledMs - 10 * 60 * 1000;

  const recInt = dbModule.createInterview({
    datum: schedStr,
    hr_id: adminAuth.id,
    meno_respondenta: 'Nahrávaný Kandidát',
    mail_respondenta: 'kandidat.rec@example.com',
    link_meeting: 'https://host2.fxcomputers.net:13192/meeting/bp-rec-test',
    room_id: 'bp-rec-test',
    titul_pozicia: 'QA / Recording Engineer',
    dalsie_maily: 'kolega1@firma.sk, kolega2@firma.sk',
  }, 'admin');

  const recMgr = createRecordingManager({ dbModule, recordingDir: tmpRecDir, nowFn: () => mockNowMs });
  const expectedAdminName = `${adminAuth.meno} ${adminAuth.priezvisko}`.trim();

  let snap = recMgr.registerPresence(recInt.room_id, { clientId: 'cli-hr', authUser: adminAuth, name: expectedAdminName, email: adminAuth.mail });
  if (snap.state !== 'waiting' || !snap.participant.canControlRecording) throw new Error('❌ Chyba stavu HR!');

  snap = recMgr.registerPresence(recInt.room_id, { clientId: 'cli-cand', authUser: null, name: 'Nahrávaný Kandidát', email: 'kandidat.rec@example.com', inviteeEmail: 'kandidat.rec@example.com' });
  if (snap.state !== 'waiting' || snap.participant.canControlRecording) throw new Error('❌ Kandidát nesmie ovládať nahrávanie!');

  recMgr.registerPresence(recInt.room_id, { clientId: 'cli-kol1', name: 'Kolega 1', email: 'kolega1@firma.sk', inviteeEmail: 'kolega1@firma.sk' });
  recMgr.registerPresence(recInt.room_id, { clientId: 'cli-kol2', name: 'Kolega 2', email: 'kolega2@firma.sk', inviteeEmail: 'kolega2@firma.sk' });
  snap = recMgr.getStatus(recInt.room_id);
  if (snap.state !== 'waiting' || snap.attendance.timeReached) throw new Error('❌ Nahrávanie nemalo začať pred termínom!');

  recMgr.unregisterPresence(recInt.room_id, 'cli-kol2');
  mockNowMs = scheduledMs + 5000;
  recMgr.registerPresence(recInt.room_id, { clientId: 'cli-hr', authUser: adminAuth, name: expectedAdminName, email: adminAuth.mail });
  recMgr.registerPresence(recInt.room_id, { clientId: 'cli-cand', authUser: null, name: 'Nahrávaný Kandidát', email: 'kandidat.rec@example.com', inviteeEmail: 'kandidat.rec@example.com' });
  recMgr.registerPresence(recInt.room_id, { clientId: 'cli-kol1', name: 'Kolega 1', email: 'kolega1@firma.sk', inviteeEmail: 'kolega1@firma.sk' });
  recMgr.tickAllRooms();

  snap = recMgr.registerPresence(recInt.room_id, { clientId: 'cli-kol2', name: 'Kolega 2', email: 'kolega2@firma.sk', inviteeEmail: 'kolega2@firma.sk' });
  if (snap.state !== 'recording' || snap.trigger !== 'auto') throw new Error('❌ Automatické nahrávanie sa nespustilo!');

  const chunkRes = recMgr.appendChunk(recInt.room_id, {
    sessionId: snap.sessionId,
    clientId: 'cli-cand',
    roleTag: 'kandidat',
    name: 'Nahrávaný Kandidát',
    email: 'kandidat.rec@example.com',
    mimeType: 'video/webm',
    isFinal: false,
  }, Buffer.from('WEBM_TEST_PAYLOAD_123456'));

  if (!recMgr.listRoomRecordings(recInt.room_id).length) throw new Error('❌ Záznam nebol uložený!');

  let blockedNonStaff = false;
  try {
    recMgr.controlRecording(recInt.room_id, { authUser: null, action: 'stop' });
  } catch (e) {
    if (e.statusCode === 403) blockedNonStaff = true;
  }
  if (!blockedNonStaff) throw new Error('❌ Kandidát mohol zastaviť nahrávanie!');

  mockNowMs += 2000;
  if (recMgr.controlRecording(recInt.room_id, { authUser: adminAuth, action: 'pause' }).state !== 'paused') throw new Error('❌ Pause zlyhal!');
  mockNowMs += 2000;
  if (recMgr.controlRecording(recInt.room_id, { authUser: adminAuth, action: 'resume' }).state !== 'recording') throw new Error('❌ Resume zlyhal!');
  mockNowMs += 2000;
  recMgr.controlRecording(recInt.room_id, { authUser: adminAuth, action: 'stop' });
  recMgr.tickAllRooms();
  if (recMgr.getStatus(recInt.room_id).state !== 'stopped') throw new Error('❌ Po stop sa znova zaplo nahrávanie!');
  if (recMgr.controlRecording(recInt.room_id, { authUser: adminAuth, action: 'start' }).trigger !== 'manual') throw new Error('❌ Manuálny start zlyhal!');
  recMgr.controlRecording(recInt.room_id, { authUser: adminAuth, action: 'stop' });

  const safeResolve = recMgr.resolveRecordingFilePath(recInt, dbModule.getInterviewAnalysis(recInt.id), chunkRes.fileName);
  const unsafeResolve = recMgr.resolveRecordingFilePath(recInt, dbModule.getInterviewAnalysis(recInt.id), '../../db.js');
  if (!safeResolve || unsafeResolve !== null) throw new Error('❌ Ochrana path traversal zlyhala!');

  dbModule.updateInterviewNotes(recInt.id, 'Poznámka detail testu', 'admin');
  if (!dbModule.getInterviewAuditLogs(recInt, 10).length) throw new Error('❌ Chýba audit pre detail!');

  fs.rmSync(tmpRecDir, { recursive: true, force: true });
  dbModule.deleteInterview(recInt.id, 'admin');
  console.log('   ✅ Nahrávanie, bezpečnostné práva, detail pohovoru a path traversal prešli.');
}

module.exports = { runRecordingAndDetailTests };

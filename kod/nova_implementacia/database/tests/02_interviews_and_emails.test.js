// =============================================================================
// Testy pohovorov, pripomienok, presunov, zrušení, tímov a účastníkov
// =============================================================================

const { pad2, fmtTestDate } = require('./test_helpers');

async function runInterviewsAndEmailsTests(dbModule, { adminAuth, luciaHr }) {
  console.log('\n9️⃣ Test vytvorenia pohovoru, štatistík HR a vyhodnotenia...');
  const newInterview = dbModule.createInterview({
    datum: fmtTestDate(5, '14:00'),
    hr_id: luciaHr.user_id,
    meno_respondenta: 'Tomáš Testovací',
    mail_respondenta: 'tomas.test@example.com',
    link_meeting: 'http://localhost:45681/meeting/bp-tomas-test',
    room_id: 'bp-tomas-test',
    titul_pozicia: 'Senior DevOps Inžinier',
    vyhodnotenie: 'rozpracovane',
    poznamky: 'Pohovor pre cloud infraštruktúru',
  }, 'test_hr_lucia');

  if (!newInterview.invitation?.ics || !newInterview.invitation?.html) {
    throw new Error('❌ Automatická pozvánka nebola vygenerovaná!');
  }
  if (dbModule.getInterviewsByHr(luciaHr.user_id).length === 0) {
    throw new Error('❌ getInterviewsByHr zlyhal!');
  }
  const updatedHr = dbModule.getAllHrAdmins().find(h => h.username === 'test_hr_lucia');
  if (updatedHr.pocet_interviews !== 1) throw new Error('❌ Štatistiky hr_admin sa neaktualizovali!');

  dbModule.updateInterviewEvaluation(newInterview.id, 'postupil', 'test_hr_lucia');
  if (dbModule.getInterviewById(newInterview.id).vyhodnotenie !== 'postupil') {
    throw new Error('❌ Vyhodnotenie sa neaktualizovalo!');
  }
  console.log('   ✅ Pohovor CRUD, štatistiky hr_admin a enum vyhodnotenie prešli.');

  console.log('\n🔟 Test plánovača 24h pripomienok...');
  const tomorrowDate = new Date(Date.now() + 23 * 3600 * 1000);
  const tomorrowStr = `${tomorrowDate.getFullYear()}-${pad2(tomorrowDate.getMonth() + 1)}-${pad2(tomorrowDate.getDate())} ${pad2(tomorrowDate.getHours())}:${pad2(tomorrowDate.getMinutes())}`;
  const tomorrowInt = dbModule.createInterview({
    datum: tomorrowStr,
    hr_id: adminAuth.id,
    meno_respondenta: 'Kandidát Zajtrajší',
    mail_respondenta: 'zajtra@example.com',
    link_meeting: 'https://host2.fxcomputers.net:13191/meeting/bp-zajtra-test',
    room_id: 'bp-zajtra-test',
    titul_pozicia: 'AI Engineer',
    vyhodnotenie: 'neprebehlo',
  }, 'admin');

  const rem = dbModule.generateInterviewReminder(tomorrowInt);
  if (!rem.subject.startsWith('Pripomienka: Zajtra o') || !rem.html.includes(tomorrowInt.link_meeting)) {
    throw new Error('❌ Šablóna pripomienky nezodpovedá požiadavke!');
  }
  if (!dbModule.getInterviewsNeedingReminder().some(i => i.id === tomorrowInt.id)) {
    throw new Error('❌ getInterviewsNeedingReminder nenašiel zajtrajší pohovor!');
  }
  dbModule.markReminderSent(tomorrowInt.id, 'Test plánovač');
  if (dbModule.getInterviewsNeedingReminder().some(i => i.id === tomorrowInt.id)) {
    throw new Error('❌ Pohovor po označení zostal v pending!');
  }
  dbModule.deleteInterview(tomorrowInt.id, 'admin');
  console.log('   ✅ Plánovanie pripomienok a ochrana proti duplicitám prešli.');

  console.log('\n1️⃣1️⃣ Test presunutia, zrušenia a zákazu minulých termínov...');
  const reschedInt = dbModule.createInterview({
    datum: fmtTestDate(10, '10:00'),
    hr_id: adminAuth.id,
    meno_respondenta: 'Milan Presunutý',
    mail_respondenta: 'milan.presunuty@example.com',
    link_meeting: 'https://host2.fxcomputers.net:13192/meeting/bp-milan-test',
    room_id: 'bp-milan-test',
    titul_pozicia: 'Fullstack Architekt',
    vyhodnotenie: 'neprebehlo',
  }, 'admin');
  dbModule.markReminderSent(reschedInt.id, 'admin');

  const newDate = fmtTestDate(12, '15:30');
  const reschedRes = dbModule.rescheduleInterview(reschedInt.id, newDate, 'admin');
  if (reschedRes.datum !== newDate || reschedRes.reminder_sent !== 0) {
    throw new Error('❌ Presunutie pohovoru alebo reset pripomienky zlyhal!');
  }
  const reschedMail = dbModule.generateInterviewReschedule(reschedRes, reschedRes.oldDatum, 'Zmena');
  if (!reschedMail.ics.includes('SEQUENCE:2')) throw new Error('❌ Chýba SEQUENCE:2 v .ics!');

  const cancelRes = dbModule.cancelInterview(reschedInt.id, 'admin', 'Iná ponuka');
  const cancelMail = dbModule.generateInterviewCancellation(cancelRes, 'Iná ponuka');
  if (cancelRes.vyhodnotenie !== 'zruseny' || !cancelMail.ics.includes('METHOD:CANCEL')) {
    throw new Error('❌ Zrušenie pohovoru alebo storno .ics zlyhalo!');
  }

  let pastBlocked = false;
  try {
    dbModule.createInterview({
      datum: '2020-01-01 10:00',
      hr_id: adminAuth.id,
      meno_respondenta: 'Minulý',
      mail_respondenta: 'minuly@example.com',
      link_meeting: 'https://host2.fxcomputers.net:13192/meeting/bp-past-test',
      room_id: 'bp-past-test',
    }, 'admin');
  } catch (_) {
    pastBlocked = true;
  }
  if (!pastBlocked) throw new Error('❌ Dovolené vytvorenie pohovoru v minulosti!');
  dbModule.deleteInterview(reschedInt.id, 'admin');
  console.log('   ✅ Presun, zrušenie, storno .ics a kontrola minulosti v poriadku.');

  console.log('\n1️⃣2️⃣ Test tímových pozvánok a personalizácie linkov...');
  const teamInt = dbModule.createInterview({
    datum: fmtTestDate(20, '14:00'),
    hr_id: adminAuth.id,
    meno_respondenta: 'Kandidát s tímom',
    mail_respondenta: 'kandidat.tim@example.com',
    link_meeting: 'https://host2.fxcomputers.net:13192/meeting/bp-tim-test',
    room_id: 'bp-tim-test',
    titul_pozicia: 'Tech Lead / Python',
    dalsie_maily: 'teamleader@firma.sk, techlead@firma.sk',
  }, 'admin');
  dbModule.addInterviewColleague(teamInt.id, 'observer.novak@firma.sk', 'admin');
  const colMail = dbModule.generateColleagueInvitation(teamInt, { recipientEmail: 'teamleader@firma.sk', role: 'Team Leader' });
  if (!colMail.html.includes('invitee=teamleader%40firma.sk')) {
    throw new Error('❌ Tímová pozvánka neobsahuje ?invitee=!');
  }

  const expectedAdminName = `${adminAuth.meno} ${adminAuth.priezvisko}`.trim();
  const staffAuto = dbModule.resolveMeetingParticipant(teamInt.room_id, { authUser: adminAuth, autoJoin: true });
  const candRes = dbModule.resolveMeetingParticipant(teamInt.room_id, { inviteeEmail: 'kandidat.tim@example.com' });
  const extRes = dbModule.resolveMeetingParticipant(teamInt.room_id, { inviteeEmail: 'teamleader@firma.sk' });
  const anonAuto = dbModule.resolveMeetingParticipant(teamInt.room_id, { authUser: null, autoJoin: true });
  if (!staffAuto.autoJoin || staffAuto.name !== expectedAdminName || !staffAuto.canControlRecording) {
    throw new Error('❌ resolveMeetingParticipant zlyhal pre staff_autojoin!');
  }
  if (candRes.source !== 'candidate_invite' || candRes.canControlRecording || extRes.source !== 'external_invitee' || anonAuto.autoJoin) {
    throw new Error('❌ resolveMeetingParticipant zlyhal pre kandidáta alebo hosťa!');
  }

  const snap = dbModule.getLiveDatabaseSnapshot();
  if (!snap.stats || !Array.isArray(snap.tables.interview)) throw new Error('❌ Snapshot DB zlyhal!');

  dbModule.deleteInterview(teamInt.id, 'admin');
  dbModule.deleteInterview(newInterview.id, 'admin');
  console.log('   ✅ Tímové pozvánky, personalizácia a snapshot DB prešli.');
}

module.exports = { runInterviewsAndEmailsTests };

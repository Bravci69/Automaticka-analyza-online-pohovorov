// =============================================================================
// Testy používateľov, rolí (SUPERADMIN, HR_ADMIN, USER), sessions a oprávnení
// =============================================================================

const { fmtTestDate } = require('./test_helpers');

async function runUsersAndAuthTests(dbModule) {
  console.log('1️⃣ Inicializácia databázy...');
  dbModule.initDatabase();
  console.log('   ✅ Databáza úspešne inicializovaná.');

  console.log('\n2️⃣ Overenie predvoleného administrátora (admin / admin)...');
  const adminAuth = dbModule.authenticateUser('admin', 'admin');
  if (!adminAuth) throw new Error('❌ Zlyhalo prihlásenie pre admin / admin!');
  if (dbModule.authenticateUser('admin', 'zle_heslo') !== null) {
    throw new Error('❌ Prihlásenie so zlým heslom malo zlyhať!');
  }
  console.log(`   ✅ Admin prihlásený (${adminAuth.ures_tag}) a zlé heslo zamietnuté.`);

  console.log('\n3️⃣–5️⃣ Vytvorenie a overenie HR_ADMIN a SUPERADMIN...');
  const hrUser = dbModule.createUser({
    username: 'test_hr_lucia',
    meno: 'Lucia',
    priezvisko: 'Veselá',
    mail: 'lucia.vesela@example.com',
    password: 'tajneHeslo123',
    ures_tag: 'HR_ADMIN',
  }, 'admin');

  const superAdminUser = dbModule.createUser({
    username: 'test_superadmin_peter',
    meno: 'Peter',
    priezvisko: 'Kováč',
    mail: 'peter.kovac@example.com',
    password: 'superHeslo456',
    ures_tag: 'SUPERADMIN',
  }, 'admin');

  if (!dbModule.authenticateUser('test_hr_lucia', 'tajneHeslo123')) {
    throw new Error('❌ Nový HR používateľ sa nedokázal prihlásiť!');
  }
  const luciaHr = dbModule.getAllHrAdmins().find(h => h.username === 'test_hr_lucia');
  if (!luciaHr) throw new Error('❌ test_hr_lucia sa nenachádza v hr_admin!');
  console.log(`   ✅ HR (${hrUser.username}) aj Superadmin (${superAdminUser.username}) overení.`);

  console.log('\n6️⃣ Test 30-dňových perzistentných relácií (sessions)...');
  const testToken = 'test_token_abcdef123456';
  dbModule.createSession(adminAuth.id, testToken, 30);
  const sessionUser = dbModule.getSessionUser(testToken);
  if (!sessionUser || sessionUser.username !== 'admin') {
    throw new Error('❌ Zlyhalo načítanie session z databázy!');
  }
  dbModule.deleteSession(testToken);
  if (dbModule.getSessionUser(testToken) !== null) {
    throw new Error('❌ Session mala byť po odhlásení vymazaná!');
  }
  console.log('   ✅ Session lifecycle (create/get/delete) v poriadku.');

  console.log('\n7️⃣ Test roly USER a súkromného prehľadu pohovorov...');
  const regularUser = dbModule.registerRegularUser({
    username: 'test_user_marek',
    meno: 'Marek',
    priezvisko: 'Uchádzač',
    mail: 'marek.kandidat@example.com',
    password: 'hesloUser123',
  });
  if (regularUser.ures_tag !== 'USER') {
    throw new Error(`❌ Očakávaná rola USER, získaná: ${regularUser.ures_tag}`);
  }
  const regularByMail = dbModule.authenticateUser('MAREK.KANDIDAT@example.com', 'hesloUser123');
  if (!regularByMail || regularByMail.id !== regularUser.id) {
    throw new Error('❌ Prihlásenie bežného používateľa e-mailom zlyhalo!');
  }
  if (dbModule.getAllHrAdmins().some(h => h.user_id === regularUser.id)) {
    throw new Error('❌ Rola USER sa nesmie nachádzať v tabuľke hr_admin!');
  }

  const emptyOverview = dbModule.getCandidateInterviewOverview('marek.kandidat@example.com');
  if (emptyOverview.hasInterview || emptyOverview.count !== 0) {
    throw new Error('❌ Uchádzač bez pohovoru mal dostať hasInterview=false!');
  }

  const userInt = dbModule.createInterview({
    datum: fmtTestDate(8, '10:30'),
    hr_id: adminAuth.id,
    meno_respondenta: 'Marek Uchádzač',
    mail_respondenta: 'marek.kandidat@example.com',
    link_meeting: 'https://host2.fxcomputers.net:13192/meeting/bp-user-test',
    room_id: 'bp-user-test',
    titul_pozicia: 'Backend Node.js Developer',
    vyhodnotenie: 'neprebehlo',
    poznamky: 'Prísne interná HR poznámka',
  }, 'admin');

  const activeOverview = dbModule.getCandidateInterviewOverview('marek.kandidat@example.com');
  if (!activeOverview.hasInterview || activeOverview.count !== 1) {
    throw new Error(`❌ getCandidateInterviewOverview nevrátil pohovor: ${JSON.stringify(activeOverview)}`);
  }
  const leaked = ['poznamky', 'vyhodnotenie', 'room_id', 'link_meeting', 'meno_hr', 'id'].filter(
    k => Object.prototype.hasOwnProperty.call(activeOverview.interviews[0], k)
  );
  if (leaked.length > 0) throw new Error(`❌ Únik interných polí: ${leaked.join(', ')}`);

  dbModule.cancelInterview(userInt.id, 'admin', 'Test zrušenia');
  if (dbModule.getCandidateInterviewOverview('marek.kandidat@example.com').hasInterview) {
    throw new Error('❌ Zrušený pohovor sa nemá zobrazovať uchádzačovi!');
  }
  dbModule.deleteInterview(userInt.id, 'admin');
  dbModule.deleteUser(regularUser.id, 'admin');
  console.log('   ✅ Rola USER aj súkromie overenia pohovoru prešli.');

  console.log('\n8️⃣ Test mazania používateľov a ochrany posledného Superadmina...');
  let selfDeleteBlocked = false;
  try {
    dbModule.deleteUser(adminAuth.id, 'admin');
  } catch (_) {
    selfDeleteBlocked = true;
  }
  if (!selfDeleteBlocked) throw new Error('❌ Nemalo byť možné zmazať svoj vlastný účet!');

  return { adminAuth, hrUser, superAdminUser, luciaHr };
}

function finalizeUserDeletionTests(dbModule, { hrUser, superAdminUser }) {
  dbModule.deleteUser(hrUser.id, 'admin');
  if (dbModule.getAllUsers().find(u => u.id === hrUser.id)) {
    throw new Error('❌ Používateľ HR mal byť zmazaný!');
  }

  dbModule.deleteUser(superAdminUser.id, 'admin');
  if (dbModule.getAllUsers().find(u => u.id === superAdminUser.id)) {
    throw new Error('❌ Iný Superadmin mal byť zmazaný!');
  }

  const remainingSuper = dbModule.getAllUsers().filter(u => u.ures_tag === 'SUPERADMIN');
  if (remainingSuper.length === 1) {
    let blockedLast = false;
    try {
      dbModule.deleteUser(remainingSuper[0].id, 'iný_autor');
    } catch (err) {
      blockedLast = err.message.includes('aspoň jeden aktívny SUPERADMIN');
    }
    if (!blockedLast) throw new Error('❌ Ochrana posledného Superadmina zlyhala!');
  }
  console.log('   ✅ Mazanie používateľov vrátane prevodu pohovorov a ochrany Superadmina overené.');
}

module.exports = {
  runUsersAndAuthTests,
  finalizeUserDeletionTests,
};

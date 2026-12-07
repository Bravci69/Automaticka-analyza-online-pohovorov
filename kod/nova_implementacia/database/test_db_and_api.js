// =============================================================================
// Spúšťač integračných testov databázy a aplikačnej logiky
// =============================================================================

const dbModule = require('./db');
const { cleanupTestData } = require('./tests/test_helpers');
const { runUsersAndAuthTests, finalizeUserDeletionTests } = require('./tests/01_users_and_auth.test');
const { runInterviewsAndEmailsTests } = require('./tests/02_interviews_and_emails.test');
const { runRecordingAndDetailTests } = require('./tests/03_recording_and_detail.test');

async function runTests() {
  console.log('🧪 Spúšťam overovacie testy databázy, rolí, API a nahrávania...\n');
  cleanupTestData(dbModule);

  const authCtx = await runUsersAndAuthTests(dbModule);
  await runInterviewsAndEmailsTests(dbModule, authCtx);
  await runRecordingAndDetailTests(dbModule, authCtx);
  finalizeUserDeletionTests(dbModule, authCtx);

  cleanupTestData(dbModule);
  console.log('\n🎉 VŠETKY TESTY PREBEHLI NA 100% ÚSPEŠNE!');
}

runTests().catch(err => {
  console.error('\n❌ Chyba pri teste:', err);
  process.exit(1);
});

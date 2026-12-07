// =============================================================================
// Pomocné funkcie pre databázové a aplikačné testy
// =============================================================================

const pad2 = n => String(n).padStart(2, '0');

function fmtTestDate(daysAhead, hm) {
  const d = new Date(Date.now() + daysAhead * 24 * 3600 * 1000);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${hm}`;
}

function cleanupTestData(dbModule) {
  try {
    dbModule.db.prepare("DELETE FROM interview WHERE room_id LIKE 'bp-%-test'").run();
    dbModule.db.prepare("DELETE FROM users WHERE username LIKE 'test_%'").run();
  } catch (_) {}
}

module.exports = {
  pad2,
  fmtTestDate,
  cleanupTestData,
};

// =============================================================================
// Databázový modul: Analýza Online Pohovorov (Vstupný rozcestník)
// Bakalárska práca - FIIT STU Bratislava | Jakub Chmura
// =============================================================================

const connection = require('./modules/connection');
const { initDatabase } = require('./modules/init_seed');
const usersRepo = require('./modules/users_repo');
const auditRepo = require('./modules/audit_repo');
const interviewsRepo = require('./modules/interviews_repo');
const icsBuilder = require('./modules/ics_builder');

const getLiveDatabaseSnapshot = auditRepo.createSnapshotReader({
  getAllUsers: usersRepo.getAllUsers,
  getAllHrAdmins: usersRepo.getAllHrAdmins,
  getAllInterviews: interviewsRepo.getAllInterviews,
});

module.exports = {
  db: connection.db,
  dbEvents: connection.dbEvents,
  initDatabase,
  hashPassword: connection.hashPassword,
  generateSalt: connection.generateSalt,
  verifyPassword: connection.verifyPassword,
  ...usersRepo,
  ...icsBuilder,
  ...interviewsRepo,
  ...interviewsRepo.templates,
  ...auditRepo,
  getLiveDatabaseSnapshot,
};

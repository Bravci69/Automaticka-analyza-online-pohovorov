// =============================================================================
// E-mailové a kalendárové (.ics) šablóny (vstupný modul)
// Bakalárska práca - FIIT STU Bratislava
// =============================================================================

const icsBuilder = require('./modules/ics_builder');
const { createEmailBuilders } = require('./modules/email_builders');

function createEmailTemplates({ getUserByEmail } = {}) {
  const builders = createEmailBuilders({ getUserByEmail });
  return {
    ...icsBuilder,
    ...builders,
  };
}

module.exports = {
  createEmailTemplates,
  ...icsBuilder,
};

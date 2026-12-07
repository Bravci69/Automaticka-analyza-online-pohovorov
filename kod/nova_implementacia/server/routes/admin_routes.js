// =============================================================================
// Cesty pre HR konzolu, správu používateľov (SUPERADMIN), audit a SMTP
// =============================================================================

const dbModule = require('../../database/db');
const mailer = require('../modules/mailer');
const {
  sendJson,
  parseJsonBody,
  requireStaffCaller,
  requireSuperadminCaller,
} = require('./http_utils');

async function handleAdminRoutes({ req, res, pathname }) {
  if (pathname === '/api/db/live' && req.method === 'GET') {
    const caller = requireStaffCaller(req, res);
    if (!caller) return true;

    if (caller.ures_tag === 'SUPERADMIN') {
      sendJson(res, 200, dbModule.getLiveDatabaseSnapshot());
      return true;
    }

    const myInterviews = dbModule.getInterviewsByHr(caller.id);
    const vyhodnotenie = dbModule.getAllVyhodnotenia();
    const safeColleagues = dbModule.getAllHrAdmins().map(h => ({
      id: h.user_id,
      username: h.username,
      meno: h.meno,
      priezvisko: h.priezvisko,
      mail: h.mail,
      ures_tag: h.ures_tag,
    }));
    const todayStr = new Date().toISOString().substring(0, 10);
    const myToday = myInterviews.filter(i => i.datum && i.datum.startsWith(todayStr)).length;

    sendJson(res, 200, {
      scoped: true,
      tables: { users: safeColleagues, hr_admin: [], interview: myInterviews, vyhodnotenie, interview_analyza: [], audit_logs: [] },
      stats: {
        totalUsers: myInterviews.length,
        totalHrAdmins: myToday,
        totalInterviews: myInterviews.length,
        postupili: myInterviews.filter(i => i.vyhodnotenie === 'postupil').length,
        nepostupili: myInterviews.filter(i => i.vyhodnotenie === 'nepostupil').length,
        rozpracovane: myInterviews.filter(i => i.vyhodnotenie === 'rozpracovane').length,
        neprebehlo: myInterviews.filter(i => i.vyhodnotenie === 'neprebehlo').length,
        dbSize: '',
        timestamp: new Date().toISOString(),
      },
    });
    return true;
  }

  if (pathname === '/api/users' && req.method === 'GET') {
    const caller = requireSuperadminCaller(req, res, 'Iba používateľ s rolou SUPERADMIN má prístup k správe používateľov.');
    if (!caller) return true;
    sendJson(res, 200, dbModule.getAllUsers());
    return true;
  }

  if (pathname === '/api/users' && req.method === 'POST') {
    const caller = requireSuperadminCaller(req, res, 'Iba používateľ s rolou SUPERADMIN má právo vytvárať nových používateľov!');
    if (!caller) return true;
    const body = await parseJsonBody(req);
    try {
      const newUser = dbModule.createUser(body, caller.username);
      sendJson(res, 201, { ok: true, user: newUser });
    } catch (err) {
      sendJson(res, 400, { error: err.message });
    }
    return true;
  }

  if (pathname.startsWith('/api/users/') && req.method === 'DELETE') {
    const caller = requireSuperadminCaller(req, res, 'Iba používateľ s rolou SUPERADMIN má právo odstrániť iného používateľa!');
    if (!caller) return true;
    const userId = parseInt(pathname.split('/api/users/')[1], 10);
    try {
      dbModule.deleteUser(userId, caller.username);
      sendJson(res, 200, { ok: true });
    } catch (err) {
      sendJson(res, 400, { error: err.message });
    }
    return true;
  }

  if (pathname === '/api/hr-admins' && req.method === 'GET') {
    const caller = requireStaffCaller(req, res);
    if (!caller) return true;
    sendJson(res, 200, dbModule.getAllHrAdmins());
    return true;
  }

  if (pathname === '/api/vyhodnotenia' && req.method === 'GET') {
    sendJson(res, 200, dbModule.getAllVyhodnotenia());
    return true;
  }

  if (pathname === '/api/email/status' && req.method === 'GET') {
    const caller = requireSuperadminCaller(req, res, 'Iba SUPERADMIN má prístup k nastaveniam SMTP.');
    if (!caller) return true;
    const cfg = mailer.getEmailConfig();
    const smtp = await mailer.verifySmtp();
    sendJson(res, 200, { ok: true, user: cfg.user, host: cfg.host, port: cfg.port, secure: cfg.secure, smtp });
    return true;
  }

  if (pathname === '/api/email/test' && req.method === 'POST') {
    const caller = requireSuperadminCaller(req, res, 'Iba SUPERADMIN môže spustiť test SMTP.');
    if (!caller) return true;
    const body = await parseJsonBody(req);
    const resTest = await mailer.sendTestEmail(body.to || body.recipient);
    sendJson(res, resTest.ok ? 200 : 500, resTest.ok
      ? { ok: true, message: `Testovací e-mail úspešne odoslaný na ${resTest.to}` }
      : { ok: false, error: resTest.error });
    return true;
  }

  if (pathname === '/api/email/config' && req.method === 'POST') {
    const caller = requireSuperadminCaller(req, res, 'Iba SUPERADMIN môže upravovať konfiguráciu SMTP.');
    if (!caller) return true;
    const body = await parseJsonBody(req);
    if (!body.pass && !body.user) {
      sendJson(res, 400, { error: 'Zadajte heslo (App Password) alebo email.' });
      return true;
    }
    const updated = mailer.updateEmailConfig({ user: body.user, pass: body.pass });
    const verifyResult = await mailer.verifySmtp();
    dbModule.logAudit('EMAIL_KONFIGURACIA_ZMENENA', caller.username, `Zmenené nastavenia odosielateľa e-mailov (${updated.user}). Výsledok overenia SMTP: ${verifyResult.ok ? 'ÚSPEŠNÉ' : verifyResult.error}`);
    sendJson(res, 200, {
      ok: true,
      user: updated.user,
      smtp: verifyResult,
      message: verifyResult.ok ? 'Heslo aplikácie bolo úspešne uložené a overené s Google SMTP!' : `Heslo bolo uložené, ale Google hlási: ${verifyResult.error}`,
    });
    return true;
  }

  return false;
}

module.exports = { handleAdminRoutes };

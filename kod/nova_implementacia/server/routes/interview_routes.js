// =============================================================================
// Cesty pre pohovory, overenie termínu (uchádzač), pozvánky a kalendár (.ics)
// =============================================================================

const dbModule = require('../../database/db');
const mailer = require('../modules/mailer');
const {
  sendJson,
  parseJsonBody,
  getAuthUser,
  canManageInterview,
  requireStaffCaller,
  generateRoomId,
  resolveMeetingHost,
  isRateLimited,
} = require('./http_utils');

async function handleInterviewRoutes({ req, res, pathname, url, isHttps, host, port }) {
  if (pathname === '/api/interviews/check-status' && req.method === 'POST') {
    const clientIp = req.socket?.remoteAddress || 'unknown';
    if (isRateLimited(`chk:${clientIp}`, 25, 60 * 1000)) {
      sendJson(res, 429, { error: 'Príliš veľa dopytov za minútu. Skúste to o chvíľu znova.' });
      return true;
    }
    const body = await parseJsonBody(req);
    try {
      sendJson(res, 200, { ok: true, ...dbModule.getCandidateInterviewOverview(body.email) });
    } catch (err) {
      sendJson(res, 400, { error: err.message });
    }
    return true;
  }

  if (pathname === '/api/my-interviews' && req.method === 'GET') {
    const caller = getAuthUser(req);
    if (!caller) {
      sendJson(res, 401, { error: 'Pre zobrazenie pohovorov sa musíte prihlásiť.' });
      return true;
    }
    try {
      sendJson(res, 200, { ok: true, email: caller.mail, ...dbModule.getCandidateInterviewOverview(caller.mail) });
    } catch (err) {
      sendJson(res, 400, { error: err.message });
    }
    return true;
  }

  if (pathname.match(/^\/api\/meetings\/[^/]+\/participant$/) && req.method === 'GET') {
    const roomId = decodeURIComponent(pathname.split('/api/meetings/')[1].replace(/\/participant$/, '')).trim();
    const resolved = dbModule.resolveMeetingParticipant(roomId, {
      authUser: getAuthUser(req),
      inviteeEmail: url.searchParams.get('invitee') || '',
      autoJoin: url.searchParams.get('autojoin') === '1',
    });
    sendJson(res, 200, resolved);
    return true;
  }

  if ((pathname === '/api/interviews' || pathname === '/api/meetings') && req.method === 'GET') {
    const caller = requireStaffCaller(req, res);
    if (!caller) return true;
    const mine = url.searchParams.get('mine');
    const hrIdParam = url.searchParams.get('hr_id');

    let list;
    if (caller.ures_tag !== 'SUPERADMIN' || mine === '1' || mine === 'true') {
      list = dbModule.getInterviewsByHr(caller.id);
    } else if (hrIdParam) {
      list = dbModule.getInterviewsByHr(parseInt(hrIdParam, 10));
    } else {
      list = dbModule.getAllInterviews();
    }

    sendJson(res, 200, list.map(item => ({
      ...item,
      title: item.titul_pozicia,
      hrName: item.meno_hr,
      meetingUrl: item.link_meeting,
      createdAt: item.created_at,
    })));
    return true;
  }

  if ((pathname === '/api/interviews' || pathname === '/api/meetings') && req.method === 'POST') {
    const caller = requireStaffCaller(req, res);
    if (!caller) return true;
    const body = await parseJsonBody(req);
    const roomId = body.roomId || body.room_id || generateRoomId();
    const link_meeting = body.link_meeting || `${isHttps ? 'https' : 'http'}://${resolveMeetingHost(req, host, port)}/meeting/${roomId}`;

    let hr_id = caller.id;
    if (caller.ures_tag === 'SUPERADMIN') {
      hr_id = body.hr_id ? parseInt(body.hr_id, 10) : (dbModule.getAllUsers()[0]?.id || caller.id || 1);
    }

    const rawDatum = body.datum || body.date;
    if (!rawDatum) {
      sendJson(res, 400, { error: 'Zadajte termín pohovoru (dátum a čas).' });
      return true;
    }
    const datum = String(rawDatum).trim().replace('T', ' ');
    const parsedDate = new Date(datum.replace(' ', 'T'));
    if (isNaN(parsedDate.getTime())) {
      sendJson(res, 400, { error: 'Neplatný formát dátumu a času.' });
      return true;
    }
    if (parsedDate.getTime() < Date.now() - 60000) {
      sendJson(res, 400, { error: 'Termín pohovoru nemôže byť nastavený do minulosti.' });
      return true;
    }

    try {
      const interview = dbModule.createInterview({
        datum,
        hr_id,
        meno_respondenta: body.meno_respondenta || body.respondentName || 'Uchádzač',
        mail_respondenta: body.mail_respondenta || body.respondentEmail || 'uchadzac@example.com',
        link_meeting,
        room_id: roomId,
        titul_pozicia: body.titul_pozicia || body.title || 'Pohovor',
        vyhodnotenie: body.vyhodnotenie || 'neprebehlo',
        poznamky: body.poznamky || '',
        dalsie_maily: body.dalsie_maily || body.colleagues || '',
      }, caller.username);

      mailer.sendInterviewConfirmation(interview).catch(e => console.error('[Server] Pozvánka zlyhala:', e));
      if (interview.dalsie_maily) {
        for (const cEmail of dbModule.parseEmailList(interview.dalsie_maily)) {
          mailer.sendColleagueInvitation(interview, cEmail, {
            role: 'Team Leader / Pozorovateľ',
            author: caller.username,
            note: 'Boli ste priradený ako člen tímu / pozorovateľ na tento online pohovor.',
          }).catch(e => console.error(`[Server] Pozvánka kolegovi ${cEmail} zlyhala:`, e));
        }
      }

      sendJson(res, 201, {
        ...interview,
        roomId: interview.room_id,
        title: interview.titul_pozicia,
        hrName: interview.meno_hr,
        meetingUrl: interview.link_meeting,
        createdAt: interview.created_at,
        invitation: interview.invitation,
      });
    } catch (err) {
      sendJson(res, 400, { error: err.message });
    }
    return true;
  }

  if (pathname.match(/^\/api\/interviews\/\d+\/invitation$/) && req.method === 'GET') {
    const caller = requireStaffCaller(req, res);
    if (!caller) return true;
    const id = parseInt(pathname.split('/api/interviews/')[1].split('/')[0], 10);
    const interview = dbModule.getInterviewById(id);
    if (!interview) return sendJson(res, 404, { error: 'Pohovor s daným ID neexistuje.' }), true;
    if (!canManageInterview(caller, interview)) return sendJson(res, 403, { error: 'Nemáte oprávnenie zobraziť pozvánku tohto pohovoru.' }), true;
    sendJson(res, 200, { ok: true, interview, invitation: dbModule.generateInterviewInvitation(interview) });
    return true;
  }

  if (pathname.match(/^\/api\/interviews\/\d+\/ics$/) && req.method === 'GET') {
    const id = parseInt(pathname.split('/api/interviews/')[1].split('/')[0], 10);
    const interview = dbModule.getInterviewById(id);
    if (!interview) return sendJson(res, 404, { error: 'Pohovor s daným ID neexistuje.' }), true;
    res.writeHead(200, {
      'Content-Type': 'text/calendar; charset=utf-8',
      'Content-Disposition': `attachment; filename="pohovor-${interview.room_id || id}.ics"`,
      'Access-Control-Allow-Origin': '*',
    });
    res.end(dbModule.generateIcsContent(interview));
    return true;
  }

  if (pathname.match(/^\/api\/interviews\/\d+\/resend-invitation$/) && req.method === 'POST') {
    const caller = requireStaffCaller(req, res);
    if (!caller) return true;
    const id = parseInt(pathname.split('/api/interviews/')[1].split('/')[0], 10);
    const interview = dbModule.getInterviewById(id);
    if (!interview) return sendJson(res, 404, { error: 'Pohovor neexistuje.' }), true;
    if (!canManageInterview(caller, interview)) return sendJson(res, 403, { error: 'Nemáte oprávnenie odoslať pozvánku k tomuto pohovoru.' }), true;
    const sendResult = await mailer.sendInterviewConfirmation(interview);
    sendJson(res, 200, {
      ok: true,
      message: sendResult.ok ? 'Pozvánka bola úspešne odoslaná na e-mail uchádzača.' : `Pozvánka vygenerovaná, ale odoslanie zlyhalo: ${sendResult.error}`,
      invitation: dbModule.generateInterviewInvitation(interview),
      emailSent: sendResult.ok,
      emailError: sendResult.error || null,
    });
    return true;
  }

  if (pathname.match(/^\/api\/interviews\/\d+\/send-reminder$/) && req.method === 'POST') {
    const caller = requireStaffCaller(req, res);
    if (!caller) return true;
    const id = parseInt(pathname.split('/api/interviews/')[1].split('/')[0], 10);
    const interview = dbModule.getInterviewById(id);
    if (!interview) return sendJson(res, 404, { error: 'Pohovor neexistuje.' }), true;
    if (!canManageInterview(caller, interview)) return sendJson(res, 403, { error: 'Nemáte oprávnenie odoslať pripomienku k tomuto pohovoru.' }), true;

    const sendResult = await mailer.sendInterviewReminder(interview);
    if (sendResult.ok) {
      dbModule.markReminderSent(id, caller.username);
      sendJson(res, 200, { ok: true, message: `Pripomienka na pohovor o ${sendResult.reminderTime} bola úspešne odoslaná na e-mail ${interview.mail_respondenta}.`, time: sendResult.reminderTime });
    } else {
      sendJson(res, 500, { ok: false, error: `Zlyhalo odoslanie pripomienky: ${sendResult.error}` });
    }
    return true;
  }

  if (pathname.match(/^\/api\/interviews\/\d+\/invite-colleague$/) && req.method === 'POST') {
    const caller = requireStaffCaller(req, res);
    if (!caller) return true;
    const id = parseInt(pathname.split('/api/interviews/')[1].split('/')[0], 10);
    const interview = dbModule.getInterviewById(id);
    if (!interview) return sendJson(res, 404, { error: 'Pohovor neexistuje.' }), true;
    if (!canManageInterview(caller, interview)) return sendJson(res, 403, { error: 'Nemáte oprávnenie posielať pozvánky k tomuto pohovoru.' }), true;

    const body = await parseJsonBody(req);
    const emailList = dbModule.parseEmailList(body.emails || body.email || '');
    if (emailList.length === 0) return sendJson(res, 400, { error: 'Zadajte aspoň jednu platnú e-mailovú adresu zamestnanca.' }), true;

    let callerMail = (caller.mail || '').trim().toLowerCase();
    if (!callerMail) {
      const found = dbModule.getAllUsers().find(u => u.id === caller.id || u.username === caller.username);
      if (found?.mail) callerMail = found.mail.trim().toLowerCase();
    }
    if (callerMail && emailList.some(e => e.toLowerCase() === callerMail)) {
      return sendJson(res, 400, { ok: false, error: 'Nemôžete pozvať samého seba na pohovor.' }), true;
    }
    if (interview.mail_respondenta && emailList.some(e => e.toLowerCase() === interview.mail_respondenta.trim().toLowerCase())) {
      return sendJson(res, 400, { ok: false, error: 'Zadaná e-mailová adresa patrí uchádzačovi.' }), true;
    }

    const note = body.note || body.poznamka || 'Účasť na online výberovom pohovore';
    const role = body.role || 'Pozorovateľ / Člen tímu';
    const sentTo = [];
    const errors = [];

    for (const email of emailList) {
      try {
        const resMail = await mailer.sendColleagueInvitation(interview, email, { note, role, author: caller.username });
        if (resMail.ok) sentTo.push(email);
        else errors.push(`${email}: ${resMail.error || 'Chyba odoslania'}`);
      } catch (e) {
        errors.push(`${email}: ${e.message}`);
      }
    }

    let updatedInterview = interview;
    if (body.saveToInterview !== false && sentTo.length > 0) {
      dbModule.addInterviewColleague(id, sentTo, caller.username);
      updatedInterview = dbModule.getInterviewById(id);
    }
    if (sentTo.length === 0 && errors.length > 0) {
      return sendJson(res, 500, { ok: false, error: `Nepodarilo sa odoslať pozvánku: ${errors.join('; ')}` }), true;
    }
    sendJson(res, 200, { ok: true, sentTo, errors: errors.length ? errors : undefined, message: `Pozvánka odoslaná na: ${sentTo.join(', ')}.`, interview: updatedInterview });
    return true;
  }

  if (pathname.match(/^\/api\/interviews\/\d+\/reschedule$/) && req.method === 'POST') {
    const caller = requireStaffCaller(req, res);
    if (!caller) return true;
    const id = parseInt(pathname.split('/api/interviews/')[1].split('/')[0], 10);
    const interview = dbModule.getInterviewById(id);
    if (!interview) return sendJson(res, 404, { error: 'Pohovor neexistuje.' }), true;
    if (!canManageInterview(caller, interview)) return sendJson(res, 403, { error: 'Nemáte oprávnenie presunúť tento pohovor.' }), true;

    const { datum, reason, notifyCandidate } = await parseJsonBody(req);
    if (!datum) return sendJson(res, 400, { error: 'Zadajte nový dátum a čas pohovoru.' }), true;
    try {
      const updated = dbModule.rescheduleInterview(id, String(datum).trim().replace('T', ' '), caller.username);
      const emailResult = notifyCandidate !== false ? await mailer.sendInterviewRescheduled(updated, updated.oldDatum, reason || '') : { ok: false };
      sendJson(res, 200, {
        ok: true,
        interview: updated,
        emailSent: emailResult.ok,
        emailError: emailResult.error || null,
        message: `Pohovor bol presunutý na termín ${updated.datum}.${emailResult.ok ? ' Odoslaný aktualizovaný e-mail s .ics prílohou.' : ''}`,
      });
    } catch (err) {
      sendJson(res, 400, { error: err.message });
    }
    return true;
  }

  if (pathname.match(/^\/api\/interviews\/\d+\/cancel$/) && req.method === 'POST') {
    const caller = requireStaffCaller(req, res);
    if (!caller) return true;
    const id = parseInt(pathname.split('/api/interviews/')[1].split('/')[0], 10);
    const interview = dbModule.getInterviewById(id);
    if (!interview) return sendJson(res, 404, { error: 'Pohovor neexistuje.' }), true;
    if (!canManageInterview(caller, interview)) return sendJson(res, 403, { error: 'Nemáte oprávnenie zrušiť tento pohovor.' }), true;

    const { reason, notifyCandidate } = await parseJsonBody(req);
    try {
      const cancelled = dbModule.cancelInterview(id, caller.username, reason || '');
      const emailResult = notifyCandidate !== false ? await mailer.sendInterviewCancelled(cancelled, reason || '') : { ok: false };
      sendJson(res, 200, {
        ok: true,
        interview: cancelled,
        emailSent: emailResult.ok,
        emailError: emailResult.error || null,
        message: `Pohovor #${id} bol úspešne zrušený.${emailResult.ok ? ' Odoslaný e-mail o zrušení.' : ''}`,
      });
    } catch (err) {
      sendJson(res, 400, { error: err.message });
    }
    return true;
  }

  if (pathname.match(/^\/api\/interviews\/\d+\/vyhodnotenie$/) && req.method === 'PATCH') {
    const caller = requireStaffCaller(req, res);
    if (!caller) return true;
    const id = parseInt(pathname.split('/api/interviews/')[1].split('/')[0], 10);
    const interview = dbModule.getInterviewById(id);
    if (interview && !canManageInterview(caller, interview)) {
      return sendJson(res, 403, { error: 'Nemáte oprávnenie upravovať vyhodnotenie tohto pohovoru.' }), true;
    }
    const { vyhodnotenie } = await parseJsonBody(req);
    try {
      dbModule.updateInterviewEvaluation(id, vyhodnotenie, caller.username);
      sendJson(res, 200, { ok: true, id, vyhodnotenie });
    } catch (err) {
      sendJson(res, 400, { error: err.message });
    }
    return true;
  }

  if (pathname.match(/^\/api\/interviews\/\d+\/notes$/) && req.method === 'PATCH') {
    const caller = requireStaffCaller(req, res);
    if (!caller) return true;
    const id = parseInt(pathname.split('/api/interviews/')[1].split('/')[0], 10);
    const interview = dbModule.getInterviewById(id);
    if (!interview) return sendJson(res, 404, { error: 'Pohovor neexistuje.' }), true;
    if (!canManageInterview(caller, interview)) return sendJson(res, 403, { error: 'Nemáte oprávnenie upravovať poznámky tohto pohovoru.' }), true;
    const { poznamky } = await parseJsonBody(req);
    sendJson(res, 200, { ok: true, interview: dbModule.updateInterviewNotes(id, poznamky, caller.username) });
    return true;
  }

  if ((pathname.startsWith('/api/interviews/') || pathname.startsWith('/api/meetings/')) && req.method === 'DELETE') {
    const caller = requireStaffCaller(req, res);
    if (!caller) return true;
    const rawId = pathname.replace(/^\/api\/(interviews|meetings)\//, '');
    const numId = parseInt(rawId, 10);
    const targetId = isNaN(numId) ? rawId : numId;
    const interview = dbModule.getInterviewById(targetId);
    if (interview && !canManageInterview(caller, interview)) {
      return sendJson(res, 403, { error: 'Nemáte oprávnenie vymazať tento pohovor.' }), true;
    }
    dbModule.deleteInterview(targetId, caller.username);
    sendJson(res, 200, { ok: true });
    return true;
  }

  return false;
}

module.exports = { handleInterviewRoutes };

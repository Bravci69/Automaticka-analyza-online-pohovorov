// =============================================================================
// E-mailový modul: Odosielanie pozvánok, pripomienok, presunov a zrušení
// Bakalárska práca - FIIT STU Bratislava | Jakub Chmura
// =============================================================================

const dbModule = require('../../database/db');
const { getEmailConfig, updateEmailConfig, createTransporter, verifySmtp } = require('./smtp_config');

function resolveInterviewRecord(interviewOrId) {
  if (typeof interviewOrId === 'number' || typeof interviewOrId === 'string') {
    return dbModule.getInterviewById(parseInt(interviewOrId, 10));
  }
  return interviewOrId;
}

function formatSmtpError(err, cfg) {
  let extra = '';
  if (err.message && err.message.includes('BadCredentials')) {
    extra = ' (Google vyžaduje Heslo aplikácie / App Password)';
    console.warn(`[Mailer] ⚠️ UPOZORNENIE: Účet ${cfg.user} vyžaduje 16-miestne Heslo aplikácie pre SMTP.`);
  }
  return { message: err.message + extra, extra };
}

async function dispatchMail(transporter, cfg, { to, subject, text, html, icsFilename, icsContent, icsMethod = 'REQUEST' }) {
  return transporter.sendMail({
    from: cfg.from,
    to,
    subject,
    text,
    html,
    attachments: icsContent
      ? [{ filename: icsFilename, content: icsContent, contentType: `text/calendar; charset=utf-8; method=${icsMethod}` }]
      : [],
  });
}

async function sendInterviewConfirmation(interviewOrId) {
  const interview = resolveInterviewRecord(interviewOrId);
  if (!interview) return { ok: false, error: 'Pohovor nebol nájdený v databáze.' };

  const cfg = getEmailConfig();
  const inv = dbModule.generateInterviewInvitation(interview);
  try {
    const info = await dispatchMail(createTransporter(), cfg, {
      to: interview.mail_respondenta,
      subject: inv.subject,
      text: inv.text,
      html: inv.html,
      icsFilename: `pohovor-${interview.room_id || interview.id}.ics`,
      icsContent: inv.ics,
    });
    dbModule.logAudit('EMAIL_POZVANKA_ODOSLANA', 'Mailer', `Potvrdzujúci e-mail s pozvánkou na pohovor "${interview.titul_pozicia}" úspešne odoslaný uchádzačovi ${interview.meno_respondenta} (${interview.mail_respondenta}). Link: ${interview.link_meeting}`);
    return { ok: true, messageId: info.messageId };
  } catch (err) {
    const { message } = formatSmtpError(err, cfg);
    dbModule.logAudit('EMAIL_CHYBA', 'Mailer', `Nepodarilo sa odoslať potvrdzujúci e-mail na ${interview.mail_respondenta}: ${message}`);
    return { ok: false, error: message };
  }
}

async function sendColleagueInvitation(interviewOrId, recipientEmail, options = {}) {
  const interview = resolveInterviewRecord(interviewOrId);
  if (!interview) return { ok: false, error: 'Pohovor nebol nájdený v databáze.' };
  if (!recipientEmail || typeof recipientEmail !== 'string' || !recipientEmail.includes('@')) {
    return { ok: false, error: 'Neplatná e-mailová adresa zamestnanca.' };
  }

  const cleanEmail = recipientEmail.trim();
  const cfg = getEmailConfig();
  const colInv = dbModule.generateColleagueInvitation(interview, {
    recipientEmail: cleanEmail,
    role: options.role || 'Pozorovateľ / Člen tímu',
    note: options.note || options.poznámka || '',
  });

  try {
    const info = await dispatchMail(createTransporter(), cfg, {
      to: cleanEmail,
      subject: colInv.subject,
      text: colInv.text,
      html: colInv.html,
      icsFilename: `tim-pohovor-${interview.room_id || interview.id}.ics`,
      icsContent: colInv.ics,
    });
    dbModule.logAudit('EMAIL_POZVANKA_KOLEGOVI', options.author || 'Mailer', `E-mailová pozvánka na pohovor "${interview.titul_pozicia}" (Kandidát: ${interview.meno_respondenta}) úspešne odoslaná kolegovi: ${cleanEmail}. Link: ${interview.link_meeting}`);
    return { ok: true, messageId: info.messageId, sentTo: cleanEmail };
  } catch (err) {
    const { message } = formatSmtpError(err, cfg);
    dbModule.logAudit('EMAIL_CHYBA', options.author || 'Mailer', `Nepodarilo sa odoslať pozvánku kolegovi na ${cleanEmail}: ${message}`);
    return { ok: false, error: message };
  }
}

async function sendInterviewReminder(interviewOrId) {
  const interview = resolveInterviewRecord(interviewOrId);
  if (!interview) return { ok: false, error: 'Pohovor nebol nájdený v databáze.' };

  const cfg = getEmailConfig();
  const reminder = dbModule.generateInterviewReminder(interview);

  try {
    const transporter = createTransporter();
    const info = await dispatchMail(transporter, cfg, {
      to: interview.mail_respondenta,
      subject: reminder.subject,
      text: reminder.text,
      html: reminder.html,
      icsFilename: `pripomienka-${interview.room_id || interview.id}.ics`,
      icsContent: reminder.ics,
    });

    if (interview.dalsie_maily) {
      for (const cEmail of dbModule.parseEmailList(interview.dalsie_maily)) {
        try {
          const cRem = dbModule.generateInterviewReminder(interview, { recipientEmail: cEmail, isColleague: true });
          await dispatchMail(transporter, cfg, {
            to: cEmail,
            subject: cRem.subject,
            text: cRem.text,
            html: cRem.html,
            icsFilename: `pripomienka-${interview.room_id || interview.id}.ics`,
            icsContent: cRem.ics,
          });
        } catch (cErr) {
          console.warn(`[Mailer] Pripomienka kolegovi ${cEmail} zlyhala:`, cErr.message);
        }
      }
    }
    return { ok: true, messageId: info.messageId, reminderTime: reminder.time };
  } catch (err) {
    return { ok: false, error: formatSmtpError(err, cfg).message };
  }
}

async function sendInterviewRescheduled(interviewOrId, oldDatum, reason = '') {
  const interview = resolveInterviewRecord(interviewOrId);
  if (!interview) return { ok: false, error: 'Pohovor nebol nájdený v databáze.' };

  const cfg = getEmailConfig();
  const resched = dbModule.generateInterviewReschedule(interview, oldDatum, reason);

  try {
    const transporter = createTransporter();
    const info = await dispatchMail(transporter, cfg, {
      to: interview.mail_respondenta,
      subject: resched.subject,
      text: resched.text,
      html: resched.html,
      icsFilename: `novy-termin-${interview.room_id || interview.id}.ics`,
      icsContent: resched.ics,
    });

    dbModule.logAudit('EMAIL_PRESUN_ODOSLANY', 'Mailer', `E-mail s novým termínom "${interview.datum}" pohovoru "${interview.titul_pozicia}" úspešne odoslaný uchádzačovi ${interview.meno_respondenta} (${interview.mail_respondenta}).`);

    if (interview.dalsie_maily) {
      for (const cEmail of dbModule.parseEmailList(interview.dalsie_maily)) {
        try {
          const colMail = dbModule.generateInterviewReschedule(interview, oldDatum, reason, { recipientEmail: cEmail, isColleague: true });
          await dispatchMail(transporter, cfg, {
            to: cEmail,
            subject: colMail.subject,
            text: colMail.text,
            html: colMail.html,
            icsFilename: `novy-termin-${interview.room_id || interview.id}.ics`,
            icsContent: colMail.ics,
          });
        } catch (cErr) {
          console.warn(`[Mailer] Presun kolegovi ${cEmail} zlyhal:`, cErr.message);
        }
      }
    }
    return { ok: true, messageId: info.messageId, newDatum: interview.datum };
  } catch (err) {
    return { ok: false, error: err.message };
  }
}

async function sendInterviewCancelled(interviewOrId, reason = '') {
  const interview = resolveInterviewRecord(interviewOrId);
  if (!interview) return { ok: false, error: 'Pohovor nebol nájdený v databáze.' };

  const cfg = getEmailConfig();
  const cancelled = dbModule.generateInterviewCancellation(interview, reason);

  try {
    const transporter = createTransporter();
    const info = await dispatchMail(transporter, cfg, {
      to: interview.mail_respondenta,
      subject: cancelled.subject,
      text: cancelled.text,
      html: cancelled.html,
      icsFilename: `zrusenie-${interview.room_id || interview.id}.ics`,
      icsContent: cancelled.ics,
      icsMethod: 'CANCEL',
    });

    dbModule.logAudit('EMAIL_ZRUSENIE_ODOSLANE', 'Mailer', `E-mail o zrušení pohovoru "${interview.titul_pozicia}" úspešne odoslaný uchádzačovi ${interview.meno_respondenta} (${interview.mail_respondenta}).`);

    if (interview.dalsie_maily) {
      for (const cEmail of dbModule.parseEmailList(interview.dalsie_maily)) {
        try {
          await dispatchMail(transporter, cfg, {
            to: cEmail,
            subject: `Zrušenie pohovoru (Účasť tímu): ${cancelled.subject}`,
            text: cancelled.text,
            html: cancelled.html,
            icsFilename: `zrusenie-${interview.room_id || interview.id}.ics`,
            icsContent: cancelled.ics,
            icsMethod: 'CANCEL',
          });
        } catch (cErr) {
          console.warn(`[Mailer] Zrušenie kolegovi ${cEmail} zlyhalo:`, cErr.message);
        }
      }
    }
    return { ok: true, messageId: info.messageId };
  } catch (err) {
    return { ok: false, error: err.message };
  }
}

async function sendTestEmail(toEmail) {
  const cfg = getEmailConfig();
  const nowStr = new Date().toLocaleString('sk-SK');
  try {
    const info = await createTransporter().sendMail({
      from: cfg.from,
      to: toEmail || cfg.user,
      subject: 'Testovacia správa – Automatická analýza online pohovorov FIIT STU',
      text: `Dobrý deň,\n\ntoto je overovací test odosielania e-mailov zo servera.\nČas odoslania: ${nowStr}\nOdosielateľ: ${cfg.user}\n\nSystém funguje správne.`,
      html: `<div style="font-family: sans-serif; padding: 20px; background: #f8fafc; border-radius: 8px;"><h2 style="color: #7c3aed; margin-top: 0;">Test odosielania e-mailov úspešný</h2><p><strong>Čas testu:</strong> ${nowStr}<br><strong>Odosielateľ:</strong> ${cfg.user}</p></div>`,
    });
    return { ok: true, messageId: info.messageId, to: toEmail || cfg.user };
  } catch (err) {
    return { ok: false, error: err.message };
  }
}

module.exports = {
  getEmailConfig,
  updateEmailConfig,
  verifySmtp,
  sendInterviewConfirmation,
  sendColleagueInvitation,
  sendInterviewReminder,
  sendInterviewRescheduled,
  sendInterviewCancelled,
  sendTestEmail,
};

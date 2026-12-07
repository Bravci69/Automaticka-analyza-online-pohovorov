// =============================================================================
// Generovanie jednotlivých HTML a textových e-mailových šablón
// =============================================================================

const {
  formatDateTimeSk,
  escapeHtml,
  buildPersonalizedMeetingLink,
  generateIcsContent,
} = require('./ics_builder');
const { renderEmailDocument } = require('./email_layout');

function extractTimeHm(datumStr) {
  try {
    const d = new Date(datumStr.replace(' ', 'T'));
    const pad = n => String(n).padStart(2, '0');
    return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  } catch (_) {
    return '10:00';
  }
}

function createEmailBuilders({ getUserByEmail } = {}) {
  const resolveColleagueName = (email) => {
    if (!email || typeof getUserByEmail !== 'function') return '';
    const u = getUserByEmail(email);
    return u ? `${u.meno || ''} ${u.priezvisko || ''}`.trim() : '';
  };

  function generateInterviewInvitation(interview) {
    const formattedDatum = formatDateTimeSk(interview.datum);
    const title = interview.titul_pozicia || 'Online pohovor';
    const subject = `Pozvánka na online pohovor: ${title} – FIIT STU`;
    const joinUrl = buildPersonalizedMeetingLink(interview.link_meeting, interview.mail_respondenta);

    const html = renderEmailDocument({
      headerTitle: 'Pozvánka na online pohovor',
      extraCss: `
        .info-box { background: #f8fafc; border: 1px solid #e2e8f0; border-left: 4px solid #7c3aed; border-radius: 8px; padding: 18px 20px; margin: 24px 0; }
        .btn-join { display: inline-block; background: #7c3aed; color: #ffffff !important; padding: 14px 28px; border-radius: 8px; text-decoration: none; font-weight: 700; font-size: 15px; }
      `,
      bodyHtml: `
        <p>Dobrý deň <strong>${escapeHtml(interview.meno_respondenta)}</strong>,</p>
        <p>s potešením Vás pozývame na online výberový pohovor na pozíciu <strong>${escapeHtml(title)}</strong>.</p>
        <div class="info-box">
          <div class="info-row"><span class="info-label">Dátum a čas:</span><span class="info-value">${escapeHtml(formattedDatum)}</span></div>
          <div class="info-row"><span class="info-label">HR Konzultant:</span><span class="info-value">${escapeHtml(interview.meno_hr)}</span></div>
          <div class="info-row"><span class="info-label">Pracovná pozícia:</span><span class="info-value">${escapeHtml(title)}</span></div>
          <div class="info-row"><span class="info-label">ID miestnosti:</span><span class="info-value"><code>${escapeHtml(interview.room_id)}</code></span></div>
        </div>
        <div class="btn-container">
          <a href="${joinUrl}" class="btn-join">Vstúpiť do virtuálnej miestnosti</a>
        </div>
        <p style="font-size: 13px; color: #475569; word-break: break-all;">
          Priamy odkaz na pripojenie k videohovoru:<br>
          <a href="${joinUrl}" style="color: #7c3aed;">${joinUrl}</a>
        </p>
        <div class="notice">
          <strong>Technické inštrukcie:</strong><br>
          • Pripojte sa prosím 5 minút pred stanoveným časom.<br>
          • Pohovor prebieha priamo vo webovom prehliadači (Chrome, Firefox, Edge).<br>
          • Uistite sa, že máte funkčnú webkameru a mikrofón. Počas hovoru prebieha lokálna kontrola očného kontaktu a záznam.
        </div>
      `,
      footerHtml: `Tento email bol vygenerovaný automatickým systémom správy pohovorov FIIT STU v Bratislave.<br>© ${new Date().getFullYear()} FIIT STU Bratislava`,
    });

    const text = `
Dobrý deň ${interview.meno_respondenta},

Pozývame Vás na online výberový pohovor na pozíciu: ${title}

DÁTUM A ČAS: ${formattedDatum}
HR KONZULTANT: ${interview.meno_hr}
PRACOVNÁ POZÍCIA: ${title}
KÓD MIESTNOSTI: ${interview.room_id}

ODKAZ NA PRIPOJENIE:
${joinUrl}

INŠTRUKCIE:
- Pripojte sa prosím 5 minút vopred cez webový prehliadač.
- Skontrolujte funkčnosť kamery a mikrofónu.

S pozdravom,
${interview.meno_hr}
FIIT STU v Bratislave
    `.trim();

    return {
      subject,
      recipientEmail: interview.mail_respondenta,
      recipientName: interview.meno_respondenta,
      hrName: interview.meno_hr,
      datum: interview.datum,
      formattedDatum,
      meetingUrl: joinUrl,
      html,
      text,
      ics: generateIcsContent(interview, { joinUrl }),
      sentAt: new Date().toISOString(),
      status: 'odoslana',
    };
  }

  function generateColleagueInvitation(interview, options = {}) {
    const formattedDatum = formatDateTimeSk(interview.datum);
    const title = interview.titul_pozicia || 'Online pohovor';
    const roleName = options.role || 'Pozorovateľ / Člen tímu';
    const customNote = options.note || 'Boli ste prizvaný ako člen tímu / pozorovateľ na tento online výberový pohovor.';
    const subject = `Pozvánka na online pohovor (Účasť tímu / Team Leader): ${title} – FIIT STU`;
    const colleagueName = resolveColleagueName(options.recipientEmail);
    const joinUrl = buildPersonalizedMeetingLink(interview.link_meeting, options.recipientEmail);

    const html = renderEmailDocument({
      headerTitle: 'Pozvánka na online pohovor pre tím',
      headerSub: 'Systém automatickej multimodálnej analýzy pohovorov · FIIT STU',
      headerBg: '#6d28d9',
      extraCss: `
        .team-badge { display: inline-block; background: #ede9fe; color: #6d28d9; font-size: 12px; font-weight: 700; padding: 4px 10px; border-radius: 6px; margin-bottom: 16px; }
        .details-box { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; padding: 18px 20px; margin: 20px 0; }
        .detail-row { display: flex; justify-content: space-between; padding: 7px 0; border-bottom: 1px dashed #e2e8f0; font-size: 13.5px; }
        .detail-row:last-child { border-bottom: none; }
        .detail-label { color: #64748b; font-weight: 500; }
        .detail-val { color: #0f172a; font-weight: 600; text-align: right; }
        .meeting-btn { display: inline-block; background: #6d28d9; color: #ffffff !important; text-decoration: none; padding: 13px 32px; border-radius: 8px; font-weight: 600; font-size: 15px; }
        .link-fallback { background: #f1f5f9; border-radius: 6px; padding: 10px 12px; font-family: monospace; font-size: 12px; word-break: break-all; color: #334155; margin-top: 10px; }
        .note-box { background: #fdf4ff; border-left: 4px solid #a855f7; padding: 12px 14px; border-radius: 4px; margin: 18px 0; font-size: 13px; color: #701a75; }
      `,
      bodyHtml: `
        <div class="team-badge">ÚČASŤ TÍMU / POZOROVATEĽ</div>
        <p style="font-size: 16px; font-weight: 600; margin-bottom: 14px;">Dobrý deň${colleagueName ? ' ' + escapeHtml(colleagueName) : ''},</p>
        <p>Boli ste prizvaný ako <strong>${escapeHtml(roleName)}</strong> na online výberový pohovor.</p>
        <div class="note-box"><strong>Poznámka / Účel účasti:</strong><br>${escapeHtml(customNote)}</div>
        <div class="details-box">
          <div class="detail-row"><span class="detail-label">Pracovná pozícia:</span><span class="detail-val" style="color: #6d28d9;">${escapeHtml(title)}</span></div>
          <div class="detail-row"><span class="detail-label">Kandidát:</span><span class="detail-val">${escapeHtml(interview.meno_respondenta)} (${escapeHtml(interview.mail_respondenta)})</span></div>
          <div class="detail-row"><span class="detail-label">Termín pohovoru:</span><span class="detail-val" style="color: #059669;">${escapeHtml(formattedDatum)}</span></div>
          <div class="detail-row"><span class="detail-label">HR konzultant:</span><span class="detail-val">${escapeHtml(interview.meno_hr)}</span></div>
          <div class="detail-row"><span class="detail-label">Kód miestnosti:</span><span class="detail-val">${escapeHtml(interview.room_id)}</span></div>
        </div>
        <div class="btn-container">
          <a href="${joinUrl}" class="meeting-btn" target="_blank">Pripojiť sa k pohovoru</a>
          <div class="link-fallback">${joinUrl}</div>
        </div>
        <p style="font-size: 12px; color: #64748b; text-align: center;">V prílohe nájdete súbor <code>.ics</code> pre pridanie do kalendára.</p>
      `,
      footerHtml: 'FIIT Slovenská technická univerzita v Bratislave · Projekt automatickej analýzy online pohovorov',
    });

    const text = `
Pozvánka na online pohovor (Účasť tímu / Team Leader)
Dobrý deň${colleagueName ? ' ' + colleagueName : ''},

boli ste prizvaný ako ${roleName} na online výberový pohovor:
- Pracovná pozícia: ${title}
- Kandidát: ${interview.meno_respondenta} (${interview.mail_respondenta})
- Termín: ${formattedDatum}
- HR konzultant: ${interview.meno_hr}
- Poznámka: ${customNote}

Priamy odkaz: ${joinUrl}
Kód miestnosti: ${interview.room_id}
    `.trim();

    return {
      subject,
      recipientEmail: options.recipientEmail || '',
      role: roleName,
      note: customNote,
      formattedDatum,
      html,
      text,
      ics: generateIcsContent(interview, {
        joinUrl,
        summary: `Online pohovor (Tím): ${title} – ${interview.meno_respondenta}`,
        description: `Online pohovor na pozíciu ${title}.\\nKandidát: ${interview.meno_respondenta} (${interview.mail_respondenta})\\nHR: ${interview.meno_hr}\\nRola: ${roleName}\\n\\nOdkaz na videohovor:\\n${joinUrl}`,
      }),
      sentAt: new Date().toISOString(),
    };
  }

  function generateInterviewReminder(interview, options = {}) {
    const formattedDatum = formatDateTimeSk(interview.datum);
    const time = extractTimeHm(interview.datum);
    const title = interview.titul_pozicia || 'Online pohovor';
    const targetEmail = options.recipientEmail || interview.mail_respondenta;
    const joinUrl = buildPersonalizedMeetingLink(interview.link_meeting, targetEmail);
    const isColleague = !!options.isColleague;
    const greetingName = isColleague ? resolveColleagueName(targetEmail) : interview.meno_respondenta;
    const subject = isColleague
      ? `Pripomienka (Účasť tímu): Zajtra o ${time} je online pohovor – ${title}`
      : `Pripomienka: Zajtra o ${time} máte online pohovor – ${title}`;

    const html = renderEmailDocument({
      headerTitle: 'Pripomienka online pohovoru',
      headerBg: '#15803d',
      headerExtraHtml: `<div class="badge-tomorrow">Zajtra o ${escapeHtml(time)}</div>`,
      extraCss: `
        .badge-tomorrow { display: inline-block; background: rgba(255, 255, 255, 0.22); border: 1px solid rgba(255, 255, 255, 0.4); border-radius: 20px; padding: 5px 16px; font-weight: 700; font-size: 13px; margin-top: 12px; }
        .info-box { background: #f8fafc; border: 1px solid #e2e8f0; border-left: 4px solid #15803d; border-radius: 8px; padding: 18px 20px; margin: 24px 0; }
        .btn-join { display: inline-block; background: #15803d; color: #ffffff !important; padding: 14px 28px; border-radius: 8px; text-decoration: none; font-weight: 700; font-size: 15px; }
      `,
      bodyHtml: `
        <p>Dobrý deň${greetingName ? ` <strong>${escapeHtml(greetingName)}</strong>` : ''},</p>
        <p>${isColleague
          ? `pripomíname Vám, že <strong>zajtra o ${escapeHtml(time)}</strong> sa koná online výberový pohovor na pozíciu <strong>${escapeHtml(title)}</strong> (kandidát: <strong>${escapeHtml(interview.meno_respondenta)}</strong>).`
          : `dovoľujeme si Vám pripomenúť, že <strong>zajtra o ${escapeHtml(time)}</strong> máte naplánovaný online výberový pohovor na pracovnú pozíciu <strong>${escapeHtml(title)}</strong>.`
        }</p>
        <div class="info-box">
          <div class="info-row"><span class="info-label">Dátum a čas:</span><span class="info-value">Zajtra (${escapeHtml(formattedDatum)})</span></div>
          <div class="info-row"><span class="info-label">Presný čas:</span><span class="info-value" style="color: #15803d; font-size: 16px;">${escapeHtml(time)}</span></div>
          <div class="info-row"><span class="info-label">HR Konzultant:</span><span class="info-value">${escapeHtml(interview.meno_hr)}</span></div>
          <div class="info-row"><span class="info-label">Pracovná pozícia:</span><span class="info-value">${escapeHtml(title)}</span></div>
          <div class="info-row"><span class="info-label">ID miestnosti:</span><span class="info-value"><code>${escapeHtml(interview.room_id)}</code></span></div>
        </div>
        <div class="btn-container">
          <a href="${joinUrl}" class="btn-join">Vstúpiť do virtuálnej miestnosti</a>
        </div>
        <p style="font-size: 13px; color: #475569; word-break: break-all;">
          Priamy odkaz:<br><a href="${joinUrl}" style="color: #15803d;">${joinUrl}</a>
        </p>
      `,
      footerHtml: `Tento pripomienkový email bol odoslaný automatickým systémom FIIT STU v Bratislave.<br>© ${new Date().getFullYear()} FIIT STU Bratislava`,
    });

    const text = `
Dobrý deň${greetingName ? ' ' + greetingName : ''},

Pripomíname Vám, že ZAJTRA o ${time} ${isColleague ? `sa koná online pohovor (kandidát: ${interview.meno_respondenta})` : 'máte naplánovaný online pohovor'} na pozíciu: ${title}
Termín: Zajtra (${formattedDatum})
HR konzultant: ${interview.meno_hr}
Kód miestnosti: ${interview.room_id}
Link: ${joinUrl}
    `.trim();

    return {
      subject,
      recipientEmail: targetEmail,
      recipientName: greetingName || interview.meno_respondenta,
      hrName: interview.meno_hr,
      datum: interview.datum,
      formattedDatum,
      time,
      meetingUrl: joinUrl,
      html,
      text,
      ics: generateIcsContent(interview, { joinUrl }),
      sentAt: new Date().toISOString(),
      status: 'pripravena',
    };
  }

  function generateInterviewReschedule(interview, oldDatum, reason = '', options = {}) {
    const formattedNewDatum = formatDateTimeSk(interview.datum);
    const formattedOldDatum = oldDatum ? formatDateTimeSk(oldDatum) : 'Pôvodný termín';
    const title = interview.titul_pozicia || 'Online pohovor';
    const targetEmail = options.recipientEmail || interview.mail_respondenta;
    const joinUrl = buildPersonalizedMeetingLink(interview.link_meeting, targetEmail);
    const isColleague = !!options.isColleague;
    const greetingName = isColleague ? resolveColleagueName(targetEmail) : interview.meno_respondenta;
    const subject = isColleague
      ? `Zmena termínu (Účasť tímu): ${title} – FIIT STU`
      : `Zmena termínu online pohovoru: ${title} – FIIT STU`;

    const html = renderEmailDocument({
      headerTitle: 'Presun termínu online pohovoru',
      headerBg: '#6d28d9',
      extraCss: `
        .reschedule-box { background: #f8fafc; border: 1px solid #e2e8f0; border-left: 4px solid #6d28d9; border-radius: 8px; padding: 18px 20px; margin: 24px 0; }
        .old-date { text-decoration: line-through; color: #94a3b8; font-weight: normal; }
        .new-date { color: #6d28d9; font-weight: 800; font-size: 15px; }
        .btn-join { display: inline-block; background: #6d28d9; color: #ffffff !important; padding: 14px 28px; border-radius: 8px; text-decoration: none; font-weight: 700; font-size: 15px; }
      `,
      bodyHtml: `
        <p>Dobrý deň${greetingName ? ` <strong>${escapeHtml(greetingName)}</strong>` : ''},</p>
        <p>informujeme Vás o zmene termínu online výberového pohovoru na pozíciu <strong>${escapeHtml(title)}</strong>${isColleague ? ` (kandidát: <strong>${escapeHtml(interview.meno_respondenta)}</strong>)` : ''}.</p>
        <div class="reschedule-box">
          <div class="info-row"><span class="info-label">Nový termín:</span><span class="info-value new-date">${escapeHtml(formattedNewDatum)}</span></div>
          <div class="info-row"><span class="info-label">Pôvodný termín:</span><span class="info-value old-date">${escapeHtml(formattedOldDatum)}</span></div>
          <div class="info-row"><span class="info-label">HR Konzultant:</span><span class="info-value">${escapeHtml(interview.meno_hr)}</span></div>
          <div class="info-row"><span class="info-label">Pracovná pozícia:</span><span class="info-value">${escapeHtml(title)}</span></div>
          <div class="info-row"><span class="info-label">ID miestnosti:</span><span class="info-value"><code>${escapeHtml(interview.room_id)}</code></span></div>
        </div>
        ${reason ? `<div class="reason-box"><strong>Dôvod zmeny termínu:</strong> ${escapeHtml(reason)}</div>` : ''}
        <div class="btn-container">
          <a href="${joinUrl}" class="btn-join">Vstúpiť do virtuálnej miestnosti</a>
        </div>
        <p style="font-size: 13px; color: #475569; word-break: break-all;">Odkaz zostáva nezmenený: <a href="${joinUrl}" style="color: #6d28d9;">${joinUrl}</a></p>
        <div class="notice">V prílohe tohto e-mailu nájdete aktualizovaný kalendárový súbor (.ics).</div>
      `,
      footerHtml: 'Bakalárska práca · FIIT STU v Bratislave · Systém automatickej analýzy online pohovorov',
    });

    const text = `
Dobrý deň${greetingName ? ' ' + greetingName : ''},

Informujeme Vás o zmene termínu online pohovoru na pozíciu: ${title}
Nový termín: ${formattedNewDatum}
Pôvodný termín: ${formattedOldDatum}
HR konzultant: ${interview.meno_hr}
${reason ? `Dôvod: ${reason}\n` : ''}Link: ${joinUrl}
    `.trim();

    return {
      subject,
      recipientEmail: targetEmail,
      recipientName: greetingName || interview.meno_respondenta,
      newDatum: interview.datum,
      oldDatum,
      formattedNewDatum,
      formattedOldDatum,
      html,
      text,
      ics: generateIcsContent(interview, {
        method: 'REQUEST',
        sequence: 2,
        joinUrl,
        summary: `Online pohovor: ${title} (Nový termín)`,
      }),
    };
  }

  function generateInterviewCancellation(interview, reason = '') {
    const formattedDatum = formatDateTimeSk(interview.datum);
    const title = interview.titul_pozicia || 'Online pohovor';
    const subject = `Zrušenie online pohovoru: ${title} – FIIT STU`;

    const html = renderEmailDocument({
      headerTitle: 'Zrušenie online pohovoru',
      headerBg: '#dc2626',
      extraCss: `.cancel-box { background: #fef2f2; border: 1px solid #fecaca; border-left: 4px solid #dc2626; border-radius: 8px; padding: 18px 20px; margin: 24px 0; }`,
      bodyHtml: `
        <p>Dobrý deň <strong>${escapeHtml(interview.meno_respondenta)}</strong>,</p>
        <p>dovoľujeme si Vás informovať, že online výberový pohovor na pozíciu <strong>${escapeHtml(title)}</strong> bol zrušený.</p>
        <div class="cancel-box">
          <div class="info-row"><span class="info-label">Pôvodný termín:</span><span class="info-value"><strike>${escapeHtml(formattedDatum)}</strike></span></div>
          <div class="info-row"><span class="info-label">HR Konzultant:</span><span class="info-value">${escapeHtml(interview.meno_hr)}</span></div>
          <div class="info-row"><span class="info-label">Pracovná pozícia:</span><span class="info-value">${escapeHtml(title)}</span></div>
          <div class="info-row"><span class="info-label">Status:</span><span class="info-value" style="color: #dc2626;">ZRUŠENÝ</span></div>
        </div>
        ${reason ? `<div class="reason-box"><strong>Dôvod zrušenia:</strong> ${escapeHtml(reason)}</div>` : ''}
        <p style="font-size: 13px; color: #64748b; margin-top: 20px;">V prílohe nájdete storno kalendárového záznamu (.ics).</p>
      `,
      footerHtml: 'Bakalárska práca · FIIT STU v Bratislave · Systém automatickej analýzy online pohovorov',
    });

    const text = `
Dobrý deň ${interview.meno_respondenta},

Online pohovor na pozíciu: ${title} bol zrušený.
Pôvodný termín: ${formattedDatum}
HR konzultant: ${interview.meno_hr}
Status: ZRUŠENÝ
${reason ? `Dôvod: ${reason}\n` : ''}
V prílohe nájdete storno súbor (.ics).
    `.trim();

    return {
      subject,
      recipientEmail: interview.mail_respondenta,
      recipientName: interview.meno_respondenta,
      datum: interview.datum,
      formattedDatum,
      html,
      text,
      ics: generateIcsContent(interview, {
        method: 'CANCEL',
        status: 'CANCELLED',
        sequence: 3,
        summary: `ZRUŠENÉ: Online pohovor: ${title}`,
      }),
    };
  }

  return {
    formatDateTimeSk,
    escapeHtml,
    buildPersonalizedMeetingLink,
    generateIcsContent,
    generateInterviewInvitation,
    generateColleagueInvitation,
    generateInterviewReminder,
    generateInterviewReschedule,
    generateInterviewCancellation,
  };
}

module.exports = { createEmailBuilders };

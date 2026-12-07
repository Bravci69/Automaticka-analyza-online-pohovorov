// =============================================================================
// Formátovanie dátumov, parsovanie e-mailov, personalizované linky a .ics výstup
// =============================================================================

function formatDateTimeSk(dateStr) {
  try {
    const d = new Date(dateStr.replace(' ', 'T'));
    if (isNaN(d.getTime())) return dateStr;
    const pad = n => String(n).padStart(2, '0');
    const days = ['nedeľa', 'pondelok', 'utorok', 'streda', 'štvrtok', 'piatok', 'sobota'];
    const months = ['januára', 'februára', 'marca', 'apríla', 'mája', 'júna', 'júla', 'augusta', 'septembra', 'októbra', 'novembra', 'decembra'];
    return `${d.getDate()}. ${months[d.getMonth()]} ${d.getFullYear()} o ${pad(d.getHours())}:${pad(d.getMinutes())} (${days[d.getDay()]})`;
  } catch (e) {
    return dateStr;
  }
}

function escapeHtml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function parseEmailList(input) {
  if (!input) return [];
  const rawItems = Array.isArray(input) ? input : String(input).split(/[,;\s]+/);
  return Array.from(new Set(
    rawItems
      .map(e => String(e).trim().toLowerCase())
      .filter(e => e.includes('@') && e.length > 3)
  ));
}

function buildPersonalizedMeetingLink(baseUrl, email) {
  const raw = String(baseUrl || '').trim();
  const cleanEmail = String(email || '').trim().toLowerCase();
  if (!raw || !cleanEmail || !cleanEmail.includes('@')) return raw;
  try {
    const u = new URL(raw);
    u.searchParams.set('invitee', cleanEmail);
    return u.toString();
  } catch (_) {
    const cleanBase = raw.split('#')[0];
    const sep = cleanBase.includes('?') ? '&' : '?';
    return `${cleanBase}${sep}invitee=${encodeURIComponent(cleanEmail)}`;
  }
}

function generateIcsContent(interview, options = {}) {
  const parseDate = (dStr) => {
    if (!dStr) return new Date();
    const d = new Date(String(dStr).replace(' ', 'T'));
    return isNaN(d.getTime()) ? new Date() : d;
  };
  const startDate = parseDate(interview.datum);
  const endDate = new Date(startDate.getTime() + 45 * 60 * 1000);
  const formatIcsDate = (d) => d.toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z';

  const uid = `interview-${interview.id}-${interview.room_id}@fiit.stuba.sk`;
  const now = formatIcsDate(new Date());
  const method = options.method || 'REQUEST';
  const status = options.status || (method === 'CANCEL' ? 'CANCELLED' : 'CONFIRMED');
  const sequence = options.sequence !== undefined ? options.sequence : (method === 'CANCEL' ? 2 : 0);
  const joinUrl = options.joinUrl || interview.link_meeting || '';

  const cleanTitle = (interview.titul_pozicia || 'Online pohovor').replace(/[\r\n]+/g, ' ');
  const defaultDesc = method === 'CANCEL'
    ? `Online výberový pohovor na pozíciu ${cleanTitle} bol zrušený.\\n\\nKandidát: ${interview.meno_respondenta}\\nHR Konzultant: ${interview.meno_hr}`
    : `Pozvánka na online výberový pohovor na pozíciu ${cleanTitle}.\\n\\nKandidát: ${interview.meno_respondenta}\\nHR Konzultant: ${interview.meno_hr}\\n\\nPripojenie na pohovor:\\n${joinUrl}\\n\\nSystém automatickej multimodálnej analýzy pohovorov (FIIT STU).`;

  const desc = options.description || defaultDesc;
  const summary = options.summary || (method === 'CANCEL' ? `ZRUŠENÉ: Online pohovor: ${cleanTitle}` : `Online pohovor: ${cleanTitle}`);

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//FIIT STU//Automaticka analyza online pohovorov//SK',
    'CALSCALE:GREGORIAN',
    `METHOD:${method}`,
    'BEGIN:VEVENT',
    `UID:${uid}`,
    `DTSTAMP:${now}`,
    `DTSTART:${formatIcsDate(startDate)}`,
    `DTEND:${formatIcsDate(endDate)}`,
    `SUMMARY:${summary}`,
    `DESCRIPTION:${desc}`,
    `LOCATION:${joinUrl || 'Online'}`,
    `URL:${joinUrl}`,
    `STATUS:${status}`,
    `SEQUENCE:${sequence}`,
  ];

  if (method !== 'CANCEL') {
    lines.push(
      'BEGIN:VALARM',
      'TRIGGER:-PT15M',
      'ACTION:DISPLAY',
      'DESCRIPTION:Pripomienka: Online pohovor začína o 15 minút',
      'END:VALARM'
    );
  }

  lines.push('END:VEVENT', 'END:VCALENDAR');
  return lines.join('\r\n');
}

module.exports = {
  formatDateTimeSk,
  escapeHtml,
  parseEmailList,
  buildPersonalizedMeetingLink,
  generateIcsContent,
};

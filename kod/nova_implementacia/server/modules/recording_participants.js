// =============================================================================
// Klasifikácia účastníkov a vyhodnocovanie prezenčných podmienok nahrávania
// =============================================================================

function normalizeEmail(value) {
  return String(value || '').trim().toLowerCase();
}

function isStaffUser(user) {
  return !!(user && (user.ures_tag === 'SUPERADMIN' || user.ures_tag === 'HR_ADMIN'));
}

function classifyParticipant(dbModule, interview, { authUser = null, name = '', email = '', inviteeEmail = '', autoJoin = false } = {}) {
  const cleanInvitee = normalizeEmail(inviteeEmail);
  const cleanEmail = normalizeEmail(email);
  const effectiveEmail = cleanInvitee || cleanEmail;
  const staffAuth = isStaffUser(authUser);
  const authMail = staffAuth ? normalizeEmail(authUser.mail) : '';

  const candEmail = interview ? normalizeEmail(interview.mail_respondenta) : '';
  const hrEmail = interview ? normalizeEmail(interview.hr_mail) : '';
  const isPlaceholder = !interview
    || !interview.meno_respondenta
    || interview.meno_respondenta === 'Kandidát'
    || interview.poznamky === 'Vytvorené priamym vstupom cez link';

  const colleagueEmails = interview
    ? dbModule.parseEmailList(interview.dalsie_maily).filter(e => e && e !== candEmail)
    : [];

  if (staffAuth && (autoJoin || !cleanInvitee)) {
    const fullName = `${authUser.meno || ''} ${authUser.priezvisko || ''}`.trim() || authUser.username || name || 'HR';
    return {
      roleTag: 'hr',
      isInterviewer: true,
      isCandidate: false,
      isColleague: !!(authMail && colleagueEmails.includes(authMail)),
      matchedEmail: authMail || effectiveEmail,
      canControlRecording: true,
      displayName: String(name || fullName).trim(),
    };
  }

  if (!isPlaceholder && candEmail && effectiveEmail === candEmail) {
    return {
      roleTag: 'kandidat',
      isInterviewer: false,
      isCandidate: true,
      isColleague: false,
      matchedEmail: candEmail,
      canControlRecording: false,
      displayName: String(name || interview.meno_respondenta || 'Kandidát').trim(),
    };
  }

  if (
    effectiveEmail
    && colleagueEmails.includes(effectiveEmail)
    && (!staffAuth || (cleanInvitee && cleanInvitee === effectiveEmail && effectiveEmail !== hrEmail))
  ) {
    return {
      roleTag: 'kolega',
      isInterviewer: false,
      isCandidate: false,
      isColleague: true,
      matchedEmail: effectiveEmail,
      canControlRecording: !!(staffAuth && authMail === effectiveEmail),
      displayName: String(name || effectiveEmail).trim(),
    };
  }

  if (staffAuth) {
    const fullName = `${authUser.meno || ''} ${authUser.priezvisko || ''}`.trim() || authUser.username || name || 'HR';
    return {
      roleTag: 'hr',
      isInterviewer: true,
      isCandidate: false,
      isColleague: !!(authMail && colleagueEmails.includes(authMail)),
      matchedEmail: authMail || effectiveEmail,
      canControlRecording: true,
      displayName: String(name || fullName).trim(),
    };
  }

  if (effectiveEmail && colleagueEmails.includes(effectiveEmail)) {
    return {
      roleTag: 'kolega',
      isInterviewer: false,
      isCandidate: false,
      isColleague: true,
      matchedEmail: effectiveEmail,
      canControlRecording: false,
      displayName: String(name || effectiveEmail).trim(),
    };
  }

  if (!isPlaceholder && !candEmail && !cleanInvitee) {
    return {
      roleTag: 'kandidat',
      isInterviewer: false,
      isCandidate: true,
      isColleague: false,
      matchedEmail: '',
      canControlRecording: false,
      displayName: String(name || interview.meno_respondenta || 'Kandidát').trim(),
    };
  }

  return {
    roleTag: 'ucastnik',
    isInterviewer: false,
    isCandidate: false,
    isColleague: false,
    matchedEmail: effectiveEmail,
    canControlRecording: false,
    displayName: String(name || effectiveEmail || 'Účastník').trim(),
  };
}

function evaluateRoomAttendance(dbModule, interview, activeParticipants, nowMs, parseInterviewDatumMs) {
  const candEmail = interview ? normalizeEmail(interview.mail_respondenta) : '';
  const isPlaceholder = !interview
    || !interview.meno_respondenta
    || interview.meno_respondenta === 'Kandidát'
    || interview.poznamky === 'Vytvorené priamym vstupom cez link';

  const requiredColleagues = interview
    ? dbModule.parseEmailList(interview.dalsie_maily).filter(e => e && e !== candEmail)
    : [];

  const activeEmails = new Set(
    activeParticipants.map(p => normalizeEmail(p.matchedEmail || p.email)).filter(Boolean)
  );

  const interviewerPresent = activeParticipants.some(p => p.isInterviewer);
  const candidatePresent = activeParticipants.some(
    p => p.isCandidate || (!!candEmail && normalizeEmail(p.matchedEmail || p.email) === candEmail)
  );
  const missingColleagues = requiredColleagues.filter(cMail => !activeEmails.has(cMail));

  const scheduledMs = interview ? parseInterviewDatumMs(interview.datum) : NaN;
  const isCancelled = !!(interview && interview.vyhodnotenie === 'zruseny');
  const timeReached = !isPlaceholder && !isCancelled && !isNaN(scheduledMs) && nowMs >= scheduledMs;

  const waitingFor = [];
  if (isCancelled) {
    waitingFor.push('Pohovor bol zrušený');
  } else if (isPlaceholder) {
    waitingFor.push('Pohovor nemá naplánovaný termín (HR môže spustiť nahrávanie manuálne)');
  } else {
    if (!timeReached && !isNaN(scheduledMs)) waitingFor.push(`Termín pohovoru (${interview.datum})`);
    if (!interviewerPresent) waitingFor.push('HR / vykonávateľ pohovoru');
    if (!candidatePresent) waitingFor.push(`Pozvaný kandidát (${interview.meno_respondenta || interview.mail_respondenta})`);
    if (missingColleagues.length > 0) waitingFor.push(`Ďalší pozvaní účastníci (${missingColleagues.join(', ')})`);
  }

  const autoConditionsMet = !isPlaceholder
    && !isCancelled
    && timeReached
    && interviewerPresent
    && candidatePresent
    && missingColleagues.length === 0;

  return {
    activeParticipants,
    interviewerPresent,
    candidatePresent,
    requiredColleagues,
    missingColleagues,
    timeReached,
    autoConditionsMet,
    waitingFor,
  };
}

module.exports = {
  normalizeEmail,
  isStaffUser,
  classifyParticipant,
  evaluateRoomAttendance,
};

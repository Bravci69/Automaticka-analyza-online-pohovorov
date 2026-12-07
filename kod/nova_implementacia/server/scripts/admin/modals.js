// =============================================================================
// HR Admin Konzola – Modály pozvánok, SMTP, presunu, zrušenia a tímu
// =============================================================================



function setModalStatusBox(statusBox, variant, message, isHtml = false) {
    if (!statusBox) return;
    statusBox.className = `modal-status-box ${variant || ''}`.trim();
    statusBox.style.display = 'block';
    if (isHtml) {
        statusBox.innerHTML = message;
    } else {
        statusBox.textContent = message;
    }
}

// -------------------------------------------------------------
// POZVÁNKY A ICALENDAR (.ICS)
// -------------------------------------------------------------

async function openInvitationModal(interviewId) {
    currentModalInterviewId = interviewId;
    try {
        const res = await fetch(`/api/interviews/${interviewId}/invitation`, {
            headers: { 'Authorization': `Bearer ${authToken}` }
        });
        if (!res.ok) {
            alert('Nepodarilo sa načítať pozvánku');
            return;
        }
        const data = await res.json();
        const inv = data.invitation;

        document.getElementById('invModalRecipient').textContent = `${inv.recipientName} (${inv.recipientEmail})`;
        document.getElementById('invModalDatum').textContent = inv.formattedDatum || inv.datum;
        document.getElementById('invModalHr').textContent = inv.hrName;

        const iframe = document.getElementById('invModalIframe');
        iframe.srcdoc = inv.html;

        document.getElementById('invitationModal').classList.add('active');
    } catch (e) {
        alert('Chyba načítania pozvánky: ' + e.message);
    }
}

function closeInvitationModal() {
    document.getElementById('invitationModal').classList.remove('active');
    currentModalInterviewId = null;
}

function viewLastInvitation() {
    if (lastCreatedInterview && lastCreatedInterview.id) {
        openInvitationModal(lastCreatedInterview.id);
    }
}

function downloadLastIcs() {
    if (lastCreatedInterview && lastCreatedInterview.id) {
        downloadInterviewIcs(lastCreatedInterview.id);
    }
}

function downloadInterviewIcs(interviewId) {
    window.open(`/api/interviews/${interviewId}/ics`, '_blank');
}

function downloadModalIcs() {
    if (currentModalInterviewId) {
        downloadInterviewIcs(currentModalInterviewId);
    }
}

async function resendModalInvitation() {
    if (!currentModalInterviewId) return;
    try {
        const res = await fetch(`/api/interviews/${currentModalInterviewId}/resend-invitation`, {
            method: 'POST',
            headers: { 'Authorization': `Bearer ${authToken}` }
        });
        const data = await res.json();
        if (res.ok) {
            alert(data.message || 'Pozvánka na pohovor bola úspešne opätovne odoslaná uchádzačovi.');
        } else {
            alert('Chyba pri odosielaní: ' + (data.error || 'Neznáma chyba'));
        }
    } catch (e) {
        alert('Chyba komunikácie: ' + e.message);
    }
}

async function sendModalReminder() {
    if (!currentModalInterviewId) return;
    await sendInterviewReminder(currentModalInterviewId);
}

async function sendInterviewReminder(interviewId) {
    try {
        const res = await fetch(`/api/interviews/${interviewId}/send-reminder`, {
            method: 'POST',
            headers: { 'Authorization': `Bearer ${authToken}` }
        });
        const data = await res.json();
        if (res.ok) {
            alert(data.message || 'Pripomienka na online pohovor bola úspešne odoslaná.');
            if (typeof loadLiveDb === 'function') {
                loadLiveDb();
            }
        } else {
            const err = data.error || 'Neznáma chyba';
            if (err.includes('BadCredentials') || err.includes('Heslo aplikácie') || err.includes('535')) {
                openEmailConfigModal(err, interviewId);
            } else {
                alert('Chyba pri odosielaní pripomienky: ' + err);
            }
        }
    } catch (e) {
        alert('Chyba komunikácie: ' + e.message);
    }
}

let pendingRetryInterviewId = null;

async function openEmailConfigModal(errorNotice, retryInterviewId) {
    if (!currentUser || currentUser.ures_tag !== 'SUPERADMIN') {
        alert('Konfigurácia SMTP patrí do správy systému a je dostupná iba pre SUPERADMINA.');
        return;
    }
    pendingRetryInterviewId = retryInterviewId || null;
    const modal = document.getElementById('emailConfigModal');
    const statusBox = document.getElementById('smtpStatusBox');
    if (!modal) return;

    if (errorNotice && statusBox) {
        setModalStatusBox(
            statusBox,
            'error',
            `<strong>Google odmietol prihlásenie (BadCredentials):</strong><br>Google pre účet oncall.noreply@gmail.com vyžaduje namiesto bežného hesla 16-miestne <strong>Heslo aplikácie (App Password)</strong>. Získate ho na <a href="https://myaccount.google.com/apppasswords" target="_blank" rel="noopener">myaccount.google.com/apppasswords</a>.`,
            true
        );
    } else if (statusBox) {
        statusBox.style.display = 'none';
    }

    try {
        const res = await fetch('/api/email/status', {
            headers: { 'Authorization': `Bearer ${authToken}` }
        });
        const data = await res.json();
        if (data.ok && document.getElementById('smtpEmailInput')) {
            document.getElementById('smtpEmailInput').value = data.user || 'oncall.noreply@gmail.com';
        }
    } catch (_) {}

    modal.classList.add('active');
}

function closeEmailConfigModal() {
    const modal = document.getElementById('emailConfigModal');
    if (modal) modal.classList.remove('active');
    pendingRetryInterviewId = null;
}

async function testSmtpConnection() {
    if (!currentUser || currentUser.ures_tag !== 'SUPERADMIN') return;
    const statusBox = document.getElementById('smtpStatusBox');
    setModalStatusBox(statusBox, 'info', 'Overujem spojenie so serverom smtp.gmail.com...');

    try {
        const res = await fetch('/api/email/status', {
            headers: { 'Authorization': `Bearer ${authToken}` }
        });
        const data = await res.json();
        if (data.smtp && data.smtp.ok) {
            setModalStatusBox(statusBox, 'success', 'SMTP spojenie a prihlasovacie údaje sú overené a funkčné.');
        } else {
            setModalStatusBox(statusBox, 'error', `Overenie zlyhalo: ${data.smtp?.error || 'Neznáma chyba'}`);
        }
    } catch (e) {
        setModalStatusBox(statusBox, 'error', 'Chyba komunikácie so serverom: ' + e.message);
    }
}

async function saveEmailConfig() {
    if (!currentUser || currentUser.ures_tag !== 'SUPERADMIN') return;
    const email = document.getElementById('smtpEmailInput')?.value?.trim();
    const pass = document.getElementById('smtpPasswordInput')?.value?.trim();

    if (!pass && !email) {
        alert('Zadajte Heslo aplikácie alebo e-mail.');
        return;
    }

    try {
        const res = await fetch('/api/email/config', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${authToken}` },
            body: JSON.stringify({ user: email, pass: pass })
        });
        const data = await res.json();

        if (res.ok) {
            if (data.smtp && data.smtp.ok) {
                alert(data.message);
                closeEmailConfigModal();
                if (pendingRetryInterviewId) {
                    const retryId = pendingRetryInterviewId;
                    pendingRetryInterviewId = null;
                    sendInterviewReminder(retryId);
                }
            } else {
                alert(data.message);
                testSmtpConnection();
            }
        } else {
            alert('Chyba: ' + (data.error || 'Nepodarilo sa uložiť konfiguráciu'));
        }
    } catch (e) {
        alert('Chyba spojenia: ' + e.message);
    }
}

// -------------------------------------------------------------
// PRESUNUTIE A ZRUŠENIE POHOVORU
// -------------------------------------------------------------

function findInterviewById(id) {
    if (!lastSnapshot?.tables?.interview) return null;
    return lastSnapshot.tables.interview.find(i => i.id === id);
}

function openRescheduleModal(id) {
    const item = findInterviewById(id);
    if (!item) {
        alert('Pohovor nebol nájdený.');
        return;
    }

    document.getElementById('rescheduleInterviewId').value = item.id;
    document.getElementById('rescheduleModalJob').textContent = item.titul_pozicia || 'Pohovor';
    document.getElementById('rescheduleModalCandidate').textContent = `${item.meno_respondenta} (${item.mail_respondenta})`;
    document.getElementById('rescheduleModalCurrentDate').textContent = item.datum;
    document.getElementById('rescheduleReasonInput').value = '';
    document.getElementById('rescheduleNotifyCandidate').checked = true;

    const statusBox = document.getElementById('rescheduleStatusBox');
    statusBox.style.display = 'none';
    statusBox.textContent = '';

    const parts = item.datum.split(' ');
    const dStr = parts[0] || '';
    const tStr = parts[1] ? parts[1].substring(0, 5) : '10:00';
    const [hStr, mStr] = tStr.split(':');

    const nowObj = new Date();
    const minToday = `${nowObj.getFullYear()}-${String(nowObj.getMonth() + 1).padStart(2, '0')}-${String(nowObj.getDate()).padStart(2, '0')}`;

    const rDate = document.getElementById('rescheduleDate');
    if (rDate) {
        rDate.min = minToday;
        rDate.value = dStr >= minToday ? dStr : minToday;
    }

    setTimePickerValues('reschedule', parseInt(hStr || '10', 10), parseInt(mStr || '0', 10));
    document.getElementById('rescheduleModal').classList.add('active');
}

function closeRescheduleModal() {
    document.getElementById('rescheduleModal').classList.remove('active');
}

async function submitRescheduleInterview() {
    const id = document.getElementById('rescheduleInterviewId').value;
    const rDate = document.getElementById('rescheduleDate').value;
    const rHour = document.getElementById('rescheduleHour').value;
    const rMin = document.getElementById('rescheduleMinute').value;

    if (!rDate) {
        alert('Vyberte prosím nový dátum pohovoru!');
        return;
    }

    const cleanDatum = `${rDate} ${rHour}:${rMin}`;
    const reason = document.getElementById('rescheduleReasonInput').value.trim();
    const notifyCandidate = document.getElementById('rescheduleNotifyCandidate').checked;

    const nowObj = new Date();
    const targetDate = new Date(`${rDate}T${rHour}:${rMin}`);

    const statusBox = document.getElementById('rescheduleStatusBox');
    const btn = document.getElementById('btnConfirmReschedule');

    if (targetDate.getTime() < nowObj.getTime() - 30000) {
        setModalStatusBox(statusBox, 'error', 'Nový termín pohovoru nemôže byť v minulosti. Vyberte prosím budúci dátum a čas (24-hodinový formát).');
        return;
    }

    btn.disabled = true;
    btn.textContent = 'Presúvam...';
    setModalStatusBox(statusBox, 'info', 'Aktualizujem termín pohovoru v databáze...');

    try {
        const res = await fetch(`/api/interviews/${id}/reschedule`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${authToken}`,
            },
            body: JSON.stringify({
                datum: cleanDatum,
                reason: reason,
                notifyCandidate: notifyCandidate,
            }),
        });

        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Zlyhal presun pohovoru.');

        setModalStatusBox(statusBox, 'success', data.message || 'Pohovor bol úspešne presunutý.');
        loadLiveDb();

        setTimeout(() => {
            closeRescheduleModal();
            btn.disabled = false;
            btn.textContent = 'Potvrdiť nový termín';
        }, 1000);
    } catch (err) {
        setModalStatusBox(statusBox, 'error', 'Chyba: ' + err.message);
        btn.disabled = false;
        btn.textContent = 'Potvrdiť nový termín';
    }
}

function openCancelInterviewModal(id) {
    const item = findInterviewById(id);
    if (!item) {
        alert('Pohovor nebol nájdený.');
        return;
    }

    document.getElementById('cancelInterviewId').value = item.id;
    document.getElementById('cancelModalJob').textContent = item.titul_pozicia || 'Pohovor';
    document.getElementById('cancelModalCandidate').textContent = `${item.meno_respondenta} (${item.mail_respondenta})`;
    document.getElementById('cancelModalDate').textContent = item.datum;
    document.getElementById('cancelReasonInput').value = '';
    document.getElementById('cancelNotifyCandidate').checked = true;

    const statusBox = document.getElementById('cancelStatusBox');
    statusBox.style.display = 'none';
    statusBox.textContent = '';

    document.getElementById('cancelInterviewModal').classList.add('active');
}

function closeCancelInterviewModal() {
    document.getElementById('cancelInterviewModal').classList.remove('active');
}

async function submitCancelInterview() {
    const id = document.getElementById('cancelInterviewId').value;
    const reason = document.getElementById('cancelReasonInput').value.trim();
    const notifyCandidate = document.getElementById('cancelNotifyCandidate').checked;

    const statusBox = document.getElementById('cancelStatusBox');
    const btn = document.getElementById('btnConfirmCancel');
    btn.disabled = true;
    btn.textContent = 'Ruším pohovor...';

    setModalStatusBox(statusBox, 'info', 'Ruším pohovor v databáze a odosielam storno e-mail...');

    try {
        const res = await fetch(`/api/interviews/${id}/cancel`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${authToken}`,
            },
            body: JSON.stringify({
                reason: reason,
                notifyCandidate: notifyCandidate,
            }),
        });

        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Zlyhalo zrušenie pohovoru.');

        setModalStatusBox(statusBox, 'success', data.message || 'Pohovor bol úspešne zrušený.');
        loadLiveDb();

        setTimeout(() => {
            closeCancelInterviewModal();
            btn.disabled = false;
            btn.textContent = 'Potvrdiť zrušenie';
        }, 1000);
    } catch (err) {
        setModalStatusBox(statusBox, 'error', 'Chyba: ' + err.message);
        btn.disabled = false;
        btn.textContent = 'Potvrdiť zrušenie';
    }
}

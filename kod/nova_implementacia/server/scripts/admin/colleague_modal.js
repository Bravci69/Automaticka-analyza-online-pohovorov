// =============================================================================
// Pohovory – Modálne okno pozvania kolegu / teamleadera na pohovor
// Bakalárska práca - FIIT STU Bratislava | Jakub Chmura
// =============================================================================



// -------------------------------------------------------------
// POZVÁNKA KOLEGU / TEAMLEADERA
// -------------------------------------------------------------

let currentColleagueInterviewId = null;

function toggleColleagueTargetType(type) {
    const isHr = type === 'hr';
    const optHr = document.getElementById('optColleagueHr');
    const optCustom = document.getElementById('optColleagueCustom');
    if (optHr) optHr.checked = isHr;
    if (optCustom) optCustom.checked = !isHr;

    const secHr = document.getElementById('sectionColleagueHr');
    const secCustom = document.getElementById('sectionColleagueCustom');
    if (secHr) secHr.style.display = isHr ? 'flex' : 'none';
    if (secCustom) secCustom.style.display = isHr ? 'none' : 'flex';

    const hrLabel = document.getElementById('optColleagueHrLabel');
    const customLabel = document.getElementById('optColleagueCustomLabel');
    if (hrLabel) hrLabel.classList.toggle('active', isHr);
    if (customLabel) customLabel.classList.toggle('active', !isHr);
}

function populateColleagueSelect() {
    const select = document.getElementById('colleagueSelectUser');
    if (!select) return;

    const users = (lastSnapshot && lastSnapshot.tables && lastSnapshot.tables.users) ? lastSnapshot.tables.users : [];
    const curVal = select.value;
    const validUsers = users.filter(u => {
        if (u.ures_tag !== 'HR_ADMIN' && u.ures_tag !== 'SUPERADMIN') return false;
        if (!u.mail) return false;
        if (!((u.meno && u.meno.trim()) || (u.priezvisko && u.priezvisko.trim()))) return false;
        if (currentUser) {
            if (currentUser.id && u.id === currentUser.id) return false;
            if (currentUser.username && u.username === currentUser.username) return false;
            if (currentUser.mail && u.mail.trim().toLowerCase() === currentUser.mail.trim().toLowerCase()) return false;
        }
        return true;
    });

    let html = '<option value="">-- Vyberte člena tímu --</option>';
    html += validUsers.map(u => {
        const fullName = `${(u.meno || '').trim()} ${(u.priezvisko || '').trim()}`.trim() || (u.username || 'Používateľ');
        return `<option value="${escapeHtml(u.mail || '')}" data-name="${escapeHtml(fullName)}" data-role="${escapeHtml(u.ures_tag || '')}" data-username="${escapeHtml(u.username || '')}">${escapeHtml(fullName)}</option>`;
    }).join('');

    select.innerHTML = html;
    if (curVal && select.querySelector(`option[value="${curVal}"]`)) {
        select.value = curVal;
    } else {
        select.value = '';
    }
}

function checkColleagueSelfEmail() {
    const input = document.getElementById('colleagueEmailInput');
    const warning = document.getElementById('colleagueSelfEmailWarning');
    if (!input || !warning) return false;

    if (!currentUser || !currentUser.mail) {
        warning.style.display = 'none';
        return false;
    }

    const myMail = currentUser.mail.trim().toLowerCase();
    const rawVal = input.value || '';
    const typedEmails = rawVal.split(/[,;\s]+/).map(e => e.trim().toLowerCase()).filter(Boolean);

    if (typedEmails.includes(myMail)) {
        warning.style.display = 'block';
        return true;
    }
    warning.style.display = 'none';
    return false;
}

function onColleagueUserSelected(email) {
    const box = document.getElementById('colleagueUserPreviewBox');
    if (!box) return;
    const select = document.getElementById('colleagueSelectUser');
    const selectedOpt = select.options[select.selectedIndex];
    if (!email || !selectedOpt || !selectedOpt.value) {
        box.style.display = 'none';
        return;
    }
    const name = selectedOpt.getAttribute('data-name') || '';
    const role = selectedOpt.getAttribute('data-role') || '';
    const username = selectedOpt.getAttribute('data-username') || '';

    box.style.display = 'block';
    box.innerHTML = `
        <div style="display: flex; align-items: center; justify-content: space-between; gap: 8px;">
            <div>
                <strong style="color: var(--text-main);">${escapeHtml(name)}</strong>
                <span style="color: var(--text-dim); font-size: 0.75rem;">(@${escapeHtml(username)})</span>
            </div>
            <span class="badge-role-tag accent">${escapeHtml(role)}</span>
        </div>
        <div style="margin-top: 4px; color: var(--primary-ink); font-size: 0.78rem;">${escapeHtml(email)}</div>
    `;
}

function openInviteColleagueModal(interviewId) {
    const item = findInterviewById(interviewId);
    if (!item) {
        alert('Pohovor nebol nájdený.');
        return;
    }
    currentColleagueInterviewId = interviewId;

    document.getElementById('colleagueModalJob').textContent = item.titul_pozicia || 'Pohovor';
    document.getElementById('colleagueModalCandidate').textContent = `${item.meno_respondenta} (${item.mail_respondenta})`;
    document.getElementById('colleagueModalDate').textContent = item.datum;
    document.getElementById('colleagueModalCurrentList').textContent = item.dalsie_maily || 'Zatiaľ žiadni';

    populateColleagueSelect();
    toggleColleagueTargetType('hr');

    const userSelect = document.getElementById('colleagueSelectUser');
    if (userSelect) userSelect.value = '';

    const previewBox = document.getElementById('colleagueUserPreviewBox');
    if (previewBox) {
        previewBox.style.display = 'none';
        previewBox.innerHTML = '';
    }

    const emailInput = document.getElementById('colleagueEmailInput');
    if (emailInput) emailInput.value = '';

    const selfWarn = document.getElementById('colleagueSelfEmailWarning');
    if (selfWarn) selfWarn.style.display = 'none';

    const noteInput = document.getElementById('colleagueNoteInput');
    if (noteInput) noteInput.value = 'Pozorovateľ / Team Leader – účasť na technickom pohovore';

    const statusBox = document.getElementById('colleagueStatusBox');
    if (statusBox) {
        statusBox.style.display = 'none';
        statusBox.textContent = '';
    }

    const btnConfirm = document.getElementById('btnConfirmSendColleague');
    if (btnConfirm) {
        btnConfirm.disabled = false;
        btnConfirm.textContent = 'Odoslať pozvánku';
    }

    document.getElementById('inviteColleagueModal').classList.add('active');
}

function closeInviteColleagueModal() {
    document.getElementById('inviteColleagueModal').classList.remove('active');
    currentColleagueInterviewId = null;
}

function openInviteColleagueFromModal() {
    if (currentModalInterviewId) {
        const id = currentModalInterviewId;
        closeInvitationModal();
        openInviteColleagueModal(id);
    }
}

async function submitInviteColleague() {
    if (!currentColleagueInterviewId) return;

    const statusBox = document.getElementById('colleagueStatusBox');
    const btnConfirm = document.getElementById('btnConfirmSendColleague');
    const isHrTarget = document.getElementById('optColleagueHr')?.checked;
    let emails = '';
    let role = 'Pozorovateľ / Člen tímu';

    if (isHrTarget) {
        const userSelect = document.getElementById('colleagueSelectUser');
        const selectedOpt = userSelect?.options[userSelect.selectedIndex];
        emails = userSelect ? userSelect.value.trim() : '';
        if (!emails) {
            alert('Vyberte prosím člena z HR adminov alebo Superadminov zo zoznamu.');
            if (userSelect) userSelect.focus();
            return;
        }
        const chosenRole = selectedOpt?.getAttribute('data-role');
        if (chosenRole) role = chosenRole === 'SUPERADMIN' ? 'Superadmin / Pozorovateľ' : 'HR Konzultant / Pozorovateľ';
    } else {
        const emailInput = document.getElementById('colleagueEmailInput');
        emails = emailInput ? emailInput.value.trim() : '';
        if (!emails) {
            alert('Zadajte prosím e-mailovú adresu zamestnanca alebo teamleadera.');
            if (emailInput) emailInput.focus();
            return;
        }
        role = 'Team Leader / Pozorovateľ';
    }

    if (currentUser && currentUser.mail) {
        const myMail = currentUser.mail.trim().toLowerCase();
        const inputEmails = emails.split(/[,;\s]+/).map(e => e.trim().toLowerCase()).filter(Boolean);
        if (inputEmails.includes(myMail)) {
            alert('Nemôžete pozvať samého seba na pohovor.');
            if (!isHrTarget) {
                const emailInput = document.getElementById('colleagueEmailInput');
                if (emailInput) emailInput.focus();
                const warning = document.getElementById('colleagueSelfEmailWarning');
                if (warning) warning.style.display = 'block';
            }
            setModalStatusBox(statusBox, 'error', 'Nemôžete pozvať samého seba na pohovor (zadaná vaša vlastná adresa).');
            return;
        }
    }

    const noteInput = document.getElementById('colleagueNoteInput');
    const note = noteInput ? noteInput.value.trim() : '';
    const saveToDb = document.getElementById('colleagueSaveToDb') ? document.getElementById('colleagueSaveToDb').checked : true;

    if (btnConfirm) {
        btnConfirm.disabled = true;
        btnConfirm.textContent = 'Odosielam pozvánku...';
    }
    setModalStatusBox(statusBox, 'info', 'Odosielam e-mail cez SMTP server na zadané adresy...');

    try {
        const res = await fetch(`/api/interviews/${currentColleagueInterviewId}/invite-colleague`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${authToken}`
            },
            body: JSON.stringify({
                emails: emails,
                note: note,
                role: role,
                saveToInterview: saveToDb
            })
        });

        const data = await res.json();
        if (!res.ok) {
            throw new Error(data.error || 'Zlyhalo odoslanie pozvánky.');
        }

        setModalStatusBox(statusBox, 'success', data.message || 'Pozvánka bola úspešne odoslaná.');
        alert(`Pozvánka na online pohovor bola úspešne odoslaná na:\n${data.sentTo.join(', ')}`);
        setTimeout(() => {
            closeInviteColleagueModal();
            loadLiveDb();
        }, 900);
    } catch (err) {
        setModalStatusBox(statusBox, 'error', `Chyba: ${err.message}`);
        alert(`Chyba pri odosielaní pozvánky: ${err.message}`);
        if (btnConfirm) {
            btnConfirm.disabled = false;
            btnConfirm.textContent = 'Odoslať pozvánku';
        }
    }
}

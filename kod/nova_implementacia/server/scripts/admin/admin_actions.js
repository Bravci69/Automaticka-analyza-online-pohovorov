// =============================================================================
// Pohovory – CRUD operácie (vyžiadanie, mazanie, hodnotenie a práca s odkazmi)
// Bakalárska práca - FIIT STU Bratislava | Jakub Chmura
// =============================================================================

// -------------------------------------------------------------
// AKCIE: Vytvorenie pohovoru, vytvorenie usera, zmena vyhodnotenia
// -------------------------------------------------------------

async function createInterview() {
    const title = document.getElementById('intTitle').value.trim();
    const respondentName = document.getElementById('intRespondentName').value.trim();
    const respondentEmail = document.getElementById('intRespondentEmail').value.trim();

    const dateVal = document.getElementById('intDate').value;
    const hourVal = document.getElementById('intTimeHour').value;
    const minVal = document.getElementById('intTimeMinute').value;

    if (!dateVal) {
        alert('Vyberte prosím dátum pohovoru!');
        return;
    }

    const datum = `${dateVal} ${hourVal}:${minVal}`;
    const targetDate = new Date(`${dateVal}T${hourVal}:${minVal}`);
    const currentNow = new Date();

    if (targetDate.getTime() < currentNow.getTime() - 30000) {
        alert('Termín pohovoru nemôže byť nastavený do minulosti.\nVyberte prosím aktuálny alebo budúci dátum a čas v 24-hodinovom formáte.');
        return;
    }

    const vyhodnotenie = document.getElementById('intVyhodnotenie').value;
    const poznamky = document.getElementById('intPoznamky').value.trim();
    const dalsieMaily = document.getElementById('intDalsieMaily') ? document.getElementById('intDalsieMaily').value.trim() : '';
    let customRoom = document.getElementById('intCustomRoom').value.trim();

    const isSuper = currentUser && currentUser.ures_tag === 'SUPERADMIN';
    let hrId;
    if (isSuper) {
        hrId = parseInt(document.getElementById('intHrSelect').value, 10);
    } else if (currentUser) {
        hrId = currentUser.id;
    }

    if (customRoom) {
        customRoom = customRoom.toLowerCase().replace(/[^a-z0-9\-]/g, '-').replace(/-+/g, '-');
    }

    try {
        const res = await fetch('/api/interviews', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${authToken}`
            },
            body: JSON.stringify({
                titul_pozicia: title,
                meno_respondenta: respondentName,
                mail_respondenta: respondentEmail,
                hr_id: hrId,
                datum: datum,
                vyhodnotenie: vyhodnotenie,
                poznamky: poznamky,
                dalsie_maily: dalsieMaily,
                roomId: customRoom || undefined
            })
        });

        const data = await res.json();
        if (!res.ok) {
            alert('Chyba: ' + (data.error || 'Nepodarilo sa vytvoriť pohovor'));
            return;
        }

        lastCreatedInterview = data;

        const panel = document.getElementById('resultPanel');
        const urlInput = document.getElementById('resultUrl');
        const meta = document.getElementById('resultMeta');
        const alertText = document.getElementById('invitationAlertText');

        panel.classList.add('active');
        urlInput.value = getMeetingUrl(data);
        meta.textContent = `Miestnosť: ${data.room_id} · Respondent: ${respondentName} · HR: ${data.hrName || ''}`;
        document.getElementById('copyBtnText').textContent = 'Kopírovať odkaz';

        if (alertText) {
            let alertHtml = `Automatická pozvánka s termínom (<strong>${escapeHtml(data.datum)}</strong>) bola odoslaná na: <strong>${escapeHtml(respondentEmail)}</strong>.`;
            if (dalsieMaily) {
                alertHtml += `<br>Pozvánka bola odoslaná aj kolegom: <strong>${escapeHtml(dalsieMaily)}</strong>.`;
            }
            alertText.innerHTML = alertHtml;
        }

        document.getElementById('intTitle').value = '';
        document.getElementById('intRespondentName').value = '';
        document.getElementById('intRespondentEmail').value = '';
        document.getElementById('intPoznamky').value = '';
        if (document.getElementById('intDalsieMaily')) document.getElementById('intDalsieMaily').value = '';
        document.getElementById('intCustomRoom').value = '';

        loadLiveDb();
    } catch (err) {
        alert('Chyba pri ukladaní do DB: ' + err.message);
    }
}

async function createNewUser() {
    if (!currentUser || currentUser.ures_tag !== 'SUPERADMIN') {
        alert('Prístup povolený iba pre SUPERADMINA.');
        return;
    }
    const role = document.getElementById('usrRole').value;
    const username = document.getElementById('usrUsername').value.trim();
    const password = document.getElementById('usrPassword').value;
    const meno = document.getElementById('usrMeno').value.trim();
    const priezvisko = document.getElementById('usrPriezvisko').value.trim();
    const mail = document.getElementById('usrMail').value.trim();

    try {
        const res = await fetch('/api/users', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${authToken}`
            },
            body: JSON.stringify({
                username,
                password,
                meno,
                priezvisko,
                mail,
                ures_tag: role
            })
        });

        const data = await res.json();
        if (!res.ok) {
            alert('Chyba: ' + (data.error || 'Nepodarilo sa vytvoriť používateľa'));
            return;
        }

        alert(`Používateľ "${username}" (${role}) bol úspešne vytvorený.`);

        document.getElementById('usrUsername').value = '';
        document.getElementById('usrPassword').value = '';
        document.getElementById('usrMeno').value = '';
        document.getElementById('usrPriezvisko').value = '';
        document.getElementById('usrMail').value = '';

        loadLiveDb();
    } catch (err) {
        alert('Chyba servera: ' + err.message);
    }
}

async function changeEvaluation(interviewId, newStatus) {
    try {
        const res = await fetch(`/api/interviews/${interviewId}/vyhodnotenie`, {
            method: 'PATCH',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${authToken}`
            },
            body: JSON.stringify({ vyhodnotenie: newStatus })
        });

        if (!res.ok) {
            const err = await res.json();
            alert('Chyba pri zmene vyhodnotenia: ' + (err.error || 'Neznáma chyba'));
        }
        loadLiveDb();
    } catch (e) {
        alert('Chyba komunikácie: ' + e.message);
    }
}

async function deleteInterview(id) {
    if (!confirm(`Naozaj chcete natrvalo zmazať pohovor #${id} z databázy?`)) return;
    try {
        await fetch(`/api/interviews/${id}`, {
            method: 'DELETE',
            headers: { 'Authorization': `Bearer ${authToken}` }
        });
        loadLiveDb();
    } catch (e) {
        alert('Chyba: ' + e.message);
    }
}

async function deleteUser(userId, username, role) {
    if (!currentUser || currentUser.ures_tag !== 'SUPERADMIN') {
        alert('Prístup povolený iba pre SUPERADMINA.');
        return;
    }
    const isSuper = role === 'SUPERADMIN';
    const warningMsg = isSuper
        ? `POZOR: Používateľ "${username}" (ID: #${userId}) má rolu SUPERADMIN.\n\nNaozaj chcete tohto Superadmina natrvalo odstrániť z databázy?\n(Existujúce pohovory budú prevedené pod vašu správu.)`
        : `Naozaj chcete natrvalo odstrániť používateľa "${username}" (ID: #${userId}) z databázy?\n\n(Existujúce pohovory budú automaticky prevedené pod vašu správu.)`;

    if (!confirm(warningMsg)) return;

    try {
        const res = await fetch(`/api/users/${userId}`, {
            method: 'DELETE',
            headers: { 'Authorization': `Bearer ${authToken}` }
        });
        const data = await res.json();
        if (!res.ok) {
            alert('Chyba pri odstraňovaní: ' + (data.error || 'Nepodarilo sa odstrániť používateľa'));
            return;
        }
        loadLiveDb();
    } catch (e) {
        alert('Chyba komunikácie so serverom: ' + e.message);
    }
}

async function copyInterviewLink() {
    const input = document.getElementById('resultUrl');
    try {
        await navigator.clipboard.writeText(input.value);
        const txt = document.getElementById('copyBtnText');
        txt.textContent = 'Skopírované do schránky';
        setTimeout(() => txt.textContent = 'Kopírovať odkaz', 2000);
    } catch (e) {
        input.select();
        document.execCommand('copy');
    }
}

function getMeetingUrl(item, { autoJoin = false } = {}) {
    if (!item) return '';
    let baseUrl = '';
    if (item.room_id) {
        baseUrl = `${window.location.origin}/meeting/${encodeURIComponent(item.room_id)}`;
    } else {
        baseUrl = item.link_meeting || '';
    }
    if (!baseUrl || !autoJoin) return baseUrl;
    const sep = baseUrl.includes('?') ? '&' : '?';
    return `${baseUrl}${sep}autojoin=1`;
}

function openInterviewDetail(interviewId) {
    if (!interviewId) return;
    window.location.href = `/interview/${encodeURIComponent(interviewId)}`;
}

function openDirectMeeting() {
    if (lastCreatedInterview) {
        window.open(getMeetingUrl(lastCreatedInterview, { autoJoin: true }), '_blank');
        return;
    }
    const url = document.getElementById('resultUrl').value;
    if (url) {
        const sep = url.includes('?') ? '&' : '?';
        window.open(`${url}${sep}autojoin=1`, '_blank');
    }
}

async function copyAnyLink(link) {
    try {
        await navigator.clipboard.writeText(link);
        alert('Odkaz na stretnutie bol skopírovaný do schránky.');
    } catch (e) {
        prompt('Skopírujte odkaz ručne:', link);
    }
}

function escapeHtml(str) {
    if (str === null || str === undefined) return '';
    const d = document.createElement('div');
    d.textContent = String(str);
    return d.innerHTML;
}

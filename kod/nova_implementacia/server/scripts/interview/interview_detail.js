// =============================================================================
// Podstránka detailu pohovoru & prehrávania nahrávok (/interview/:id)
// Bakalárska práca - FIIT STU Bratislava
// =============================================================================



let detailAuthToken = localStorage.getItem('bp_token') || '';
let detailInterviewId = null;
let detailData = null;
let detailEventSource = null;
let lastRecordingRenderSig = null;

function escapeHtml(str) {
    if (str === null || str === undefined) return '';
    const d = document.createElement('div');
    d.textContent = String(str);
    return d.innerHTML;
}

function formatBytes(bytes) {
    const b = Number(bytes || 0);
    if (b < 1024) return `${b} B`;
    if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
    return `${(b / (1024 * 1024)).toFixed(2)} MB`;
}

function formatDuration(sec) {
    if (sec === null || sec === undefined || isNaN(sec)) return 'neuvedená';
    const s = Math.max(0, Math.floor(sec));
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const r = s % 60;
    if (h > 0) return `${h}h ${String(m).padStart(2, '0')}m ${String(r).padStart(2, '0')}s`;
    return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}

function formatRoleLabel(roleTag) {
    if (roleTag === 'kandidat') return 'Uchádzač';
    if (roleTag === 'hr') return 'HR / Vykonávateľ';
    if (roleTag === 'kolega') return 'Pozvaný kolega';
    return 'Účastník';
}

function showDetailGuard(title, desc, showLoginBtn = true) {
    const guard = document.getElementById('detailGuardCard');
    const content = document.getElementById('detailContent');
    const spinner = document.getElementById('detailSpinner');
    const titleEl = document.getElementById('detailGuardTitle');
    const descEl = document.getElementById('detailGuardDesc');
    const btnEl = document.getElementById('detailGuardBtn');

    if (content) content.style.display = 'none';
    if (guard) guard.style.display = 'flex';
    if (spinner) spinner.style.display = 'none';
    if (titleEl) titleEl.textContent = title;
    if (descEl) descEl.textContent = desc;
    if (btnEl) btnEl.style.display = showLoginBtn ? 'inline-flex' : 'none';
}

async function initInterviewDetail() {
    const match = window.location.pathname.match(/\/interview\/(\d+)/);
    detailInterviewId = match ? parseInt(match[1], 10) : null;

    if (!detailInterviewId) {
        showDetailGuard('Neplatný identifikátor pohovoru', 'V adrese URL chýba platné číslo pohovoru.');
        return;
    }

    if (!detailAuthToken) {
        showDetailGuard(
            'Vyžaduje sa prihlásenie',
            'Detail pohovoru a nahrávky sú prístupné iba pre prihláseného HR personalistu alebo Superadmina.'
        );
        return;
    }

    try {
        const authRes = await fetch('/api/auth/me', {
            headers: { 'Authorization': `Bearer ${detailAuthToken}` }
        });
        if (!authRes.ok) {
            localStorage.removeItem('bp_token');
            showDetailGuard(
                'Prihlasovacia relácia vypršala',
                'Prihláste sa prosím znova v sekcii Pohovory.'
            );
            return;
        }
        const authData = await authRes.json();
        renderUserBadge(authData.user);
    } catch (_) {
        showDetailGuard('Chyba spojenia so serverom', 'Nepodarilo sa overiť prihlásenie.');
        return;
    }

    await loadInterviewDetail();
    setupDetailRealtimeSync();
}

function renderUserBadge(user) {
    const el = document.getElementById('detailUserBadge');
    if (!el || !user) return;
    const isSuper = user.ures_tag === 'SUPERADMIN';
    const initials = ((user.meno && user.meno[0]) || 'U') + ((user.priezvisko && user.priezvisko[0]) || '');
    el.innerHTML = `
        <div class="auth-user-pill" title="${escapeHtml(user.meno)} ${escapeHtml(user.priezvisko)} (${escapeHtml(user.ures_tag)})">
            <span class="auth-user-avatar">${escapeHtml(initials)}</span>
            <span style="font-weight: 600;">${escapeHtml(user.meno)}</span>
            <span class="badge-role-tag ${isSuper ? 'accent' : ''}">${escapeHtml(isSuper ? 'ADMIN' : 'HR')}</span>
        </div>
    `;
}

async function loadInterviewDetail() {
    try {
        const res = await fetch(`/api/interviews/${detailInterviewId}/detail`, {
            headers: { 'Authorization': `Bearer ${detailAuthToken}` }
        });
        const data = await res.json();
        if (!res.ok) {
            showDetailGuard(
                res.status === 403 ? 'Prístup zamietnutý' : 'Pohovor nebol nájdený',
                data.error || 'Nepodarilo sa načítať detail pohovoru.'
            );
            return;
        }

        detailData = data;
        renderInterviewDetail(data);
    } catch (err) {
        showDetailGuard('Chyba načítania dát', err.message);
    }
}

function joinInterviewAsStaff() {
    if (!detailData?.interview?.room_id) return;
    const url = `${window.location.origin}/meeting/${encodeURIComponent(detailData.interview.room_id)}?autojoin=1`;
    window.open(url, '_blank');
}

async function copyDetailMeetingLink() {
    if (!detailData?.interview?.room_id) return;
    const url = `${window.location.origin}/meeting/${encodeURIComponent(detailData.interview.room_id)}`;
    const hint = document.getElementById('detailActionHint');
    try {
        await navigator.clipboard.writeText(url);
        if (hint) {
            hint.textContent = 'Odkaz skopírovaný';
            setTimeout(() => { hint.textContent = ''; }, 2200);
        }
    } catch (_) {
        prompt('Skopírujte odkaz ručne:', url);
    }
}

function downloadDetailIcs() {
    if (!detailInterviewId) return;
    window.location.href = `/api/interviews/${detailInterviewId}/ics`;
}

async function onDetailEvaluationChange(newStatus) {
    try {
        const res = await fetch(`/api/interviews/${detailInterviewId}/vyhodnotenie`, {
            method: 'PATCH',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${detailAuthToken}`
            },
            body: JSON.stringify({ vyhodnotenie: newStatus })
        });
        if (!res.ok) {
            const d = await res.json();
            alert(d.error || 'Nepodarilo sa zmeniť vyhodnotenie.');
            return;
        }
        await loadInterviewDetail();
    } catch (err) {
        alert('Chyba spojenia: ' + err.message);
    }
}

async function saveDetailNotes() {
    const notesEl = document.getElementById('detailNotesInput');
    const hint = document.getElementById('detailNotesSavedHint');
    if (!notesEl) return;

    try {
        const res = await fetch(`/api/interviews/${detailInterviewId}/notes`, {
            method: 'PATCH',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${detailAuthToken}`
            },
            body: JSON.stringify({ poznamky: notesEl.value })
        });
        const data = await res.json();
        if (!res.ok) {
            alert(data.error || 'Nepodarilo sa uložiť poznámky.');
            return;
        }
        if (hint) {
            hint.textContent = 'Poznámky uložené';
            setTimeout(() => { hint.textContent = ''; }, 2500);
        }
        await loadInterviewDetail();
    } catch (err) {
        alert('Chyba uloženia poznámok: ' + err.message);
    }
}

async function resendDetailInvitation() {
    try {
        const res = await fetch(`/api/interviews/${detailInterviewId}/resend-invitation`, {
            method: 'POST',
            headers: { 'Authorization': `Bearer ${detailAuthToken}` }
        });
        const data = await res.json();
        alert(data.message || data.error || 'Hotovo');
        await loadInterviewDetail();
    } catch (err) {
        alert('Chyba: ' + err.message);
    }
}

async function sendDetailReminder() {
    try {
        const res = await fetch(`/api/interviews/${detailInterviewId}/send-reminder`, {
            method: 'POST',
            headers: { 'Authorization': `Bearer ${detailAuthToken}` }
        });
        const data = await res.json();
        alert(data.message || data.error || 'Hotovo');
        await loadInterviewDetail();
    } catch (err) {
        alert('Chyba: ' + err.message);
    }
}

function setupDetailRealtimeSync() {
    if (detailEventSource) {
        try { detailEventSource.close(); } catch (_) {}
    }
    detailEventSource = new EventSource('/api/db/stream');
    detailEventSource.onmessage = () => {
        loadInterviewDetail();
    };
}

window.addEventListener('DOMContentLoaded', initInterviewDetail);

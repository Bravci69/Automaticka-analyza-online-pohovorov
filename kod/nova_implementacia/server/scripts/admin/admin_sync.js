// =============================================================================
// Pohovory – Real-time SSE synchronizácia a vykreslenie snapshotu databázy
// Bakalárska práca - FIIT STU Bratislava | Jakub Chmura
// =============================================================================



// -------------------------------------------------------------
// REAL-TIME SYNCHRONIZÁCIA (SSE + Polling)
// -------------------------------------------------------------

function setupRealtimeSync() {
    if (window.EventSource) {
        try {
            eventSource = new EventSource('/api/db/stream');
            eventSource.onopen = () => {
                updateLiveStatus(true, 'Live');
            };
            eventSource.onmessage = () => {
                if (!authToken || !currentUser) return;
                if (isStaffUser(currentUser)) {
                    loadLiveDb();
                } else {
                    loadMyCandidateInterviews();
                }
            };
            eventSource.onerror = () => {
                updateLiveStatus(false, 'Polling');
            };
        } catch (e) {
            console.warn('SSE nie je podporované:', e);
        }
    }

    setInterval(() => {
        if (isStaffUser(currentUser) && authToken) loadLiveDb();
    }, 3000);
}

function updateLiveStatus(active, text) {
    const dot = document.getElementById('liveDot');
    const txt = document.getElementById('liveText');
    const ind = document.getElementById('liveIndicator');
    if (dot) dot.classList.toggle('offline', !active);
    if (txt) txt.textContent = text;
    if (ind) ind.title = active ? 'Real-time Server-Sent Events pripojenie aktívne' : 'Záložná priebežná obnova dát (polling)';
}

function forceSync() {
    if (!currentUser || !authToken) return;
    loadLiveDb();
}

async function loadLiveDb() {
    if (!authToken || !isStaffUser(currentUser)) return;
    try {
        const res = await fetch('/api/db/live', {
            headers: { 'Authorization': `Bearer ${authToken}` }
        });
        if (res.status === 401) {
            authToken = '';
            localStorage.removeItem('bp_token');
            currentUser = null;
            renderAuthHeader();
            applyRolePermissions();
            return;
        }
        if (!res.ok) return;
        const data = await res.json();
        lastSnapshot = data;
        renderDatabase(data);
    } catch (e) {
        console.error('Chyba načítania live DB:', e);
    }
}

function renderDatabase(snapshot) {
    const { tables, stats } = snapshot;
    const isSuper = currentUser && currentUser.ures_tag === 'SUPERADMIN';
    const isHr = currentUser && currentUser.ures_tag !== 'SUPERADMIN';

    applyRolePermissions();

    if (isHr && currentUser) {
        const myInterviews = tables.interview.filter(i => i.hr_id === currentUser.id);
        const todayStr = new Date().toISOString().substring(0, 10);
        const myToday = myInterviews.filter(i => i.datum && i.datum.startsWith(todayStr)).length;
        const myPostupili = myInterviews.filter(i => i.vyhodnotenie === 'postupil').length;
        const myNepostupili = myInterviews.filter(i => i.vyhodnotenie === 'nepostupil').length;

        document.getElementById('statUsers').textContent = myInterviews.length;
        document.getElementById('statLabelUsers').textContent = 'Moje pohovory';

        document.getElementById('statHr').textContent = myToday;
        document.getElementById('statLabelHr').textContent = 'Dnes naplánované';

        document.getElementById('statInterviews').textContent = myInterviews.length;
        document.getElementById('statLabelInterviews').textContent = 'Celkovo';

        document.getElementById('statPostupili').textContent = myPostupili;
        document.getElementById('statNepostupili').textContent = myNepostupili;
    } else {
        document.getElementById('statUsers').textContent = stats.totalUsers;
        document.getElementById('statLabelUsers').textContent = 'Používatelia';

        document.getElementById('statHr').textContent = stats.totalHrAdmins;
        document.getElementById('statLabelHr').textContent = 'HR Administrátori';

        document.getElementById('statInterviews').textContent = stats.totalInterviews;
        document.getElementById('statLabelInterviews').textContent = 'Pohovory celkovo';

        document.getElementById('statPostupili').textContent = stats.postupili;
        document.getElementById('statNepostupili').textContent = stats.nepostupili;
    }

    const dbMeta = document.getElementById('dbStatsMeta');
    if (dbMeta) {
        dbMeta.textContent = `DB: ${stats.dbSize} · ${new Date().toLocaleTimeString('sk-SK')}`;
    }

    populateHrSelect(tables.users);
    renderCalendar();

    if (isSuper) {
        document.getElementById('cntInterview').textContent = tables.interview.length;
        document.getElementById('cntUsers').textContent = tables.users.length;
        document.getElementById('cntHrAdmin').textContent = tables.hr_admin.length;
        document.getElementById('cntVyhodnotenie').textContent = tables.vyhodnotenie.length;
        document.getElementById('cntAnalyza').textContent = tables.interview_analyza.length;
        document.getElementById('cntLogs').textContent = tables.audit_logs.length;

        renderInterviewTable(tables.interview, tables.vyhodnotenie);
        renderUsersTable(tables.users);
        renderSuperadminUsers(tables.users);
        renderHrAdminTable(tables.hr_admin);
        renderVyhodnotenieTable(tables.vyhodnotenie);
        renderAnalyzaTable(tables.interview_analyza);
        renderAuditLogsTable(tables.audit_logs);
    }
}

function populateHrSelect(users) {
    const select = document.getElementById('intHrSelect');
    if (!select) return;
    const currentVal = select.value;

    const hrUsers = users.filter(u => u.ures_tag === 'HR_ADMIN' || u.ures_tag === 'SUPERADMIN');
    select.innerHTML = hrUsers.map(u => `
        <option value="${u.id}">${escapeHtml(u.meno)} ${escapeHtml(u.priezvisko)} (${escapeHtml(u.ures_tag)})</option>
    `).join('');

    if (currentVal) select.value = currentVal;
    else if (currentUser && select.querySelector(`option[value="${currentUser.id}"]`)) {
        select.value = currentUser.id;
    }

    populateColleagueSelect();
}

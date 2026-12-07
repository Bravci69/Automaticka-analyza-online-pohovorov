// =============================================================================
// Pohovory – Renderovanie tabuliek prehľadu (Superadmin DB Explorer & Export)
// Bakalárska práca - FIIT STU Bratislava | Jakub Chmura
// =============================================================================



// -------------------------------------------------------------
// VYKRESLENIE TABULIEK (PRE SUPERADMINA)
// -------------------------------------------------------------

function renderInterviewTable(list, enumList) {
    const tbody = document.getElementById('tbodyInterview');
    if (!tbody) return;
    if (!list || list.length === 0) {
        tbody.innerHTML = `<tr><td colspan="9" class="empty-view">Žiadne pohovory v databáze.</td></tr>`;
        return;
    }

    tbody.innerHTML = list.map(item => {
        const enumOptions = enumList.map(ev => `
            <option value="${ev.kod}" ${ev.kod === item.vyhodnotenie ? 'selected' : ''}>
                ${ev.nazov}
            </option>
        `).join('');

        const badgeClass = `status-${item.vyhodnotenie}`;

        return `
            <tr>
                <td><span class="code-pill">#${item.id}</span></td>
                <td class="clickable-interview-area" style="font-weight: 700;" onclick="openInterviewDetail(${item.id})" title="Zobraziť detail pohovoru">${escapeHtml(item.titul_pozicia || 'Pohovor')}</td>
                <td class="clickable-interview-area" onclick="openInterviewDetail(${item.id})" title="Zobraziť detail pohovoru">
                    <div style="font-weight: 600;">${escapeHtml(item.meno_respondenta)}</div>
                    ${item.dalsie_maily ? `<div style="font-size: 0.72rem; color: var(--primary-ink); margin-top: 3px;">Kolegovia: ${escapeHtml(item.dalsie_maily)}</div>` : ''}
                </td>
                <td style="color: var(--text-muted); font-size: 0.8rem;">${escapeHtml(item.mail_respondenta)}</td>
                <td>
                    <div style="display: flex; align-items: center; gap: 6px;">
                        <span class="badge-role-tag" style="font-size: 0.68rem;">ID:${item.hr_id}</span>
                        <span>${escapeHtml(item.meno_hr)}</span>
                    </div>
                </td>
                <td style="font-family: 'JetBrains Mono', monospace; font-size: 0.8rem; color: var(--primary-ink);">${escapeHtml(item.datum)}</td>
                <td><span class="code-pill">${escapeHtml(item.room_id)}</span></td>
                <td>
                    <select class="select-enum-inline ${badgeClass}" onchange="changeEvaluation(${item.id}, this.value)">
                        ${enumOptions}
                    </select>
                </td>
                <td style="text-align: right; white-space: nowrap;">
                    ${buildInterviewActionMenu(item, { includeDelete: true })}
                </td>
            </tr>
        `;
    }).join('');
}

function renderUsersTable(list) {
    const tbody = document.getElementById('tbodyUsers');
    if (!tbody) return;
    if (!list || list.length === 0) {
        tbody.innerHTML = `<tr><td colspan="8" class="empty-view">Žiadni používatelia v databáze.</td></tr>`;
        return;
    }

    const isSuperAdmin = currentUser && currentUser.ures_tag === 'SUPERADMIN';
    const superadminCount = list.filter(x => x.ures_tag === 'SUPERADMIN').length;

    tbody.innerHTML = list.map(u => {
        const isTargetSuper = u.ures_tag === 'SUPERADMIN';
        const roleBadge = `<span class="badge-role-tag ${isTargetSuper ? 'accent' : ''}">${escapeHtml(u.ures_tag)}</span>`;
        const shortHash = u.password_hash.substring(0, 16) + '...';

        let actionHtml = '';
        if (currentUser && (currentUser.id === u.id || currentUser.username === u.username)) {
            actionHtml = `<span style="font-size: 0.76rem; color: var(--primary-ink); font-weight: 600;">Váš účet</span>`;
        } else if (isTargetSuper && superadminCount <= 1) {
            actionHtml = `<span style="font-size: 0.76rem; color: var(--text-dim); font-weight: 600;">Posledný Superadmin</span>`;
        } else if (isSuperAdmin) {
            const btnLabel = isTargetSuper ? 'Zmazať Superadmina' : 'Zmazať';
            actionHtml = `<button type="button" class="btn-secondary btn-danger-subtle" style="padding: 5px 10px; font-size: 0.78rem;" onclick="deleteUser(${u.id}, '${escapeHtml(u.username)}', '${escapeHtml(u.ures_tag)}')">${btnLabel}</button>`;
        } else {
            actionHtml = `<span style="font-size: 0.76rem; color: var(--text-dim);">-</span>`;
        }

        return `
            <tr>
                <td><span class="code-pill">#${u.id}</span></td>
                <td style="font-weight: 700;">${escapeHtml(u.username)}</td>
                <td>${escapeHtml(u.meno)} ${escapeHtml(u.priezvisko)}</td>
                <td style="color: var(--text-muted); font-size: 0.82rem;">${escapeHtml(u.mail)}</td>
                <td>${roleBadge}</td>
                <td>
                    <button type="button" class="hash-pill" onclick="showHashModal('${u.password_hash}', '${u.password_salt}')" title="Zobraziť scrypt hash a soľ">
                        scrypt: ${shortHash}
                    </button>
                </td>
                <td style="font-size: 0.78rem; color: var(--text-dim);">${escapeHtml(u.created_at)}</td>
                <td style="text-align: right;">${actionHtml}</td>
            </tr>
        `;
    }).join('');
}

function renderSuperadminUsers(users) {
    const tbody = document.getElementById('tbodySuperadminUsers');
    if (!tbody) return;

    const isSuperAdmin = currentUser && currentUser.ures_tag === 'SUPERADMIN';
    const superSection = document.getElementById('superadminUsersSection');

    if (!isSuperAdmin) {
        if (superSection) superSection.style.display = 'none';
        return;
    } else if (superSection) {
        superSection.style.display = 'block';
    }

    if (!users || users.length === 0) {
        tbody.innerHTML = `<tr><td colspan="7" class="empty-view">Žiadni používatelia v databáze.</td></tr>`;
        return;
    }

    const superadminCount = users.filter(x => x.ures_tag === 'SUPERADMIN').length;

    tbody.innerHTML = users.map(u => {
        const isTargetSuper = u.ures_tag === 'SUPERADMIN';
        const isSelf = currentUser && (currentUser.id === u.id || currentUser.username === u.username);
        const roleBadge = `<span class="badge-role-tag ${isTargetSuper ? 'accent' : ''}">${escapeHtml(u.ures_tag)}</span>`;

        let actionCell = '';
        if (isSelf) {
            actionCell = `<span style="font-size: 0.76rem; color: var(--primary-ink); font-weight: 600;">Váš prihlásený účet</span>`;
        } else if (isTargetSuper && superadminCount <= 1) {
            actionCell = `<span style="font-size: 0.76rem; color: var(--text-dim); font-weight: 600;" title="V systéme musí zostať aspoň 1 Superadmin">Posledný Superadmin</span>`;
        } else {
            const btnLabel = isTargetSuper ? 'Odstrániť Superadmina' : 'Odstrániť';
            actionCell = `
                <button type="button" class="btn-secondary btn-danger-subtle" style="padding: 5px 11px; font-size: 0.78rem;" onclick="deleteUser(${u.id}, '${escapeHtml(u.username)}', '${escapeHtml(u.ures_tag)}')">
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                        <path d="M3 6h18"/>
                        <path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/>
                        <path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/>
                    </svg>
                    <span>${btnLabel}</span>
                </button>
            `;
        }

        return `
            <tr>
                <td><span class="code-pill">#${u.id}</span></td>
                <td style="font-weight: 700;">${escapeHtml(u.username)}</td>
                <td>${escapeHtml(u.meno)} ${escapeHtml(u.priezvisko)}</td>
                <td style="color: var(--text-muted); font-size: 0.82rem;">${escapeHtml(u.mail)}</td>
                <td>${roleBadge}</td>
                <td><span class="code-pill">${u.pocet_interviews || 0}</span></td>
                <td style="text-align: right;">${actionCell}</td>
            </tr>
        `;
    }).join('');
}

function renderHrAdminTable(list) {
    const tbody = document.getElementById('tbodyHrAdmin');
    if (!tbody) return;
    if (!list || list.length === 0) {
        tbody.innerHTML = `<tr><td colspan="8" class="empty-view">Žiadne záznamy v tabuľke hr_admin.</td></tr>`;
        return;
    }

    tbody.innerHTML = list.map(item => `
        <tr>
            <td><span class="code-pill">#${item.id}</span></td>
            <td><span class="code-pill">users(#${item.user_id})</span></td>
            <td style="font-weight: 700;">${escapeHtml(item.meno)} ${escapeHtml(item.priezvisko)}</td>
            <td style="font-family: 'JetBrains Mono', monospace; font-size: 0.81rem; color: var(--primary-ink);">@${escapeHtml(item.username)}</td>
            <td><span class="badge-role-tag">${escapeHtml(item.ures_tag)}</span></td>
            <td><span class="badge-role-tag accent">${item.pocet_interviews}</span></td>
            <td style="font-family: 'JetBrains Mono', monospace; font-size: 0.8rem; color: ${item.datum_interview ? 'var(--text-main)' : 'var(--text-dim)'};">
                ${item.datum_interview ? escapeHtml(item.datum_interview) : 'Žiadny naplánovaný'}
            </td>
            <td style="font-size: 0.76rem; color: var(--text-dim);">${escapeHtml(item.updated_at)}</td>
        </tr>
    `).join('');
}

function renderVyhodnotenieTable(list) {
    const tbody = document.getElementById('tbodyVyhodnotenie');
    if (!tbody) return;
    tbody.innerHTML = list.map(item => `
        <tr>
            <td><span class="code-pill">'${escapeHtml(item.kod)}'</span></td>
            <td style="font-weight: 600;">${escapeHtml(item.nazov)}</td>
            <td><span class="status-badge-enum status-${escapeHtml(item.kod)}">${escapeHtml(item.nazov)}</span></td>
            <td style="color: var(--text-muted); font-size: 0.84rem;">${escapeHtml(item.popis)}</td>
        </tr>
    `).join('');
}

function renderAnalyzaTable(list) {
    const tbody = document.getElementById('tbodyAnalyza');
    if (!tbody) return;
    if (!list || list.length === 0) {
        tbody.innerHTML = `<tr><td colspan="7" class="empty-view">Zatiaľ žiadne dáta multimodálnej analýzy.</td></tr>`;
        return;
    }

    tbody.innerHTML = list.map(item => `
        <tr>
            <td><span class="code-pill">#${item.id}</span></td>
            <td><span class="code-pill">interview(#${item.interview_id})</span></td>
            <td style="font-weight: 700; color: var(--primary-ink);">${item.skore_pozornosti ? item.skore_pozornosti.toFixed(1) + ' %' : '0.0 %'}</td>
            <td><span class="badge-role-tag">${escapeHtml(item.dominantna_emocia || 'neutrálna')}</span></td>
            <td>${item.pocet_vyplnovych_slov || 0}</td>
            <td><span class="status-badge-enum status-rozpracovane">${escapeHtml(item.stav_analyzy)}</span></td>
            <td style="font-size: 0.78rem; color: var(--text-dim);">${escapeHtml(item.vytvorene)}</td>
        </tr>
    `).join('');
}

function renderAuditLogsTable(list) {
    const tbody = document.getElementById('tbodyAuditLogs');
    if (!tbody) return;
    if (!list || list.length === 0) {
        tbody.innerHTML = `<tr><td colspan="5" class="empty-view">Audit log je prázdny.</td></tr>`;
        return;
    }

    tbody.innerHTML = list.map(item => `
        <tr>
            <td><span class="code-pill">#${item.id}</span></td>
            <td style="font-family: 'JetBrains Mono', monospace; font-size: 0.78rem; color: var(--text-dim);">${escapeHtml(item.cas)}</td>
            <td><span class="badge-role-tag">${escapeHtml(item.akcia)}</span></td>
            <td style="font-weight: 600; color: var(--primary-ink);">${escapeHtml(item.autor)}</td>
            <td style="color: var(--text-muted); font-size: 0.82rem;">${escapeHtml(item.detaily)}</td>
        </tr>
    `).join('');
}

// -------------------------------------------------------------
// POMOCNÉ FUNKCIE (DB Taby, Modály, Clipboard)
// -------------------------------------------------------------

function switchDbTab(tabName) {
    const tabs = document.querySelectorAll('#dbExplorerCard .tab-btn');
    const panes = document.querySelectorAll('#dbExplorerCard .tab-pane');

    tabs.forEach(t => t.classList.remove('active'));
    panes.forEach(p => p.classList.remove('active'));

    const targetPane = document.getElementById(`pane-${tabName}`);
    if (targetPane) targetPane.classList.add('active');

    const activeBtn = Array.from(tabs).find(b => b.getAttribute('onclick')?.includes(tabName));
    if (activeBtn) activeBtn.classList.add('active');
}

function showHashModal(hash, salt) {
    document.getElementById('modalHashVal').textContent = hash;
    document.getElementById('modalSaltVal').textContent = salt;
    document.getElementById('hashModal').classList.add('active');
}

function closeHashModal() {
    document.getElementById('hashModal').classList.remove('active');
}

function exportDbJson() {
    if (!currentUser || currentUser.ures_tag !== 'SUPERADMIN') {
        alert('Export databázy je povolený iba pre rolu SUPERADMIN.');
        return;
    }
    if (!lastSnapshot) {
        alert('Dáta databázy sa ešte nenačítali.');
        return;
    }
    const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(lastSnapshot, null, 2));
    const dlAnchor = document.createElement('a');
    dlAnchor.setAttribute("href", dataStr);
    dlAnchor.setAttribute("download", `pohovory_db_dump_${new Date().toISOString().slice(0, 10)}.json`);
    document.body.appendChild(dlAnchor);
    dlAnchor.click();
    dlAnchor.remove();
}

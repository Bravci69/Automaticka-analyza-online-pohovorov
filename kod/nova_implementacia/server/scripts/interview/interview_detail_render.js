// =============================================================================
// Detail pohovoru – Renderovanie sekcií stránky (záznam, info, analýza, audit)
// Bakalárska práca - FIIT STU Bratislava | Jakub Chmura
// =============================================================================



function renderInterviewDetail(data) {
    const { interview, analysis, recordings, auditLogs, vyhodnotenia } = data;
    document.getElementById('detailGuardCard').style.display = 'none';
    document.getElementById('detailContent').style.display = 'block';

    document.title = `${interview.meno_respondenta} · ${interview.titul_pozicia || 'Pohovor'} | Detail`;

    document.getElementById('detailIdBadge').textContent = `ID #${interview.id}`;
    document.getElementById('detailRoomBadge').textContent = interview.room_id;
    document.getElementById('detailJobTitle').textContent = interview.titul_pozicia || 'Online pohovor';
    document.getElementById('detailCandidateName').textContent = interview.meno_respondenta;

    const emailEl = document.getElementById('detailCandidateEmail');
    emailEl.textContent = interview.mail_respondenta;
    emailEl.href = `mailto:${interview.mail_respondenta}`;

    document.getElementById('detailDatumBadge').textContent = interview.datum;

    const statusBadge = document.getElementById('detailStatusBadge');
    statusBadge.textContent = interview.vyhodnotenie_nazov || interview.vyhodnotenie;
    statusBadge.className = `status-badge-enum status-${interview.vyhodnotenie}`;

    const evalSelect = document.getElementById('detailEvalSelect');
    evalSelect.className = `select-enum-inline status-${interview.vyhodnotenie}`;
    evalSelect.innerHTML = (vyhodnotenia || []).map(ev => `
        <option value="${escapeHtml(ev.kod)}" ${ev.kod === interview.vyhodnotenie ? 'selected' : ''}>
            ${escapeHtml(ev.nazov)}
        </option>
    `).join('');

    renderRecordingSection(interview, recordings);
    renderInfoSection(interview, analysis);
    renderAnalysisSection(analysis, recordings);
    renderAuditLogs(auditLogs);
}

function renderRecordingSection(interview, recordings) {
    const container = document.getElementById('recordingContainer');
    const folderBadge = document.getElementById('recordingFolderBadge');
    const subtitle = document.getElementById('recordingSectionSubtitle');

    if (recordings?.folderPath && folderBadge) {
        folderBadge.style.display = 'inline-flex';
        folderBadge.textContent = recordings.folderPath;
    }

    const renderSig = JSON.stringify({
        status: recordings?.status || '',
        isBeforeScheduled: !!recordings?.isBeforeScheduled,
        vyhodnotenie: interview.vyhodnotenie,
        datum: interview.datum,
        files: (recordings?.files || []).map(f => [f.fileName, f.size, f.completed]),
    });
    if (renderSig === lastRecordingRenderSig) {
        return;
    }
    lastRecordingRenderSig = renderSig;

    if (recordings && recordings.hasRecordings && recordings.files.length > 0) {
        if (subtitle) {
            subtitle.textContent = `Dostupných ${recordings.files.length} súbor(y/ov) záznamu pre tento pohovor.`;
        }

        container.innerHTML = `
            <div class="recording-grid">
                ${recordings.files.map(file => {
                    const streamUrl = `/api/interviews/${interview.id}/recordings/${encodeURIComponent(file.fileName)}?token=${encodeURIComponent(detailAuthToken)}`;
                    const downloadUrl = `${streamUrl}&download=1`;
                    const playerHtml = file.isAudioOnly
                        ? `<audio class="recording-audio-player" controls preload="metadata" src="${streamUrl}"></audio>`
                        : `<video class="recording-video-player" controls preload="metadata" playsinline src="${streamUrl}"></video>`;
                    const triggerLabel = file.trigger === 'auto' ? 'Automatické' : (file.trigger === 'manual' ? 'Manuálne (HR)' : 'Záznam');

                    return `
                        <div class="recording-item-card">
                            <div class="recording-item-header">
                                <div>
                                    <span class="recording-role-badge ${escapeHtml(file.roleTag)}">${formatRoleLabel(file.roleTag)}</span>
                                    <div class="recording-participant-name">
                                        ${escapeHtml(file.participantName || file.fileName)}
                                    </div>
                                    ${file.participantEmail ? `<div class="recording-participant-email">${escapeHtml(file.participantEmail)}</div>` : ''}
                                </div>
                                <a href="${downloadUrl}" class="btn-secondary" style="padding: 6px 10px; font-size: 0.78rem;">
                                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                                        <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
                                        <polyline points="7 10 12 15 17 10"/>
                                        <line x1="12" y1="15" x2="12" y2="3"/>
                                    </svg>
                                    <span>Stiahnuť</span>
                                </a>
                            </div>

                            ${playerHtml}

                            <div class="recording-item-footer">
                                <span class="recording-meta-chip">Veľkosť: <strong>${formatBytes(file.size)}</strong></span>
                                <span class="recording-meta-chip">Dĺžka: <strong>${formatDuration(file.durationSeconds)}</strong></span>
                                <span class="recording-meta-chip">Spôsob: <strong>${triggerLabel}</strong></span>
                            </div>
                        </div>
                    `;
                }).join('')}
            </div>
        `;
        return;
    }

    if (recordings && recordings.isBeforeScheduled) {
        if (subtitle) subtitle.textContent = `Naplánovaný termín: ${interview.datum}`;
        container.innerHTML = `
            <div class="recording-empty-banner pending">
                <div class="recording-empty-icon">
                    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                        <circle cx="12" cy="12" r="10"/>
                        <polyline points="12 6 12 12 16 14"/>
                    </svg>
                </div>
                <h3>Pohovor ešte neprebehol</h3>
                <p>
                    Termín pohovoru je naplánovaný na <strong>${escapeHtml(interview.datum)}</strong>.
                    Po pripojení pozvaných účastníkov v určenom čase sa videozáznam automaticky uloží do priečinka nahrávok.
                </p>
            </div>
        `;
        return;
    }

    if (subtitle) subtitle.textContent = `Termín pohovoru: ${interview.datum}`;
    const cancelNote = interview.vyhodnotenie === 'zruseny'
        ? 'Tento pohovor bol zrušený a nebol pri ňom vyhotovený žiadny záznam.'
        : `Pre termín pohovoru (${escapeHtml(interview.datum)}) zatiaľ nie je v priečinku nahrávok uložené žiadne video ani audio.`;

    container.innerHTML = `
        <div class="recording-empty-banner missing">
            <div class="recording-empty-icon">
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                    <path d="m16 13 5.223 3.482a.5.5 0 0 0 .777-.416V7.87a.5.5 0 0 0-.752-.432L16 10.5"/>
                    <rect x="2" y="6" width="14" height="12" rx="2"/>
                </svg>
            </div>
            <h3>Nahrávka nebola spravená</h3>
            <p>${cancelNote}</p>
        </div>
    `;
}

function renderInfoSection(interview, analysis) {
    const grid = document.getElementById('detailInfoGrid');
    const reminderText = interview.reminder_sent
        ? `<span class="inline-feedback-text success">Odoslaná${interview.reminder_sent_at ? ' (' + escapeHtml(interview.reminder_sent_at) + ')' : ''}</span>`
        : '<span style="color: var(--text-muted);">Čaká na odoslanie (1 deň vopred)</span>';

    grid.innerHTML = `
        <div class="detail-info-item">
            <div class="detail-info-label">Uchádzač</div>
            <div class="detail-info-val"><strong>${escapeHtml(interview.meno_respondenta)}</strong></div>
        </div>
        <div class="detail-info-item">
            <div class="detail-info-label">E-mail uchádzača</div>
            <div class="detail-info-val"><a href="mailto:${escapeHtml(interview.mail_respondenta)}" style="text-decoration: none;">${escapeHtml(interview.mail_respondenta)}</a></div>
        </div>
        <div class="detail-info-item">
            <div class="detail-info-label">Dátum a čas pohovoru</div>
            <div class="detail-info-val accent-mono">${escapeHtml(interview.datum)}</div>
        </div>
        <div class="detail-info-item">
            <div class="detail-info-label">Priradený HR personalista</div>
            <div class="detail-info-val">${escapeHtml(interview.meno_hr)}${interview.hr_mail ? ` <span style="color: var(--text-muted); font-size: 0.78rem;">(${escapeHtml(interview.hr_mail)})</span>` : ''}</div>
        </div>
        <div class="detail-info-item full-width">
            <div class="detail-info-label">Ďalší pozvaní zamestnanci / Team Leader</div>
            <div class="detail-info-val">${interview.dalsie_maily ? escapeHtml(interview.dalsie_maily) : '<span style="color: var(--text-dim);">Žiadni ďalší účastníci</span>'}</div>
        </div>
        <div class="detail-info-item">
            <div class="detail-info-label">Stav pripomienky</div>
            <div class="detail-info-val">${reminderText}</div>
        </div>
        <div class="detail-info-item">
            <div class="detail-info-label">Vytvorené v systéme</div>
            <div class="detail-info-val mono">${escapeHtml(interview.created_at || 'neuvedené')}</div>
        </div>
    `;

    const notesEl = document.getElementById('detailNotesInput');
    if (notesEl && document.activeElement !== notesEl) {
        notesEl.value = interview.poznamky || '';
    }
}

function renderAnalysisSection(analysis, recordings) {
    const metricsEl = document.getElementById('detailAnalysisMetrics');
    const score = analysis ? Number(analysis.skore_pozornosti || 0).toFixed(1) : '0.0';
    const emotion = analysis?.dominantna_emocia || 'čaká na vyhodnotenie';
    const fillerCount = analysis ? (analysis.pocet_vyplnovych_slov ?? 0) : 0;
    const statusText = analysis?.stav_analyzy || 'cakajuce';
    const pathText = analysis?.zaznam_cesta || recordings?.folderPath || 'zatiaľ prázdna';

    metricsEl.innerHTML = `
        <div class="detail-metric-box">
            <div class="detail-metric-label">Skóre pozornosti</div>
            <div class="detail-metric-value accent">${score} %</div>
        </div>
        <div class="detail-metric-box">
            <div class="detail-metric-label">Dominantný jav / poznámka</div>
            <div class="detail-metric-value" style="font-size: 1rem;">${escapeHtml(emotion)}</div>
        </div>
        <div class="detail-metric-box">
            <div class="detail-metric-label">Výplňové slová</div>
            <div class="detail-metric-value">${fillerCount}</div>
        </div>
        <div class="detail-metric-box">
            <div class="detail-metric-label">Stav analýzy</div>
            <div class="detail-metric-value" style="font-size: 1rem;">${escapeHtml(statusText)}</div>
        </div>
        <div class="detail-info-item full-width">
            <div class="detail-info-label">Cesta k nahrávke v úložisku</div>
            <div class="detail-info-val mono">${escapeHtml(pathText)}</div>
        </div>
    `;
}

function renderAuditLogs(logs) {
    const listEl = document.getElementById('detailAuditList');
    if (!logs || logs.length === 0) {
        listEl.innerHTML = '<div style="color: var(--text-dim); font-size: 0.82rem; padding: 12px;">Zatiaľ žiadne zaznamenané udalosti pre tento pohovor.</div>';
        return;
    }

    listEl.innerHTML = logs.map(log => `
        <div class="detail-audit-row">
            <div class="detail-audit-top">
                <span class="code-pill" style="font-size: 0.72rem;">${escapeHtml(log.akcia)}</span>
                <span class="detail-audit-meta">${escapeHtml(log.cas)} · ${escapeHtml(log.autor)}</span>
            </div>
            <div class="detail-audit-desc">${escapeHtml(log.detaily)}</div>
        </div>
    `).join('');
}

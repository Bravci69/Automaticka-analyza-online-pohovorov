// =============================================================================
// HR Admin Konzola – Kalendár, denný rozvrh a nadchádzajúce pohovory
// =============================================================================

function prevMonth() {
    calendarMonth--;
    if (calendarMonth < 0) {
        calendarMonth = 11;
        calendarYear--;
    }
    renderCalendar();
}

function nextMonth() {
    calendarMonth++;
    if (calendarMonth > 11) {
        calendarMonth = 0;
        calendarYear++;
    }
    renderCalendar();
}

function goToToday() {
    const d = new Date();
    calendarYear = d.getFullYear();
    calendarMonth = d.getMonth();
    selectedDate = `${calendarYear}-${pad(calendarMonth + 1)}-${pad(d.getDate())}`;
    renderCalendar();
}

function onCalendarFilterChange() {
    const sel = document.getElementById('calFilterHr');
    if (sel) calendarFilter = sel.value;
    renderCalendar();
}

function setCalendarView(view) {
    calendarView = view;
    const btnMonth = document.getElementById('btnViewMonth');
    const btnAgenda = document.getElementById('btnViewAgenda');
    const monthToolbar = document.getElementById('calMonthToolbar');
    const monthCont = document.getElementById('calMonthContainer');
    const dayBox = document.getElementById('dayAgendaBox');
    const agendaCont = document.getElementById('calAgendaContainer');

    if (view === 'month') {
        btnMonth.classList.add('active');
        btnAgenda.classList.remove('active');
        monthToolbar.style.display = 'flex';
        monthCont.style.display = 'block';
        dayBox.style.display = 'block';
        agendaCont.style.display = 'none';
    } else {
        btnMonth.classList.remove('active');
        btnAgenda.classList.add('active');
        monthToolbar.style.display = 'none';
        monthCont.style.display = 'none';
        dayBox.style.display = 'none';
        agendaCont.style.display = 'block';
    }
    renderCalendar();
}

function selectCalendarDay(dateStr) {
    selectedDate = dateStr;
    renderCalendar();
    const dayBox = document.getElementById('dayAgendaBox');
    if (dayBox) {
        dayBox.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
}

function getFilteredInterviews() {
    const all = (lastSnapshot && lastSnapshot.tables && lastSnapshot.tables.interview) ? lastSnapshot.tables.interview : [];
    const isSuper = currentUser && currentUser.ures_tag === 'SUPERADMIN';

    if (!currentUser) return [];

    if (isSuper) {
        if (calendarFilter === 'mine') {
            return all.filter(i => i.hr_id === currentUser.id);
        }
        return all;
    } else {
        return all.filter(i => i.hr_id === currentUser.id);
    }
}

function renderCalendar() {
    const interviews = getFilteredInterviews();

    const monthTitleEl = document.getElementById('calMonthTitle');
    if (monthTitleEl) {
        monthTitleEl.textContent = `${MONTH_NAMES_SK[calendarMonth]} ${calendarYear}`;
    }

    const todayIso = new Date().toISOString().substring(0, 10);
    const upcomingCount = interviews.filter(i => i.datum && i.datum >= todayIso).length;
    const cntUpEl = document.getElementById('cntUpcoming');
    if (cntUpEl) cntUpEl.textContent = upcomingCount;

    const grid = document.getElementById('calendarDaysGrid');
    if (grid) {
        grid.innerHTML = '';

        const firstDay = new Date(calendarYear, calendarMonth, 1);
        const startWeekday = (firstDay.getDay() + 6) % 7;
        const daysInMonth = new Date(calendarYear, calendarMonth + 1, 0).getDate();
        const daysInPrevMonth = new Date(calendarYear, calendarMonth, 0).getDate();

        const todayObj = new Date();
        const todayFormatted = `${todayObj.getFullYear()}-${pad(todayObj.getMonth() + 1)}-${pad(todayObj.getDate())}`;

        for (let i = startWeekday - 1; i >= 0; i--) {
            const prevD = daysInPrevMonth - i;
            const prevMonthNum = calendarMonth === 0 ? 12 : calendarMonth;
            const prevYearNum = calendarMonth === 0 ? calendarYear - 1 : calendarYear;
            const prevDateIso = `${prevYearNum}-${pad(prevMonthNum)}-${pad(prevD)}`;

            const cell = document.createElement('div');
            cell.className = 'calendar-day-cell other-month';
            cell.innerHTML = `<div class="day-header-line"><span class="day-number">${prevD}</span></div>`;
            cell.onclick = () => {
                calendarMonth--;
                if (calendarMonth < 0) { calendarMonth = 11; calendarYear--; }
                selectCalendarDay(prevDateIso);
            };
            grid.appendChild(cell);
        }

        for (let day = 1; day <= daysInMonth; day++) {
            const dayDateIso = `${calendarYear}-${pad(calendarMonth + 1)}-${pad(day)}`;
            const isToday = dayDateIso === todayFormatted;
            const isSelected = dayDateIso === selectedDate;
            const dayInterviews = interviews.filter(i => i.datum && i.datum.startsWith(dayDateIso));

            const cell = document.createElement('div');
            cell.className = `calendar-day-cell ${isToday ? 'today' : ''} ${isSelected ? 'selected' : ''}`;
            cell.onclick = () => selectCalendarDay(dayDateIso);

            let chipsHtml = '';
            dayInterviews.slice(0, 3).forEach(it => {
                const timeStr = it.datum.split(' ')[1] ? it.datum.split(' ')[1].substring(0, 5) : '00:00';
                const statusClass = `chip-${it.vyhodnotenie}`;
                chipsHtml += `
                    <div class="event-chip ${statusClass}" title="${escapeHtml(it.titul_pozicia)}: ${escapeHtml(it.meno_respondenta)} (${timeStr})">
                        <span>${timeStr}</span>
                        <span>${escapeHtml(it.meno_respondenta.split(' ')[0])}</span>
                    </div>
                `;
            });

            if (dayInterviews.length > 3) {
                chipsHtml += `<div class="day-more-label">+${dayInterviews.length - 3} ďalšie</div>`;
            }

            cell.innerHTML = `
                <div class="day-header-line">
                    <span class="day-number">${day}</span>
                    ${isToday ? '<span class="day-badge-today">Dnes</span>' : ''}
                </div>
                <div class="day-events-list">
                    ${chipsHtml}
                </div>
            `;
            grid.appendChild(cell);
        }

        const totalCells = startWeekday + daysInMonth;
        const remainingCells = (7 - (totalCells % 7)) % 7;
        for (let nextD = 1; nextD <= remainingCells; nextD++) {
            const nextMonthNum = calendarMonth === 11 ? 1 : calendarMonth + 2;
            const nextYearNum = calendarMonth === 11 ? calendarYear + 1 : calendarYear;
            const nextDateIso = `${nextYearNum}-${pad(nextMonthNum)}-${pad(nextD)}`;

            const cell = document.createElement('div');
            cell.className = 'calendar-day-cell other-month';
            cell.innerHTML = `<div class="day-header-line"><span class="day-number">${nextD}</span></div>`;
            cell.onclick = () => {
                calendarMonth++;
                if (calendarMonth > 11) { calendarMonth = 0; calendarYear++; }
                selectCalendarDay(nextDateIso);
            };
            grid.appendChild(cell);
        }
    }

    renderDayAgenda(selectedDate, interviews);
    renderUpcomingInterviews(interviews);
}

function renderDayAgenda(dateStr, allInterviews) {
    const interviews = allInterviews || getFilteredInterviews();
    const dayInterviews = interviews.filter(i => i.datum && i.datum.startsWith(dateStr));

    const parts = dateStr.split('-');
    const dObj = new Date(parseInt(parts[0], 10), parseInt(parts[1], 10) - 1, parseInt(parts[2], 10));
    const daysSk = ['nedeľa', 'pondelok', 'utorok', 'streda', 'štvrtok', 'piatok', 'sobota'];
    const formattedHeaderDate = `${parseInt(parts[2], 10)}. ${MONTH_NAMES_SK[parseInt(parts[1], 10) - 1]} ${parts[0]} (${daysSk[dObj.getDay()]})`;

    const titleEl = document.getElementById('agendaDayTitle');
    if (titleEl) {
        titleEl.textContent = `Rozvrh pohovorov na: ${formattedHeaderDate}`;
    }

    const listEl = document.getElementById('agendaItemsList');
    if (!listEl) return;

    if (dayInterviews.length === 0) {
        listEl.innerHTML = `
            <div class="empty-agenda-box">
                <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
                    <rect width="18" height="18" x="3" y="4" rx="2" ry="2"/>
                    <line x1="16" y1="2" x2="16" y2="6"/>
                    <line x1="8" y1="2" x2="8" y2="6"/>
                    <line x1="3" y1="10" x2="21" y2="10"/>
                </svg>
                <p class="empty-agenda-title">Na tento deň nie je naplánovaný žiadny pohovor.</p>
                <p class="empty-agenda-sub">Použite tlačidlo vyššie pre naplánovanie termínu na tento dátum.</p>
            </div>
        `;
        return;
    }

    dayInterviews.sort((a, b) => a.datum.localeCompare(b.datum));

    listEl.innerHTML = dayInterviews.map(item => {
        const time = item.datum.split(' ')[1] ? item.datum.split(' ')[1].substring(0, 5) : '10:00';
        const enumOptions = (lastSnapshot?.tables?.vyhodnotenie || [
            { kod: 'neprebehlo', nazov: 'Neprebehlo' },
            { kod: 'rozpracovane', nazov: 'Rozpracované' },
            { kod: 'postupil', nazov: 'Postúpil' },
            { kod: 'nepostupil', nazov: 'Nepostúpil' }
        ]).map(ev => `
            <option value="${ev.kod}" ${ev.kod === item.vyhodnotenie ? 'selected' : ''}>
                ${ev.nazov}
            </option>
        `).join('');

        const badgeClass = `status-${item.vyhodnotenie}`;

        return `
            <div class="interview-schedule-item">
                <div class="schedule-time-box clickable-interview-area" onclick="openInterviewDetail(${item.id})" title="Zobraziť detail pohovoru a nahrávku">
                    <span class="schedule-time-val">${time}</span>
                    <span class="schedule-date-val">45 min</span>
                </div>

                <div class="schedule-details clickable-interview-area" onclick="openInterviewDetail(${item.id})" title="Kliknutím zobrazíte detail pohovoru a nahrávku">
                    <div class="schedule-job-title">${escapeHtml(item.titul_pozicia || 'Pohovor')}</div>
                    <div class="schedule-candidate-name">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                            <path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/>
                            <circle cx="12" cy="7" r="4"/>
                        </svg>
                        <strong>${escapeHtml(item.meno_respondenta)}</strong>
                        <span class="schedule-email">(${escapeHtml(item.mail_respondenta)})</span>
                    </div>
                    <div class="schedule-meta-row">
                        <span class="schedule-inline-pair" title="Priradený personalista">
                            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                                <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/>
                                <circle cx="9" cy="7" r="4"/>
                                <polyline points="16 11 18 13 22 9"/>
                            </svg>
                            <strong>${escapeHtml(item.meno_hr)}</strong>
                        </span>
                        <span class="schedule-inline-pair" onclick="event.stopPropagation()">
                            <select class="select-enum-inline ${badgeClass}" aria-label="Vyhodnotenie pohovoru" onchange="changeEvaluation(${item.id}, this.value)">
                                ${enumOptions}
                            </select>
                        </span>
                    </div>
                    ${item.dalsie_maily ? `
                    <div class="schedule-colleagues" title="Pozvaní kolegovia">
                        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                            <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/>
                            <circle cx="9" cy="7" r="4"/>
                            <path d="M22 21v-2a4 4 0 0 0-3-3.87"/>
                            <path d="M16 3.13a4 4 0 0 1 0 7.75"/>
                        </svg>
                        <span><strong>${escapeHtml(item.dalsie_maily)}</strong></span>
                    </div>` : ''}
                </div>

                ${buildInterviewActionMenu(item)}
            </div>
        `;
    }).join('');
}

function renderUpcomingInterviews(allInterviews) {
    const interviews = allInterviews || getFilteredInterviews();
    const listEl = document.getElementById('upcomingInterviewsList');
    if (!listEl) return;

    const todayStr = new Date().toISOString().substring(0, 10);
    const upcoming = interviews.filter(i => i.datum && i.datum >= todayStr);
    upcoming.sort((a, b) => a.datum.localeCompare(b.datum));

    if (upcoming.length === 0) {
        listEl.innerHTML = `
            <div class="empty-agenda-box">
                <p class="empty-agenda-title">Nemáte žiadne nadchádzajúce pohovory.</p>
                <p class="empty-agenda-sub">Vytvorte nový pohovor v sekcii Naplánovať pohovor.</p>
            </div>
        `;
        return;
    }

    listEl.innerHTML = upcoming.map(item => {
        const dateParts = item.datum.split(' ');
        const dateVal = dateParts[0];
        const timeVal = dateParts[1] ? dateParts[1].substring(0, 5) : '10:00';
        const badgeClass = `status-${item.vyhodnotenie}`;

        return `
            <div class="interview-schedule-item">
                <div class="schedule-time-box wide clickable-interview-area" onclick="openInterviewDetail(${item.id})" title="Zobraziť detail pohovoru a nahrávku">
                    <span class="schedule-time-val">${dateVal}</span>
                    <span class="schedule-date-val accent">${timeVal}</span>
                </div>

                <div class="schedule-details clickable-interview-area" onclick="openInterviewDetail(${item.id})" title="Kliknutím zobrazíte detail pohovoru a nahrávku">
                    <div class="schedule-job-title">${escapeHtml(item.titul_pozicia || 'Pohovor')}</div>
                    <div class="schedule-candidate-name">
                        <strong>${escapeHtml(item.meno_respondenta)}</strong>
                        <span class="schedule-email">(${escapeHtml(item.mail_respondenta)})</span>
                    </div>
                    <div class="schedule-meta-row">
                        <span class="schedule-inline-pair" title="Priradený personalista">
                            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                                <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/>
                                <circle cx="9" cy="7" r="4"/>
                                <polyline points="16 11 18 13 22 9"/>
                            </svg>
                            <strong>${escapeHtml(item.meno_hr)}</strong>
                        </span>
                        <span class="status-badge-enum ${badgeClass}">${escapeHtml(item.vyhodnotenie)}</span>
                        ${item.reminder_sent
                            ? `<span class="reminder-chip sent" title="Pripomienka odoslaná">Pripomienka OK</span>`
                            : `<span class="reminder-chip" title="Automatická pripomienka 1 deň vopred">1d vopred</span>`}
                    </div>
                    ${item.dalsie_maily ? `
                    <div class="schedule-colleagues" title="Pozvaní kolegovia">
                        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                            <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/>
                            <circle cx="9" cy="7" r="4"/>
                            <path d="M22 21v-2a4 4 0 0 0-3-3.87"/>
                            <path d="M16 3.13a4 4 0 0 1 0 7.75"/>
                        </svg>
                        <span><strong>${escapeHtml(item.dalsie_maily)}</strong></span>
                    </div>` : ''}
                </div>

                ${buildInterviewActionMenu(item)}
            </div>
        `;
    }).join('');
}

function scheduleForSelectedDay() {
    const now = new Date();
    const todayStr = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;

    if (selectedDate < todayStr) {
        alert('Pohovor nie je možné naplánovať do minulosti.\nZvoľte prosím dnešný alebo budúci deň v kalendári.');
        return;
    }

    const dateInput = document.getElementById('intDate');
    if (dateInput) {
        dateInput.value = selectedDate;
    }
    setTimePickerValues('create', 10, 0);

    if (typeof switchAdminSection === 'function') {
        switchAdminSection('create');
    }
    const titleInput = document.getElementById('intTitle');
    if (titleInput) titleInput.focus();
}

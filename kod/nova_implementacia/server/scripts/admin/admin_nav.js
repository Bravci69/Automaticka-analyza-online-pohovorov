// =============================================================================
// Pohovory – Navigácia bočného panela, popovery a kontextové menu
// Bakalárska práca - FIIT STU Bratislava | Jakub Chmura
// =============================================================================

// -------------------------------------------------------------
// SIDEBAR NAVIGÁCIA, KONTEXTOVÉ MENU & KLÁVES ESC
// -------------------------------------------------------------

function switchAdminSection(sectionName) {
    const isSuper = currentUser && currentUser.ures_tag === 'SUPERADMIN';
    if ((sectionName === 'users' || sectionName === 'database') && !isSuper) {
        sectionName = 'calendar';
    }

    activeAdminSection = sectionName;

    document.querySelectorAll('.admin-section').forEach(sec => sec.classList.remove('active'));
    document.querySelectorAll('#adminTopNav .saas-nav-link, #adminSidebar .mobile-drawer-link').forEach(btn => btn.classList.remove('active'));

    const targetSec = document.getElementById(`section-${sectionName}`);
    if (targetSec) targetSec.classList.add('active');

    const navMap = {
        calendar: ['navItemCalendar', 'mobileNavCalendar'],
        create: ['navItemCreate', 'mobileNavCreate'],
        users: ['navItemUsers', 'mobileNavUsers'],
        database: ['navItemDatabase', 'mobileNavDatabase']
    };
    (navMap[sectionName] || []).forEach(id => {
        const el = document.getElementById(id);
        if (el) el.classList.add('active');
    });

    const quickBtn = document.getElementById('btnQuickCreateInterview');
    if (quickBtn) {
        quickBtn.style.display = sectionName === 'create' ? 'none' : 'inline-flex';
    }

    toggleMobileSidebar(false);
    closeHeaderPopovers();
    closeAllActionDropdowns();
}

function closeHeaderPopovers() {
    const sysMenu = document.getElementById('systemToolsDropdown');
    if (sysMenu) sysMenu.classList.remove('open');
    const userMenu = document.getElementById('userProfileDropdown');
    if (userMenu) userMenu.classList.remove('open');
}

function toggleSystemToolsMenu(event) {
    if (event) event.stopPropagation();
    if (!currentUser || currentUser.ures_tag !== 'SUPERADMIN') return;
    const menu = document.getElementById('systemToolsDropdown');
    if (!menu) return;
    const willOpen = !menu.classList.contains('open');
    closeHeaderPopovers();
    closeAllActionDropdowns();
    if (willOpen) menu.classList.add('open');
}

function toggleUserProfileMenu(event) {
    if (event) event.stopPropagation();
    const menu = document.getElementById('userProfileDropdown');
    if (!menu) return;
    const willOpen = !menu.classList.contains('open');
    closeHeaderPopovers();
    closeAllActionDropdowns();
    if (willOpen) menu.classList.add('open');
}

function toggleMobileSidebar(forceState) {
    const sidebar = document.getElementById('adminSidebar');
    const backdrop = document.getElementById('sidebarBackdrop');
    if (!sidebar) return;

    const shouldOpen = typeof forceState === 'boolean' ? forceState : !sidebar.classList.contains('open');
    sidebar.classList.toggle('open', shouldOpen);
    if (backdrop) backdrop.classList.toggle('open', shouldOpen);
}

function closeAllActionDropdowns() {
    document.querySelectorAll('.action-dropdown.open').forEach(menu => {
        menu.classList.remove('open');
    });
}

function toggleActionDropdown(triggerBtn, event) {
    if (event) event.stopPropagation();
    const wrap = triggerBtn.closest('.action-menu-wrap');
    const menu = wrap ? wrap.querySelector('.action-dropdown') : null;
    if (!menu) return;

    const wasOpen = menu.classList.contains('open');
    closeAllActionDropdowns();
    if (!wasOpen) {
        menu.classList.add('open');
    }
}

function setupKeyboardAndMenuListeners() {
    document.addEventListener('click', (e) => {
        if (!e.target.closest('.action-menu-wrap')) {
            closeAllActionDropdowns();
        }
        if (!e.target.closest('.saas-dropdown-wrap')) {
            closeHeaderPopovers();
        }
    });

    document.addEventListener('keydown', (e) => {
        if (e.key !== 'Escape') return;

        if (document.querySelector('.saas-dropdown-menu.open')) {
            closeHeaderPopovers();
            return;
        }

        if (document.querySelector('.action-dropdown.open')) {
            closeAllActionDropdowns();
            return;
        }

        const closableModals = [
            ['clockPickerModal', closeClockTimePicker],
            ['inviteColleagueModal', closeInviteColleagueModal],
            ['cancelInterviewModal', closeCancelInterviewModal],
            ['rescheduleModal', closeRescheduleModal],
            ['emailConfigModal', closeEmailConfigModal],
            ['invitationModal', closeInvitationModal],
            ['hashModal', closeHashModal],
        ];
        for (const [id, fn] of closableModals) {
            const el = document.getElementById(id);
            if (el && el.classList.contains('active')) {
                fn();
                return;
            }
        }

        const loginModal = document.getElementById('loginModal');
        if (loginModal && loginModal.classList.contains('active')) {
            closeLoginModal();
        }
    });
}

function buildInterviewActionMenu(item, { includeDelete = false } = {}) {
    const shareUrl = getMeetingUrl(item).replace(/'/g, "\\'");
    const autoJoinUrl = getMeetingUrl(item, { autoJoin: true }).replace(/'/g, "\\'");
    const compactClass = includeDelete ? 'btn-compact' : '';

    return `
        <div class="schedule-actions">
            <button type="button" class="btn-secondary ${compactClass}" onclick="openInterviewDetail(${item.id})" title="Zobraziť detail pohovoru a nahrávku">
                <span>Detail</span>
            </button>

            <button type="button" class="btn-primary ${compactClass}" onclick="window.open('${autoJoinUrl}', '_blank')" title="Otvoriť videohovor">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                    <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>
                    <polyline points="15 3 21 3 21 9"/>
                    <line x1="10" x2="21" y1="14" y2="3"/>
                </svg>
                <span>Vstúpiť</span>
            </button>

            <div class="action-menu-wrap">
                <button type="button" class="btn-icon action-menu-trigger" onclick="toggleActionDropdown(this, event)" title="Ďalšie akcie pohovoru" aria-label="Ďalšie akcie">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                        <circle cx="12" cy="5" r="1"/>
                        <circle cx="12" cy="12" r="1"/>
                        <circle cx="12" cy="19" r="1"/>
                    </svg>
                </button>
                <div class="action-dropdown" onclick="event.stopPropagation()">
                    <button type="button" class="action-dropdown-item" onclick="closeAllActionDropdowns(); copyAnyLink('${shareUrl}')">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                            <rect width="14" height="14" x="8" y="8" rx="2" ry="2"/>
                            <path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/>
                        </svg>
                        <span>Kopírovať odkaz</span>
                    </button>
                    <button type="button" class="action-dropdown-item" onclick="closeAllActionDropdowns(); openInviteColleagueModal(${item.id})">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                            <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/>
                            <circle cx="9" cy="7" r="4"/>
                            <path d="M22 21v-2a4 4 0 0 0-3-3.87"/>
                            <path d="M16 3.13a4 4 0 0 1 0 7.75"/>
                        </svg>
                        <span>Pozvať kolegu</span>
                    </button>
                    <button type="button" class="action-dropdown-item" onclick="closeAllActionDropdowns(); openInvitationModal(${item.id})">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                            <rect width="20" height="16" x="2" y="4" rx="2"/>
                            <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/>
                        </svg>
                        <span>E-mailová pozvánka</span>
                    </button>
                    <button type="button" class="action-dropdown-item" onclick="closeAllActionDropdowns(); sendInterviewReminder(${item.id})">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                            <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/>
                            <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>
                        </svg>
                        <span>Odoslať pripomienku</span>
                    </button>
                    <button type="button" class="action-dropdown-item" onclick="closeAllActionDropdowns(); openRescheduleModal(${item.id})">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                            <circle cx="12" cy="12" r="10"/>
                            <polyline points="12 6 12 12 16 14"/>
                        </svg>
                        <span>Presunúť termín</span>
                    </button>
                    <button type="button" class="action-dropdown-item" onclick="closeAllActionDropdowns(); downloadInterviewIcs(${item.id})">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                            <rect width="18" height="18" x="3" y="4" rx="2" ry="2"/>
                            <line x1="16" y1="2" x2="16" y2="6"/>
                            <line x1="8" y1="2" x2="8" y2="6"/>
                            <line x1="3" y1="10" x2="21" y2="10"/>
                        </svg>
                        <span>Stiahnuť .ics</span>
                    </button>
                    ${(item.vyhodnotenie !== 'zruseny' || includeDelete) ? '<div class="action-dropdown-sep"></div>' : ''}
                    ${item.vyhodnotenie !== 'zruseny' ? `
                    <button type="button" class="action-dropdown-item danger" onclick="closeAllActionDropdowns(); openCancelInterviewModal(${item.id})">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                            <circle cx="12" cy="12" r="10"/>
                            <line x1="15" y1="9" x2="9" y2="15"/>
                            <line x1="9" y1="9" x2="15" y2="15"/>
                        </svg>
                        <span>Zrušiť pohovor</span>
                    </button>` : ''}
                    ${includeDelete ? `
                    <button type="button" class="action-dropdown-item danger" onclick="closeAllActionDropdowns(); deleteInterview(${item.id})">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                            <path d="M3 6h18"/>
                            <path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/>
                        </svg>
                        <span>Zmazať z DB</span>
                    </button>` : ''}
                </div>
            </div>
        </div>
    `;
}

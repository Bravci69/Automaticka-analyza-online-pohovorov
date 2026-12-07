// =============================================================================
// HR Admin Konzola – Jadro (Autentifikácia, Sidebar navigácia, Real-Time DB, Menu)
// Bakalárska práca - FIIT STU Bratislava | Jakub Chmura
// =============================================================================

let currentUser = null;
let authToken = localStorage.getItem('bp_token') || '';
let lastSnapshot = null;
let eventSource = null;
let activeAdminSection = 'calendar';

// Stav kalendára
const now = new Date();
let calendarYear = now.getFullYear();
let calendarMonth = now.getMonth();
const pad = n => String(n).padStart(2, '0');
let selectedDate = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
let calendarFilter = 'all';
let calendarView = 'month';
let lastCreatedInterview = null;
let currentModalInterviewId = null;

const MONTH_NAMES_SK = [
    'Január', 'Február', 'Marec', 'Apríl', 'Máj', 'Jún',
    'Júl', 'August', 'September', 'Október', 'November', 'December'
];

// Inicializácia po načítaní DOM
window.addEventListener('DOMContentLoaded', () => {
    const todayNow = new Date();
    const todayStr = `${todayNow.getFullYear()}-${pad(todayNow.getMonth() + 1)}-${pad(todayNow.getDate())}`;

    setTimePickerValues('create', 10, 0);
    setTimePickerValues('reschedule', 10, 0);
    initClockFaceInteraction();

    const tmr = new Date(Date.now() + 24 * 3600 * 1000);
    const tmrStr = `${tmr.getFullYear()}-${pad(tmr.getMonth() + 1)}-${pad(tmr.getDate())}`;

    const dateInput = document.getElementById('intDate');
    if (dateInput) {
        dateInput.min = todayStr;
        dateInput.value = tmrStr;
        dateInput.addEventListener('change', syncCreateInterviewDatum);
    }

    syncCreateInterviewDatum();
    setupKeyboardAndMenuListeners();

    initAuth();
    setupRealtimeSync();
});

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

// -------------------------------------------------------------
// AUTENTIFIKÁCIA A ROLY (SUPERADMIN vs HR_ADMIN vs USER / HOSŤ)
// -------------------------------------------------------------

function isStaffUser(user) {
    return Boolean(user && (user.ures_tag === 'SUPERADMIN' || user.ures_tag === 'HR_ADMIN'));
}

async function initAuth() {
    if (authToken) {
        try {
            const res = await fetch('/api/auth/me', {
                headers: { 'Authorization': `Bearer ${authToken}` }
            });
            if (res.ok) {
                const data = await res.json();
                currentUser = data.user;
                renderAuthHeader();
                applyRolePermissions();
                if (isStaffUser(currentUser)) {
                    loadLiveDb();
                } else {
                    loadMyCandidateInterviews();
                }
                return;
            } else {
                authToken = '';
                localStorage.removeItem('bp_token');
                currentUser = null;
            }
        } catch (e) {
            console.warn('Overenie zlyhalo:', e);
        }
    }
    renderAuthHeader();
    applyRolePermissions();
}

function renderAuthHeader() {
    const container = document.getElementById('authContainer');
    if (!container) return;

    if (currentUser) {
        const initials = (currentUser.meno[0] || 'A') + (currentUser.priezvisko[0] || 'D');
        const isSuper = currentUser.ures_tag === 'SUPERADMIN';
        container.innerHTML = `
            <button type="button" class="user-avatar-btn" onclick="toggleUserProfileMenu(event)" title="${escapeHtml(currentUser.meno)} ${escapeHtml(currentUser.priezvisko)} (${escapeHtml(currentUser.ures_tag)})" aria-label="Používateľský profil">
                <span class="user-avatar">${escapeHtml(initials)}</span>
                <span class="user-short-name">${escapeHtml(currentUser.meno)}</span>
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                    <path d="m6 9 6 6 6-6"/>
                </svg>
            </button>
            <div class="saas-dropdown-menu" id="userProfileDropdown" onclick="event.stopPropagation()">
                <div class="saas-dropdown-header">
                    <span class="saas-dropdown-name">${escapeHtml(currentUser.meno)} ${escapeHtml(currentUser.priezvisko)}</span>
                    <span class="saas-dropdown-meta">@${escapeHtml(currentUser.username)}${currentUser.mail ? ' · ' + escapeHtml(currentUser.mail) : ''}</span>
                    <div style="margin-top: 4px;">
                        <span class="badge-role-tag ${isSuper ? 'accent' : ''}">${escapeHtml(currentUser.ures_tag)}</span>
                    </div>
                </div>
                <button type="button" class="saas-dropdown-item danger" onclick="closeHeaderPopovers(); doLogout()">
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                        <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/>
                        <polyline points="16 17 21 12 16 7"/>
                        <line x1="21" y1="12" x2="9" y2="12"/>
                    </svg>
                    <span>Odhlásiť sa</span>
                </button>
            </div>
        `;
    } else {
        container.innerHTML = `
            <button type="button" class="btn-primary" style="padding: 7px 14px; font-size: 0.82rem;" onclick="openLoginModal()">
                Prihlásiť sa
            </button>
        `;
    }
}

function setSuperadminElementVisible(id, visible, displayVal = 'inline-flex') {
    const el = document.getElementById(id);
    if (!el) return;
    el.hidden = !visible;
    el.style.display = visible ? displayVal : 'none';
}

function applyRolePermissions() {
    const isLoggedIn = Boolean(currentUser);
    const isStaff = isStaffUser(currentUser);
    const isRegularUser = isLoggedIn && !isStaff;
    const isSuper = Boolean(currentUser && currentUser.ures_tag === 'SUPERADMIN');
    const isHr = Boolean(currentUser && currentUser.ures_tag === 'HR_ADMIN');

    const candidatePortal = document.getElementById('candidatePortalView');
    if (candidatePortal) candidatePortal.style.display = isStaff ? 'none' : 'block';

    const guestLayout = document.getElementById('guestLookupLayout');
    if (guestLayout) guestLayout.style.display = !isLoggedIn ? 'grid' : 'none';

    const userAccountView = document.getElementById('userAccountView');
    if (userAccountView) userAccountView.style.display = isRegularUser ? 'block' : 'none';

    if (isRegularUser && currentUser) {
        const greetTitle = document.getElementById('userGreetingTitle');
        const greetEmail = document.getElementById('userGreetingEmail');
        const roleChip = document.getElementById('userRoleChip');
        if (greetTitle) greetTitle.textContent = `Moje pohovory · ${currentUser.meno} ${currentUser.priezvisko}`;
        if (greetEmail) greetEmail.textContent = `Overené pre váš účet (${currentUser.mail})`;
        if (roleChip) roleChip.textContent = currentUser.ures_tag || 'USER';
    }

    const publicNav = document.getElementById('publicPohovoryNav');
    if (publicNav) publicNav.style.display = isStaff ? 'none' : 'inline-flex';

    const mobilePublicNav = document.getElementById('mobilePublicNav');
    if (mobilePublicNav) {
        mobilePublicNav.hidden = isStaff;
        mobilePublicNav.style.display = isStaff ? 'none' : 'block';
    }

    const mobileStaffNav = document.getElementById('mobileStaffNav');
    if (mobileStaffNav) {
        mobileStaffNav.hidden = !isStaff;
        mobileStaffNav.style.display = isStaff ? 'block' : 'none';
    }

    const shell = document.getElementById('adminWorkspaceShell');
    if (shell) shell.style.display = isStaff ? 'block' : 'none';

    const topNav = document.getElementById('adminTopNav');
    if (topNav) topNav.style.display = isStaff ? 'inline-flex' : 'none';

    const liveInd = document.getElementById('liveIndicator');
    if (liveInd) liveInd.style.display = isStaff ? 'inline-flex' : 'none';

    setSuperadminElementVisible('userAdminCard', isSuper, 'block');
    setSuperadminElementVisible('dbExplorerCard', isSuper, 'block');
    setSuperadminElementVisible('navItemUsers', isSuper, 'inline-flex');
    setSuperadminElementVisible('navItemDatabase', isSuper, 'inline-flex');
    setSuperadminElementVisible('sidebarAdminTools', isSuper, 'inline-flex');
    setSuperadminElementVisible('mobileNavUsers', isSuper, 'flex');
    setSuperadminElementVisible('mobileNavDatabase', isSuper, 'flex');
    setSuperadminElementVisible('mobileAdminTools', isSuper, 'block');

    if (!isSuper) {
        closeHeaderPopovers();
        if (activeAdminSection === 'users' || activeAdminSection === 'database') {
            switchAdminSection('calendar');
        }
    }

    const pageTitle = document.getElementById('pageHeaderTitle');
    if (isHr) {
        if (pageTitle) pageTitle.textContent = 'Moje pohovory a kalendár';
    } else if (isSuper) {
        if (pageTitle) pageTitle.textContent = 'Pohovory a správa systému';
    }

    const selectHr = document.getElementById('intHrSelect');
    const lockedHr = document.getElementById('hrLockedDisplay');
    const lockedName = document.getElementById('hrLockedName');

    if (isSuper) {
        if (selectHr) selectHr.style.display = 'block';
        if (lockedHr) lockedHr.style.display = 'none';
    } else if (isHr) {
        if (selectHr) selectHr.style.display = 'none';
        if (lockedHr) lockedHr.style.display = 'block';
        if (lockedName) lockedName.textContent = `${currentUser.meno} ${currentUser.priezvisko} (@${currentUser.username})`;
    }

    const superFilter = document.getElementById('calendarSuperadminFilter');
    if (superFilter) superFilter.style.display = isSuper ? 'flex' : 'none';

    const calTitle = document.getElementById('calendarCardTitle');
    if (calTitle) {
        calTitle.textContent = isHr ? 'Môj kalendár' : 'Kalendár pohovorov';
    }
}

function switchAuthTab(tabName) {
    const isReg = tabName === 'register';
    const tabLogin = document.getElementById('authTabLogin');
    const tabRegister = document.getElementById('authTabRegister');
    const loginForm = document.getElementById('loginForm');
    const registerForm = document.getElementById('registerForm');
    const titleEl = document.getElementById('authModalTitle');
    const subEl = document.getElementById('authModalSubtitle');
    const loginErr = document.getElementById('loginError');
    const regErr = document.getElementById('registerError');

    if (tabLogin) tabLogin.classList.toggle('active', !isReg);
    if (tabRegister) tabRegister.classList.toggle('active', isReg);
    if (loginForm) loginForm.style.display = isReg ? 'none' : 'block';
    if (registerForm) registerForm.style.display = isReg ? 'block' : 'none';
    if (loginErr) loginErr.style.display = 'none';
    if (regErr) regErr.style.display = 'none';

    if (titleEl) titleEl.textContent = isReg ? 'Vytvorenie bežného účtu (USER)' : 'Prihlásenie do účtu';
    if (subEl) {
        subEl.textContent = isReg
            ? 'Bežný účet uchádzača bez prístupu k internej HR správe.'
            : 'Prihláste sa svojím používateľským menom alebo e-mailom.';
    }
}

function openLoginModal(tabName = 'login') {
    switchAuthTab(tabName);
    const modal = document.getElementById('loginModal');
    if (modal) modal.classList.add('active');
}

function closeLoginModal() {
    const modal = document.getElementById('loginModal');
    if (modal) modal.classList.remove('active');
}

async function doLogin() {
    const u = document.getElementById('loginUser').value.trim();
    const p = document.getElementById('loginPass').value;
    const errDiv = document.getElementById('loginError');
    errDiv.style.display = 'none';

    try {
        const res = await fetch('/api/auth/login', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ username: u, password: p })
        });

        const data = await res.json();
        if (!res.ok) {
            errDiv.textContent = data.error || 'Prihlásenie zlyhalo';
            errDiv.style.display = 'block';
            return;
        }

        authToken = data.token;
        localStorage.setItem('bp_token', authToken);
        currentUser = data.user;
        document.getElementById('loginPass').value = '';
        closeLoginModal();
        renderAuthHeader();
        applyRolePermissions();
        if (isStaffUser(currentUser)) {
            loadLiveDb();
        } else {
            loadMyCandidateInterviews();
        }
    } catch (err) {
        errDiv.textContent = 'Chyba servera: ' + err.message;
        errDiv.style.display = 'block';
    }
}

async function doRegister() {
    const meno = document.getElementById('regMeno')?.value.trim() || '';
    const priezvisko = document.getElementById('regPriezvisko')?.value.trim() || '';
    const username = document.getElementById('regUsername')?.value.trim() || '';
    const mail = document.getElementById('regMail')?.value.trim() || '';
    const password = document.getElementById('regPass')?.value || '';
    const errDiv = document.getElementById('registerError');
    if (errDiv) errDiv.style.display = 'none';

    try {
        const res = await fetch('/api/auth/register', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ meno, priezvisko, username, mail, password })
        });
        const data = await res.json();
        if (!res.ok) {
            if (errDiv) {
                errDiv.textContent = data.error || 'Registrácia zlyhala';
                errDiv.style.display = 'block';
            }
            return;
        }

        authToken = data.token;
        localStorage.setItem('bp_token', authToken);
        currentUser = data.user;
        if (document.getElementById('regPass')) document.getElementById('regPass').value = '';
        closeLoginModal();
        renderAuthHeader();
        applyRolePermissions();
        loadMyCandidateInterviews();
    } catch (err) {
        if (errDiv) {
            errDiv.textContent = 'Chyba servera: ' + err.message;
            errDiv.style.display = 'block';
        }
    }
}

async function doLogout() {
    try {
        await fetch('/api/auth/logout', {
            method: 'POST',
            headers: { 'Authorization': `Bearer ${authToken}` }
        });
    } catch (e) {}

    authToken = '';
    localStorage.removeItem('bp_token');
    currentUser = null;
    lastSnapshot = null;
    const guestRes = document.getElementById('guestLookupResult');
    if (guestRes) {
        guestRes.style.display = 'none';
        guestRes.innerHTML = '';
    }
    const userRes = document.getElementById('userInterviewsResult');
    if (userRes) userRes.innerHTML = '';
    renderAuthHeader();
    applyRolePermissions();
}

function formatCandidateDate(rawDatum) {
    const clean = String(rawDatum || '').trim();
    const parts = clean.split(' ');
    if (parts.length < 2) return clean;
    const dParts = parts[0].split('-');
    if (dParts.length !== 3) return clean;
    return `${dParts[2]}. ${dParts[1]}. ${dParts[0]} o ${parts[1].substring(0, 5)}`;
}

function renderCandidateStatusResult(container, data, contextEmail) {
    if (!container) return;
    container.style.display = 'block';

    if (data && data.hasInterview && Array.isArray(data.interviews) && data.interviews.length > 0) {
        const countLabel = data.count === 1 ? '1 naplánovaný termín' : `${data.count} naplánované termíny`;
        const rowsHtml = data.interviews.map(item => `
            <div class="candidate-interview-row">
                <div class="candidate-interview-main">
                    <span class="candidate-interview-title">${escapeHtml(item.titul_pozicia || 'Pohovor')}</span>
                    <span class="candidate-interview-date">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.25" stroke-linecap="round" stroke-linejoin="round">
                            <rect width="18" height="18" x="3" y="4" rx="2" ry="2"/>
                            <line x1="16" y1="2" x2="16" y2="6"/>
                            <line x1="8" y1="2" x2="8" y2="6"/>
                            <line x1="3" y1="10" x2="21" y2="10"/>
                        </svg>
                        <span>${escapeHtml(formatCandidateDate(item.datum))}</span>
                    </span>
                </div>
                <span class="status-badge-enum status-rozpracovane">Naplánovaný</span>
            </div>
        `).join('');

        container.innerHTML = `
            <div class="candidate-status-banner has-interview">
                <div class="candidate-status-icon">
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round">
                        <polyline points="20 6 9 17 4 12"/>
                    </svg>
                </div>
                <div>
                    <div class="candidate-status-title">Áno, máte naplánovaný pohovor</div>
                    <div class="candidate-status-sub">Pre e-mail <strong>${escapeHtml(contextEmail)}</strong> evidujeme ${escapeHtml(countLabel)}.</div>
                </div>
            </div>
            <div class="candidate-interview-list">${rowsHtml}</div>
            <div class="candidate-result-footer">
                <span>Odkaz a kód miestnosti nájdete vo svojej e-mailovej pozvánke.</span>
                <a href="/join-interview" class="btn-secondary">Pripojiť sa kódom</a>
            </div>
        `;
        return;
    }

    container.innerHTML = `
        <div class="candidate-status-banner no-interview">
            <div class="candidate-status-icon">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round">
                    <circle cx="12" cy="12" r="10"/>
                    <path d="M12 16v-4"/>
                    <path d="M12 8h.01"/>
                </svg>
            </div>
            <div>
                <div class="candidate-status-title">Nemáte naplánovaný žiadny pohovor</div>
                <div class="candidate-status-sub">Pre e-mail <strong>${escapeHtml(contextEmail)}</strong> momentálne neevidujeme žiadny budúci termín.</div>
            </div>
        </div>
    `;
}

async function checkInterviewByEmail() {
    const input = document.getElementById('lookupEmailInput');
    const resultEl = document.getElementById('guestLookupResult');
    const btn = document.getElementById('btnCheckEmailStatus');
    const email = input ? input.value.trim() : '';
    if (!email || !resultEl) return;

    if (btn) btn.disabled = true;
    resultEl.style.display = 'block';
    resultEl.innerHTML = `<div class="candidate-loading-note">Overujem naplánované termíny...</div>`;

    try {
        const res = await fetch('/api/interviews/check-status', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email })
        });
        const data = await res.json();
        if (!res.ok) {
            resultEl.innerHTML = `<div class="modal-status-box error">${escapeHtml(data.error || 'Nepodarilo sa overiť e-mailovú adresu.')}</div>`;
            return;
        }
        renderCandidateStatusResult(resultEl, data, email);
    } catch (err) {
        resultEl.innerHTML = `<div class="modal-status-box error">Chyba spojenia so serverom: ${escapeHtml(err.message)}</div>`;
    } finally {
        if (btn) btn.disabled = false;
    }
}

async function loadMyCandidateInterviews() {
    if (!authToken || !currentUser || isStaffUser(currentUser)) return;
    const container = document.getElementById('userInterviewsResult');
    if (!container) return;

    container.style.display = 'block';
    container.innerHTML = `<div class="candidate-loading-note">Načítavam stav vašich pohovorov...</div>`;

    try {
        const res = await fetch('/api/my-interviews', {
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
        const data = await res.json();
        if (!res.ok) {
            container.innerHTML = `<div class="modal-status-box error">${escapeHtml(data.error || 'Nepodarilo sa načítať pohovory.')}</div>`;
            return;
        }
        renderCandidateStatusResult(container, data, data.email || currentUser.mail);
    } catch (err) {
        container.innerHTML = `<div class="modal-status-box error">Chyba komunikácie so serverom: ${escapeHtml(err.message)}</div>`;
    }
}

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

function escapeHtml(str) {
    if (str === null || str === undefined) return '';
    const d = document.createElement('div');
    d.textContent = String(str);
    return d.innerHTML;
}

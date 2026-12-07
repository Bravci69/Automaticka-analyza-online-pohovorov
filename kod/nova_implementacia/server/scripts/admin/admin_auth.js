// =============================================================================
// Pohovory – Autentifikácia, oprávnenia podľa rolí a klientský prehľad uchádzača
// Bakalárska práca - FIIT STU Bratislava | Jakub Chmura
// =============================================================================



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

    if (titleEl) titleEl.textContent = isReg ? 'Vytvorenie účtu' : 'Prihlásenie do účtu';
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

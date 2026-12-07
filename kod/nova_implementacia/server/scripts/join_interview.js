// =============================================================================
// Vstup do pohovoru (/join-interview) - Validácia kódu miestnosti a presmerovanie
// Bakalárska práca - FIIT STU Bratislava | Jakub Chmura
// =============================================================================

const input = document.getElementById('meetingCodeInput');
const errorEl = document.getElementById('joinErrorMsg');

function clearJoinError() {
    if (input) input.classList.remove('is-invalid');
    if (errorEl) errorEl.textContent = '';
}

function showJoinError(message) {
    if (input) {
        input.classList.add('is-invalid');
        input.focus();
    }
    if (errorEl) errorEl.textContent = message;
}

function joinMeeting() {
    let val = input ? input.value.trim() : '';
    if (!val) {
        showJoinError('Zadajte prosím kód stretnutia z pozvánky alebo celý odkaz.');
        return;
    }

    if (val.includes('/meeting/')) {
        val = val.split('/meeting/').pop().split('?')[0];
    }

    val = val.replace(/[^a-zA-Z0-9\-]/g, '');
    if (!val) {
        showJoinError('Zadaný kód obsahuje nepovolené znaky. Skúste formát bp-xxxx-xxxx-xxxx.');
        return;
    }

    clearJoinError();
    window.location.href = '/meeting/' + encodeURIComponent(val);
}

function createNewMeeting() {
    const chars = 'abcdefghijklmnopqrstuvwxyz';
    const gen = (len) => Array.from({ length: len }, () => chars[Math.floor(Math.random() * chars.length)]).join('');
    const newRoom = `bp-${gen(4)}-${gen(4)}-${gen(4)}`;
    window.location.href = '/meeting/' + encodeURIComponent(newRoom);
}

if (input) {
    input.addEventListener('input', clearJoinError);
    input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
            e.preventDefault();
            joinMeeting();
        }
    });
}

const urlParams = new URLSearchParams(window.location.search);
const code = urlParams.get('code') || urlParams.get('meeting');
if (code && input) {
    input.value = code;
}

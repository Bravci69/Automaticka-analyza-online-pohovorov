// =============================================================================
// Pohovory – Zdieľaný stav a inicializácia aplikácie (DOMContentLoaded)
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

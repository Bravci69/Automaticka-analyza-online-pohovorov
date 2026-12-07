// =============================================================================
// Centrálne riadenie témy (Svetlý / Tmavý režim) podľa palety 60-30-10
// Bakalárska práca - FIIT STU Bratislava | Jakub Chmura
// =============================================================================
(function () {
    const STORAGE_KEY = 'bp_theme';
    const DARK_META = '#111114';
    const LIGHT_META = '#F6F6F9';

    function getSavedTheme() {
        try {
            const val = localStorage.getItem(STORAGE_KEY);
            if (val === 'dark' || val === 'light') return val;
        } catch (_) { }
        return 'light';
    }

    function applyTheme(theme) {
        const normalized = theme === 'dark' ? 'dark' : 'light';
        document.documentElement.setAttribute('data-theme', normalized);

        const meta = document.querySelector('meta[name="theme-color"]');
        if (meta) {
            meta.setAttribute('content', normalized === 'dark' ? DARK_META : LIGHT_META);
        }

        try {
            localStorage.setItem(STORAGE_KEY, normalized);
        } catch (_) { }

        updateToggleButtons(normalized);
    }

    function getIconSvg(theme) {
        if (theme === 'dark') {
            // Slnko -> prepnutie na svetlý režim
            return '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/></svg>';
        }
        // Mesiac -> prepnutie na tmavý režim
        return '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/></svg>';
    }

    function updateToggleButtons(theme) {
        const buttons = document.querySelectorAll('[data-theme-toggle]');
        buttons.forEach((btn) => {
            const labelEl = btn.querySelector('[data-theme-label]');
            const iconEl = btn.querySelector('[data-theme-icon]');
            const nextLabel = theme === 'dark' ? 'Svetlý režim' : 'Tmavý režim';
            btn.setAttribute('title', theme === 'dark' ? 'Prepnúť na svetlý režim' : 'Prepnúť na tmavý režim');
            btn.setAttribute('aria-label', btn.getAttribute('title'));
            if (iconEl) iconEl.innerHTML = getIconSvg(theme);
            if (labelEl) labelEl.textContent = nextLabel;
        });
    }

    window.toggleTheme = function () {
        const current = document.documentElement.getAttribute('data-theme') || 'light';
        applyTheme(current === 'dark' ? 'light' : 'dark');
    };

    window.getAppTheme = function () {
        return document.documentElement.getAttribute('data-theme') || 'light';
    };

    // Okamžité nastavenie pred vykreslením tela stránky (bez bliknutia)
    applyTheme(getSavedTheme());

    document.addEventListener('DOMContentLoaded', () => {
        updateToggleButtons(window.getAppTheme());
    });
})();

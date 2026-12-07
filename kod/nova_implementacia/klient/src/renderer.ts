// Renderer skript v TypeScripte pre riadenie emulátora

interface WebviewElement extends HTMLElement {
  src: string;
  loadURL(url: string): Promise<void>;
  reload(): void;
  goBack(): void;
  goForward(): void;
  canGoBack(): boolean;
  canGoForward(): boolean;
  getURL(): string;
  getTitle(): string;
  isLoading(): boolean;
}

window.addEventListener('DOMContentLoaded', () => {
  const webview = document.getElementById('web-view') as WebviewElement;
  const urlInput = document.getElementById('url-input') as HTMLInputElement;
  const goBtn = document.getElementById('go-btn') as HTMLButtonElement;
  const reloadBtn = document.getElementById('reload-btn') as HTMLButtonElement;
  const backBtn = document.getElementById('back-btn') as HTMLButtonElement;
  const forwardBtn = document.getElementById('forward-btn') as HTMLButtonElement;
  const statusIndicator = document.getElementById('status-indicator') as HTMLSpanElement;

  function navigateTo(targetUrl: string): void {
    if (!targetUrl) return;
    let trimmed = targetUrl.trim();
    if (!trimmed.startsWith('http://') && !trimmed.startsWith('https://')) {
      trimmed = 'https://' + trimmed;
    }
    urlInput.value = trimmed;
    webview.loadURL(trimmed);
  }

  // Odoslanie URL tlačidlom alebo klávesom Enter
  goBtn.addEventListener('click', () => navigateTo(urlInput.value));
  urlInput.addEventListener('keydown', (e: KeyboardEvent) => {
    if (e.key === 'Enter') navigateTo(urlInput.value);
  });

  // Tlačidlá navigácie (Späť / Dopredu / Obnoviť)
  reloadBtn.addEventListener('click', () => webview.reload());
  backBtn.addEventListener('click', () => {
    if (webview.canGoBack()) webview.goBack();
  });
  forwardBtn.addEventListener('click', () => {
    if (webview.canGoForward()) webview.goForward();
  });

  // Rýchle tlačidlá v bočnom paneli
  document.querySelectorAll('.tool-btn').forEach((button) => {
    button.addEventListener('click', () => {
      const targetUrl = button.getAttribute('data-url');
      if (targetUrl) {
        navigateTo(targetUrl);
        document.querySelectorAll('.tool-btn').forEach((b) => b.classList.remove('active'));
        button.classList.add('active');
      }
    });
  });

  // Udalosti webview (automatická synchronizácia adresného riadka a stavu načítavania)
  webview.addEventListener('did-start-loading', () => {
    if (statusIndicator) {
      statusIndicator.textContent = 'Načítavam...';
      statusIndicator.classList.add('loading');
    }
  });

  webview.addEventListener('did-stop-loading', () => {
    if (statusIndicator) {
      statusIndicator.textContent = 'Pripravené';
      statusIndicator.classList.remove('loading');
    }
    urlInput.value = webview.getURL();
    backBtn.disabled = !webview.canGoBack();
    forwardBtn.disabled = !webview.canGoForward();
  });

  webview.addEventListener('did-navigate', (event: any) => {
    urlInput.value = event.url;
  });

  webview.addEventListener('did-navigate-in-page', (event: any) => {
    urlInput.value = event.url;
  });

  // Správa prepínania svetlého / tmavého režimu (60-30-10 paleta)
  const THEME_STORAGE_KEY = 'bp_theme';
  const themeToggleBtn = document.getElementById('theme-toggle-btn') as HTMLButtonElement | null;
  const themeIconEl = document.getElementById('theme-toggle-icon') as HTMLElement | null;

  function applyClientTheme(theme: 'light' | 'dark') {
    document.documentElement.setAttribute('data-theme', theme);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch (_) { }
    if (themeToggleBtn) {
      const title = theme === 'dark' ? 'Prepnúť na svetlý režim' : 'Prepnúť na tmavý režim';
      themeToggleBtn.title = title;
      themeToggleBtn.setAttribute('aria-label', title);
    }
    if (themeIconEl) {
      themeIconEl.innerHTML = theme === 'dark'
        ? '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/></svg>'
        : '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/></svg>';
    }
  }

  let initialTheme: 'light' | 'dark' = 'light';
  try {
    if (localStorage.getItem(THEME_STORAGE_KEY) === 'dark') {
      initialTheme = 'dark';
    }
  } catch (_) { }
  applyClientTheme(initialTheme);

  if (themeToggleBtn) {
    themeToggleBtn.addEventListener('click', () => {
      const current = document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
      applyClientTheme(current === 'dark' ? 'light' : 'dark');
    });
  }
});


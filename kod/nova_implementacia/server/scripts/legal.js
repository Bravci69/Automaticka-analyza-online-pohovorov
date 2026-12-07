// =============================================================================
// Právny rámec a obsiahla pätička hlavnej stránky (Študentský projekt FIIT STU)
// Bakalárska práca - Automatická analýza online pohovorov | Jakub Chmura
// =============================================================================
(function () {
    const PROJECT_INFO = {
        author: 'Jakub Chmura',
        status: 'Študentský nekomerčný projekt (bakalárska práca)',
        university: 'Slovenská technická univerzita v Bratislave',
        faculty: 'Fakulta informatiky a informačných technológií (FIIT STU)',
        institute: 'Ústav informatiky, informačných systémov a softvérového inžinierstva',
        studyProgram: 'Informatika',
        supervisor: 'Ing. Miroslav Bahleda, PhD.',
        year: '2026',
        privacyAuthority: 'Úrad na ochranu osobných údajov SR, Hraničná 12, 820 07 Bratislava 27 (dataprotection.gov.sk)',
        repoUrl: 'https://github.com/Bravci69/Automaticka-analyza-online-pohovorov'
    };

    window.PROJECT_INFO = PROJECT_INFO;

    function esc(str) {
        const d = document.createElement('div');
        d.textContent = str == null ? '' : String(str);
        return d.innerHTML;
    }

    function ensureLegalModal() {
        if (document.getElementById('legalInfoModal')) return;

        const overlay = document.createElement('div');
        overlay.id = 'legalInfoModal';
        overlay.className = 'legal-modal-overlay';
        overlay.setAttribute('role', 'dialog');
        overlay.setAttribute('aria-modal', 'true');
        overlay.setAttribute('aria-labelledby', 'legalModalTitle');

        overlay.innerHTML = `
            <div class="legal-modal-dialog" onclick="event.stopPropagation()">
                <div class="legal-modal-top">
                    <div class="legal-modal-title-wrap">
                        <span class="legal-modal-icon">
                            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                                <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10"/>
                            </svg>
                        </span>
                        <div>
                            <h3 id="legalModalTitle">Informácie o projekte a ochrane údajov</h3>
                            <p class="legal-modal-sub">Študentská bakalárska práca · Súlad so slovenskou legislatívou a právom EÚ</p>
                        </div>
                    </div>
                    <button type="button" class="saas-icon-btn" onclick="closeLegalModal()" title="Zavrieť (Esc)" aria-label="Zavrieť">
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                            <line x1="18" y1="6" x2="6" y2="18"/>
                            <line x1="6" y1="6" x2="18" y2="18"/>
                        </svg>
                    </button>
                </div>

                <div class="legal-tabs" role="tablist">
                    <button type="button" class="legal-tab-btn active" data-legal-tab="operator" onclick="switchLegalTab('operator')">Autor projektu</button>
                    <button type="button" class="legal-tab-btn" data-legal-tab="gdpr" onclick="switchLegalTab('gdpr')">Ochrana údajov (GDPR)</button>
                    <button type="button" class="legal-tab-btn" data-legal-tab="aiact" onclick="switchLegalTab('aiact')">EU AI Act</button>
                    <button type="button" class="legal-tab-btn" data-legal-tab="cookies" onclick="switchLegalTab('cookies')">Cookies a úložisko</button>
                </div>

                <div class="legal-modal-body">
                    <div class="legal-pane active" id="legalPane-operator">
                        <div class="legal-notice-banner">
                            Tento webový systém vytvoril študent ${esc(PROJECT_INFO.author)} výlučne ako nekomerčný akademický prototyp v rámci bakalárskej práce na FIIT STU v Bratislave.
                        </div>
                        <dl class="legal-kv-grid">
                            <dt>Autor (študent)</dt><dd>${esc(PROJECT_INFO.author)}</dd>
                            <dt>Charakter prevádzky</dt><dd>${esc(PROJECT_INFO.status)} — nekomerčné študentské dielo bez podnikateľskej činnosti</dd>
                            <dt>Univerzita</dt><dd>${esc(PROJECT_INFO.university)}</dd>
                            <dt>Fakulta</dt><dd>${esc(PROJECT_INFO.faculty)}</dd>
                            <dt>Školiace pracovisko</dt><dd>${esc(PROJECT_INFO.institute)}</dd>
                            <dt>Študijný program</dt><dd>${esc(PROJECT_INFO.studyProgram)}</dd>
                            <dt>Vedúci práce</dt><dd>${esc(PROJECT_INFO.supervisor)}</dd>
                            <dt>Dozorný orgán (GDPR)</dt><dd>${esc(PROJECT_INFO.privacyAuthority)}</dd>
                            <dt>Zdrojový kód</dt><dd><a href="${esc(PROJECT_INFO.repoUrl)}" target="_blank" rel="noopener">GitHub · Automaticka-analyza-online-pohovorov</a></dd>
                        </dl>
                    </div>

                    <div class="legal-pane" id="legalPane-gdpr">
                        <h4>Ochrana osobných údajov (Nariadenie (EÚ) 2016/679 GDPR a zák. č. 18/2018 Z.z.)</h4>
                        <ul class="legal-list">
                            <li><strong>Zodpovednosť a účel:</strong> Aplikáciu prevádzkuje študent ${esc(PROJECT_INFO.author)} výlučne na demonštračné, testovacie a výskumné účely bakalárskej práce bez komerčného využitia.</li>
                            <li><strong>Rozsah spracúvaných údajov:</strong> Meno a e-mail zadaný pred pohovorom, video a audio záznam skúšobného pohovoru, poznámky hodnotiteľa a technické záznamy udalostí. Videozáznam tváre, hlas, mimika a správanie človeka sa považujú za osobné údaje podľa čl. 4 ods. 1 GDPR.</li>
                            <li><strong>Doba uchovávania:</strong> Údaje a testovacie záznamy sa uchovávajú len počas overovania funkcionality bakalárskeho projektu až do ich odstránenia správcom systému.</li>
                            <li><strong>Zákaz automatizovaného rozhodovania (čl. 22 GDPR):</strong> Účastník nepodlieha plne automatizovanému rozhodnutiu ani profilovaniu; systém neposkytuje automatické vyradenie uchádzača.</li>
                            <li><strong>Práva dotknutej osoby:</strong> Právo na prístup, opravu, vymazanie, obmedzenie spracúvania, námietku a právo podať sťažnosť na dozorný orgán (${esc(PROJECT_INFO.privacyAuthority)}).</li>
                        </ul>
                    </div>

                    <div class="legal-pane" id="legalPane-aiact">
                        <h4>Súlad s Aktom o umelej inteligencii — Nariadenie (EÚ) 2024/1689 (EU AI Act)</h4>
                        <ul class="legal-list">
                            <li><strong>Vedecký a študentský výskum (čl. 2 ods. 6 a 8 AI Act):</strong> Riešenie bolo vytvorené v rámci vysokoškolského výskumu a vývoja bakalárskej práce na FIIT STU pred uvedením na trh.</li>
                            <li><strong>Vylúčenie odvodzovania emócií (čl. 5 ods. 1 písm. f)):</strong> Webová videokonferencia neodvodzuje ani nekategorizuje emócie účastníkov na pracovisku či pri pohovoroch.</li>
                            <li><strong>Transparentnosť a ľudský dohľad (čl. 14 a čl. 50 AI Act, Príloha III):</strong> Používateľ je vopred informovaný o prítomnosti technickej detekcie rámovania tváre a očného kontaktu; všetky hodnotenia vykonáva výhradne človek.</li>
                            <li><strong>Lokálna minimalizácia biometrie:</strong> Analýza orientačných bodov tváre a pohľadu (FaceMesh) prebieha výhradne lokálne v pamäti prehliadača bez trvalého ukladania biometrických šablón na server.</li>
                        </ul>
                    </div>

                    <div class="legal-pane" id="legalPane-cookies">
                        <h4>Cookies a úložisko prehliadača (§ 109 ods. 8 zákona č. 452/2021 Z.z.)</h4>
                        <ul class="legal-list">
                            <li><strong>Žiadne sledovacie ani reklamné cookies:</strong> Aplikácia nevyužíva marketingové, profilovacie ani analytické cookies tretích strán.</li>
                            <li><strong>Nevyhnutné technické úložisko (localStorage):</strong> Ukladajú sa výlučne dva kľúče potrebné pre chod aplikácie:
                                <code>bp_token</code> (overenie prihlásenia v HR konzole) a
                                <code>bp_theme</code> (zapamätanie svetlého alebo tmavého režimu).
                            </li>
                            <li><strong>Zákonná výnimka:</strong> Keďže ide výhradne o technické uloženie údajov nevyhnutné na poskytnutie funkcie požadovanej používateľom, podľa § 109 ods. 8 zák. č. 452/2021 Z.z. sa nevyžaduje marketingová cookie lišta.</li>
                        </ul>
                    </div>
                </div>
            </div>
        `;

        overlay.addEventListener('click', (e) => {
            if (e.target === overlay) closeLegalModal();
        });

        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape' && overlay.classList.contains('active')) {
                closeLegalModal();
            }
        });

        document.body.appendChild(overlay);
    }

    window.switchLegalTab = function (tabName) {
        document.querySelectorAll('#legalInfoModal .legal-tab-btn').forEach(btn => {
            btn.classList.toggle('active', btn.getAttribute('data-legal-tab') === tabName);
        });
        document.querySelectorAll('#legalInfoModal .legal-pane').forEach(pane => {
            pane.classList.toggle('active', pane.id === `legalPane-${tabName}`);
        });
    };

    window.openLegalModal = function (tabName) {
        ensureLegalModal();
        window.switchLegalTab(tabName || 'operator');
        const overlay = document.getElementById('legalInfoModal');
        if (overlay) overlay.classList.add('active');
    };

    window.closeLegalModal = function () {
        const overlay = document.getElementById('legalInfoModal');
        if (overlay) overlay.classList.remove('active');
    };

    function renderFooter() {
        const footer = document.getElementById('appLegalFooter');
        if (!footer) return;

        footer.innerHTML = `
            <div class="footer-inner-rich">
                <div class="footer-grid">
                    <div class="footer-col footer-col-brand">
                        <div class="footer-brand-row">
                            <img src="/assets/logo.svg" alt="Analýza Pohovorov logo" width="24" height="24" class="footer-logo-img">
                            <span class="footer-brand-name">Analýza Online Pohovorov</span>
                            <span class="footer-badge">Bakalárska práca · ${esc(PROJECT_INFO.year)}</span>
                        </div>
                        <p class="footer-desc">
                            Študentský nekomerčný projekt vypracovaný autorom <strong>${esc(PROJECT_INFO.author)}</strong> na <strong>${esc(PROJECT_INFO.faculty)}</strong> (${esc(PROJECT_INFO.university)}) pod vedením ${esc(PROJECT_INFO.supervisor)}.
                        </p>
                        <div class="footer-tech-tags">
                            <span class="footer-chip">${esc(PROJECT_INFO.institute)}</span>
                            <span class="footer-chip">Študijný program: ${esc(PROJECT_INFO.studyProgram)}</span>
                        </div>
                    </div>

                    <div class="footer-col">
                        <h2 class="footer-heading">Moduly systému</h2>
                        <ul class="footer-nav-list">
                            <li>
                                <a href="/" onclick="var el=document.getElementById('meetingCodeInput'); if(el){event.preventDefault(); el.focus();}">
                                    Vstup do pohovoru
                                </a>
                            </li>
                            <li>
                                <button type="button" class="footer-link-btn" onclick="if(typeof createNewMeeting==='function'){createNewMeeting();}">
                                    Nová skúšobná miestnosť
                                </button>
                            </li>
                            <li>
                                <a href="/admin">HR a administrátorská konzola</a>
                            </li>
                            <li>
                                <a href="${esc(PROJECT_INFO.repoUrl)}" target="_blank" rel="noopener">
                                    Zdrojový kód na GitHube
                                </a>
                            </li>
                        </ul>
                    </div>

                    <div class="footer-col">
                        <h2 class="footer-heading">Slovenská a EÚ legislatíva</h2>
                        <ul class="footer-nav-list">
                            <li>
                                <button type="button" class="footer-link-btn" onclick="openLegalModal('operator')">
                                    Autor a nekomerčný charakter projektu
                                </button>
                            </li>
                            <li>
                                <button type="button" class="footer-link-btn" onclick="openLegalModal('gdpr')">
                                    Ochrana osobných údajov (GDPR · zák. 18/2018 Z.z.)
                                </button>
                            </li>
                            <li>
                                <button type="button" class="footer-link-btn" onclick="openLegalModal('aiact')">
                                    Pravidlá umelej inteligencie (EU AI Act 2024/1689)
                                </button>
                            </li>
                            <li>
                                <button type="button" class="footer-link-btn" onclick="openLegalModal('cookies')">
                                    Cookies a lokálne úložisko (zák. 452/2021 Z.z.)
                                </button>
                            </li>
                        </ul>
                    </div>
                </div>

                <div class="footer-bottom-bar">
                    <span>© ${esc(PROJECT_INFO.year)} ${esc(PROJECT_INFO.author)} · Študentská práca na FIIT STU v Bratislave</span>
                    <div class="footer-bottom-notes">
                        <span>Nekomerčný projekt</span>
                        <span class="footer-sep" aria-hidden="true">·</span>
                        <span>Lokálne FaceMesh spracovanie</span>
                        <span class="footer-sep" aria-hidden="true">·</span>
                        <span>Bez reklamných cookies</span>
                    </div>
                </div>
            </div>
        `;
    }

    document.addEventListener('DOMContentLoaded', () => {
        renderFooter();
    });
})();

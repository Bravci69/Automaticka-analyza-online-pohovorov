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
        facultyAddress: 'Ilkovičova 2, 842 16 Bratislava 4 (Karlova Ves)',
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
                            <dt>Sídlo fakulty</dt><dd>${esc(PROJECT_INFO.facultyAddress)}</dd>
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
                                <code>bp_token</code> (overenie prihlásenia v sekcii Pohovory) a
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

    window.startDemoRoom = function () {
        if (typeof window.createNewMeeting === 'function') {
            window.createNewMeeting();
            return;
        }
        const chars = 'abcdefghijklmnopqrstuvwxyz';
        const gen = (len) => Array.from({ length: len }, () => chars[Math.floor(Math.random() * chars.length)]).join('');
        window.location.href = '/meeting/' + encodeURIComponent(`bp-${gen(4)}-${gen(4)}-${gen(4)}`);
    };

    function renderFooter() {
        const footer = document.getElementById('appLegalFooter');
        if (!footer) return;

        footer.innerHTML = `
            <div class="footer-shell-inner">
                <div class="footer-col">
                    <h2 class="footer-heading">Adresa</h2>
                    <a href="/o-nas#sidlo" class="footer-brand-pin" title="Zobraziť sídlo fakulty na mape">
                        <span>On Call</span>
                        <svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                            <path d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7zm0 9.5a2.5 2.5 0 1 1 0-5 2.5 2.5 0 0 1 0 5z"/>
                        </svg>
                    </a>
                    <div class="footer-address-line">Ilkovičova 2</div>
                    <div class="footer-address-line">842 16 Bratislava</div>

                    <h2 class="footer-subheading">Autor projektu</h2>
                    <div class="footer-address-line">Študent: ${esc(PROJECT_INFO.author)}</div>
                    <div class="footer-address-line">FIIT STU v Bratislave</div>
                </div>

                <div class="footer-col">
                    <h2 class="footer-heading">Informácie</h2>
                    <ul class="footer-nav-list">
                        <li><button type="button" class="footer-link-btn" onclick="openLegalModal('cookies')">Pravidlá Cookies</button></li>
                        <li><button type="button" class="footer-link-btn" onclick="openLegalModal('gdpr')">GDPR</button></li>
                        <li><button type="button" class="footer-link-btn" onclick="openLegalModal('aiact')">EU AI Act</button></li>
                        <li><a href="/o-nas">O nás</a></li>
                        <li><a href="/o-nas#sidlo">Mapa sídla</a></li>
                    </ul>
                </div>

                <div class="footer-col">
                    <h2 class="footer-heading">Odkazy</h2>
                    <ul class="footer-nav-list">
                        <li>
                            <a href="${esc(PROJECT_INFO.repoUrl)}" target="_blank" rel="noopener">
                                <svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                                    <path d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0 1 12 6.844c.85.004 1.705.115 2.504.337 1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.019 10.019 0 0 0 22 12.017C22 6.484 17.522 2 12 2z"/>
                                </svg>
                                <span>GitHub</span>
                            </a>
                        </li>
                        <li>
                            <a href="https://www.fiit.stuba.sk" target="_blank" rel="noopener">
                                <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                                    <path d="M22 10v6M2 10l10-5 10 5-10 5z"/>
                                    <path d="M6 12v5c3 3 9 3 12 0v-5"/>
                                </svg>
                                <span>FIIT STU</span>
                            </a>
                        </li>
                        <li>
                            <a href="/join-interview">
                                <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                                    <path d="m16 13 5.223 3.482a.5.5 0 0 0 .777-.416V7.87a.5.5 0 0 0-.752-.432L16 10.5"/>
                                    <rect x="2" y="6" width="14" height="12" rx="2"/>
                                </svg>
                                <span>Pripojiť sa</span>
                            </a>
                        </li>
                        <li>
                            <button type="button" class="footer-link-btn" onclick="startDemoRoom()">
                                <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                                    <circle cx="12" cy="12" r="10"/>
                                    <path d="M12 8v8"/>
                                    <path d="M8 12h8"/>
                                </svg>
                                <span>Skúšobná miestnosť</span>
                            </button>
                        </li>
                        <li>
                            <a href="/pohovory">
                                <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                                    <rect width="18" height="18" x="3" y="4" rx="2" ry="2"/>
                                    <line x1="16" y1="2" x2="16" y2="6"/>
                                    <line x1="8" y1="2" x2="8" y2="6"/>
                                    <line x1="3" y1="10" x2="21" y2="10"/>
                                </svg>
                                <span>Pohovory</span>
                            </a>
                        </li>
                    </ul>
                </div>
            </div>

            <div class="footer-bottom-copy">
                © ${esc(PROJECT_INFO.year)} ${esc(PROJECT_INFO.author)}
            </div>
        `;
    }

    document.addEventListener('DOMContentLoaded', () => {
        renderFooter();
    });
})();

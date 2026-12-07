// =============================================================================
// Centrálny právny rámec (SK legislatíva, GDPR, EU AI Act, Cookies) & Footer
// Bakalárska práca - FIIT STU Bratislava | Jakub Chmura
// Pozn.: Údaje prevádzkovateľa sú pripravené na jednom mieste v objekte LEGAL_CONFIG.
// =============================================================================
(function () {
    const LEGAL_CONFIG = {
        operatorName: '[DOPLNIŤ: Obchodné meno / Meno a priezvisko]',
        legalForm: '[DOPLNIŤ: Právna forma, napr. s. r. o. / SZČO / akademický projekt]',
        address: '[DOPLNIŤ: Sídlo / Ulica a číslo, PSČ, Mesto, Slovenská republika]',
        ico: '[DOPLNIŤ: IČO]',
        dic: '[DOPLNIŤ: DIČ / IČ DPH]',
        registry: '[DOPLNIŤ: Zápis v Obchodnom alebo Živnostenskom registri]',
        email: '[DOPLNIŤ: kontaktný e-mail pre GDPR a podporu]',
        phone: '[DOPLNIŤ: kontaktné telefónne číslo]',
        dpo: '[DOPLNIŤ: Zodpovedná osoba (DPO) alebo kontakt pre ochranu údajov]',
        retentionPeriod: '[DOPLNIŤ: doba uchovávania údajov, napr. 6 mesiacov od ukončenia výberového konania]',
        privacyAuthority: 'Úrad na ochranu osobných údajov SR, Hraničná 12, 820 07 Bratislava 27 (dataprotection.gov.sk)',
        tradeAuthority: 'Slovenská obchodná inšpekcia (SOI), Bajkalská 21/A, P. O. BOX 5, 820 07 Bratislava (soi.sk)',
        repoUrl: 'https://github.com/Bravci69/Automaticka-analyza-online-pohovorov',
        appVersion: 'v2.0'
    };

    window.LEGAL_CONFIG = LEGAL_CONFIG;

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
                            <h3 id="legalModalTitle">Právne informácie a ochrana údajov</h3>
                            <p class="legal-modal-sub">Súlad so slovenskou legislatívou a nariadeniami EÚ (GDPR · EU AI Act)</p>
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
                    <button type="button" class="legal-tab-btn active" data-legal-tab="operator" onclick="switchLegalTab('operator')">Prevádzkovateľ</button>
                    <button type="button" class="legal-tab-btn" data-legal-tab="gdpr" onclick="switchLegalTab('gdpr')">Ochrana údajov (GDPR)</button>
                    <button type="button" class="legal-tab-btn" data-legal-tab="aiact" onclick="switchLegalTab('aiact')">EU AI Act</button>
                    <button type="button" class="legal-tab-btn" data-legal-tab="cookies" onclick="switchLegalTab('cookies')">Cookies a úložisko</button>
                </div>

                <div class="legal-modal-body">
                    <div class="legal-pane active" id="legalPane-operator">
                        <div class="legal-notice-banner">
                            Údaje prevádzkovateľa podľa § 4 zákona č. 22/2004 Z.z. o elektronickom obchode a § 3a Obchodného zákonníka SR.
                        </div>
                        <dl class="legal-kv-grid">
                            <dt>Prevádzkovateľ</dt><dd>${esc(LEGAL_CONFIG.operatorName)}</dd>
                            <dt>Právna forma</dt><dd>${esc(LEGAL_CONFIG.legalForm)}</dd>
                            <dt>Sídlo / adresa</dt><dd>${esc(LEGAL_CONFIG.address)}</dd>
                            <dt>IČO</dt><dd>${esc(LEGAL_CONFIG.ico)}</dd>
                            <dt>DIČ / IČ DPH</dt><dd>${esc(LEGAL_CONFIG.dic)}</dd>
                            <dt>Register / evidencia</dt><dd>${esc(LEGAL_CONFIG.registry)}</dd>
                            <dt>Kontaktný e-mail</dt><dd>${esc(LEGAL_CONFIG.email)}</dd>
                            <dt>Telefón</dt><dd>${esc(LEGAL_CONFIG.phone)}</dd>
                            <dt>Dozorný orgán (SOI)</dt><dd>${esc(LEGAL_CONFIG.tradeAuthority)}</dd>
                            <dt>Dozor údajov (ÚOOÚ)</dt><dd>${esc(LEGAL_CONFIG.privacyAuthority)}</dd>
                        </dl>
                    </div>

                    <div class="legal-pane" id="legalPane-gdpr">
                        <h4>Informačná povinnosť podľa čl. 13 GDPR a zákona č. 18/2018 Z.z.</h4>
                        <ul class="legal-list">
                            <li><strong>Prevádzkovateľ a DPO:</strong> ${esc(LEGAL_CONFIG.operatorName)} (${esc(LEGAL_CONFIG.address)}). Kontakt na zodpovednú osobu / uplatnenie práv: ${esc(LEGAL_CONFIG.dpo)} (${esc(LEGAL_CONFIG.email)}).</li>
                            <li><strong>Účel a právny základ:</strong> Realizácia online výberového pohovoru, dokumentácia priebehu a podpora vyhodnotenia personalistom (čl. 6 ods. 1 písm. b) predzmluvné vzťahy a písm. f) oprávnený záujem; pri dobrovoľnom videozázname alebo spracúvaní osobitnej kategórie údajov príslušný súhlas / zákonná výnimka podľa čl. 9 GDPR).</li>
                            <li><strong>Rozsah spracúvaných údajov:</strong> Identifikačné údaje (meno, e-mail), audio-video záznam pohovoru, poznámky hodnotiteľa a auditné záznamy udalostí. Videozáznam tváre, hlas, mimika a správanie sú osobnými údajmi (čl. 4 ods. 1 GDPR).</li>
                            <li><strong>Doba uchovávania:</strong> ${esc(LEGAL_CONFIG.retentionPeriod)}.</li>
                            <li><strong>Automatizované rozhodovanie (čl. 22 GDPR):</strong> Uchádzač nie je predmetom rozhodnutia založeného výlučne na automatizovanom spracúvaní; konečné rozhodnutie prijíma vždy ľudský hodnotiteľ.</li>
                            <li><strong>Práva dotknutej osoby:</strong> Právo požadovať prístup k údajom, opravu, vymazanie, obmedzenie spracúvania, prenosnosť údajov, namietať spracúvanie a podať sťažnosť dozornému orgánu (${esc(LEGAL_CONFIG.privacyAuthority)}).</li>
                        </ul>
                    </div>

                    <div class="legal-pane" id="legalPane-aiact">
                        <h4>Transparentnosť a súlad s Nariadením (EÚ) 2024/1689 (EU AI Act)</h4>
                        <ul class="legal-list">
                            <li><strong>Transparentnosť používateľa (čl. 50 AI Act):</strong> Účastník je pred vstupom do videokonferencie informovaný o technických nástrojoch podpory pohovoru a kontrole rámovania tváre a pozornosti.</li>
                            <li><strong>Klasifikácia vysokorizikových systémov (čl. 6 ods. 2, Príloha III bod 4 písm. a)):</strong> Nástroje AI využívané pri nábore a hodnotení uchádzačov podliehajú prísnym požiadavkám na riadenie rizík, auditovateľnosť a dokumentáciu udalostí.</li>
                            <li><strong>Vylúčenie zakázaného odvodzovania emócií (čl. 5 ods. 1 písm. f)):</strong> Produkčný systém v pracovnoprávnom/náborovom toku nevykonáva odvodzovanie ani kategorizáciu emócií osôb na pracovisku či pri pohovoroch.</li>
                            <li><strong>Ľudský dohľad (čl. 14 AI Act):</strong> Výstupy technickej analýzy slúžia iba ako pomocná informácia pre personalistu. Systém nevytvára záväzné verdikty a nikoho automaticky nevyraďuje.</li>
                            <li><strong>Minimalizácia biometrie:</strong> Vyhodnocovanie orientačných bodov tváre a smeru pohľadu (FaceMesh) prebieha výhradne lokálne v operačnej pamäti prehliadača bez ukladania trvalých biometrických šablón na server.</li>
                        </ul>
                    </div>

                    <div class="legal-pane" id="legalPane-cookies">
                        <h4>Cookies a lokálne úložisko podľa § 109 ods. 8 zákona č. 452/2021 Z.z.</h4>
                        <ul class="legal-list">
                            <li><strong>Žiadne marketingové ani sledovacie cookies:</strong> Aplikácia nepoužíva reklamné, profilovacie ani analytické cookies tretích strán.</li>
                            <li><strong>Nevyhnutné technické úložisko (localStorage):</strong> Na zabezpečenie požadovanej funkcionality prehliadač ukladá iba:
                                <code>bp_token</code> (overovacia prihlasovacia relácia pre HR a Superadmina) a
                                <code>bp_theme</code> (voľba svetlého alebo tmavého režimu zobrazenia).
                            </li>
                            <li><strong>Právny režim (§ 109 ods. 8 zák. 452/2021 Z.z.):</strong> Keďže ide výlučne o technické uloženie nevyhnutné na poskytnutie služby výslovne požadovanej používateľom, nevyžaduje sa osobitný súhlas s reklamnými cookies.</li>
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
            <div class="footer-inner">
                <div class="footer-legal-meta">
                    <span class="footer-copy">© 2026 ${esc(LEGAL_CONFIG.operatorName)}</span>
                    <span class="footer-sep" aria-hidden="true">·</span>
                    <span>${esc(LEGAL_CONFIG.address)}</span>
                    <span class="footer-sep" aria-hidden="true">·</span>
                    <span>IČO: ${esc(LEGAL_CONFIG.ico)}</span>
                    <span class="footer-badge" title="Súlad so zákonom č. 22/2004 Z.z., č. 18/2018 Z.z., GDPR, EU AI Act a zák. č. 452/2021 Z.z.">SK / EÚ</span>
                </div>
                <nav class="footer-links" aria-label="Právne informácie">
                    <button type="button" class="footer-link-btn" onclick="openLegalModal('operator')">Prevádzkovateľ</button>
                    <button type="button" class="footer-link-btn" onclick="openLegalModal('gdpr')">GDPR</button>
                    <button type="button" class="footer-link-btn" onclick="openLegalModal('aiact')">EU AI Act</button>
                    <button type="button" class="footer-link-btn" onclick="openLegalModal('cookies')">Cookies</button>
                    <a href="${esc(LEGAL_CONFIG.repoUrl)}" target="_blank" rel="noopener" class="footer-ext-link" title="Zdrojový kód na GitHube">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                            <polyline points="16 18 22 12 16 6"/>
                            <polyline points="8 6 2 12 8 18"/>
                        </svg>
                        <span>GitHub</span>
                    </a>
                </nav>
            </div>
        `;
    }

    document.addEventListener('DOMContentLoaded', () => {
        renderFooter();
    });
})();

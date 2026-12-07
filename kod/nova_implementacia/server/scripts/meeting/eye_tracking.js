// =============================================================================
// Eye-tracking modul (MediaPipe FaceMesh, očný kontakt, viditeľnosť očí a tváre)
// Bakalárska práca - FIIT STU Bratislava
// =============================================================================



let frameAnimationId = null;

// Eye-tracking & MediaPipe stav
let faceMesh = null;
let cameraTracker = null;
let isEyeTrackingRunning = false;
let isPipOpen = false;

// Časovač upozornení (očný kontakt, celá tvár v obraze, viditeľnosť očí)
let isGazeAway = false;
let gazeAwayStartTime = null;
let awayAlertTriggered = false;
const AWAY_ALERT_THRESHOLD_MS = 2000; // Po 2 sekundách problému sa zobrazí HUD varovanie

// Časovače pre dlhšie zatvorené / zakryté oči (odlíšenie bežného žmurknutia)
let eyesClosedStartTime = null;
let oneEyeClosedStartTime = null;

// Buffer na vyhladenie (zamedzenie falošným poplachom)
let consecutiveAwayFrames = 0;
let consecutiveNormalFrames = 0;

// =================================================================
// 3. REÁLNY EYE-TRACKING (MediaPipe FaceMesh + Iris Detection)
// =================================================================
async function initRealEyeTracking() {
    if (typeof FaceMesh === 'undefined') {
        console.warn('MediaPipe FaceMesh sa nenačítal, prepínam do simulácie');
        enableManualShortcuts();
        return;
    }

    try {
        faceMesh = new FaceMesh({
            locateFile: (file) => `https://cdn.jsdelivr.net/npm/@mediapipe/face_mesh/${file}`
        });

        faceMesh.setOptions({
            maxNumFaces: 1,
            refineLandmarks: true, // KĽÚČOVÉ: vracia body dúhoviek (468–477)
            minDetectionConfidence: 0.5,
            minTrackingConfidence: 0.5
        });

        faceMesh.onResults(onFaceMeshResults);

        const trackerVideo = document.getElementById('trackerVideo');
        let isFrameProcessing = false;

        async function renderFrameLoop() {
            if (!isEyeTrackingRunning) return;
            if (trackerVideo && trackerVideo.readyState >= 2 && !trackerVideo.paused && !trackerVideo.ended && !isFrameProcessing) {
                isFrameProcessing = true;
                try {
                    await faceMesh.send({ image: trackerVideo });
                } catch (frameErr) {
                    // Tichý error z rámca
                } finally {
                    isFrameProcessing = false;
                }
            }
            frameAnimationId = requestAnimationFrame(renderFrameLoop);
        }

        isEyeTrackingRunning = true;
        frameAnimationId = requestAnimationFrame(renderFrameLoop);
        console.log('✅ Reálny eye-tracking úspešne inicializovaný cez MediaPipe FaceMesh (requestAnimationFrame)');

    } catch (err) {
        console.error('Chyba štartu MediaPipe:', err);
        enableManualShortcuts();
    }

    // Ponecháme klávesové skratky W / E ako voliteľný demo override
    enableManualShortcuts();
}

function stopEyeTracking() {
    isEyeTrackingRunning = false;
    if (typeof frameAnimationId !== 'undefined' && frameAnimationId) {
        cancelAnimationFrame(frameAnimationId);
        frameAnimationId = null;
    }
    if (cameraTracker) {
        try { cameraTracker.stop(); } catch (e) { }
    }
}

function onFaceMeshResults(results) {
    const canvas = document.getElementById('diagnosticCanvas');
    const ctx = canvas.getContext('2d');
    const now = Date.now();

    // 1. Ak vôbec nie je detekovaná tvár (uchádzač odišiel alebo je mimo kamery)
    if (!results.multiFaceLandmarks || results.multiFaceLandmarks.length === 0) {
        eyesClosedStartTime = null;
        oneEyeClosedStartTime = null;
        consecutiveAwayFrames++;
        consecutiveNormalFrames = 0;

        if (consecutiveAwayFrames > 5) {
            handleVisionAssessment({
                hasIssue: true,
                title: 'Upravte svoju polohu pred kamerou',
                reason: 'Tvár nezistená v zornom poli kamery',
                pillText: 'Upozornenie: Tvár mimo záberu',
                statusText: 'Tvár nezistená',
                yaw: 0,
                pitch: 0,
                iris: 0.5,
                faceText: 'Chýba v obraze',
                faceOk: false,
                eyesText: 'Neviditeľné',
                eyesOk: false
            });
        }
        if (isPipOpen) {
            syncDiagnosticCanvasSize(canvas, results.image);
            ctx.clearRect(0, 0, canvas.width, canvas.height);
            if (results.image) {
                ctx.save();
                ctx.scale(-1, 1);
                ctx.drawImage(results.image, -canvas.width, 0, canvas.width, canvas.height);
                ctx.restore();
                ctx.fillStyle = 'rgba(9, 11, 16, 0.55)';
                ctx.fillRect(0, 0, canvas.width, canvas.height);
            } else {
                ctx.fillStyle = '#090b10';
                ctx.fillRect(0, 0, canvas.width, canvas.height);
            }
            ctx.fillStyle = '#ef4444';
            ctx.font = '600 13px "Plus Jakarta Sans", sans-serif';
            ctx.textAlign = 'center';
            ctx.fillText('Tvár nezistená v obraze', canvas.width / 2, canvas.height / 2);
        }
        return;
    }

    const lm = results.multiFaceLandmarks[0];

    // 2. Kontrola celej tváre v obraze (čelo, brada, ľavý/pravý okraj, vzdialenosť)
    const framing = evaluateFaceFraming(lm);

    // 3. Kontrola viditeľnosti očí (v obraze + otvorené mimo bežného žmurknutia)
    const eyes = evaluateEyeVisibility(lm, now);
    if (eyes.isMomentaryBlink && framing.inFrame) {
        // Počas krátkeho žmurknutia nemeníme vyhodnotenie smeru pohľadu
        if (isPipOpen) {
            drawDiagnosticFrame(ctx, canvas, results.image, lm, {
                isAway: isGazeAway,
                inFrame: framing.inFrame,
                bbox: framing.bbox
            });
        }
        return;
    }

    // 4. Smer pohľadu (Head Yaw, Pitch, Iris tracking)
    const gaze = evaluateGazeDirection(lm);

    // 5. Kombinované vyhodnotenie podľa priority: Celá tvár -> Viditeľnosť očí -> Očný kontakt
    let hasIssue = false;
    let title = 'Udržujte očný kontakt s kamerou';
    let reason = 'Kamera a očný kontakt v poriadku';
    let pillText = 'Kamera a očný kontakt: v poriadku';
    let statusText = 'Priamy kontakt';

    if (!framing.inFrame) {
        hasIssue = true;
        title = 'Upravte svoju polohu pred kamerou';
        reason = framing.reason;
        pillText = 'Upozornenie: Tvár nie je celá v obraze';
        statusText = framing.label;
    } else if (!eyes.visible) {
        hasIssue = true;
        title = 'Oči musia byť viditeľné pre kameru';
        reason = eyes.reason;
        pillText = 'Upozornenie: Nie je vidno oči';
        statusText = eyes.label;
    } else if (gaze.lookingAway) {
        hasIssue = true;
        title = 'Udržujte očný kontakt s kamerou';
        reason = gaze.reason;
        pillText = 'Pozornosť: Odvrátený pohľad';
        statusText = 'Odvrátený pohľad';
    }

    // Vyhladzovací filter proti chveniu
    if (hasIssue) {
        consecutiveAwayFrames++;
        consecutiveNormalFrames = 0;
    } else {
        consecutiveNormalFrames++;
        consecutiveAwayFrames = 0;
    }

    if (consecutiveAwayFrames >= 4) {
        handleVisionAssessment({
            hasIssue: true,
            title,
            reason,
            pillText,
            statusText,
            yaw: gaze.yawDegrees,
            pitch: gaze.pitchDegrees,
            iris: gaze.avgIrisX,
            faceText: framing.label,
            faceOk: framing.inFrame,
            eyesText: eyes.label,
            eyesOk: eyes.visible
        });
    } else if (consecutiveNormalFrames >= 3) {
        handleVisionAssessment({
            hasIssue: false,
            title,
            reason,
            pillText,
            statusText,
            yaw: gaze.yawDegrees,
            pitch: gaze.pitchDegrees,
            iris: gaze.avgIrisX,
            faceText: framing.label,
            faceOk: framing.inFrame,
            eyesText: eyes.label,
            eyesOk: eyes.visible
        });
    }

    // 6. Vykreslenie do diagnostického PiP plátna (ak je otvorené)
    if (isPipOpen) {
        drawDiagnosticFrame(ctx, canvas, results.image, lm, {
            isAway: hasIssue,
            inFrame: framing.inFrame,
            bbox: framing.bbox
        });
    }
}

// Obsluha stavu, metrík a varovného HUD
function handleVisionAssessment(state) {
    document.getElementById('metricYaw').textContent = `${state.yaw}°`;
    document.getElementById('metricPitch').textContent = `${state.pitch}°`;
    document.getElementById('metricIris').textContent = state.iris.toFixed(2);

    const faceEl = document.getElementById('metricFaceFrame');
    if (faceEl) {
        faceEl.textContent = state.faceText;
        faceEl.className = state.faceOk ? 'metric-val ok' : 'metric-val warn';
    }

    const eyesEl = document.getElementById('metricEyesVisible');
    if (eyesEl) {
        eyesEl.textContent = state.eyesText;
        eyesEl.className = state.eyesOk ? 'metric-val ok' : 'metric-val warn';
    }

    const statusVal = document.getElementById('metricStatus');

    if (state.hasIssue) {
        statusVal.textContent = state.statusText;
        statusVal.className = 'metric-val warn';

        if (!isGazeAway) {
            isGazeAway = true;
            gazeAwayStartTime = Date.now();
        }

        const elapsed = Date.now() - gazeAwayStartTime;
        const elapsedSec = Math.floor(elapsed / 1000);

        if (elapsed >= AWAY_ALERT_THRESHOLD_MS) {
            awayAlertTriggered = true;
            showVisualAlert(state.title, state.reason, state.pillText, elapsedSec);
        }
    } else {
        statusVal.textContent = state.statusText;
        statusVal.className = 'metric-val ok';

        if (isGazeAway) {
            isGazeAway = false;
            gazeAwayStartTime = null;
            if (awayAlertTriggered) {
                awayAlertTriggered = false;
                hideVisualAlert();
            }
        }
    }
}

function showVisualAlert(title, reason, pillText, sec) {
    const overlay = document.getElementById('hudOverlay');
    const toast = document.getElementById('alertToast');
    const pill = document.getElementById('hudPill');
    const txt = document.getElementById('hudStatusText');
    const titleTxt = document.getElementById('alertTitleText');
    const reasonTxt = document.getElementById('alertReasonText');

    overlay.classList.add('warning');
    toast.classList.add('visible');

    pill.className = 'gaze-hud-pill warning';
    txt.textContent = pillText || 'Pozornosť: Odvrátený pohľad';
    if (titleTxt) titleTxt.textContent = title || 'Udržujte očný kontakt s kamerou';
    if (reasonTxt) reasonTxt.textContent = reason;

    updateAlertTimer(sec);
}

function updateAlertTimer(sec) {
    const badge = document.getElementById('awayTimerBadge');
    if (badge) badge.textContent = `${sec}s`;
}

function hideVisualAlert() {
    const overlay = document.getElementById('hudOverlay');
    const toast = document.getElementById('alertToast');
    const pill = document.getElementById('hudPill');
    const txt = document.getElementById('hudStatusText');

    overlay.classList.remove('warning');
    toast.classList.remove('visible');

    pill.className = 'gaze-hud-pill active';
    txt.textContent = 'Kamera a očný kontakt: v poriadku';
}

// =============================================================================
// Eye-tracking matematika (rámovanie tváre, viditeľnosť očí, smer pohľadu)
// Bakalárska práca - FIIT STU Bratislava | Jakub Chmura
// =============================================================================



// Body obrysu tváre (MediaPipe FaceMesh oval) pre kontrolu celej tváre v obraze
const FACE_OVAL_INDICES = [
    10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288,
    397, 365, 379, 378, 400, 377, 152, 148, 176, 149, 150, 136,
    172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109
];
const EYE_KEY_INDICES = [33, 133, 159, 145, 362, 263, 386, 374];

// =================================================================
// 4. ALGORITMUS HODNOTENIA POZORNOSTI, OČÍ A CELEJ TVÁRE V OBRAZE
// =================================================================
function evaluateFaceFraming(lm) {
    let minX = 1, maxX = 0, minY = 1, maxY = 0;
    for (const idx of FACE_OVAL_INDICES) {
        const p = lm[idx];
        if (!p) continue;
        if (p.x < minX) minX = p.x;
        if (p.x > maxX) maxX = p.x;
        if (p.y < minY) minY = p.y;
        if (p.y > maxY) maxY = p.y;
    }

    const faceWidth = maxX - minX;
    const faceHeight = maxY - minY;

    const topCut = minY < 0.03;
    const bottomCut = maxY > 0.975;
    const leftCut = minX < 0.02;
    const rightCut = maxX > 0.98;
    const tooClose = faceHeight > 0.88 || faceWidth > 0.80;
    const tooFar = faceHeight < 0.12;

    const inFrame = !(topCut || bottomCut || leftCut || rightCut || tooClose || tooFar);

    let reason = 'Celá tvár je v obraze';
    let label = 'V poriadku';

    if (tooClose || (topCut && bottomCut) || (leftCut && rightCut)) {
        reason = 'Nie ste celou tvárou v obraze – oddiaľte sa prosím trochu od kamery';
        label = 'Príliš blízko';
    } else if (tooFar) {
        reason = 'Tvár je príliš ďaleko od kamery – posuňte sa prosím bližšie';
        label = 'Príliš ďaleko';
    } else if (topCut) {
        reason = 'Nie ste celou tvárou v obraze – horná časť tváre presahuje okraj (posuňte sa nižšie)';
        label = 'Orezané čelo';
    } else if (bottomCut) {
        reason = 'Nie ste celou tvárou v obraze – brada presahuje spodný okraj (posuňte sa vyššie)';
        label = 'Orezaná brada';
    } else if (leftCut || rightCut) {
        reason = 'Nie ste celou tvárou v obraze – vycentrujte sa prosím do stredu kamery';
        label = 'Mimo stredu';
    }

    return {
        inFrame,
        reason,
        label,
        bbox: { minX, maxX, minY, maxY }
    };
}

function evaluateEyeVisibility(lm, now) {
    const leftEyeHeight = Math.hypot(lm[159].x - lm[145].x, lm[159].y - lm[145].y);
    const leftEyeWidth = Math.hypot(lm[133].x - lm[33].x, lm[133].y - lm[33].y);
    const leftEAR = leftEyeHeight / (leftEyeWidth || 1);

    const rightEyeHeight = Math.hypot(lm[386].x - lm[374].x, lm[386].y - lm[374].y);
    const rightEyeWidth = Math.hypot(lm[263].x - lm[362].x, lm[263].y - lm[362].y);
    const rightEAR = rightEyeHeight / (rightEyeWidth || 1);

    // Kontrola, či sú obidve oči vôbec vo vnútri zorného poľa kamery
    let eyesOutOfFrame = leftEyeWidth < 0.012 || rightEyeWidth < 0.012;
    if (!eyesOutOfFrame) {
        const checkPoints = lm.length >= 478 ? [...EYE_KEY_INDICES, 468, 473] : EYE_KEY_INDICES;
        for (const idx of checkPoints) {
            const p = lm[idx];
            if (!p || p.x < 0.015 || p.x > 0.985 || p.y < 0.015 || p.y > 0.985) {
                eyesOutOfFrame = true;
                break;
            }
        }
    }

    if (eyesOutOfFrame) {
        eyesClosedStartTime = null;
        oneEyeClosedStartTime = null;
        return {
            visible: false,
            isMomentaryBlink: false,
            reason: 'Oči respondenta nie sú v zábere kamery',
            label: 'Mimo záberu'
        };
    }

    // Kontrola zatvorených / zakrytých očí (bežné rýchle žmurknutie < 900 ms ignorujeme)
    const bothClosed = (leftEAR < 0.15 && rightEAR < 0.15);
    const oneClosed = (leftEAR < 0.10 || rightEAR < 0.10);

    if (bothClosed) {
        oneEyeClosedStartTime = null;
        if (!eyesClosedStartTime) eyesClosedStartTime = now;
        if (now - eyesClosedStartTime < 900) {
            return { visible: true, isMomentaryBlink: true, reason: '', label: 'Žmurknutie' };
        }
        return {
            visible: false,
            isMomentaryBlink: false,
            reason: 'Respondentovi nie sú vidno otvorené oči (otvorte oči alebo odstráňte prekážku)',
            label: 'Zatvorené / zakryté'
        };
    }

    eyesClosedStartTime = null;

    if (oneClosed) {
        if (!oneEyeClosedStartTime) oneEyeClosedStartTime = now;
        if (now - oneEyeClosedStartTime >= 1800) {
            return {
                visible: false,
                isMomentaryBlink: false,
                reason: 'Jedno z očí respondenta nie je zreteľne viditeľné',
                label: 'Čiastočne zakryté'
            };
        }
    } else {
        oneEyeClosedStartTime = null;
    }

    return { visible: true, isMomentaryBlink: false, reason: '', label: 'Viditeľné' };
}

function evaluateGazeDirection(lm) {
    // Head Yaw (otočenie doľava / doprava): nos (1), ľavá tvár (234), pravá tvár (454)
    const cheekDist = Math.abs(lm[454].x - lm[234].x);
    const noseFromLeft = Math.abs(lm[1].x - lm[234].x);
    const yawRatio = cheekDist > 0 ? (noseFromLeft / cheekDist) : 0.5;
    const yawDegrees = Math.round((yawRatio - 0.5) * 120);

    // Head Pitch (predklon / záklon): čelo (10), brada (152), nos (1)
    const faceHeight = Math.abs(lm[152].y - lm[10].y);
    const noseFromTop = Math.abs(lm[1].y - lm[10].y);
    const pitchRatio = faceHeight > 0 ? (noseFromTop / faceHeight) : 0.5;
    const pitchDegrees = Math.round((pitchRatio - 0.5) * 100);

    // Horizontálna pozícia dúhovky (Iris tracking)
    let avgIrisX = 0.5;
    if (lm.length >= 478) {
        const leftIris = lm[468];
        const leftInner = lm[133];
        const leftOuter = lm[33];
        const leftSpan = Math.abs(leftInner.x - leftOuter.x);
        const leftRatio = leftSpan > 0 ? (Math.abs(leftIris.x - leftOuter.x) / leftSpan) : 0.5;

        const rightIris = lm[473];
        const rightInner = lm[362];
        const rightOuter = lm[263];
        const rightSpan = Math.abs(rightOuter.x - rightInner.x);
        const rightRatio = rightSpan > 0 ? (Math.abs(rightIris.x - rightInner.x) / rightSpan) : 0.5;

        avgIrisX = (leftRatio + rightRatio) / 2;
    }

    const isHeadTurned = (yawRatio < 0.34 || yawRatio > 0.66);
    const isHeadTilted = (pitchRatio < 0.36 || pitchRatio > 0.68);
    const isEyesAside = (avgIrisX < 0.28 || avgIrisX > 0.72);
    const lookingAway = isHeadTurned || isHeadTilted || isEyesAside;

    let reason = 'Očný kontakt v poriadku';
    if (isHeadTurned) reason = yawRatio < 0.34 ? 'Hlava otočená doprava' : 'Hlava otočená doľava';
    else if (isHeadTilted) reason = pitchRatio > 0.68 ? 'Pohľad sklopený nadol' : 'Hlava zaklonená nahor';
    else if (isEyesAside) reason = 'Pohľad očí smeruje do strany';

    return { lookingAway, reason, yawDegrees, pitchDegrees, avgIrisX };
}

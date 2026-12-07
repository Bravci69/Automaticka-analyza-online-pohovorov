// =============================================================================
// Eye-tracking PiP diagnostika (canvas vizualizácia a testovacie skratky W/E)
// Bakalárska práca - FIIT STU Bratislava | Jakub Chmura
// =============================================================================



// =================================================================
// 5. DIAGNOSTICKÉ KRESLENIE (PiP okno)
// =================================================================
function toggleDiagnosticPip(forced) {
    isPipOpen = (typeof forced === 'boolean') ? forced : !isPipOpen;
    const pip = document.getElementById('diagnosticPip');
    const btn = document.getElementById('btnTogglePip');
    pip.classList.toggle('active', isPipOpen);
    btn.classList.toggle('active', isPipOpen);
}

function syncDiagnosticCanvasSize(canvas, img) {
    if (!canvas || !img) return;
    const srcW = img.videoWidth || img.width || 0;
    const srcH = img.videoHeight || img.height || 0;
    if (srcW > 0 && srcH > 0) {
        const targetW = 320;
        const targetH = Math.round(targetW * (srcH / srcW));
        if (canvas.width !== targetW || canvas.height !== targetH) {
            canvas.width = targetW;
            canvas.height = targetH;
        }
    }
}

function drawDiagnosticFrame(ctx, canvas, img, lm, diagState) {
    syncDiagnosticCanvasSize(canvas, img);
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // Zrkadlený obraz bez deformácie a zoomu
    ctx.save();
    ctx.scale(-1, 1);
    ctx.drawImage(img, -canvas.width, 0, canvas.width, canvas.height);
    ctx.restore();

    // Rám celej tváre v obraze (zrkadlené x)
    if (diagState && diagState.bbox) {
        const b = diagState.bbox;
        const bx = (1 - b.maxX) * canvas.width;
        const by = b.minY * canvas.height;
        const bw = (b.maxX - b.minX) * canvas.width;
        const bh = (b.maxY - b.minY) * canvas.height;
        ctx.save();
        ctx.strokeStyle = diagState.inFrame ? 'rgba(16, 185, 129, 0.75)' : '#ef4444';
        ctx.lineWidth = diagState.inFrame ? 1.5 : 2;
        ctx.setLineDash([5, 4]);
        ctx.strokeRect(bx, by, bw, bh);
        ctx.restore();
    }

    // Kreslenie bodov očných dúhoviek a očí
    const isAway = diagState ? diagState.isAway : false;
    const color = isAway ? '#ef4444' : '#10b981';
    ctx.fillStyle = color;
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.5;

    // Zrkadlené x-ové súradnice: (1 - x) * width
    function pt(idx) {
        return {
            x: (1 - lm[idx].x) * canvas.width,
            y: lm[idx].y * canvas.height
        };
    }

    // Dúhovky (468 ľavá, 473 pravá)
    if (lm.length >= 478) {
        [468, 473].forEach(idx => {
            const p = pt(idx);
            ctx.beginPath();
            ctx.arc(p.x, p.y, 4, 0, 2 * Math.PI);
            ctx.fill();
        });
    }

    // Očné kontúry (ľavé oko: 33, 159, 133, 145; pravé oko: 362, 386, 263, 374)
    [[33, 159, 133, 145], [362, 386, 263, 374]].forEach(ring => {
        ctx.beginPath();
        const p0 = pt(ring[0]);
        ctx.moveTo(p0.x, p0.y);
        for (let i = 1; i < ring.length; i++) {
            const p = pt(ring[i]);
            ctx.lineTo(p.x, p.y);
        }
        ctx.closePath();
        ctx.stroke();
    });

    // Nos
    const pNose = pt(1);
    ctx.beginPath();
    ctx.arc(pNose.x, pNose.y, 3, 0, 2 * Math.PI);
    ctx.fill();
}

// =================================================================
// 6. MANUÁLNE DEMO SKRATKY (W / E)
// =================================================================
function enableManualShortcuts() {
    window.addEventListener('keydown', (e) => {
        if (e.key === 'w' || e.key === 'W') {
            showVisualAlert(
                'Udržujte očný kontakt s kamerou',
                'Simulované odvrátenie pozornosti (kláves W)',
                'Pozornosť: Odvrátený pohľad',
                3
            );
        }
        if (e.key === 'e' || e.key === 'E') {
            hideVisualAlert();
        }
    });
}

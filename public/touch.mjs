export function stickVector(x, y, radius) {
    const magnitude = Math.hypot(x, y);
    if (radius <= 0 || magnitude <= radius * 0.12) return { side: 0, forward: 0, x: 0, y: 0 };
    const fraction = Math.min(1, (magnitude / radius - 0.12) / 0.88);
    return { side: x / magnitude * fraction, forward: -y / magnitude * fraction,
        x: x / magnitude * fraction * radius, y: y / magnitude * fraction * radius };
}

export function createTouchControls({ game, joystick, knob, run, fullscreen, rotateHelp, canMove }) {
    const coarse = matchMedia('(pointer: coarse)');
    const portrait = matchMedia('(orientation: portrait)');
    let joystickId = null, runId = null, startedRun = 0, runLatched = false;
    let axis = stickVector(0, 0, 1);

    function sprintIndicator() {
        run.setAttribute('aria-pressed', String(runLatched || runId !== null));
    }

    function paintStick() {
        knob.style.transform = `translate(${axis.x}px, ${axis.y}px)`;
        joystick.classList.toggle('is-active', joystickId !== null);
    }

    function clear() {
        joystickId = runId = null;
        runLatched = false;
        axis = stickVector(0, 0, 1);
        paintStick();
        sprintIndicator();
    }

    function updateStick(e) {
        const rect = joystick.getBoundingClientRect();
        axis = stickVector(e.clientX - rect.left - rect.width / 2,
            e.clientY - rect.top - rect.height / 2, rect.width * 0.36);
        paintStick();
    }

    joystick.addEventListener('pointerdown', e => {
        if (!coarse.matches || !canMove() || joystickId !== null) return;
        e.preventDefault();
        joystickId = e.pointerId;
        joystick.setPointerCapture(joystickId);
        updateStick(e);
    });
    joystick.addEventListener('pointermove', e => {
        if (e.pointerId === joystickId) updateStick(e);
    });

    run.addEventListener('pointerdown', e => {
        if (!coarse.matches || !canMove() || runId !== null) return;
        e.preventDefault();
        runId = e.pointerId;
        startedRun = performance.now();
        run.setPointerCapture(runId);
        sprintIndicator();
    });
    run.addEventListener('click', e => {
        if (e.detail !== 0 || e.pointerType || !coarse.matches || !canMove()) return;
        runLatched = !runLatched;
        sprintIndicator();
    });

    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
        joystick.addEventListener(type, e => {
            if (e.pointerId !== joystickId) return;
            joystickId = null;
            axis = stickVector(0, 0, 1);
            paintStick();
        });
        run.addEventListener(type, e => {
            if (e.pointerId !== runId) return;
            if (type === 'pointerup' && performance.now() - startedRun < 220) runLatched = !runLatched;
            runId = null;
            sprintIndicator();
        });
    }

    const editable = target => target instanceof Element && target.closest('input,textarea,[contenteditable="true"]');
    for (const type of ['contextmenu', 'selectstart', 'dragstart']) {
        game.addEventListener(type, e => {
            if (!coarse.matches || editable(e.target)) return;
            e.preventDefault();
            if (type === 'contextmenu') window.getSelection()?.removeAllRanges();
        });
    }

    function canFullscreen() {
        return document.fullscreenEnabled && typeof screen.orientation?.lock === 'function';
    }
    fullscreen.hidden = !canFullscreen();
    fullscreen.addEventListener('click', async () => {
        try {
            if (!document.fullscreenElement) await game.requestFullscreen();
            await screen.orientation.lock('landscape');
            rotateHelp.textContent = '';
        } catch {
            if (document.fullscreenElement) await document.exitFullscreen().catch(() => {});
            rotateHelp.textContent = 'Desative o bloqueio de rotação e vire o celular.';
        }
    });
    portrait.addEventListener('change', clear);
    coarse.addEventListener('change', clear);

    return {
        coarse,
        get needsRotation() { return coarse.matches && portrait.matches; },
        get axis() { return axis; },
        get sprint() { return runLatched || runId !== null; },
        clear
    };
}

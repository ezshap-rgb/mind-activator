/**
 * Mind Activation Studio — Mobile-First Offline PWA Engine
 * Features:
 *  - Daily localStorage persistence (mindActivationStudio_v2_YYYY-MM-DD) + streak history
 *  - Drift-free wall-clock timers (main stage timer + Stage 5 2-min dump sprint)
 *  - Web Audio API chimes + Haptic vibration feedback
 *  - Screen Wake Lock during active timers & Zen Mode
 *  - Service Worker registration + Install prompt (Android/Chrome) + iOS Safari guide
 *  - Touch swipe stage navigation + Native Web Share + safe DOM assignment
 */

(() => {
  'use strict';

  // =========================================================================
  // 1. PROTOCOL CONFIGURATION
  // =========================================================================
  const STEPS = [
    { id: 0, shortLabel: 'Move', shortTitle: 'Kinetic Shift', title: 'Kinetic State Shift', duration: 120, arc: 'right', mode: 'Right: Broad / Embodied' },
    { id: 1, shortLabel: 'Breath', shortTitle: 'Breath Calibration', title: 'Autonomic Breath Calibration', duration: 120, arc: 'right', mode: 'Right: Broad / Embodied' },
    { id: 2, shortLabel: 'Vision', shortTitle: 'Panoramic Vision', title: 'Panoramic Visual Widening', duration: 120, arc: 'right', mode: 'Right: Broad / Embodied' },
    { id: 3, shortLabel: 'Focus', shortTitle: 'Oculomotor Focus', title: 'Oculomotor Narrowing', duration: 60, arc: 'left', mode: 'Left: Narrow / Analytical' },
    { id: 4, shortLabel: 'Ignite', shortTitle: 'Cognitive Ignition', title: 'Cognitive Ignition', duration: 180, arc: 'prefrontal', mode: 'Prefrontal Integration' }
  ];

  const KINETIC_EXERCISES = {
    crosscrawls: {
      label: 'Cross-Crawls',
      cue: 'Stand tall. Touch opposite elbow to raised knee at a steady, moderate rhythm.',
      why: 'Cross-lateral movement fires signals across the corpus callosum, waking both hemispheres and driving oxygenated blood to the prefrontal cortex.'
    },
    squats: {
      label: 'Bodyweight Squats',
      cue: 'Feet shoulder-width apart. Smooth, controlled squats—elevate heart rate slightly without straining.',
      why: 'Large muscle group activation increases cerebral blood flow, dopamine, and BDNF to clear morning sleep inertia.'
    },
    lunges: {
      label: 'Alternating Lunges',
      cue: 'Step forward smoothly, alternating legs. Keep your torso upright and breathing rhythmic.',
      why: 'Dynamic balance engages cerebellar-cortical loops, sharpening physical presence and alertness.'
    }
  };

  // =========================================================================
  // 2. DAILY STORAGE & STREAK HISTORY
  // =========================================================================
  function getDateStamp(date = new Date()) {
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  }

  const TODAY_STAMP = getDateStamp();
  const STORAGE_KEY = `mindActivationStudio_v2_${TODAY_STAMP}`;
  const HISTORY_KEY = 'mindActivationStudio_history_v1';

  function getDefaultState() {
    return {
      activeStep: 0,
      completed: [false, false, false, false, false],
      muted: false,
      kineticExercise: 'crosscrawls',
      breathMode: 'calm', // 'energize' | 'calm'
      focalDotSize: 16,
      outcome: '',
      brainDump: '',
      completedAt: null
    };
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return getDefaultState();
      const parsed = JSON.parse(raw);
      const merged = { ...getDefaultState(), ...parsed };
      if (!Array.isArray(merged.completed) || merged.completed.length !== STEPS.length) {
        merged.completed = [false, false, false, false, false];
      }
      merged.activeStep = Math.max(0, Math.min(STEPS.length - 1, Number(merged.activeStep) || 0));
      return merged;
    } catch {
      return getDefaultState();
    }
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {}
  }

  function loadHistory() {
    try {
      const raw = localStorage.getItem(HISTORY_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  function saveHistory(dates) {
    try {
      const uniqueSorted = Array.from(new Set(dates)).sort();
      localStorage.setItem(HISTORY_KEY, JSON.stringify(uniqueSorted));
    } catch {}
  }

  function recordTodayCompletion(isComplete) {
    const history = loadHistory().filter((d) => d !== TODAY_STAMP);
    if (isComplete) history.push(TODAY_STAMP);
    saveHistory(history);
  }

  function computeStreak() {
    const completedSet = new Set(loadHistory());
    let streak = 0;
    const cursor = new Date();
    // If today isn't complete yet, allow showing active streak through yesterday
    if (!completedSet.has(getDateStamp(cursor))) {
      cursor.setDate(cursor.getDate() - 1);
    }
    while (completedSet.has(getDateStamp(cursor))) {
      streak += 1;
      cursor.setDate(cursor.getDate() - 1);
    }
    return streak;
  }

  let state = loadState();

  // Apply URL hash shortcut (#step-1 .. #step-5) on initial launch
  const hashMatch = window.location.hash.match(/^#step-([1-5])$/);
  if (hashMatch) {
    state.activeStep = Number(hashMatch[1]) - 1;
    saveState();
  }

  // Runtime state
  let timeRemaining = STEPS[state.activeStep].duration;
  let timerRunning = false;
  let timerInterval = null;
  let timerEndAt = null;

  // Stage 1 Kinetic animation
  let kineticInterval = null;
  let kineticFrame = 0;

  // Stage 2 Breath animation
  let breathRaf = null;
  let breathStartTime = null;
  let lastBreathPhaseKey = '';

  // Stage 3 Zen mode
  let zenActive = false;

  // Stage 5 Independent 2-Min Dump Sprint Timer
  let dumpSprintRemaining = 120;
  let dumpSprintRunning = false;
  let dumpSprintInterval = null;
  let dumpEndAt = null;

  // PWA Install Prompt
  let deferredPrompt = null;
  let installMode = null; // 'prompt' | 'ios' | null

  // Wake Lock
  let wakeLock = null;

  const canShare = typeof navigator.share === 'function';

  // =========================================================================
  // 3. WEB AUDIO, HAPTICS & WAKE LOCK
  // =========================================================================
  let audioCtx = null;

  function getAudioCtx() {
    if (!audioCtx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (Ctx) audioCtx = new Ctx();
    }
    if (audioCtx && audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  }

  function vibrate(pattern) {
    if (state.muted) return;
    try {
      if (typeof navigator.vibrate === 'function') {
        navigator.vibrate(pattern);
      }
    } catch {}
  }

  function playChime(type = 'step') {
    if (state.muted) return;
    try {
      const ctx = getAudioCtx();
      if (!ctx) return;
      const now = ctx.currentTime;

      if (type === 'phase') {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(440, now);
        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.exponentialRampToValueAtTime(0.045, now + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.35);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 0.38);
        return;
      }

      const notes = type === 'complete'
        ? [523.25, 659.25, 783.99, 1046.5]
        : [528, 792];

      notes.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now + idx * 0.11);
        gain.gain.setValueAtTime(0.0001, now + idx * 0.11);
        gain.gain.exponentialRampToValueAtTime(0.11, now + idx * 0.11 + 0.03);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.11 + 1.6);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + idx * 0.11);
        osc.stop(now + idx * 0.11 + 1.7);
      });
    } catch {}
  }

  function needsWakeLock() {
    return timerRunning || dumpSprintRunning || zenActive;
  }

  async function acquireWakeLock() {
    if (!('wakeLock' in navigator) || document.visibilityState !== 'visible') return;
    if (wakeLock && !wakeLock.released) return;
    try {
      wakeLock = await navigator.wakeLock.request('screen');
      wakeLock.addEventListener('release', () => {
        wakeLock = null;
      });
    } catch {}
  }

  async function releaseWakeLock() {
    if (wakeLock && !wakeLock.released) {
      try {
        await wakeLock.release();
      } catch {}
      wakeLock = null;
    }
  }

  function syncWakeLock() {
    if (needsWakeLock()) acquireWakeLock();
    else releaseWakeLock();
  }

  // =========================================================================
  // 4. DOM REFERENCES
  // =========================================================================
  const progressBadge = document.getElementById('progressBadge');
  const streakBadge = document.getElementById('streakBadge');
  const installBtn = document.getElementById('installBtn');
  const muteBtn = document.getElementById('muteBtn');
  const soundOnIcon = document.getElementById('soundOnIcon');
  const soundOffIcon = document.getElementById('soundOffIcon');
  const resetDayBtn = document.getElementById('resetDayBtn');

  const arcActiveLabel = document.getElementById('arcActiveLabel');
  const arcSegRight = document.getElementById('arcSegRight');
  const arcSegLeft = document.getElementById('arcSegLeft');
  const arcSegPrefrontal = document.getElementById('arcSegPrefrontal');
  const stepperBar = document.getElementById('stepperBar');

  const stageViewport = document.getElementById('stageViewport');
  const stepNumberBadge = document.getElementById('stepNumberBadge');
  const stepModeBadge = document.getElementById('stepModeBadge');
  const stepTitle = document.getElementById('stepTitle');
  const stepStage = document.getElementById('stepStage');

  const bottomDock = document.getElementById('bottomDock');
  const timerDisplay = document.getElementById('timerDisplay');
  const timerToggleBtn = document.getElementById('timerToggleBtn');
  const timerToggleText = document.getElementById('timerToggleText');
  const timerResetBtn = document.getElementById('timerResetBtn');
  const stageCompleteBtn = document.getElementById('stageCompleteBtn');
  const prevStepBtn = document.getElementById('prevStepBtn');
  const nextStepBtn = document.getElementById('nextStepBtn');
  const dockStepIndicator = document.getElementById('dockStepIndicator');

  const completionModal = document.getElementById('completionModal');
  const closeCompletionBtn = document.getElementById('closeCompletionBtn');
  const modalDoneBtn = document.getElementById('modalDoneBtn');
  const modalCopyBtn = document.getElementById('modalCopyBtn');
  const modalShareBtn = document.getElementById('modalShareBtn');
  const completionTimestamp = document.getElementById('completionTimestamp');
  const completionStreakLine = document.getElementById('completionStreakLine');
  const summaryOutcome = document.getElementById('summaryOutcome');

  const resetModal = document.getElementById('resetModal');
  const cancelResetBtn = document.getElementById('cancelResetBtn');
  const confirmResetBtn = document.getElementById('confirmResetBtn');

  const installModal = document.getElementById('installModal');
  const closeInstallBtn = document.getElementById('closeInstallBtn');
  const dismissInstallBtn = document.getElementById('dismissInstallBtn');

  const toast = document.getElementById('toast');
  const zenOverlay = document.getElementById('zenOverlay');
  const zenVisualHost = document.getElementById('zenVisualHost');
  const zenTimerDisplay = document.getElementById('zenTimerDisplay');
  const exitZenBtn = document.getElementById('exitZenBtn');

  // =========================================================================
  // 5. UTILITIES
  // =========================================================================
  function formatTime(sec) {
    const safe = Math.max(0, Math.floor(sec));
    const m = Math.floor(safe / 60);
    const s = safe % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }

  let toastTimer = null;
  function showToast(msg) {
    toast.textContent = msg;
    toast.classList.add('visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toast.classList.remove('visible');
    }, 2200);
  }

  async function copyToClipboard(text, confirmMsg = 'Copied!') {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      try {
        await navigator.clipboard.writeText(text);
        showToast(confirmMsg);
        return true;
      } catch {}
    }

    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    ta.style.top = '-9999px';
    document.body.appendChild(ta);
    ta.select();
    try {
      const ok = document.execCommand('copy');
      showToast(ok ? confirmMsg : 'Could not copy automatically');
      return ok;
    } catch {
      showToast('Could not copy automatically');
      return false;
    } finally {
      document.body.removeChild(ta);
    }
  }

  async function shareSummary() {
    if (!canShare) return;
    try {
      await navigator.share({
        title: 'Mind Activation Studio',
        text: buildSummaryText()
      });
    } catch (err) {
      if (err && err.name !== 'AbortError') {
        showToast('Could not share right now');
      }
    }
  }

  function buildSummaryText() {
    const dateStr = new Date().toLocaleDateString(undefined, {
      weekday: 'long',
      month: 'short',
      day: 'numeric'
    });
    return `Mind Activation Studio — ${dateStr}\n\nONE SPECIFIC OUTCOME (Next 60–90 min):\n${state.outcome || '(Not set)'}\n\n2-MINUTE BRAIN DUMP:\n${state.brainDump || '(No notes)'}`;
  }

  function countWords(str) {
    const trimmed = str.trim();
    return trimmed ? trimmed.split(/\s+/).length : 0;
  }

  // =========================================================================
  // 6. DRIFT-FREE WALL-CLOCK TIMERS & ANIMATIONS
  // =========================================================================
  function stopAllAnimations() {
    if (breathRaf) {
      cancelAnimationFrame(breathRaf);
      breathRaf = null;
    }
    if (kineticInterval) {
      clearInterval(kineticInterval);
      kineticInterval = null;
    }
  }

  function syncMainTimerTick() {
    if (!timerRunning || timerEndAt === null) return;
    const remaining = Math.max(0, Math.ceil((timerEndAt - Date.now()) / 1000));
    if (remaining !== timeRemaining) {
      timeRemaining = remaining;
      updateTimerUI();
      updateOculomotorArc();
    }
    if (remaining === 0) {
      pauseTimer();
      playChime('step');
      vibrate([30, 50, 30]);
      if (!state.completed[state.activeStep]) {
        toggleStepComplete(state.activeStep, true);
      }
      showToast(`${STEPS[state.activeStep].shortTitle} complete!`);
    }
  }

  function pauseTimer() {
    if (timerRunning && timerEndAt !== null) {
      timeRemaining = Math.max(0, Math.ceil((timerEndAt - Date.now()) / 1000));
    }
    timerRunning = false;
    timerEndAt = null;
    clearInterval(timerInterval);
    timerInterval = null;
    timerToggleText.textContent = 'Start';
    stopAllAnimations();
    updateKineticBeatVisual(false);
    updateTimerUI();
    syncWakeLock();
  }

  function resetTimer() {
    pauseTimer();
    timeRemaining = STEPS[state.activeStep].duration;
    updateTimerUI();
    updateOculomotorArc();
    if (state.activeStep === 1) resetBreathVisual();
  }

  function startTimer() {
    if (timeRemaining <= 0) timeRemaining = STEPS[state.activeStep].duration;
    getAudioCtx();

    timerRunning = true;
    timerEndAt = Date.now() + timeRemaining * 1000;
    timerToggleText.textContent = 'Pause';
    updateKineticBeatVisual(true);
    vibrate(12);

    if (state.activeStep === 0) startKineticFigureAnimation();
    if (state.activeStep === 1) startBreathAnimation();

    clearInterval(timerInterval);
    timerInterval = setInterval(syncMainTimerTick, 250);
    syncWakeLock();
  }

  function toggleTimer() {
    if (timerRunning) pauseTimer();
    else startTimer();
  }

  function updateTimerUI() {
    const formatted = formatTime(timeRemaining);
    timerDisplay.textContent = formatted;
    if (zenActive) zenTimerDisplay.textContent = formatted;
  }

  function syncDumpSprintTick() {
    if (!dumpSprintRunning || dumpEndAt === null) return;
    const remaining = Math.max(0, Math.ceil((dumpEndAt - Date.now()) / 1000));
    if (remaining !== dumpSprintRemaining) {
      dumpSprintRemaining = remaining;
      const btn = document.getElementById('dumpSprintBtn');
      if (btn) btn.textContent = `Pause (${formatTime(dumpSprintRemaining)})`;
    }
    if (remaining === 0) {
      stopDumpSprint();
      playChime('step');
      vibrate([30, 50, 30]);
      showToast('2-Minute Brain Dump complete!');
    }
  }

  function stopDumpSprint() {
    if (dumpSprintRunning && dumpEndAt !== null) {
      dumpSprintRemaining = Math.max(0, Math.ceil((dumpEndAt - Date.now()) / 1000));
    }
    dumpSprintRunning = false;
    dumpEndAt = null;
    clearInterval(dumpSprintInterval);
    dumpSprintInterval = null;
    const btn = document.getElementById('dumpSprintBtn');
    if (btn) btn.textContent = `Start (${formatTime(dumpSprintRemaining)})`;
    syncWakeLock();
  }

  // =========================================================================
  // 7. STEPPER, PROGRESS & STREAK UI
  // =========================================================================
  function updateProgressUI() {
    const count = state.completed.filter(Boolean).length;
    progressBadge.textContent = `${count}/5 Completed`;

    const streak = computeStreak();
    if (streak > 0) {
      streakBadge.textContent = `• ${streak}d streak`;
      streakBadge.classList.remove('hidden');
    } else {
      streakBadge.classList.add('hidden');
    }
  }

  function updateArcBadges() {
    const step = STEPS[state.activeStep];
    arcActiveLabel.textContent = step.mode;
    arcSegRight.classList.toggle('active', step.arc === 'right');
    arcSegLeft.classList.toggle('active', step.arc === 'left');
    arcSegPrefrontal.classList.toggle('active', step.arc === 'prefrontal');
  }

  function updateCompleteButton() {
    const isDone = Boolean(state.completed[state.activeStep]);
    stageCompleteBtn.classList.toggle('completed', isDone);
    stageCompleteBtn.setAttribute('aria-pressed', String(isDone));
    stageCompleteBtn.setAttribute('aria-label', isDone ? 'Stage completed' : 'Mark stage complete');
  }

  function renderStepper() {
    stepperBar.innerHTML = '';
    updateProgressUI();

    STEPS.forEach((step, idx) => {
      const isActive = idx === state.activeStep;
      const isDone = Boolean(state.completed[idx]);

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `step-tab${isActive ? ' active' : ''}${isDone ? ' done' : ''}`;
      btn.setAttribute('aria-current', isActive ? 'step' : 'false');
      btn.setAttribute('aria-label', `${step.title}${isDone ? ' (completed)' : ''}`);

      const num = document.createElement('span');
      num.className = 'step-tab-num';
      if (isDone) {
        num.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>';
      } else {
        num.textContent = String(idx + 1);
      }

      const label = document.createElement('span');
      label.className = 'step-tab-label';
      label.textContent = step.shortLabel;

      btn.appendChild(num);
      btn.appendChild(label);
      btn.addEventListener('click', () => goToStep(idx));
      stepperBar.appendChild(btn);
    });
  }

  function toggleStepComplete(idx, checked) {
    state.completed[idx] = checked;
    const allDone = state.completed.every(Boolean);

    if (allDone && !state.completedAt) {
      state.completedAt = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      recordTodayCompletion(true);
      playChime('complete');
      vibrate([40, 60, 40, 60, 90]);
      setTimeout(openCompletionModal, 320);
    } else if (!allDone) {
      state.completedAt = null;
      recordTodayCompletion(false);
      vibrate(12);
    }

    saveState();
    renderStepper();
    updateCompleteButton();
  }

  function goToStep(idx) {
    if (idx < 0 || idx >= STEPS.length || idx === state.activeStep) return;
    pauseTimer();
    stopDumpSprint();
    bottomDock.classList.remove('keyboard-open');
    state.activeStep = idx;
    timeRemaining = STEPS[idx].duration;
    saveState();
    renderAll();
    stageViewport.scrollTo({ top: 0, behavior: 'auto' });
  }

  // =========================================================================
  // 8. STAGE RENDERERS (MOBILE-FIRST VERTICAL FLOW)
  // =========================================================================
  function renderStage() {
    stopAllAnimations();
    const step = STEPS[state.activeStep];
    stepNumberBadge.textContent = `Step ${step.id + 1} of 5`;
    stepModeBadge.textContent = step.mode;
    stepTitle.textContent = step.title;
    dockStepIndicator.textContent = `${step.id + 1} / 5`;

    prevStepBtn.disabled = step.id === 0;
    if (step.id === STEPS.length - 1) {
      nextStepBtn.textContent = state.completed.every(Boolean) ? 'Summary' : 'Finish ✓';
      nextStepBtn.disabled = false;
    } else {
      nextStepBtn.textContent = 'Next →';
      nextStepBtn.disabled = false;
    }

    updateTimerUI();
    updateArcBadges();
    updateCompleteButton();

    stepStage.classList.remove('stage-fade-in');
    // Force reflow so transition replays smoothly
    void stepStage.offsetWidth;
    stepStage.classList.add('stage-fade-in');

    if (step.id === 0) renderStage1Kinetic();
    else if (step.id === 1) renderStage2Breath();
    else if (step.id === 2) renderStage3Panoramic();
    else if (step.id === 3) renderStage4Oculomotor();
    else if (step.id === 4) renderStage5Ignition();
  }

  // --- STAGE 1: KINETIC STATE SHIFT ---
  function renderStage1Kinetic() {
    const ex = KINETIC_EXERCISES[state.kineticExercise] || KINETIC_EXERCISES.crosscrawls;
    stepStage.innerHTML = `
      <div class="card kinetic-hero">
        <div class="kinetic-orb-wrap">
          <div id="kineticBeatRing" class="kinetic-beat-ring"></div>
          <div class="kinetic-inner-ring"></div>
          <svg class="kinetic-svg" viewBox="0 0 160 160" fill="none" aria-hidden="true">
            <circle cx="80" cy="30" r="11" stroke="#FBBF24" stroke-width="3" fill="rgba(245,158,11,0.18)"/>
            <line x1="80" y1="42" x2="80" y2="92" stroke="#F4F0FA" stroke-width="4" stroke-linecap="round"/>
            <path id="armL" d="M80 52 L68 72 L86 84" stroke="#F59E0B" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/>
            <path id="armR" d="M80 52 L106 60 L118 45" stroke="#A78BFA" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/>
            <path id="legL" d="M80 92 L68 122 L66 146" stroke="#A78BFA" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>
            <path id="legR" d="M80 92 L98 86 L92 114" stroke="#F59E0B" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>
          </svg>
        </div>
        <span class="body-muted" style="text-align:center;">Moderate, rhythmic tempo — elevate heart rate gently</span>
      </div>

      <div>
        <div class="pill-group-label">Quick-Swap Movement</div>
        <div class="kinetic-pills">
          ${Object.entries(KINETIC_EXERCISES).map(([key, item]) => `
            <button type="button" data-exercise="${key}"
              class="kinetic-pill${state.kineticExercise === key ? ' active' : ''}">
              ${item.label}
            </button>
          `).join('')}
        </div>
      </div>

      <div class="card-sub">
        <div class="eyebrow">How to Do It</div>
        <p class="body-text">${ex.cue}</p>
        <div class="divider"></div>
        <div class="eyebrow purple">Why It Works</div>
        <p class="body-muted">${ex.why}</p>
      </div>
    `;

    stepStage.querySelectorAll('.kinetic-pill').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.kineticExercise = btn.dataset.exercise;
        saveState();
        vibrate(10);
        renderStage1Kinetic();
        if (timerRunning) {
          updateKineticBeatVisual(true);
          startKineticFigureAnimation();
        }
      });
    });

    applyKineticPose(0);
    if (timerRunning) updateKineticBeatVisual(true);
  }

  function updateKineticBeatVisual(active) {
    const ring = document.getElementById('kineticBeatRing');
    if (ring) ring.classList.toggle('beat-ring-active', active);
  }

  function applyKineticPose(phase) {
    const armL = document.getElementById('armL');
    const armR = document.getElementById('armR');
    const legL = document.getElementById('legL');
    const legR = document.getElementById('legR');
    if (!armL) return;

    if (state.kineticExercise === 'crosscrawls') {
      if (phase === 0) {
        armL.setAttribute('d', 'M80 52 L68 72 L86 84');
        armR.setAttribute('d', 'M80 52 L106 60 L118 45');
        legL.setAttribute('d', 'M80 92 L68 122 L66 146');
        legR.setAttribute('d', 'M80 92 L98 86 L92 114');
      } else {
        armL.setAttribute('d', 'M80 52 L54 60 L42 45');
        armR.setAttribute('d', 'M80 52 L92 72 L74 84');
        legL.setAttribute('d', 'M80 92 L62 86 L68 114');
        legR.setAttribute('d', 'M80 92 L92 122 L94 146');
      }
    } else if (state.kineticExercise === 'squats') {
      if (phase === 0) {
        armL.setAttribute('d', 'M80 52 L56 62 L44 62');
        armR.setAttribute('d', 'M80 52 L104 62 L116 62');
        legL.setAttribute('d', 'M80 92 L68 120 L66 146');
        legR.setAttribute('d', 'M80 92 L92 120 L94 146');
      } else {
        armL.setAttribute('d', 'M80 62 L52 62 L38 56');
        armR.setAttribute('d', 'M80 62 L108 62 L122 56');
        legL.setAttribute('d', 'M80 100 L56 112 L64 146');
        legR.setAttribute('d', 'M80 100 L104 112 L96 146');
      }
    } else if (phase === 0) {
      armL.setAttribute('d', 'M80 52 L60 72 L52 88');
      armR.setAttribute('d', 'M80 52 L100 72 L108 88');
      legL.setAttribute('d', 'M80 92 L54 115 L52 146');
      legR.setAttribute('d', 'M80 92 L104 122 L118 144');
    } else {
      armL.setAttribute('d', 'M80 52 L60 72 L52 88');
      armR.setAttribute('d', 'M80 52 L100 72 L108 88');
      legL.setAttribute('d', 'M80 92 L56 122 L42 144');
      legR.setAttribute('d', 'M80 92 L106 115 L108 146');
    }
  }

  function startKineticFigureAnimation() {
    if (kineticInterval) clearInterval(kineticInterval);
    kineticInterval = setInterval(() => {
      kineticFrame = kineticFrame === 0 ? 1 : 0;
      applyKineticPose(kineticFrame);
    }, 600);
  }

  // --- STAGE 2: AUTONOMIC BREATH CALIBRATION ---
  function renderStage2Breath() {
    const isEnergize = state.breathMode === 'energize';

    const howToBullets = isEnergize
      ? `
        <li><span class="bullet-num">1.</span><span><strong>18 Brisk Nose Inhales:</strong> Sharp rhythmic inhale through your nose (~1s), then let the exhale drop passively (~1s).</span></li>
        <li><span class="bullet-num">2.</span><span><strong>15s Relaxed Hold:</strong> After breath 18, exhale gently and rest in an effortless 15-second hold.</span></li>
        <li><span class="bullet-num">3.</span><span><strong>How it feels:</strong> Mild alertness and warmth—never force or strain. Repeat if time remains.</span></li>
      `
      : `
        <li><span class="bullet-num">1.</span><span><strong>Inhale #1 (Nose — Deep, ~2s):</strong> Fill your lungs about 75% full through your nose.</span></li>
        <li><span class="bullet-num">2.</span><span><strong>Inhale #2 (Nose — Top-Off, ~1s):</strong> Take one quick extra sniff through the nose to pop open lung alveoli (100%).</span></li>
        <li><span class="bullet-num">3.</span><span><strong>Long Exhale (Mouth — Slow, ~6s):</strong> Sigh out slowly and completely through your mouth until empty.</span></li>
      `;

    const timelineSegments = isEnergize
      ? `
        <div class="timeline-grid">
          <div id="segEnInhale" class="timeline-seg">
            <div class="timeline-seg-title">Brisk Inhale</div>
            <div class="timeline-seg-sub">Nose • 1s</div>
          </div>
          <div id="segEnExhale" class="timeline-seg">
            <div class="timeline-seg-title">Passive Drop</div>
            <div class="timeline-seg-sub">Relax • 1s</div>
          </div>
          <div id="segEnHold" class="timeline-seg">
            <div class="timeline-seg-title amber">Relaxed Hold</div>
            <div class="timeline-seg-sub">After 18 • 15s</div>
          </div>
        </div>
      `
      : `
        <div class="timeline-grid">
          <div id="segCalmIn1" class="timeline-seg">
            <div class="timeline-seg-title">A. Inhale #1</div>
            <div class="timeline-seg-sub">Nose 75% • 2s</div>
          </div>
          <div id="segCalmIn2" class="timeline-seg">
            <div class="timeline-seg-title amber">B. Top-Off</div>
            <div class="timeline-seg-sub">Nose 100% • 1s</div>
          </div>
          <div id="segCalmEx" class="timeline-seg">
            <div class="timeline-seg-title">C. Long Exhale</div>
            <div class="timeline-seg-sub">Mouth • 6s</div>
          </div>
        </div>
      `;

    stepStage.innerHTML = `
      <div class="banner-note">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <circle cx="12" cy="12" r="10"/>
          <path d="M12 16v-4M12 8h.01" stroke-linecap="round"/>
        </svg>
        <span><strong>CHOOSE ONE MODE — Not Both.</strong> Match your breath to how you feel right now.</span>
      </div>

      <div class="breath-modes-grid">
        <button type="button" data-bmode="energize" class="breath-mode-btn${isEnergize ? ' active' : ''}">
          <div class="breath-mode-head">
            <span class="breath-mode-name">Energize</span>
            <span class="breath-mode-dot"></span>
          </div>
          <span class="breath-mode-desc">Groggy, heavy, or sluggish?</span>
        </button>

        <button type="button" data-bmode="calm" class="breath-mode-btn${!isEnergize ? ' active' : ''}">
          <div class="breath-mode-head">
            <span class="breath-mode-name">Calm & Ground</span>
            <span class="breath-mode-dot"></span>
          </div>
          <span class="breath-mode-desc">Wired, scattered, or tense?</span>
        </button>
      </div>

      <div class="card breath-stage-card">
        <div class="breath-card-top">
          <span class="breath-visual-label">${isEnergize ? 'Bellows + Hold Visual' : 'Physiological Sigh Visual'}</span>
          <span id="breathCycleDisplay" class="cycle-pill">${isEnergize ? 'Breath 0 / 18' : 'Cycle 1 of 6'}</span>
        </div>

        <div class="breath-orb-wrap">
          <div id="breathFlashHost" class="breath-flash-host"></div>
          <svg class="breath-orb-svg" viewBox="0 0 200 200" aria-hidden="true">
            <defs>
              <radialGradient id="orbGrad" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stop-color="#FBBF24" stop-opacity="0.92"/>
                <stop offset="55%" stop-color="#9333EA" stop-opacity="0.78"/>
                <stop offset="100%" stop-color="#2B0F6B" stop-opacity="0.25"/>
              </radialGradient>
            </defs>
            <circle cx="100" cy="100" r="88" fill="none" stroke="rgba(255,255,255,0.12)" stroke-width="1.5" stroke-dasharray="4 4"/>
            ${!isEnergize ? '<circle cx="100" cy="100" r="66" fill="none" stroke="rgba(251,191,36,0.24)" stroke-width="1"/>' : ''}
            <circle id="breathSvgOrb" cx="100" cy="100" r="46" fill="url(#orbGrad)" stroke="#FBBF24" stroke-width="1.5" stroke-opacity="0.7"/>
          </svg>
          <div class="breath-orb-center">
            <span id="breathPhaseText" class="breath-phase-text">Press Start</span>
            <span id="breathSubText" class="breath-sub-text">${isEnergize ? '18 Brisk + 15s Hold' : 'Double Inhale, Long Exhale'}</span>
          </div>
        </div>

        ${timelineSegments}
      </div>

      <div class="card-sub">
        <div class="eyebrow">How to Do It — ${isEnergize ? 'Brisk Inhale + Hold' : 'Physiological Sigh'}</div>
        <ul class="bullet-list">${howToBullets}</ul>
      </div>
    `;

    stepStage.querySelectorAll('.breath-mode-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.breathMode = btn.dataset.bmode;
        saveState();
        vibrate(10);
        const wasRunning = timerRunning;
        if (wasRunning) pauseTimer();
        renderStage2Breath();
        if (wasRunning) startTimer();
      });
    });
  }

  function resetBreathVisual() {
    lastBreathPhaseKey = '';
    const orb = document.getElementById('breathSvgOrb');
    const phaseText = document.getElementById('breathPhaseText');
    const subText = document.getElementById('breathSubText');
    if (orb) orb.setAttribute('r', '46');
    if (phaseText) phaseText.textContent = 'Press Start';
    if (subText) {
      subText.textContent = state.breathMode === 'energize' ? '18 Brisk + 15s Hold' : 'Double Inhale, Long Exhale';
    }
    highlightTimelineSeg(null);
  }

  function highlightTimelineSeg(activeId) {
    const ids = ['segEnInhale', 'segEnExhale', 'segEnHold', 'segCalmIn1', 'segCalmIn2', 'segCalmEx'];
    ids.forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.classList.toggle('active', id === activeId);
    });
  }

  function triggerAmberRingFlash() {
    const host = document.getElementById('breathFlashHost');
    if (!host) return;
    host.innerHTML = '';
    const ring = document.createElement('div');
    ring.className = 'amber-flash-ring';
    host.appendChild(ring);
  }

  function startBreathAnimation() {
    breathStartTime = performance.now();
    lastBreathPhaseKey = '';

    function tick(now) {
      if (!timerRunning || state.activeStep !== 1) return;
      const elapsed = (now - breathStartTime) / 1000;
      const orb = document.getElementById('breathSvgOrb');
      const phaseText = document.getElementById('breathPhaseText');
      const subText = document.getElementById('breathSubText');
      const cycleDisp = document.getElementById('breathCycleDisplay');
      if (!orb) return;

      if (state.breathMode === 'energize') {
        const roundDur = 51;
        const t = elapsed % roundDur;
        const roundIdx = Math.floor(elapsed / roundDur);

        if (t < 36) {
          const breathNum = Math.floor(t / 2) + 1;
          const bt = t % 2;
          cycleDisp.textContent = `Breath ${breathNum} / 18`;

          if (bt < 1.0) {
            const p = bt / 1.0;
            orb.setAttribute('r', (44 + p * 40).toFixed(1));
            phaseText.textContent = 'Brisk Inhale';
            subText.textContent = 'Sharp nose inhale';
            highlightTimelineSeg('segEnInhale');
            const key = `en_in_${roundIdx}_${breathNum}`;
            if (key !== lastBreathPhaseKey) lastBreathPhaseKey = key;
          } else {
            const p = (bt - 1.0) / 1.0;
            orb.setAttribute('r', (84 - p * 40).toFixed(1));
            phaseText.textContent = 'Passive Release';
            subText.textContent = 'Let air drop naturally';
            highlightTimelineSeg('segEnExhale');
          }
        } else {
          const holdRem = Math.ceil(roundDur - t);
          orb.setAttribute('r', '56');
          phaseText.textContent = `Hold — ${holdRem}s`;
          subText.textContent = 'Exhale gently & rest';
          cycleDisp.textContent = `Hold (${holdRem}s)`;
          highlightTimelineSeg('segEnHold');
          const key = `en_hold_${roundIdx}`;
          if (key !== lastBreathPhaseKey) {
            lastBreathPhaseKey = key;
            playChime('phase');
            vibrate(14);
            triggerAmberRingFlash();
          }
        }
      } else {
        const cycleDur = 9;
        const t = elapsed % cycleDur;
        const cycleNum = Math.floor(elapsed / cycleDur) + 1;
        cycleDisp.textContent = `Cycle ${Math.min(cycleNum, 6)} of 6`;

        if (t < 2.0) {
          const p = t / 2.0;
          orb.setAttribute('r', (40 + p * 26).toFixed(1));
          phaseText.textContent = 'Inhale #1';
          subText.textContent = 'Nose — Deep (75%)';
          highlightTimelineSeg('segCalmIn1');
          const key = `calm_in1_${cycleNum}`;
          if (key !== lastBreathPhaseKey) lastBreathPhaseKey = key;
        } else if (t < 3.0) {
          const p = (t - 2.0) / 1.0;
          orb.setAttribute('r', (66 + p * 22).toFixed(1));
          phaseText.textContent = 'Top-Off';
          subText.textContent = 'Quick extra nose sniff!';
          highlightTimelineSeg('segCalmIn2');
          const key = `calm_in2_${cycleNum}`;
          if (key !== lastBreathPhaseKey) {
            lastBreathPhaseKey = key;
            playChime('phase');
            vibrate(14);
            triggerAmberRingFlash();
          }
        } else {
          const p = (t - 3.0) / 6.0;
          orb.setAttribute('r', (88 - p * 48).toFixed(1));
          phaseText.textContent = 'Long Exhale';
          subText.textContent = 'Mouth — Slow & Empty';
          highlightTimelineSeg('segCalmEx');
          const key = `calm_ex_${cycleNum}`;
          if (key !== lastBreathPhaseKey) lastBreathPhaseKey = key;
        }
      }

      breathRaf = requestAnimationFrame(tick);
    }

    breathRaf = requestAnimationFrame(tick);
  }

  // --- STAGE 3: PANORAMIC VISUAL WIDENING ---
  function getPanoramicVisualHTML() {
    return `
      <div class="panoramic-canvas">
        <div class="peripheral-beacon left peripheral-marker"></div>
        <div class="peripheral-dot left"></div>

        <div class="peripheral-beacon right peripheral-marker"></div>
        <div class="peripheral-dot right"></div>

        <svg class="panoramic-svg" viewBox="0 0 600 260" fill="none" aria-hidden="true">
          <line x1="24" y1="130" x2="576" y2="130" stroke="rgba(255,255,255,0.08)" stroke-width="1" stroke-dasharray="4 6"/>
          <ellipse class="horizon-ring" cx="300" cy="130" rx="145" ry="66" stroke="rgba(245,158,11,0.48)" stroke-width="1.6"/>
          <ellipse class="horizon-ring horizon-ring-delay-1" cx="300" cy="130" rx="145" ry="66" stroke="rgba(167,139,250,0.44)" stroke-width="1.6"/>
          <ellipse class="horizon-ring horizon-ring-delay-2" cx="300" cy="130" rx="145" ry="66" stroke="rgba(251,191,36,0.32)" stroke-width="1.3"/>
          <circle cx="300" cy="130" r="18" fill="rgba(245,158,11,0.12)"/>
        </svg>
      </div>
    `;
  }

  function renderStage3Panoramic() {
    stepStage.innerHTML = `
      ${getPanoramicVisualHTML()}

      <button id="zenExpandBtn" type="button" class="ghost-btn full-width zen-expand-btn">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#FBBF24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/>
        </svg>
        Enter Zen Fullscreen
      </button>

      <div class="card-sub">
        <div class="eyebrow">Peripheral Gazing Cue</div>
        <p class="body-text">
          Soften your gaze toward the center without locking onto any single point. Simultaneously notice both the <span class="text-amber">left</span> and <span class="text-violet">right</span> glowing edge markers.
        </p>
        <div class="divider"></div>
        <p class="body-muted">
          Panoramic vision quiets threat-vigilance circuits and opens your right hemisphere's broad, unhurried context.
        </p>
      </div>
    `;

    document.getElementById('zenExpandBtn').addEventListener('click', openZenMode);
  }

  function openZenMode() {
    zenActive = true;
    zenVisualHost.innerHTML = getPanoramicVisualHTML();
    zenTimerDisplay.textContent = formatTime(timeRemaining);
    zenOverlay.classList.remove('hidden');
    syncWakeLock();
    try {
      if (typeof zenOverlay.requestFullscreen === 'function') {
        zenOverlay.requestFullscreen().catch(() => {});
      }
    } catch {}
  }

  function closeZenMode() {
    zenActive = false;
    zenOverlay.classList.add('hidden');
    zenVisualHost.innerHTML = '';
    syncWakeLock();
    try {
      if (document.fullscreenElement && typeof document.exitFullscreen === 'function') {
        document.exitFullscreen().catch(() => {});
      }
    } catch {}
  }

  exitZenBtn.addEventListener('click', closeZenMode);

  // --- STAGE 4: OCULOMOTOR NARROWING ---
  function renderStage4Oculomotor() {
    stepStage.innerHTML = `
      <div class="focal-canvas">
        <svg class="focal-arc-svg" viewBox="0 0 200 200" aria-hidden="true">
          <circle cx="100" cy="100" r="92" fill="none" stroke="rgba(255,255,255,0.06)" stroke-width="1.5"/>
          <circle id="oculomotorArc" cx="100" cy="100" r="92" fill="none" stroke="rgba(251,191,36,0.48)" stroke-width="2"
            stroke-dasharray="578.05" stroke-dashoffset="0" stroke-linecap="round"
            style="transition: stroke-dashoffset 0.35s linear;"/>
        </svg>
        <div id="amberFocalDot" class="focal-dot" style="width:${state.focalDotSize}px;height:${state.focalDotSize}px;"></div>
      </div>

      <div class="card-sub slider-row">
        <label for="dotSizeSlider" class="slider-label">Dot Size</label>
        <input id="dotSizeSlider" type="range" min="10" max="28" value="${state.focalDotSize}" class="dot-slider" />
        <span id="dotSizeVal" class="slider-value">${state.focalDotSize}px</span>
      </div>

      <div class="card-sub">
        <div class="eyebrow">Single-Point Focus</div>
        <p class="body-text">
          Hold a steady, relaxed gaze on the glowing amber dot for 60 seconds. A gentle chime will sound at 0:00.
        </p>
        <div class="divider"></div>
        <p class="body-muted">
          Visual focus and cognitive focus share overlapping frontal circuitry—this physically recruits left-hemisphere analytical precision.
        </p>
      </div>
    `;

    updateOculomotorArc();

    document.getElementById('dotSizeSlider').addEventListener('input', (e) => {
      state.focalDotSize = Number(e.target.value);
      saveState();
      const dot = document.getElementById('amberFocalDot');
      const val = document.getElementById('dotSizeVal');
      if (dot) {
        dot.style.width = `${state.focalDotSize}px`;
        dot.style.height = `${state.focalDotSize}px`;
      }
      if (val) val.textContent = `${state.focalDotSize}px`;
    });
  }

  function updateOculomotorArc() {
    const arc = document.getElementById('oculomotorArc');
    if (!arc || state.activeStep !== 3) return;
    const circumference = 578.05;
    const total = STEPS[3].duration;
    const progress = (total - timeRemaining) / total;
    arc.style.strokeDashoffset = (circumference * (1 - progress)).toFixed(2);
  }

  // --- STAGE 5: COGNITIVE IGNITION ---
  function renderStage5Ignition() {
    stepStage.innerHTML = `
      <div class="field-group">
        <label for="outcomeInput" class="field-label amber">1. One Specific Outcome (next 60–90 min)</label>
        <input id="outcomeInput" type="text" class="text-input"
          placeholder="e.g., Outline my talk on interpersonal giving..."
          autocomplete="off" />
      </div>

      <div class="card-sub sprint-card">
        <div>
          <div class="sprint-title">2-Minute Dump Sprint</div>
          <div class="sprint-sub">Dedicated sprint timer for writing</div>
        </div>
        <button id="dumpSprintBtn" type="button" class="amber-btn sprint-btn">
          ${dumpSprintRunning ? `Pause (${formatTime(dumpSprintRemaining)})` : `Start (${formatTime(dumpSprintRemaining)})`}
        </button>
      </div>

      <div class="field-group">
        <div class="field-label-row">
          <label for="brainDumpInput" class="field-label">2. 2-Minute Rapid Brain Dump</label>
          <span class="field-meta"><span id="wordCountDisplay">0 words</span> • Saved</span>
        </div>
        <textarea id="brainDumpInput" class="text-area"
          placeholder="Write fast and messy—raw thoughts, questions, first micro-steps..."></textarea>
      </div>

      <div class="stage5-actions${canShare ? ' has-share' : ''}">
        <button id="copyDumpBtn" type="button" class="ghost-btn full-width">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#FBBF24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <rect x="9" y="9" width="13" height="13" rx="2" ry="2"/>
            <path d="M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1"/>
          </svg>
          <span id="copyDumpLabel">Copy Notes</span>
        </button>
        ${canShare ? `
          <button id="shareDumpBtn" type="button" class="ghost-btn full-width">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#FBBF24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <circle cx="18" cy="5" r="3"/>
              <circle cx="6" cy="12" r="3"/>
              <circle cx="18" cy="19" r="3"/>
              <line x1="8.59" y1="13.51" x2="15.42" y2="17.49"/>
              <line x1="15.41" y1="6.51" x2="8.59" y2="10.49"/>
            </svg>
            Share
          </button>
        ` : ''}
      </div>

      <div>
        <button id="toggleGuideBtn" type="button" class="accordion-btn" aria-expanded="false">
          <span>Brain Dump Guide &amp; Example</span>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <polyline points="6 9 12 15 18 9"/>
          </svg>
        </button>
        <div id="guideDrawer" class="card-sub hidden" style="margin-top:8px;">
          <div class="eyebrow">What Is a Brain Dump?</div>
          <p class="body-muted">
            Empty everything in your head about your target task for 2 minutes—raw fragments, half-ideas, questions, first steps. <strong>Fast and messy. Zero editing.</strong>
          </p>
          <div class="example-box">
            <strong>Outcome:</strong> "Outline my talk on interpersonal giving"<br/><br/>
            - start with drained vs energized contrast<br/>
            - mention right-brain relational connection<br/>
            - need a real-life story from last week<br/>
            - don't over-explain theory early<br/>
            - first step: write 3 bullet headers
          </div>
        </div>
      </div>
    `;

    // Safe DOM value assignment (never interpolate user text into innerHTML)
    const outcomeInput = document.getElementById('outcomeInput');
    const brainDumpInput = document.getElementById('brainDumpInput');
    const wordCountDisplay = document.getElementById('wordCountDisplay');

    outcomeInput.value = state.outcome;
    brainDumpInput.value = state.brainDump;
    wordCountDisplay.textContent = `${countWords(state.brainDump)} words`;

    outcomeInput.addEventListener('input', (e) => {
      state.outcome = e.target.value;
      saveState();
    });

    brainDumpInput.addEventListener('input', (e) => {
      state.brainDump = e.target.value;
      wordCountDisplay.textContent = `${countWords(state.brainDump)} words`;
      saveState();
    });

    // Mobile keyboard space preservation
    const handleFieldFocus = () => {
      if (window.innerWidth <= 640) {
        bottomDock.classList.add('keyboard-open');
      }
    };
    const handleFieldBlur = () => {
      setTimeout(() => {
        const activeTag = document.activeElement?.tagName;
        if (activeTag !== 'INPUT' && activeTag !== 'TEXTAREA') {
          bottomDock.classList.remove('keyboard-open');
        }
      }, 120);
    };

    outcomeInput.addEventListener('focus', handleFieldFocus);
    outcomeInput.addEventListener('blur', handleFieldBlur);
    brainDumpInput.addEventListener('focus', handleFieldFocus);
    brainDumpInput.addEventListener('blur', handleFieldBlur);

    // Independent 2-Min Dump Sprint Timer
    const dumpSprintBtn = document.getElementById('dumpSprintBtn');
    dumpSprintBtn.addEventListener('click', () => {
      getAudioCtx();
      if (dumpSprintRunning) {
        stopDumpSprint();
      } else {
        if (dumpSprintRemaining <= 0) dumpSprintRemaining = 120;
        dumpSprintRunning = true;
        dumpEndAt = Date.now() + dumpSprintRemaining * 1000;
        dumpSprintBtn.textContent = `Pause (${formatTime(dumpSprintRemaining)})`;
        vibrate(12);
        brainDumpInput.focus();
        clearInterval(dumpSprintInterval);
        dumpSprintInterval = setInterval(syncDumpSprintTick, 250);
        syncWakeLock();
      }
    });

    // Copy Notes
    const copyDumpBtn = document.getElementById('copyDumpBtn');
    const copyDumpLabel = document.getElementById('copyDumpLabel');
    copyDumpBtn.addEventListener('click', async () => {
      const ok = await copyToClipboard(buildSummaryText(), 'Copied!');
      if (ok && copyDumpLabel) {
        copyDumpLabel.textContent = 'Copied!';
        setTimeout(() => {
          const el = document.getElementById('copyDumpLabel');
          if (el) el.textContent = 'Copy Notes';
        }, 1800);
      }
    });

    // Native Web Share
    const shareDumpBtn = document.getElementById('shareDumpBtn');
    if (shareDumpBtn) {
      shareDumpBtn.addEventListener('click', shareSummary);
    }

    // Collapsible Guide & Example Accordion
    const toggleGuideBtn = document.getElementById('toggleGuideBtn');
    const guideDrawer = document.getElementById('guideDrawer');
    toggleGuideBtn.addEventListener('click', () => {
      const isHidden = guideDrawer.classList.toggle('hidden');
      toggleGuideBtn.classList.toggle('open', !isHidden);
      toggleGuideBtn.setAttribute('aria-expanded', String(!isHidden));
    });
  }

  // =========================================================================
  // 9. MODALS, MUTE, SWIPE & GLOBAL EVENTS
  // =========================================================================
  function updateMuteUI() {
    soundOnIcon.classList.toggle('hidden', state.muted);
    soundOffIcon.classList.toggle('hidden', !state.muted);
    muteBtn.setAttribute('aria-label', state.muted ? 'Unmute chimes' : 'Mute chimes');
  }

  function openCompletionModal() {
    const stamp = state.completedAt || new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    completionTimestamp.textContent = `All 5 stages completed today at ${stamp}`;
    summaryOutcome.textContent = state.outcome.trim() || 'No specific outcome entered yet.';

    const streak = computeStreak();
    if (streak > 0) {
      completionStreakLine.textContent = `${streak}-day activation streak 🔥`;
      completionStreakLine.classList.remove('hidden');
    } else {
      completionStreakLine.classList.add('hidden');
    }

    if (canShare) {
      modalShareBtn.classList.remove('hidden');
    } else {
      modalShareBtn.classList.add('hidden');
    }

    completionModal.classList.remove('hidden');
  }

  function closeCompletionModal() {
    completionModal.classList.add('hidden');
  }

  function performDayReset() {
    pauseTimer();
    stopDumpSprint();
    dumpSprintRemaining = 120;
    bottomDock.classList.remove('keyboard-open');
    recordTodayCompletion(false);
    state = getDefaultState();
    timeRemaining = STEPS[0].duration;
    saveState();
    closeCompletionModal();
    resetModal.classList.add('hidden');
    renderAll();
    showToast('Session reset for today');
  }

  timerToggleBtn.addEventListener('click', toggleTimer);
  timerResetBtn.addEventListener('click', resetTimer);

  stageCompleteBtn.addEventListener('click', () => {
    toggleStepComplete(state.activeStep, !state.completed[state.activeStep]);
  });

  prevStepBtn.addEventListener('click', () => goToStep(state.activeStep - 1));
  nextStepBtn.addEventListener('click', () => {
    if (state.activeStep === STEPS.length - 1) {
      if (!state.completed[state.activeStep]) {
        toggleStepComplete(state.activeStep, true);
      } else {
        openCompletionModal();
      }
    } else {
      goToStep(state.activeStep + 1);
    }
  });

  muteBtn.addEventListener('click', () => {
    state.muted = !state.muted;
    saveState();
    updateMuteUI();
    showToast(state.muted ? 'Chimes muted' : 'Chimes on');
  });

  resetDayBtn.addEventListener('click', () => resetModal.classList.remove('hidden'));
  cancelResetBtn.addEventListener('click', () => resetModal.classList.add('hidden'));
  confirmResetBtn.addEventListener('click', performDayReset);

  closeCompletionBtn.addEventListener('click', closeCompletionModal);
  modalDoneBtn.addEventListener('click', closeCompletionModal);
  modalCopyBtn.addEventListener('click', () => copyToClipboard(buildSummaryText(), 'Summary copied!'));
  modalShareBtn.addEventListener('click', shareSummary);

  closeInstallBtn.addEventListener('click', () => installModal.classList.add('hidden'));
  dismissInstallBtn.addEventListener('click', () => installModal.classList.add('hidden'));

  // Backdrop click closes sheets
  [completionModal, resetModal, installModal].forEach((backdrop) => {
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) backdrop.classList.add('hidden');
    });
  });

  // Touch swipe navigation on main stage
  let touchStartX = null;
  let touchStartY = null;
  let touchIgnored = false;

  stageViewport.addEventListener('touchstart', (e) => {
    if (e.touches.length !== 1) return;
    const tag = e.target.tagName;
    touchIgnored = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'BUTTON' || tag === 'SELECT' || Boolean(e.target.closest('button, input, textarea, select'));
    if (touchIgnored) return;
    touchStartX = e.touches[0].clientX;
    touchStartY = e.touches[0].clientY;
  }, { passive: true });

  stageViewport.addEventListener('touchend', (e) => {
    if (touchIgnored || touchStartX === null || touchStartY === null) return;
    const endX = e.changedTouches[0].clientX;
    const endY = e.changedTouches[0].clientY;
    const dx = endX - touchStartX;
    const dy = endY - touchStartY;
    touchStartX = null;
    touchStartY = null;

    if (Math.abs(dx) > 65 && Math.abs(dy) < 40) {
      if (dx < 0 && state.activeStep < STEPS.length - 1) goToStep(state.activeStep + 1);
      else if (dx > 0 && state.activeStep > 0) goToStep(state.activeStep - 1);
    }
  }, { passive: true });

  // Desktop keyboard shortcuts
  document.addEventListener('keydown', (e) => {
    const tag = document.activeElement?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;
    if (e.code === 'Space') {
      e.preventDefault();
      toggleTimer();
    } else if (e.code === 'ArrowRight') {
      e.preventDefault();
      goToStep(state.activeStep + 1);
    } else if (e.code === 'ArrowLeft') {
      e.preventDefault();
      goToStep(state.activeStep - 1);
    } else if (e.code === 'Escape') {
      if (zenActive) closeZenMode();
      else {
        closeCompletionModal();
        resetModal.classList.add('hidden');
        installModal.classList.add('hidden');
      }
    }
  });

  // Visibility change: resync wall-clock timers & re-acquire Wake Lock
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      syncMainTimerTick();
      syncDumpSprintTick();
      syncWakeLock();
    }
  });

  // =========================================================================
  // 10. PWA INSTALL PROMPT & SERVICE WORKER REGISTRATION
  // =========================================================================
  function isStandaloneMode() {
    return window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
  }

  function isIosDevice() {
    return /iphone|ipad|ipod/i.test(navigator.userAgent);
  }

  if (isIosDevice() && !isStandaloneMode()) {
    installMode = 'ios';
    installBtn.classList.remove('hidden');
  }

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredPrompt = e;
    installMode = 'prompt';
    installBtn.classList.remove('hidden');
  });

  installBtn.addEventListener('click', async () => {
    if (installMode === 'prompt' && deferredPrompt) {
      deferredPrompt.prompt();
      try {
        const choice = await deferredPrompt.userChoice;
        if (choice && choice.outcome === 'accepted') {
          showToast('Installing Mind Activator…');
        }
      } catch {}
      deferredPrompt = null;
      installBtn.classList.add('hidden');
    } else if (installMode === 'ios') {
      installModal.classList.remove('hidden');
    }
  });

  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    installMode = null;
    installBtn.classList.add('hidden');
    installModal.classList.add('hidden');
    showToast('App installed!');
  });

  function registerServiceWorker() {
    if (!('serviceWorker' in navigator)) return;
    const isSecure = location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1';
    if (!isSecure) return;
    navigator.serviceWorker.register('./sw.js', { scope: './' }).catch(() => {});
  }

  // =========================================================================
  // 11. INITIALIZE
  // =========================================================================
  function renderAll() {
    updateMuteUI();
    renderStepper();
    renderStage();
  }

  renderAll();
  registerServiceWorker();
})();

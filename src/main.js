/**
 * Main application entrypoint for Vikingferd.
 * Wires HiDPI canvas, fixed-60Hz simulation loop, keyboard / multi-touch / gamepad input,
 * Web Audio unlock, pause minimap, quick zone teleport, and dirty-checked DOM HUD sync.
 */
import { ZONES } from './world.js';
import { VikingGame } from './engine.js';
import { VikingAudio } from './audio.js';
import { VikingRenderer } from './renderer.js';

const FIXED_DT = 1 / 60;
const MAX_FRAME_DT = 0.05;
const PAD_DEADZONE = 0.28;

// DOM references (all verified against index.html)
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const minimapCanvas = document.getElementById('minimap');
const minimapCtx = minimapCanvas ? minimapCanvas.getContext('2d') : null;

const elBadgeZone = document.getElementById('badge-zone');
const elBadgeRunes = document.getElementById('badge-runes');
const elBadgeDash = document.getElementById('badge-dash');
const elPromptPill = document.getElementById('prompt-pill');
const elDialogueCard = document.getElementById('dialogue-card');
const elDialogueSpeaker = document.getElementById('dialogue-speaker');
const elDialogueText = document.getElementById('dialogue-text');
const elDialogueHint = document.getElementById('dialogue-hint');
const elTitleOverlay = document.getElementById('title-overlay');
const elFinaleOverlay = document.getElementById('finale-overlay');
const elFinaleStats = document.getElementById('finale-stats');
const elPauseOverlay = document.getElementById('pause-overlay');
const elZoneButtons = document.getElementById('zone-buttons');
const elPauseFacts = document.getElementById('pause-facts');
const elTouchControls = document.getElementById('touch-controls');
const elTouchDash = document.getElementById('t-btn-dash');

const optTouch = document.getElementById('opt-touch');
const optBigTouch = document.getElementById('opt-big-touch');
const optReduced = document.getElementById('opt-reduced');
const optMute = document.getElementById('opt-mute');

const btnRetry = document.getElementById('btn-retry');
const btnMute = document.getElementById('btn-mute');
const btnPause = document.getElementById('btn-pause');
const btnResume = document.getElementById('btn-resume');
const btnPauseRetry = document.getElementById('btn-pause-retry');
const btnPauseReset = document.getElementById('btn-pause-reset');
const btnStart = document.getElementById('btn-start');
const btnReplay = document.getElementById('btn-replay');

// Core instances
const audio = new VikingAudio();
let game = null;
game = new VikingGame(
  (kind, pitch) => audio.play(kind, pitch),
  (pattern) => {
    if (game && !game.reducedMotion && typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      try {
        navigator.vibrate(pattern);
      } catch {
        // Ignore blocked or unsupported haptics
      }
    }
  },
);
const renderer = new VikingRenderer();

// Respect OS reduced-motion preference on startup
if (typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
  game.reducedMotion = true;
}

// Viewport & HiDPI scaling state
let dpr = 1;
let vw = 960;
let vh = 540;

function resizeCanvas() {
  dpr = Math.min(window.devicePixelRatio || 1, 2);
  vw = Math.max(1, Math.floor(canvas.clientWidth || window.innerWidth || 960));
  vh = Math.max(1, Math.floor(canvas.clientHeight || window.innerHeight || 540));
  const targetW = Math.round(vw * dpr);
  const targetH = Math.round(vh * dpr);
  if (canvas.width !== targetW || canvas.height !== targetH) {
    canvas.width = targetW;
    canvas.height = targetH;
  }
}

resizeCanvas();
window.addEventListener('resize', resizeCanvas);
window.addEventListener('orientationchange', resizeCanvas);
if (window.visualViewport) {
  window.visualViewport.addEventListener('resize', resizeCanvas);
}

// Accessibility & touch state
let touchEnabled = Boolean('ontouchstart' in window || (navigator.maxTouchPoints && navigator.maxTouchPoints > 0));
let touchUserOverride = false;
let bigTouch = false;

// Input source trackers (merged cleanly every tick so sources never fight)
const keyState = { left: false, right: false };
const heldJumpKeys = new Set();
const touchState = { left: false, right: false };
const activeTouchPointers = new Map(); // pointerId -> { act, btn }
const padState = { left: false, right: false };
const prevPad = { a: false, dash: false, x: false, y: false, start: false };

function unlockAudio() {
  audio.unlock();
}

function setMuted(muted) {
  audio.setMuted(Boolean(muted));
  syncUI();
}

function toggleMute() {
  setMuted(!audio.muted);
}

function clearTouchPointers() {
  for (const entry of activeTouchPointers.values()) {
    entry.btn.classList.remove('down');
  }
  activeTouchPointers.clear();
  touchState.left = false;
  touchState.right = false;
}

function clearAllInputs() {
  keyState.left = false;
  keyState.right = false;
  heldJumpKeys.clear();
  clearTouchPointers();
  padState.left = false;
  padState.right = false;
  prevPad.a = false;
  prevPad.dash = false;
  prevPad.x = false;
  prevPad.y = false;
  prevPad.start = false;
  game.clearInputs();
}

function startGame() {
  unlockAudio();
  if (game.mode === 'title') {
    clearAllInputs();
    game.startPlay();
    syncUI();
  }
}

function replayGame() {
  unlockAudio();
  clearAllInputs();
  const rm = game.reducedMotion;
  game.resetFull();
  game.reducedMotion = rm;
  game.startPlay();
  syncUI();
}

function retryCheckpoint() {
  unlockAudio();
  if (game.mode !== 'play' && game.mode !== 'pause') return;
  clearAllInputs();
  game.respawnAtCheckpoint();
  if (game.mode === 'pause') {
    game.mode = 'play';
  }
  syncUI();
}

function togglePause() {
  unlockAudio();
  if (game.mode === 'play') {
    clearAllInputs();
    game.togglePause();
    syncUI();
  } else if (game.mode === 'pause') {
    game.togglePause();
    syncUI();
  }
}

// Populate quick-jump zone buttons in pause menu
for (const z of ZONES) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'zone-btn';
  btn.dataset.zone = z.id;
  btn.textContent = z.name;
  btn.addEventListener('click', () => {
    unlockAudio();
    clearAllInputs();
    game.teleportToZone(z.id);
    btn.blur();
    syncUI();
  });
  elZoneButtons.appendChild(btn);
}

// Button & overlay event wiring
btnStart.addEventListener('click', () => {
  btnStart.blur();
  startGame();
});

btnReplay.addEventListener('click', () => {
  btnReplay.blur();
  replayGame();
});

btnRetry.addEventListener('click', () => {
  btnRetry.blur();
  retryCheckpoint();
});

btnMute.addEventListener('click', () => {
  unlockAudio();
  btnMute.blur();
  toggleMute();
});

btnPause.addEventListener('click', () => {
  btnPause.blur();
  togglePause();
});

btnResume.addEventListener('click', () => {
  btnResume.blur();
  if (game.mode === 'pause') togglePause();
});

btnPauseRetry.addEventListener('click', () => {
  btnPauseRetry.blur();
  retryCheckpoint();
});

btnPauseReset.addEventListener('click', () => {
  btnPauseReset.blur();
  replayGame();
});

function dismissDialogue() {
  unlockAudio();
  if (game.dialogue) {
    game.dialogue = null;
    syncUI();
  }
}

elDialogueCard.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  dismissDialogue();
});

elDialogueCard.addEventListener('click', (e) => {
  e.preventDefault();
  dismissDialogue();
});

// Pause settings toggles
optTouch.addEventListener('change', () => {
  unlockAudio();
  touchUserOverride = true;
  touchEnabled = optTouch.checked;
  if (!touchEnabled) clearTouchPointers();
  syncUI();
});

optBigTouch.addEventListener('change', () => {
  unlockAudio();
  bigTouch = optBigTouch.checked;
  syncUI();
});

optReduced.addEventListener('change', () => {
  unlockAudio();
  game.reducedMotion = optReduced.checked;
  syncUI();
});

optMute.addEventListener('change', () => {
  unlockAudio();
  setMuted(optMute.checked);
});

// Keyboard controls
const JUMP_CODES = new Set(['Space', 'KeyW', 'ArrowUp']);
const DASH_CODES = new Set(['ShiftLeft', 'ShiftRight', 'KeyX', 'KeyK']);

window.addEventListener('keydown', (e) => {
  unlockAudio();

  // Never hijack browser shortcuts like Ctrl+R / Cmd+R
  if (e.ctrlKey || e.metaKey || e.altKey) return;

  const { code } = e;

  if (code === 'KeyM') {
    if (!e.repeat) {
      e.preventDefault();
      toggleMute();
    }
    return;
  }

  if (code === 'Escape' || code === 'KeyP') {
    if (!e.repeat) {
      e.preventDefault();
      togglePause();
    }
    return;
  }

  if (code === 'KeyR') {
    if (!e.repeat && (game.mode === 'play' || game.mode === 'pause')) {
      e.preventDefault();
      retryCheckpoint();
    }
    return;
  }

  // Title & finale screen quick start/replay with E / Enter / Space
  if (game.mode === 'title') {
    if (!e.repeat && (code === 'KeyE' || code === 'Enter' || code === 'Space')) {
      e.preventDefault();
      startGame();
    }
    return;
  }

  if (game.mode === 'finale') {
    if (!e.repeat && (code === 'KeyE' || code === 'Enter' || code === 'Space')) {
      e.preventDefault();
      replayGame();
    }
    return;
  }

  // Do not capture movement keys while paused or in finale overlay
  if (game.mode !== 'play') return;

  if (code === 'KeyA' || code === 'ArrowLeft') {
    e.preventDefault();
    keyState.left = true;
    return;
  }

  if (code === 'KeyD' || code === 'ArrowRight') {
    e.preventDefault();
    keyState.right = true;
    return;
  }

  if (code === 'ArrowDown') {
    e.preventDefault();
    return;
  }

  if (JUMP_CODES.has(code)) {
    e.preventDefault();
    if (!e.repeat) {
      heldJumpKeys.add(code);
      game.pressJump();
    }
    return;
  }

  if (DASH_CODES.has(code)) {
    e.preventDefault();
    if (!e.repeat) {
      game.pressDash();
    }
    return;
  }

  if (code === 'KeyE' || code === 'Enter') {
    e.preventDefault();
    if (!e.repeat) {
      game.pressLantern();
    }
  }
});

window.addEventListener('keyup', (e) => {
  const { code } = e;

  if (code === 'KeyA' || code === 'ArrowLeft') {
    keyState.left = false;
  } else if (code === 'KeyD' || code === 'ArrowRight') {
    keyState.right = false;
  } else if (JUMP_CODES.has(code)) {
    if (heldJumpKeys.delete(code) && heldJumpKeys.size === 0) {
      game.releaseJump();
    }
  }
});

// Auto-enable touch controls on first touch pointerdown & unlock audio on any first pointer
window.addEventListener(
  'pointerdown',
  (e) => {
    unlockAudio();
    if (e.pointerType === 'touch' && !touchEnabled && !touchUserOverride) {
      touchEnabled = true;
      syncUI();
    }
  },
  { passive: true },
);

// Multi-touch thumb controls using pointerId map + setPointerCapture
const touchButtons = Array.from(elTouchControls.querySelectorAll('.t-btn[data-act]'));

function recomputeTouchMove() {
  let left = false;
  let right = false;
  for (const entry of activeTouchPointers.values()) {
    if (entry.act === 'left') left = true;
    else if (entry.act === 'right') right = true;
  }
  touchState.left = left;
  touchState.right = right;
}

function hasActiveTouchAct(act) {
  for (const entry of activeTouchPointers.values()) {
    if (entry.act === act) return true;
  }
  return false;
}

function releaseTouchPointer(pointerId) {
  const entry = activeTouchPointers.get(pointerId);
  if (!entry) return;
  activeTouchPointers.delete(pointerId);

  let btnStillHeld = false;
  for (const other of activeTouchPointers.values()) {
    if (other.btn === entry.btn) {
      btnStillHeld = true;
      break;
    }
  }
  if (!btnStillHeld) {
    entry.btn.classList.remove('down');
  }

  if (entry.act === 'left' || entry.act === 'right') {
    recomputeTouchMove();
  } else if (entry.act === 'jump') {
    if (!hasActiveTouchAct('jump')) {
      game.releaseJump();
    }
  }
}

elTouchControls.addEventListener('contextmenu', (e) => e.preventDefault());

for (const btn of touchButtons) {
  btn.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    unlockAudio();
    const act = btn.dataset.act;
    try {
      btn.setPointerCapture(e.pointerId);
    } catch {
      // Synthetic pointer events may not have an active pointer capture target
    }

    const existing = activeTouchPointers.get(e.pointerId);
    if (existing) {
      if (existing.act === act) return;
      releaseTouchPointer(e.pointerId);
    }

    activeTouchPointers.set(e.pointerId, { act, btn });
    btn.classList.add('down');

    if (act === 'left' || act === 'right') {
      recomputeTouchMove();
    } else if (act === 'jump') {
      game.pressJump();
    } else if (act === 'dash') {
      game.pressDash();
    } else if (act === 'lantern') {
      game.pressLantern();
    }
  });

  btn.addEventListener('pointerup', (e) => {
    e.preventDefault();
    releaseTouchPointer(e.pointerId);
  });

  btn.addEventListener('pointercancel', (e) => {
    releaseTouchPointer(e.pointerId);
  });

  btn.addEventListener('lostpointercapture', (e) => {
    releaseTouchPointer(e.pointerId);
  });
}

// Gamepad support (polled inside RAF loop)
function pollGamepad() {
  if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') return;
  const pads = navigator.getGamepads();
  let pad = null;
  if (pads) {
    for (let i = 0; i < pads.length; i++) {
      if (pads[i] && pads[i].connected) {
        pad = pads[i];
        break;
      }
    }
  }

  if (!pad) {
    if (padState.left || padState.right || prevPad.a) {
      padState.left = false;
      padState.right = false;
      if (prevPad.a) game.releaseJump();
      prevPad.a = false;
      prevPad.dash = false;
      prevPad.x = false;
      prevPad.y = false;
      prevPad.start = false;
    }
    return;
  }

  const btn = (idx) => Boolean(pad.buttons && pad.buttons[idx] && pad.buttons[idx].pressed);
  const axisX = pad.axes && pad.axes.length > 0 ? pad.axes[0] : 0;

  padState.left = axisX < -PAD_DEADZONE || btn(14);
  padState.right = axisX > PAD_DEADZONE || btn(15);

  const aNow = btn(0); // A = Jump (with edge release)
  const dashNow = btn(1) || btn(5); // B / RB = Dash
  const xNow = btn(2); // X = Lantern
  const yNow = btn(3); // Y = Retry
  const startNow = btn(9); // Start = Pause

  const currentMode = game.mode;

  if (startNow && !prevPad.start) {
    unlockAudio();
    if (currentMode === 'title') startGame();
    else if (currentMode === 'finale') replayGame();
    else togglePause();
  } else if (currentMode === 'title') {
    if ((aNow && !prevPad.a) || (xNow && !prevPad.x)) {
      startGame();
    }
  } else if (currentMode === 'finale') {
    if ((aNow && !prevPad.a) || (xNow && !prevPad.x)) {
      replayGame();
    }
  } else if (currentMode === 'play') {
    if (aNow && !prevPad.a) {
      unlockAudio();
      game.pressJump();
    } else if (!aNow && prevPad.a) {
      game.releaseJump();
    }

    if (dashNow && !prevPad.dash) {
      unlockAudio();
      game.pressDash();
    }

    if (xNow && !prevPad.x) {
      unlockAudio();
      game.pressLantern();
    }

    if (yNow && !prevPad.y) {
      retryCheckpoint();
    }
  } else if (currentMode === 'pause') {
    if (yNow && !prevPad.y) {
      retryCheckpoint();
    }
  }

  prevPad.a = aNow;
  prevPad.dash = dashNow;
  prevPad.x = xNow;
  prevPad.y = yNow;
  prevPad.start = startNow;
}

window.addEventListener('gamepaddisconnected', () => {
  padState.left = false;
  padState.right = false;
  prevPad.a = false;
  prevPad.dash = false;
  prevPad.x = false;
  prevPad.y = false;
  prevPad.start = false;
  game.clearInputs();
});

// Focus loss & tab hide handling
let lastFrameTime = 0;
let accumulator = 0;

function handleFocusLoss() {
  clearAllInputs();
  lastFrameTime = 0;
  accumulator = 0;
  if (game.mode === 'play') {
    game.togglePause();
    syncUI();
  }
}

window.addEventListener('blur', handleFocusLoss);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) handleFocusLoss();
});

// Dirty-checked DOM synchronization (zero redundant DOM writes at 60fps)
const uiCache = {
  zoneName: null,
  runesText: null,
  hasDash: null,
  promptText: null,
  dialogueOpen: null,
  dialogueSpeaker: null,
  dialogueText: null,
  dialogueHint: null,
  mode: null,
  finaleStats: null,
  pauseFacts: null,
  touchVisible: null,
  touchChecked: null,
  bigTouch: null,
  reducedMotion: null,
  muted: null,
};

function syncUI() {
  const mode = game.mode;
  const factsCount = game.getFactsReadCount();
  const totalVardes = game.world.vardes.length;
  let litVardes = 0;
  for (let i = 0; i < totalVardes; i++) {
    if (game.world.vardes[i].lit) litVardes++;
  }

  // Zone badge
  const zoneName = game.zone ? game.zone.shortName : 'Vikingbryggja';
  if (zoneName !== uiCache.zoneName) {
    uiCache.zoneName = zoneName;
    elBadgeZone.textContent = zoneName;
  }

  // Rune / Viking facts badge
  const runesText = `ᚱ ${factsCount}/5`;
  if (runesText !== uiCache.runesText) {
    uiCache.runesText = runesText;
    elBadgeRunes.textContent = runesText;
  }

  // Skjold-dash badges & mobile dash button
  const hasDash = Boolean(game.hasDash);
  if (hasDash !== uiCache.hasDash) {
    uiCache.hasDash = hasDash;
    elBadgeDash.classList.toggle('hidden', !hasDash);
    elTouchDash.classList.toggle('hidden', !hasDash);
  }

  // Contextual Nynorsk prompt pill
  const promptText =
    mode === 'play' && !game.dialogue && game.target
      ? `${touchEnabled ? '🔥' : '[E]'} ${game.target.prompt}`
      : '';
  if (promptText !== uiCache.promptText) {
    uiCache.promptText = promptText;
    if (promptText) {
      elPromptPill.textContent = promptText;
      elPromptPill.classList.remove('hidden');
    } else {
      elPromptPill.classList.add('hidden');
    }
  }

  // Dialogue / Viking-fact card
  const dialogueOpen = mode === 'play' && Boolean(game.dialogue);
  if (dialogueOpen !== uiCache.dialogueOpen) {
    uiCache.dialogueOpen = dialogueOpen;
    elDialogueCard.classList.toggle('hidden', !dialogueOpen);
  }
  if (dialogueOpen) {
    const spk = game.dialogue.speaker || '';
    const txt = game.dialogue.text || '';
    if (spk !== uiCache.dialogueSpeaker) {
      uiCache.dialogueSpeaker = spk;
      elDialogueSpeaker.textContent = spk;
    }
    if (txt !== uiCache.dialogueText) {
      uiCache.dialogueText = txt;
      elDialogueText.textContent = txt;
    }
    const hint = touchEnabled
      ? 'Rør her for å halde fram'
      : 'Trykk [E] eller rør for å halde fram';
    if (hint !== uiCache.dialogueHint) {
      uiCache.dialogueHint = hint;
      elDialogueHint.textContent = hint;
    }
  }

  // Mode overlays
  if (mode !== uiCache.mode) {
    uiCache.mode = mode;
    elTitleOverlay.classList.toggle('hidden', mode !== 'title');
    elFinaleOverlay.classList.toggle('hidden', mode !== 'finale');
    elPauseOverlay.classList.toggle('hidden', mode !== 'pause');
  }

  // Finale stats text
  if (mode === 'finale') {
    const stats =
      factsCount >= 5
        ? `Tore og Snute fullførte heile toktet, tende ${litVardes}/${totalVardes} vardar og fann alle 5/5 vikingfakta! Eit ekte skaldemeisterverk!`
        : `Tore og Snute kom fram til Gildehallen! Du fann ${factsCount}/5 vikingfakta og tende ${litVardes}/${totalVardes} vardar. Kan du finne alle fem runetavlene på neste tokt?`;
    if (stats !== uiCache.finaleStats) {
      uiCache.finaleStats = stats;
      elFinaleStats.textContent = stats;
    }
  }

  // Pause facts summary
  if (mode === 'pause') {
    const pauseFacts = `Funne vikingfakta: ${factsCount}/5 · Tende vardar: ${litVardes}/${totalVardes}`;
    if (pauseFacts !== uiCache.pauseFacts) {
      uiCache.pauseFacts = pauseFacts;
      elPauseFacts.textContent = pauseFacts;
    }
  }

  // Touch controls visibility & body classes
  const touchVisible = touchEnabled && (mode === 'play' || mode === 'pause');
  if (touchVisible !== uiCache.touchVisible) {
    uiCache.touchVisible = touchVisible;
    elTouchControls.classList.toggle('hidden', !touchVisible);
    elTouchControls.setAttribute('aria-hidden', touchVisible ? 'false' : 'true');
    document.body.classList.toggle('touch-on', touchVisible);
  }

  if (touchEnabled !== uiCache.touchChecked) {
    uiCache.touchChecked = touchEnabled;
    optTouch.checked = touchEnabled;
  }

  if (bigTouch !== uiCache.bigTouch) {
    uiCache.bigTouch = bigTouch;
    optBigTouch.checked = bigTouch;
    document.body.classList.toggle('big-touch', bigTouch);
  }

  const reduced = Boolean(game.reducedMotion);
  if (reduced !== uiCache.reducedMotion) {
    uiCache.reducedMotion = reduced;
    optReduced.checked = reduced;
  }

  const muted = Boolean(audio.muted);
  if (muted !== uiCache.muted) {
    uiCache.muted = muted;
    optMute.checked = muted;
    btnMute.textContent = muted ? '🔇' : '🔊';
    btnMute.setAttribute('aria-pressed', muted ? 'true' : 'false');
  }
}

// Initial UI sync before first frame
syncUI();

// Fixed-timestep 60Hz RAF loop
function frame(now) {
  if (!lastFrameTime) lastFrameTime = now;
  let frameDt = (now - lastFrameTime) / 1000;
  lastFrameTime = now;

  if (frameDt < 0) frameDt = 0;
  else if (frameDt > MAX_FRAME_DT) frameDt = MAX_FRAME_DT;

  pollGamepad();

  if (game.mode === 'play') {
    game.input.left = keyState.left || touchState.left || padState.left;
    game.input.right = keyState.right || touchState.right || padState.right;
  }

  accumulator += frameDt;
  while (accumulator >= FIXED_DT) {
    game.step(FIXED_DT);
    accumulator -= FIXED_DT;
  }

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  renderer.render(ctx, game, vw, vh);

  if (game.mode === 'pause' && minimapCtx) {
    minimapCtx.setTransform(1, 0, 0, 1, 0, 0);
    renderer.renderMinimap(minimapCtx, game);
  }

  syncUI();
  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);

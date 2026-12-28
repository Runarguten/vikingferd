/**
 * Main application entrypoint for Vikingferd (v2).
 * Wires HiDPI canvas, fixed-60Hz simulation loop, 4-way combat & pogo controls
 * (PC keyboard, Gamepad, and multi-touch mobile controls), Hollow Knight x Ori HUD,
 * animated talking NPC portrait dialogue with typewriter voice chirps, pause minimap,
 * and dirty-checked DOM sync.
 */
import { ZONES } from './world.js';
import { PHYS, VikingGame } from './engine.js';
import { VikingAudio } from './audio.js';
import { VikingRenderer } from './renderer.js';

const FIXED_DT = 1 / 60;
const MAX_FRAME_DT = 0.05;
const PAD_DEADZONE = 0.28;
const TYPEWRITER_CPS = 48;
const VOICE_CHAR_STEP = 5;
const VOICE_MIN_INTERVAL = 0.14;

// DOM references (every ID verified against index.html)
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const minimapCanvas = document.getElementById('minimap');
const minimapCtx = minimapCanvas ? minimapCanvas.getContext('2d') : null;
const portraitCanvas = document.getElementById('dialogue-portrait');
const portraitCtx = portraitCanvas ? portraitCanvas.getContext('2d') : null;

const elSpiritVessel = document.getElementById('spirit-vessel');
const elSpiritFill = document.getElementById('spirit-fill');
const elHudHearts = document.getElementById('hud-hearts');
const elHeartNodes = Array.from(elHudHearts.querySelectorAll('.mask-heart'));
const elBadgeShards = document.getElementById('badge-shards');
const elBadgeRunes = document.getElementById('badge-runes');
const elBadgeZone = document.getElementById('badge-zone');
const elBadgeDash = document.getElementById('badge-dash');

const elPromptPill = document.getElementById('prompt-pill');
const elDialogueCard = document.getElementById('dialogue-card');
const elDialogueSpeaker = document.getElementById('dialogue-speaker');
const elDialoguePage = document.getElementById('dialogue-page');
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
const elTouchHeal = document.getElementById('t-btn-heal');
const elTouchLantern = document.getElementById('t-btn-lantern');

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
  (voiceId) => audio.playVoice(voiceId),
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

// Unified multi-source input trackers (keyboard + touch + gamepad never clobber each other)
const keyState = { left: false, right: false, up: false, down: false };
const touchState = { left: false, right: false, down: false };
const activeTouchPointers = new Map(); // pointerId -> { act, btn }
const padState = { left: false, right: false, up: false, down: false };
const prevPad = { a: false, x: false, dash: false, y: false, lb: false, start: false };

// Typewriter dialogue state
const tw = {
  key: null,
  fullText: '',
  revealed: 0,
  shownChars: 0,
  nextVoiceAt: VOICE_CHAR_STEP,
  lastVoiceTime: -1,
};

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

function syncDirectionalInputs() {
  if (game.mode !== 'play') return;
  game.input.left = keyState.left || touchState.left || padState.left;
  game.input.right = keyState.right || touchState.right || padState.right;
  game.input.up = keyState.up || padState.up;
  game.input.down = keyState.down || touchState.down || padState.down;
}

function getCurrentAim() {
  syncDirectionalInputs();
  const dirX = (game.input.right ? 1 : 0) - (game.input.left ? 1 : 0);
  const dirY = (game.input.down ? 1 : 0) - (game.input.up ? 1 : 0);
  return { dirX, dirY };
}

function clearTouchPointers() {
  for (const entry of activeTouchPointers.values()) {
    entry.btn.classList.remove('down');
  }
  activeTouchPointers.clear();
  touchState.left = false;
  touchState.right = false;
  touchState.down = false;
}

function clearAllInputs() {
  keyState.left = false;
  keyState.right = false;
  keyState.up = false;
  keyState.down = false;
  clearTouchPointers();
  padState.left = false;
  padState.right = false;
  padState.up = false;
  padState.down = false;
  prevPad.a = false;
  prevPad.x = false;
  prevPad.dash = false;
  prevPad.y = false;
  prevPad.lb = false;
  prevPad.start = false;
  game.clearInputs();
}

function resetTypewriter() {
  tw.key = null;
  tw.fullText = '';
  tw.revealed = 0;
  tw.shownChars = 0;
  tw.nextVoiceAt = VOICE_CHAR_STEP;
  tw.lastVoiceTime = -1;
}

function syncTypewriterLine() {
  const d = game.dialogue;
  if (!d) {
    if (tw.key !== null) resetTypewriter();
    return;
  }
  const key = `${d.index}|${d.speaker}|${d.text}`;
  if (key !== tw.key) {
    tw.key = key;
    tw.fullText = d.text || '';
    tw.revealed = 0;
    tw.shownChars = 0;
    tw.nextVoiceAt = VOICE_CHAR_STEP;
    tw.lastVoiceTime = game.time;
    elDialogueText.textContent = '';
  }
}

function stepTypewriter(dt) {
  const d = game.dialogue;
  if (!d || game.mode !== 'play') return;
  syncTypewriterLine();

  if (tw.revealed >= tw.fullText.length) return;
  tw.revealed = Math.min(tw.fullText.length, tw.revealed + TYPEWRITER_CPS * dt);
  const count = Math.floor(tw.revealed);
  if (count === tw.shownChars) return;

  elDialogueText.textContent = tw.fullText.slice(0, count);

  if (count >= tw.nextVoiceAt && count < tw.fullText.length) {
    const ch = tw.fullText.charAt(count - 1);
    if (/[A-Za-z0-9]/.test(ch)) {
      if (game.time - tw.lastVoiceTime >= VOICE_MIN_INTERVAL) {
        audio.playVoice(d.voice || 'hero');
        tw.lastVoiceTime = game.time;
      }
      tw.nextVoiceAt = count + VOICE_CHAR_STEP;
    } else {
      tw.nextVoiceAt = count + 1;
    }
  }

  tw.shownChars = count;
}

/**
 * First tap/key while typing finishes the current line immediately;
 * pressing again once finished calls game.advanceDialogue().
 */
function handleDialogueInteract() {
  if (!game.dialogue) return false;
  syncTypewriterLine();
  if (tw.shownChars < tw.fullText.length) {
    tw.revealed = tw.fullText.length;
    tw.shownChars = tw.fullText.length;
    elDialogueText.textContent = tw.fullText;
    return true;
  }
  game.advanceDialogue();
  syncTypewriterLine();
  syncUI();
  return true;
}

function triggerAttack() {
  if (game.dialogue) {
    handleDialogueInteract();
    return;
  }
  const { dirX, dirY } = getCurrentAim();
  game.pressAttack(dirX, dirY);
}

function triggerJump() {
  if (game.dialogue) {
    handleDialogueInteract();
    return;
  }
  game.pressJump();
}

function triggerDash() {
  if (game.dialogue) {
    handleDialogueInteract();
    return;
  }
  game.pressDash();
}

function triggerHeal() {
  if (game.dialogue) {
    handleDialogueInteract();
    return;
  }
  game.pressHeal();
}

function triggerLantern() {
  if (game.dialogue) {
    handleDialogueInteract();
    return;
  }
  game.pressLantern();
  syncTypewriterLine();
  syncUI();
}

function startGame() {
  unlockAudio();
  if (game.mode === 'title') {
    clearAllInputs();
    resetTypewriter();
    game.startPlay();
    syncUI();
  }
}

function replayGame() {
  unlockAudio();
  clearAllInputs();
  resetTypewriter();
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
  resetTypewriter();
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

// Populate quick-warp zone buttons in pause menu
for (const z of ZONES) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'zone-btn';
  btn.dataset.zone = z.id;
  btn.textContent = z.name;
  btn.addEventListener('click', () => {
    unlockAudio();
    clearAllInputs();
    resetTypewriter();
    game.teleportToZone(z.id);
    btn.blur();
    syncUI();
  });
  elZoneButtons.appendChild(btn);
}

// Button & overlay event wiring
elSpiritVessel.addEventListener('click', () => {
  unlockAudio();
  if (game.mode === 'play' && !game.dialogue) game.pressHeal();
});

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

let lastDialoguePointerAt = 0;
elDialogueCard.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  unlockAudio();
  lastDialoguePointerAt = performance.now();
  handleDialogueInteract();
});

elDialogueCard.addEventListener('click', (e) => {
  e.preventDefault();
  // Avoid double-advancing when pointerdown just handled the same tap
  if (performance.now() - lastDialoguePointerAt < 350) return;
  unlockAudio();
  handleDialogueInteract();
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

// =========================================================================
// Keyboard Controls (PC)
// A/D or Left/Right = Move, W/Up & S/Down = 4-Way Aim / Pogo, Space = Jump,
// J/Z = Slash, Shift/K/X = Dash, F/Q = Heal, E/Enter = Lantern/Talk,
// R = Retry, M = Mute, Esc/P = Pause
// =========================================================================
const ATTACK_CODES = new Set(['KeyJ', 'KeyZ']);
const DASH_CODES = new Set(['ShiftLeft', 'ShiftRight', 'KeyK', 'KeyX']);
const HEAL_CODES = new Set(['KeyF', 'KeyQ']);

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

  // Title & finale quick start/replay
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

  if (game.mode !== 'play') return;

  if (code === 'KeyA' || code === 'ArrowLeft') {
    e.preventDefault();
    keyState.left = true;
    syncDirectionalInputs();
    return;
  }

  if (code === 'KeyD' || code === 'ArrowRight') {
    e.preventDefault();
    keyState.right = true;
    syncDirectionalInputs();
    return;
  }

  if (code === 'KeyW' || code === 'ArrowUp') {
    e.preventDefault();
    keyState.up = true;
    syncDirectionalInputs();
    return;
  }

  if (code === 'KeyS' || code === 'ArrowDown') {
    e.preventDefault();
    keyState.down = true;
    syncDirectionalInputs();
    return;
  }

  if (code === 'Space') {
    e.preventDefault();
    if (!e.repeat) triggerJump();
    return;
  }

  if (ATTACK_CODES.has(code)) {
    e.preventDefault();
    if (!e.repeat) triggerAttack();
    return;
  }

  if (DASH_CODES.has(code)) {
    e.preventDefault();
    if (!e.repeat) triggerDash();
    return;
  }

  if (HEAL_CODES.has(code)) {
    e.preventDefault();
    if (!e.repeat) triggerHeal();
    return;
  }

  if (code === 'KeyE' || code === 'Enter') {
    e.preventDefault();
    if (!e.repeat) triggerLantern();
  }
});

window.addEventListener('keyup', (e) => {
  const { code } = e;

  if (code === 'KeyA' || code === 'ArrowLeft') {
    keyState.left = false;
    syncDirectionalInputs();
  } else if (code === 'KeyD' || code === 'ArrowRight') {
    keyState.right = false;
    syncDirectionalInputs();
  } else if (code === 'KeyW' || code === 'ArrowUp') {
    keyState.up = false;
    syncDirectionalInputs();
  } else if (code === 'KeyS' || code === 'ArrowDown') {
    keyState.down = false;
    syncDirectionalInputs();
  } else if (code === 'Space') {
    game.releaseJump();
  }
});

// =========================================================================
// Mobile Multi-Touch Controls (pointerId map + setPointerCapture)
// =========================================================================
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

const touchButtons = Array.from(elTouchControls.querySelectorAll('.t-btn[data-act]'));

function recomputeTouchDirectional() {
  let left = false;
  let right = false;
  let down = false;
  for (const entry of activeTouchPointers.values()) {
    if (entry.act === 'left') left = true;
    else if (entry.act === 'right') right = true;
    else if (entry.act === 'down') down = true;
  }
  touchState.left = left;
  touchState.right = right;
  touchState.down = down;
  syncDirectionalInputs();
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

  if (entry.act === 'left' || entry.act === 'right' || entry.act === 'down') {
    recomputeTouchDirectional();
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
      // Synthetic pointer events may not support capture
    }

    const existing = activeTouchPointers.get(e.pointerId);
    if (existing) {
      if (existing.act === act) return;
      releaseTouchPointer(e.pointerId);
    }

    activeTouchPointers.set(e.pointerId, { act, btn });
    btn.classList.add('down');

    if (act === 'left' || act === 'right' || act === 'down') {
      recomputeTouchDirectional();
    } else if (act === 'jump') {
      triggerJump();
    } else if (act === 'attack') {
      triggerAttack();
    } else if (act === 'dash') {
      triggerDash();
    } else if (act === 'lantern') {
      triggerLantern();
    } else if (act === 'heal') {
      triggerHeal();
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

// =========================================================================
// Gamepad Support (Polled in RAF loop)
// Left stick/D-pad (including up/down aim), A = Jump/release, X = Attack,
// B/RB = Dash, Y = Lantern/Talk, LB = Heal, Start = Pause
// =========================================================================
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
    if (padState.left || padState.right || padState.up || padState.down || prevPad.a) {
      padState.left = false;
      padState.right = false;
      padState.up = false;
      padState.down = false;
      if (prevPad.a) game.releaseJump();
      prevPad.a = false;
      prevPad.x = false;
      prevPad.dash = false;
      prevPad.y = false;
      prevPad.lb = false;
      prevPad.start = false;
    }
    return;
  }

  const btn = (idx) => Boolean(pad.buttons && pad.buttons[idx] && pad.buttons[idx].pressed);
  const axisX = pad.axes && pad.axes.length > 0 ? pad.axes[0] : 0;
  const axisY = pad.axes && pad.axes.length > 1 ? pad.axes[1] : 0;

  padState.left = axisX < -PAD_DEADZONE || btn(14);
  padState.right = axisX > PAD_DEADZONE || btn(15);
  padState.up = axisY < -PAD_DEADZONE || btn(12);
  padState.down = axisY > PAD_DEADZONE || btn(13);
  syncDirectionalInputs();

  const aNow = btn(0); // A = Jump / release
  const dashNow = btn(1) || btn(5); // B / RB = Dash
  const xNow = btn(2); // X = Attack
  const yNow = btn(3); // Y = Lantern / Talk
  const lbNow = btn(4); // LB = Heal
  const startNow = btn(9); // Start = Pause

  const currentMode = game.mode;

  if (startNow && !prevPad.start) {
    unlockAudio();
    if (currentMode === 'title') startGame();
    else if (currentMode === 'finale') replayGame();
    else togglePause();
  } else if (currentMode === 'title') {
    if ((aNow && !prevPad.a) || (xNow && !prevPad.x) || (yNow && !prevPad.y)) {
      startGame();
    }
  } else if (currentMode === 'finale') {
    if ((aNow && !prevPad.a) || (xNow && !prevPad.x) || (yNow && !prevPad.y)) {
      replayGame();
    }
  } else if (currentMode === 'play') {
    if (aNow && !prevPad.a) {
      unlockAudio();
      triggerJump();
    } else if (!aNow && prevPad.a) {
      game.releaseJump();
    }

    if (xNow && !prevPad.x) {
      unlockAudio();
      triggerAttack();
    }

    if (dashNow && !prevPad.dash) {
      unlockAudio();
      triggerDash();
    }

    if (yNow && !prevPad.y) {
      unlockAudio();
      triggerLantern();
    }

    if (lbNow && !prevPad.lb) {
      unlockAudio();
      triggerHeal();
    }
  }

  prevPad.a = aNow;
  prevPad.x = xNow;
  prevPad.dash = dashNow;
  prevPad.y = yNow;
  prevPad.lb = lbNow;
  prevPad.start = startNow;
}

window.addEventListener('gamepaddisconnected', () => {
  padState.left = false;
  padState.right = false;
  padState.up = false;
  padState.down = false;
  prevPad.a = false;
  prevPad.x = false;
  prevPad.dash = false;
  prevPad.y = false;
  prevPad.lb = false;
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

// =========================================================================
// Dirty-Checked DOM HUD & Overlay Sync (Zero redundant DOM writes at 60fps)
// =========================================================================
const uiCache = {
  hp: null,
  maxHp: null,
  hurtJolt: null,
  healGlow: null,
  spiritPct: null,
  spiritReady: null,
  canHeal: null,
  shards: null,
  runesText: null,
  zoneName: null,
  hasDash: null,
  hasTarget: null,
  promptText: null,
  dialogueOpen: null,
  dialogueSpeaker: null,
  dialoguePage: null,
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
  const p = game.p;
  const factsCount = game.getFactsReadCount();
  const totalVardes = game.world.vardes.length;
  let litVardes = 0;
  for (let i = 0; i < totalVardes; i++) {
    if (game.world.vardes[i].lit) litVardes++;
  }

  // 5 HP Shield/Mask Hearts
  if (p.hp !== uiCache.hp || p.maxHp !== uiCache.maxHp) {
    uiCache.hp = p.hp;
    uiCache.maxHp = p.maxHp;
    for (let i = 0; i < elHeartNodes.length; i++) {
      const full = i < p.hp;
      elHeartNodes[i].classList.toggle('full', full);
      elHeartNodes[i].classList.toggle('empty', !full);
    }
    elHudHearts.classList.toggle('low-hp', p.hp === 1);
    elHudHearts.setAttribute('aria-label', `Health: ${p.hp} of ${p.maxHp} masks`);
  }

  const hurtJolt = p.hurtFlash > 0.14;
  if (hurtJolt !== uiCache.hurtJolt) {
    uiCache.hurtJolt = hurtJolt;
    elHudHearts.classList.toggle('hurt-jolt', hurtJolt);
  }

  const healGlow = p.healFlash > 0.08;
  if (healGlow !== uiCache.healGlow) {
    uiCache.healGlow = healGlow;
    elHudHearts.classList.toggle('heal-glow', healGlow);
  }

  // Circular Rune-Spirit Vessel
  const spiritPct = Math.max(0, Math.min(100, Math.round((p.spirit / (p.maxSpirit || 100)) * 100)));
  if (spiritPct !== uiCache.spiritPct) {
    uiCache.spiritPct = spiritPct;
    elSpiritFill.style.height = `${spiritPct}%`;
    elSpiritVessel.setAttribute('aria-valuenow', String(spiritPct));
  }

  const spiritReady = p.spirit >= PHYS.HEAL_COST;
  if (spiritReady !== uiCache.spiritReady) {
    uiCache.spiritReady = spiritReady;
    elSpiritVessel.classList.toggle('ready', spiritReady);
  }

  const canHeal = spiritReady && p.hp < p.maxHp;
  if (canHeal !== uiCache.canHeal) {
    uiCache.canHeal = canHeal;
    elSpiritVessel.classList.toggle('heal-ready', canHeal);
    elTouchHeal.classList.toggle('ready', canHeal);
    elTouchHeal.classList.toggle('dim', !canHeal);
  }

  // Spirit Shards counter
  if (game.shards !== uiCache.shards) {
    uiCache.shards = game.shards;
    elBadgeShards.textContent = `✦ ${game.shards}`;
  }

  // Viking Lore counter
  const runesText = `ᚱ ${factsCount}/5`;
  if (runesText !== uiCache.runesText) {
    uiCache.runesText = runesText;
    elBadgeRunes.textContent = runesText;
  }

  // Zone badge
  const zoneName = game.zone ? game.zone.shortName : 'Viking Harbor';
  if (zoneName !== uiCache.zoneName) {
    uiCache.zoneName = zoneName;
    elBadgeZone.textContent = zoneName;
  }

  // Skjold-Dash badge & mobile button
  const hasDash = Boolean(game.hasDash);
  if (hasDash !== uiCache.hasDash) {
    uiCache.hasDash = hasDash;
    elBadgeDash.classList.toggle('hidden', !hasDash);
    elTouchDash.classList.toggle('hidden', !hasDash);
  }

  // Contextual prompt pill & lantern highlight
  const hasTarget = mode === 'play' && !game.dialogue && Boolean(game.target);
  if (hasTarget !== uiCache.hasTarget) {
    uiCache.hasTarget = hasTarget;
    elTouchLantern.classList.toggle('has-target', hasTarget);
  }

  const promptText = hasTarget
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

  // Talking NPC / Lore Dialogue card
  const dialogueOpen = mode === 'play' && Boolean(game.dialogue);
  if (dialogueOpen !== uiCache.dialogueOpen) {
    uiCache.dialogueOpen = dialogueOpen;
    elDialogueCard.classList.toggle('hidden', !dialogueOpen);
    if (!dialogueOpen) resetTypewriter();
  }
  if (dialogueOpen) {
    syncTypewriterLine();
    const d = game.dialogue;
    const spk = d.speaker || '';
    if (spk !== uiCache.dialogueSpeaker) {
      uiCache.dialogueSpeaker = spk;
      elDialogueSpeaker.textContent = spk;
    }
    const pageText = `${(d.index || 0) + 1} / ${d.total || 1}`;
    if (pageText !== uiCache.dialoguePage) {
      uiCache.dialoguePage = pageText;
      elDialoguePage.textContent = pageText;
    }
    const hint = 'Tap or press [E]';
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

  // Finale summary stats
  if (mode === 'finale') {
    const stats =
      factsCount >= 5
        ? `Tore and Snute vanquished Jarl Skallagrim, gathered ${game.shards} Spirit Shards, lit ${litVardes}/${totalVardes} Vardes, and uncovered all 5/5 Viking Lore stones! A true skaldic legend!`
        : `Tore and Snute vanquished Jarl Skallagrim and sounded the Great Bronze Lur! You collected ${game.shards} Spirit Shards, lit ${litVardes}/${totalVardes} Vardes, and found ${factsCount}/5 Viking Lore stones. Can you uncover all five on your next voyage?`;
    if (stats !== uiCache.finaleStats) {
      uiCache.finaleStats = stats;
      elFinaleStats.textContent = stats;
    }
  }

  // Pause progress summary
  if (mode === 'pause') {
    const pauseFacts = `Viking Lore: ${factsCount}/5 · Spirit Shards: ${game.shards} · Lit Vardes: ${litVardes}/${totalVardes}`;
    if (pauseFacts !== uiCache.pauseFacts) {
      uiCache.pauseFacts = pauseFacts;
      elPauseFacts.textContent = pauseFacts;
    }
  }

  // Touch controls & accessibility states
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
    document.body.classList.toggle('reduced-motion', reduced);
  }

  const muted = Boolean(audio.muted);
  if (muted !== uiCache.muted) {
    uiCache.muted = muted;
    optMute.checked = muted;
    btnMute.textContent = muted ? '🔇' : '🔊';
    btnMute.setAttribute('aria-pressed', muted ? 'true' : 'false');
  }
}

// Initial UI sync before first animation frame
syncUI();

// =========================================================================
// Fixed-Timestep 60Hz RAF Loop
// =========================================================================
function frame(now) {
  if (!lastFrameTime) lastFrameTime = now;
  let frameDt = (now - lastFrameTime) / 1000;
  lastFrameTime = now;

  if (frameDt < 0) frameDt = 0;
  else if (frameDt > MAX_FRAME_DT) frameDt = MAX_FRAME_DT;

  pollGamepad();
  syncDirectionalInputs();

  accumulator += frameDt;
  while (accumulator >= FIXED_DT) {
    game.step(FIXED_DT);
    accumulator -= FIXED_DT;
  }

  // Advance dialogue typewriter reveal smoothly at frame rate
  stepTypewriter(frameDt);

  // Render world at crisp HiDPI scale
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  renderer.render(ctx, game, vw, vh);

  // Render animated talking NPC / Lore portrait while dialogue is open
  if (game.mode === 'play' && game.dialogue && portraitCtx && typeof renderer.renderPortrait === 'function') {
    const rawPortrait = game.dialogue.portrait || 'lore';
    const portraitId = rawPortrait === 'rune' ? 'lore' : rawPortrait;
    portraitCtx.setTransform(1, 0, 0, 1, 0, 0);
    renderer.renderPortrait(portraitCtx, portraitId, game.dialogue.mood || 'happy', game.time);
  }

  // Render 5-zone world minimap while paused
  if (game.mode === 'pause' && minimapCtx) {
    minimapCtx.setTransform(1, 0, 0, 1, 0, 0);
    renderer.renderMinimap(minimapCtx, game);
  }

  syncUI();
  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);

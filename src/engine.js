/**
 * Deterministic fixed-60Hz simulation engine for Vikingferd (DOM/Canvas independent).
 * Features Silksong/Well-Dweller-inspired responsive movement:
 * variable jump height, coyote time, jump & dash buffering, wall-slide & wall-jump,
 * Skjold-dash with brittle barrier smashing + hitstop, Verlet crimson cloak,
 * loyal puppy sidekick Snute, and interconnected 5-zone puzzle persistence.
 */
import { WORLD, ZONES, createWorldData, getZoneAt } from './world.js';

export const PHYS = {
  PW: 34,
  PH: 54,
  MAX_SPEED: 325,
  GROUND_ACCEL: 2400,
  GROUND_DECEL: 2600,
  AIR_ACCEL: 1550,
  AIR_DECEL: 650,
  GRAVITY: 1520,
  MAX_FALL: 760,
  WALL_SLIDE_SPEED: 120,
  JUMP_VY: -595,
  WALL_JUMP_VX: 345,
  WALL_JUMP_VY: -565,
  COYOTE_TIME: 0.115,
  JUMP_BUFFER: 0.140,
  DASH_BUFFER: 0.110,
  DASH_SPEED: 700,
  DASH_DUR: 0.165,
  DASH_COOLDOWN: 0.42,
};

export class VikingGame {
  constructor(onSound = () => {}, onVibrate = () => {}) {
    this.onSound = onSound;
    this.onVibrate = onVibrate;
    this.reducedMotion = false;
    this.resetFull();
  }

  resetFull() {
    this.world = createWorldData();
    this.time = 0;
    this.mode = 'title'; // 'title' | 'play' | 'pause' | 'finale'
    this.hitstop = 0;
    this.shake = 0;
    this.lightningFlash = 0;
    this.nextLightning = 4.5;

    // Progression state (persists across falls, cleared on full reset)
    this.hasDash = false;
    this.solved = {};
    this.factsRead = {};
    this.litRunes = 0;
    this.finaleTriggered = false;
    this.lurCount = 0;
    this.finaleTimer = -1;
    this.auroraBoost = 0;

    // Active checkpoint (Varde 1)
    this.checkpoint = { x: 135, y: 506, id: 'varde_1' };

    // Player Tore
    this.p = {
      x: 135,
      y: 506,
      vx: 0,
      vy: 0,
      face: 1,
      onFloor: false,
      wading: false,
      wallDir: 0, // -1 touching left wall, +1 touching right wall
      coyote: 0,
      jumpBuf: 0,
      dashBuf: 0,
      dashTimer: 0,
      dashCd: 0,
      dashReady: true,
      dashDir: 1,
      squashX: 1,
      squashY: 1,
      runCycle: 0,
      stepTimer: 0,
      lanternRaise: 0,
      expression: 'happy', // 'happy' | 'effort' | 'wow' | 'yay'
      exprTimer: 0,
      ghosts: [],
    };

    // Verlet 6-node crimson Viking cloak ribbon
    this.cloak = [];
    this._resetCloak();

    // Sidekick puppy Snute
    this.snute = {
      x: 86,
      y: 534,
      vx: 0,
      vy: 0,
      face: 1,
      hopPhase: 0,
      barkTimer: 0,
    };

    // Visual effects
    this.pulse = { active: false, x: 0, y: 0, r: 0, maxR: 230, alpha: 0 };
    this.particles = [];
    this.ripples = [];
    this.floatingBarks = [];

    // Contextual interaction & dialogue
    this.target = null;
    this.dialogue = null;

    // Camera (critically smoothed with velocity look-ahead)
    this.cam = { x: 135, y: 470, lookX: 60 };
    this.zone = ZONES[0];

    // Input latches
    this.input = { left: false, right: false, jumpHeld: false };
    this._prevJumpHeld = false;
  }

  startPlay() {
    if (this.mode === 'title') {
      this.mode = 'play';
      this.onSound('lantern');
    }
  }

  togglePause() {
    if (this.mode === 'play') {
      this.mode = 'pause';
      this.clearInputs();
    } else if (this.mode === 'pause') {
      this.mode = 'play';
    }
  }

  clearInputs() {
    this.input.left = false;
    this.input.right = false;
    this.input.jumpHeld = false;
    this._prevJumpHeld = false;
  }

  pressJump() {
    if (this.dialogue) {
      this.dialogue = null;
      return;
    }
    if (this.mode !== 'play') return;
    this.p.jumpBuf = PHYS.JUMP_BUFFER;
    this.input.jumpHeld = true;
  }

  releaseJump() {
    this.input.jumpHeld = false;
    // Variable jump height (Silksong crisp short-hop feel!)
    if (this.p.vy < -210 && this.p.dashTimer <= 0) {
      this.p.vy *= 0.50;
    }
  }

  pressDash() {
    if (this.dialogue) {
      this.dialogue = null;
      return;
    }
    if (this.mode !== 'play' || !this.hasDash) return;
    this.p.dashBuf = PHYS.DASH_BUFFER;
  }

  pressLantern() {
    if (this.dialogue) {
      this.dialogue = null;
      return;
    }
    if (this.mode !== 'play') return;
    this.p.lanternRaise = 0.45;
    this._spawnPulse();

    if (this.target) {
      this._activateTarget(this.target);
    } else {
      this.onSound('lantern');
    }
  }

  teleportToZone(zoneId) {
    const z = ZONES.find((item) => item.id === zoneId);
    if (!z) return;
    if (zoneId === 'tingplass' || zoneId === 'storm' || zoneId === 'gildehall') {
      // Ensure player has Skjold-dash when jumping ahead in dev/quick zone select
      this.hasDash = true;
    }
    this.checkpoint = { x: z.spawn.x, y: z.spawn.y, id: `zone_${z.id}` };
    const varde = this.world.vardes.find((v) => v.zone === z.id);
    if (varde) varde.lit = true;
    this.respawnAtCheckpoint(true);
    this.mode = 'play';
  }

  respawnAtCheckpoint(silent = false) {
    this.p.x = this.checkpoint.x;
    this.p.y = this.checkpoint.y;
    this.p.vx = 0;
    this.p.vy = 0;
    this.p.dashTimer = 0;
    this.p.dashReady = true;
    this.p.coyote = 0;
    this.p.jumpBuf = 0;
    this.p.wallDir = 0;
    this.p.squashX = 1;
    this.p.squashY = 1;
    this._resetCloak();
    this.snute.x = this.p.x - 44 * this.p.face;
    this.snute.y = this.p.y + 26;
    this.snute.vx = 0;
    this.snute.vy = 0;

    // Restore cracking storm slabs cleanly on retry (preserving solved gates/shrines/runes!)
    for (const pl of this.world.platforms) {
      if (pl.kind === 'cracking') {
        pl.state = 'solid';
        pl.timer = 0;
      }
    }
    this.zone = getZoneAt(this.p.x + PHYS.PW * 0.5, this.p.y + PHYS.PH * 0.5);
    this.cam.x = this.p.x;
    this.cam.y = this.p.y - 40;
    if (!silent) {
      this.onSound('splash');
      this._burst(this.p.x + 17, this.p.y + 28, '#ffe082', 12);
    }
  }

  getFactsReadCount() {
    return Object.keys(this.factsRead).length;
  }

  step(dt) {
    if (this.mode !== 'play') {
      // Gentle idle animation on title / finale screen
      this.time += dt;
      this._stepCloak(dt);
      this._stepParticles(dt);
      if (this.mode === 'finale') {
        this.auroraBoost = Math.min(1, this.auroraBoost + dt * 0.5);
      }
      return;
    }

    this.time += dt;

    if (this.hitstop > 0) {
      this.hitstop = Math.max(0, this.hitstop - dt);
      this._stepParticles(dt);
      return;
    }

    if (this.shake > 0) this.shake = Math.max(0, this.shake - dt * 28);
    if (this.p.lanternRaise > 0) this.p.lanternRaise = Math.max(0, this.p.lanternRaise - dt);
    if (this.p.exprTimer > 0) {
      this.p.exprTimer = Math.max(0, this.p.exprTimer - dt);
      if (this.p.exprTimer <= 0) this.p.expression = 'happy';
    }

    // Freeze character motion gently while reading comic speech bubble
    const moveDir = this.dialogue ? 0 : (this.input.right ? 1 : 0) - (this.input.left ? 1 : 0);

    this._stepDynamicWorld(dt);
    this._stepPlayer(dt, moveDir);
    this._stepCloak(dt);
    this._stepSnute(dt);
    this._stepGrass(dt);
    this._stepPulse(dt);
    this._stepParticles(dt);
    this._updateTarget();
    this._stepCamera(dt);

    // Storm zone atmospheric lightning
    this.zone = getZoneAt(this.p.x + PHYS.PW * 0.5, this.p.y + PHYS.PH * 0.5);
    if (this.zone.id === 'storm' && !this.reducedMotion) {
      this.nextLightning -= dt;
      if (this.nextLightning <= 0) {
        this.lightningFlash = 0.85;
        this.nextLightning = 4.2 + (Math.sin(this.time * 13.7) * 0.5 + 0.5) * 4.0;
      }
    }
    if (this.lightningFlash > 0) this.lightningFlash = Math.max(0, this.lightningFlash - dt * 2.4);

    // Finale celebration timer -> show replay overlay
    if (this.finaleTimer >= 0) {
      this.finaleTimer += dt;
      this.auroraBoost = Math.min(1, this.finaleTimer / 1.6);
      if (this.finaleTimer > 0.4 && Math.random() < 0.35) {
        this._burst(6120 + Math.random() * 240, 220 + Math.random() * 110, Math.random() < 0.5 ? '#ffd452' : '#7ef2c2', 6);
      }
      if (this.finaleTimer >= 2.3) {
        this.finaleTimer = -1;
        this.mode = 'finale';
      }
    }
  }

  _stepPlayer(dt, moveDir) {
    const p = this.p;
    if (p.jumpBuf > 0) p.jumpBuf = Math.max(0, p.jumpBuf - dt);
    if (p.dashBuf > 0) p.dashBuf = Math.max(0, p.dashBuf - dt);
    if (p.dashCd > 0) p.dashCd = Math.max(0, p.dashCd - dt);
    if (p.onFloor) {
      p.coyote = PHYS.COYOTE_TIME;
      p.dashReady = true;
    } else {
      p.coyote = Math.max(0, p.coyote - dt);
    }

    if (moveDir !== 0 && p.dashTimer <= 0) {
      p.face = moveDir;
    }

    // Trigger Skjold-dash!
    if (p.dashBuf > 0 && this.hasDash && p.dashReady && p.dashCd <= 0 && !this.dialogue) {
      p.dashBuf = 0;
      p.dashReady = false;
      p.dashTimer = PHYS.DASH_DUR;
      p.dashCd = PHYS.DASH_COOLDOWN;
      p.dashDir = moveDir !== 0 ? moveDir : p.face;
      p.face = p.dashDir;
      p.vx = p.dashDir * PHYS.DASH_SPEED;
      p.vy = 0;
      p.squashX = 1.32;
      p.squashY = 0.76;
      p.expression = 'effort';
      p.exprTimer = 0.28;
      this.shake = this.reducedMotion ? 0 : 4.5;
      this.onSound('dash');
      this.onVibrate(22);
      this._burst(p.x + PHYS.PW * 0.5, p.y + PHYS.PH * 0.5, '#7ee3ff', 14);
    }

    if (p.dashTimer > 0) {
      p.dashTimer = Math.max(0, p.dashTimer - dt);
      p.vx = p.dashDir * PHYS.DASH_SPEED;
      p.vy = 0;
      p.ghosts.push({ x: p.x, y: p.y, face: p.face, alpha: 0.65 });
      if (p.dashTimer <= 0) {
        p.vx *= 0.52;
      }
    } else {
      // Horizontal movement with crisp accel/decel
      const wadingFactor = p.wading ? 0.78 : 1.0;
      const targetVx = moveDir * PHYS.MAX_SPEED * wadingFactor;
      const rate = p.onFloor
        ? (moveDir !== 0 ? PHYS.GROUND_ACCEL : PHYS.GROUND_DECEL)
        : (moveDir !== 0 ? PHYS.AIR_ACCEL : PHYS.AIR_DECEL);
      p.vx = approach(p.vx, targetVx, rate * dt);

      // Jump execution: ground/coyote jump OR crisp wall-jump!
      if (p.jumpBuf > 0 && !this.dialogue) {
        if (p.coyote > 0) {
          p.vy = PHYS.JUMP_VY;
          p.onFloor = false;
          p.coyote = 0;
          p.jumpBuf = 0;
          p.squashX = 0.78;
          p.squashY = 1.26;
          p.expression = 'effort';
          p.exprTimer = 0.25;
          this.onSound('jump');
          this._burst(p.x + PHYS.PW * 0.5, p.y + PHYS.PH, '#fff3d1', 6);
        } else if (p.wallDir !== 0) {
          p.vy = PHYS.WALL_JUMP_VY;
          p.vx = -p.wallDir * PHYS.WALL_JUMP_VX;
          p.face = -p.wallDir;
          p.jumpBuf = 0;
          p.dashReady = true; // Refresh dash on wall-jump for joyful Silksong chains!
          p.squashX = 0.78;
          p.squashY = 1.25;
          this.onSound('jump', 1.15);
          this._burst(p.x + (p.wallDir > 0 ? PHYS.PW : 0), p.y + PHYS.PH * 0.5, '#e8f5dc', 8);
        }
      }

      // Gravity & Wall-slide
      p.vy = Math.min(PHYS.MAX_FALL, p.vy + PHYS.GRAVITY * dt);
      if (!p.onFloor && p.wallDir !== 0 && p.vy > PHYS.WALL_SLIDE_SPEED && moveDir === p.wallDir) {
        p.vy = PHYS.WALL_SLIDE_SPEED;
        if (Math.random() < 0.25) {
          this.particles.push({
            x: p.x + (p.wallDir > 0 ? PHYS.PW : 0),
            y: p.y + 20,
            vx: -p.wallDir * 22,
            vy: -15,
            r: 3.5,
            color: '#d8e4cf',
            life: 0.35,
            maxLife: 0.35,
          });
        }
      }
    }

    // Move & collide X
    const prevX = p.x;
    p.x += p.vx * dt;
    p.wallDir = 0;
    for (const pl of this.world.platforms) {
      if (!this._isSolid(pl) || pl.oneWay) continue;
      const py = this._platformY(pl);
      if (aabb(p.x, p.y, PHYS.PW, PHYS.PH, pl.x, py, pl.w, pl.h)) {
        // Smash brittle driftwood walls when dashing!
        if (pl.kind === 'brittle' && p.dashTimer > 0) {
          pl.broken = true;
          this.solved[pl.id] = true;
          this.hitstop = this.reducedMotion ? 0 : 0.045;
          this.shake = this.reducedMotion ? 0 : 9.0;
          this.onSound('smash');
          this.onVibrate(40);
          this._burst(pl.x + pl.w * 0.5, py + pl.h * 0.5, '#c4864b', 22);
          continue;
        }
        if (p.vx > 0 && prevX + PHYS.PW <= pl.x + 8) {
          p.x = pl.x - PHYS.PW;
          p.vx = 0;
          if (pl.h >= 70) p.wallDir = 1;
        } else if (p.vx < 0 && prevX >= pl.x + pl.w - 8) {
          p.x = pl.x + pl.w;
          p.vx = 0;
          if (pl.h >= 70) p.wallDir = -1;
        }
      }
    }

    // Move & collide Y
    const prevY = p.y;
    const wasOnFloor = p.onFloor;
    p.y += p.vy * dt;
    p.onFloor = false;

    for (const pl of this.world.platforms) {
      if (!this._isSolid(pl)) continue;
      const py = this._platformY(pl);
      if (!aabb(p.x, p.y, PHYS.PW, PHYS.PH, pl.x, py, pl.w, pl.h)) continue;

      if (pl.oneWay) {
        if (p.vy >= 0 && prevY + PHYS.PH <= py + 12) {
          p.y = py - PHYS.PH;
          p.vy = 0;
          p.onFloor = true;
        }
      } else if (p.vy >= 0 && prevY + PHYS.PH <= py + 16) {
        p.y = py - PHYS.PH;
        p.vy = 0;
        p.onFloor = true;
        if (pl.kind === 'shield_dip') {
          if (!wasOnFloor) {
            pl.dipVel = 165;
            this.onSound('step', 0.85);
            this._addRipple(pl.x + pl.w * 0.5, WORLD.waterY);
          }
          pl.occupied = true;
        } else if (pl.kind === 'cracking' && pl.state === 'solid') {
          pl.state = 'shaking';
          pl.timer = 0;
          this.onSound('step', 0.7);
        }
      } else if (p.vy < 0 && prevY >= py + pl.h - 14) {
        p.y = py + pl.h;
        p.vy = 0;
      }
    }

    // Check springy bounce shields / buoys / storm clouds!
    if (p.vy >= 0) {
      for (const b of this.world.bouncers) {
        if (aabb(p.x, p.y, PHYS.PW, PHYS.PH, b.x, b.y, b.w, b.h) && prevY + PHYS.PH <= b.y + 22) {
          p.y = b.y - PHYS.PH;
          p.vy = b.vy;
          p.onFloor = false;
          p.dashReady = true;
          p.squashX = 0.74;
          p.squashY = 1.32;
          p.expression = 'wow';
          p.exprTimer = 0.35;
          b.squash = 1.0;
          this.onSound('bounce');
          this.onVibrate(18);
          this._burst(b.x + b.w * 0.5, b.y + 4, b.style === 'cloud' ? '#ffe89c' : '#9be8ff', 12);
          break;
        }
      }
    }

    // Landing juice
    if (p.onFloor && !wasOnFloor) {
      p.squashX = 1.24;
      p.squashY = 0.78;
      this.onSound(p.wading ? 'splash' : 'land');
      if (p.wading) this._addRipple(p.x + PHYS.PW * 0.5, WORLD.caveWaterY);
    }

    // Relax squash & stretch smoothly
    p.squashX = approach(p.squashX, 1, dt * 3.8);
    p.squashY = approach(p.squashY, 1, dt * 3.8);

    // Wading check inside Zone 2 sea cave
    p.wading = p.onFloor && p.y + PHYS.PH >= WORLD.caveWaterY - 2 && p.x > 1540 && p.x < 3060;

    // Footstep cycle
    if (p.onFloor && Math.abs(p.vx) > 40) {
      p.runCycle += dt * (Math.abs(p.vx) * 0.042);
      p.stepTimer += dt * (Math.abs(p.vx) / 100);
      if (p.stepTimer >= 1) {
        p.stepTimer -= 1;
        this.onSound(p.wading ? 'splash' : 'step', 0.92 + Math.random() * 0.16);
        if (p.wading) this._addRipple(p.x + PHYS.PW * 0.5, WORLD.caveWaterY);
      }
    } else {
      p.stepTimer = 0.75;
    }

    // Fade dash ghosts
    for (let i = p.ghosts.length - 1; i >= 0; i--) {
      p.ghosts[i].alpha -= dt * 3.8;
      if (p.ghosts[i].alpha <= 0) p.ghosts.splice(i, 1);
    }

    // Auto-light stone cairn checkpoints (Vardar) on pass!
    for (const v of this.world.vardes) {
      const dist = Math.hypot((p.x + PHYS.PW * 0.5) - v.x, (p.y + PHYS.PH) - v.y);
      if (dist < 62) {
        if (!v.lit) {
          v.lit = true;
          this.onSound('rune', 1.15);
          this._burst(v.x, v.y - 36, '#ffd257', 16);
          this._spawnBark(v.x, v.y - 68, 'Varde tent!');
        }
        this.checkpoint = { x: v.x - PHYS.PW * 0.5, y: v.y - PHYS.PH - 2, id: v.id };
      }
    }

    // Fall into deep fjord water -> splash & instant safe respawn at last lit Varde!
    const inCave = p.x >= 1530 && p.x <= 3060 && p.y > 600;
    if (!inCave && p.y > WORLD.waterY + 12) {
      this._addRipple(p.x + PHYS.PW * 0.5, WORLD.waterY);
      this._burst(p.x + PHYS.PW * 0.5, WORLD.waterY, '#d8f6ff', 16);
      if (p.x > 4600 && p.x < 5550) {
        this._spawnBark(5050, 565, 'ATJUU! (Midgard-Morten nys!)');
      }
      this.respawnAtCheckpoint(false);
    } else if (p.y > WORLD.height + 60) {
      this.respawnAtCheckpoint(false);
    }
  }

  _stepDynamicWorld(dt) {
    for (const pl of this.world.platforms) {
      if (pl.kind === 'shield_dip') {
        const target = pl.occupied ? 15 : 0;
        const f = (target - pl.dip) * 140 - pl.dipVel * 14;
        pl.dipVel += f * dt;
        pl.dip = Math.max(-6, Math.min(22, pl.dip + pl.dipVel * dt));
        pl.occupied = false;
      } else if (pl.kind === 'drawbridge') {
        const tgt = pl.open ? 1 : 0;
        pl.progress = approach(pl.progress, tgt, dt * 1.6);
      } else if (pl.kind === 'gate') {
        const tgt = pl.open ? pl.openY : pl.restY;
        pl.y = approach(pl.y, tgt, dt * 165);
      } else if (pl.kind === 'cracking') {
        if (pl.state === 'shaking') {
          pl.timer += dt;
          if (pl.timer >= 0.72) {
            pl.state = 'gone';
            pl.timer = 0;
            this.onSound('smash', 1.2);
            this._burst(pl.x + pl.w * 0.5, pl.y + 12, '#7d7a94', 12);
          }
        } else if (pl.state === 'gone') {
          pl.timer += dt;
          if (pl.timer >= 3.2) {
            pl.state = 'solid';
            pl.timer = 0;
          }
        }
      }
    }

    for (const b of this.world.bouncers) {
      if (b.squash > 0) b.squash = Math.max(0, b.squash - dt * 5.0);
    }
  }

  _isSolid(pl) {
    if (pl.kind === 'brittle' && pl.broken) return false;
    if (pl.kind === 'drawbridge' && pl.progress < 0.72) return false;
    if (pl.kind === 'cracking' && pl.state === 'gone') return false;
    return true;
  }

  _platformY(pl) {
    if (pl.kind === 'shield_dip') {
      const bob = this.reducedMotion ? 0 : Math.sin(this.time * 2.4 + pl.x * 0.02) * 3.2;
      return pl.baseY + pl.dip + bob;
    }
    return pl.y;
  }

  _updateTarget() {
    const cx = this.p.x + PHYS.PW * 0.5;
    const cy = this.p.y + PHYS.PH * 0.5;
    let best = null;
    let bestD = Infinity;
    for (const inter of this.world.interactables) {
      if (inter.type === 'crank' && inter.triggered) continue;
      if (inter.type === 'shrine' && inter.triggered) continue;
      if (inter.type === 'runestone' && inter.lit) continue;
      if (inter.type === 'lur' && this.finaleTriggered) continue;
      const d = Math.hypot(cx - inter.x, cy - (inter.y - 26));
      if (d <= inter.r && d < bestD) {
        bestD = d;
        best = inter;
      }
    }
    this.target = best;
  }

  _activateTarget(inter) {
    if (inter.type === 'npc') {
      const text = (inter.id === 'npc_bjarne' && this.litRunes >= 3 && inter.solvedLines)
        ? inter.solvedLines
        : inter.lines;
      this.dialogue = { speaker: inter.name, text };
      this.onSound(inter.npcKind === 'goat' ? 'goat' : 'lantern', 1.1);
    } else if (inter.type === 'fact') {
      this.factsRead[inter.id] = true;
      inter.read = true;
      this.dialogue = { speaker: inter.title, text: inter.text };
      this.onSound('rune', 1.25);
      this.snute.barkTimer = 0.6;
      this._burst(inter.x, inter.y - 30, '#ffd466', 14);
    } else if (inter.type === 'crank') {
      inter.triggered = true;
      this.solved.sail_crank = true;
      const br = this.world.platforms.find((pl) => pl.id === 'bridge_z1');
      if (br) br.open = true;
      this.onSound('rune', 0.95);
      this.onVibrate(28);
      this.shake = this.reducedMotion ? 0 : 4.5;
      this._burst(inter.x, inter.y - 45, '#ffd466', 18);
      this._spawnBark(inter.x, inter.y - 80, 'Seglet er oppe! Brua senkar seg!');
    } else if (inter.type === 'shrine') {
      inter.triggered = true;
      this.hasDash = true;
      this.solved.dash_shrine = true;
      this.p.dashReady = true;
      this.p.expression = 'yay';
      this.p.exprTimer = 1.1;
      this.onSound('rune', 1.35);
      this.onVibrate([25, 40, 35]);
      this.shake = this.reducedMotion ? 0 : 6.0;
      this._burst(inter.x, inter.y - 36, '#7ee3ff', 28);
      this.dialogue = {
        speaker: 'Skjold-vindruna opplåst!',
        text: 'Du har fått Skjold-dash! Trykk [Shift] eller 🛡-knappen for å suse gjennom lufta og knuse morkne treveggar.',
      };
    } else if (inter.type === 'runestone') {
      inter.lit = true;
      this.solved[inter.id] = true;
      this.litRunes = this.world.interactables.filter((i) => i.type === 'runestone' && i.lit).length;
      this.onSound('rune', 0.9 + this.litRunes * 0.14);
      this.onVibrate(22);
      this._burst(inter.x, inter.y - 42, '#ffd466', 20);
      if (this.litRunes >= 3) {
        const gate = this.world.platforms.find((pl) => pl.id === 'gate_ting');
        if (gate) gate.open = true;
        this.solved.gate_ting = true;
        this.shake = this.reducedMotion ? 0 : 7.0;
        this.onSound('goat');
        this._spawnBark(4235, 460, 'MÆÆÆ! Porten er open!');
      } else {
        this._spawnBark(inter.x, inter.y - 74, `Runestein ${this.litRunes}/3!`);
      }
    } else if (inter.type === 'lur') {
      if (this.finaleTriggered) return;
      this.finaleTriggered = true;
      inter.triggered = true;
      this.solved.great_lur = true;
      this.lurCount += 1;
      this.finaleTimer = 0;
      this.p.expression = 'yay';
      this.p.exprTimer = 3.0;
      this.shake = this.reducedMotion ? 0 : 6.5;
      this.onSound('lur');
      this.onVibrate([40, 60, 80]);
      this._burst(inter.x, inter.y - 70, '#ffd452', 36);
      this._spawnBark(inter.x, inter.y - 115, 'TUUUUT! Heile fjorden høyrer deg!');
    }
  }

  _spawnPulse() {
    this.pulse.active = true;
    this.pulse.x = this.p.x + PHYS.PW * 0.5 + this.p.face * 10;
    this.pulse.y = this.p.y + PHYS.PH * 0.48;
    this.pulse.r = 16;
    this.pulse.alpha = 1.0;
  }

  _stepPulse(dt) {
    if (!this.pulse.active) return;
    this.pulse.r += dt * 440;
    this.pulse.alpha = Math.max(0, 1 - this.pulse.r / this.pulse.maxR);
    if (this.pulse.r >= this.pulse.maxR) this.pulse.active = false;
  }

  _resetCloak() {
    this.cloak = [];
    const anchorX = this.p.x + PHYS.PW * 0.5;
    const anchorY = this.p.y + 24;
    for (let i = 0; i < 6; i++) {
      this.cloak.push({ x: anchorX - i * 8 * this.p.face, y: anchorY + i * 2, ox: anchorX - i * 8 * this.p.face, oy: anchorY + i * 2 });
    }
  }

  _stepCloak(dt) {
    const anchorX = this.p.x + PHYS.PW * 0.5 - this.p.face * 6;
    const anchorY = this.p.y + 23;
    this.cloak[0].x = anchorX;
    this.cloak[0].y = anchorY;
    const windX = -this.p.face * (45 + Math.abs(this.p.vx) * 0.25) + (this.reducedMotion ? 0 : Math.sin(this.time * 5.2) * 28);
    const windY = 52 + (this.reducedMotion ? 0 : Math.cos(this.time * 4.1) * 14);
    for (let i = 1; i < this.cloak.length; i++) {
      const n = this.cloak[i];
      const vx = (n.x - n.ox) * 0.84;
      const vy = (n.y - n.oy) * 0.84;
      n.ox = n.x;
      n.oy = n.y;
      n.x += vx + windX * dt * dt * 20;
      n.y += vy + windY * dt * dt * 20;
    }
    const segLen = 8.5;
    for (let iter = 0; iter < 4; iter++) {
      for (let i = 1; i < this.cloak.length; i++) {
        const a = this.cloak[i - 1];
        const b = this.cloak[i];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dist = Math.hypot(dx, dy) || 0.001;
        const diff = (dist - segLen) / dist;
        b.x -= dx * diff;
        b.y -= dy * diff;
      }
    }
  }

  _stepSnute(dt) {
    // Loyal scruffy Viking puppy follows Tore happily with springy hops!
    const s = this.snute;
    const desiredX = this.p.x + PHYS.PW * 0.5 - this.p.face * 48;
    const desiredY = this.p.y + PHYS.PH - 22;
    const dx = desiredX - s.x;
    const dy = desiredY - s.y;
    if (Math.hypot(dx, dy) > 360) {
      s.x = desiredX;
      s.y = desiredY;
    } else {
      s.vx = approach(s.vx, Math.max(-290, Math.min(290, dx * 4.5)), 1600 * dt);
      s.x += s.vx * dt;
      s.y += dy * Math.min(1, dt * 6.5);
    }
    if (Math.abs(s.vx) > 25) {
      s.face = s.vx > 0 ? 1 : -1;
      s.hopPhase += dt * 13;
    }
    if (s.barkTimer > 0) s.barkTimer = Math.max(0, s.barkTimer - dt);
  }

  _stepGrass(dt) {
    const px = this.p.x + PHYS.PW * 0.5;
    const py = this.p.y + PHYS.PH;
    for (const g of this.world.grass) {
      if (Math.abs(g.x - px) < 28 && Math.abs(g.y - py) < 20 && Math.abs(this.p.vx) > 30) {
        g.vel += Math.sign(this.p.vx) * 24 * dt;
      }
      const wind = this.reducedMotion ? 0 : Math.sin(this.time * 2.4 + g.x * 0.03) * 0.16;
      g.vel += ((wind - g.bend) * 28 - g.vel * 6) * dt;
      g.bend = Math.max(-0.9, Math.min(0.9, g.bend + g.vel * dt));
    }
  }

  _stepParticles(dt) {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i];
      pt.life -= dt;
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.vy += 320 * dt;
      if (pt.life <= 0) this.particles.splice(i, 1);
    }
    for (let i = this.ripples.length - 1; i >= 0; i--) {
      const rp = this.ripples[i];
      rp.r += dt * 78;
      rp.alpha -= dt * 1.1;
      if (rp.alpha <= 0) this.ripples.splice(i, 1);
    }
    for (let i = this.floatingBarks.length - 1; i >= 0; i--) {
      const fb = this.floatingBarks[i];
      fb.life -= dt;
      fb.y -= dt * 22;
      if (fb.life <= 0) this.floatingBarks.splice(i, 1);
    }
  }

  _stepCamera(dt) {
    const desiredLook = this.reducedMotion ? 40 * this.p.face : this.p.face * 78 + this.p.vx * 0.12;
    this.cam.lookX = approach(this.cam.lookX, desiredLook, dt * 260);
    const tx = Math.max(260, Math.min(WORLD.width - 260, this.p.x + PHYS.PW * 0.5 + this.cam.lookX));
    const ty = Math.max(210, Math.min(WORLD.height - 170, this.p.y - 36));
    const smooth = Math.min(1, dt * (this.reducedMotion ? 9 : 6.2));
    this.cam.x += (tx - this.cam.x) * smooth;
    this.cam.y += (ty - this.cam.y) * smooth;
  }

  _burst(x, y, color, count = 10) {
    for (let i = 0; i < count; i++) {
      const ang = (Math.PI * 2 * i) / count + Math.random() * 0.5;
      const spd = 65 + Math.random() * 175;
      this.particles.push({
        x, y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 65,
        r: 2.5 + Math.random() * 4.0,
        color,
        life: 0.35 + Math.random() * 0.35,
        maxLife: 0.7,
      });
    }
  }

  _addRipple(x, y) {
    this.ripples.push({ x, y, r: 8, alpha: 0.85 });
  }

  _spawnBark(x, y, text) {
    this.floatingBarks.push({ x, y, text, life: 2.3, maxLife: 2.3 });
  }
}

function approach(a, b, step) {
  return a < b ? Math.min(b, a + step) : Math.max(b, a - step);
}

function aabb(ax, ay, aw, ah, bx, by, bw, bh) {
  return ax < bx + bw && ax + aw > bx && ay < by + bh && ay + ah > by;
}

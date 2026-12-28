/**
 * Deterministic fixed-60Hz simulation engine for Vikingferd (v2, DOM/Canvas independent).
 * Features Hollow Knight × Ori responsive movement & combat:
 * - Variable jump height, coyote time, jump & dash buffering, wall-slide & wall-jump
 * - Wind-Leap Double-Jump (1 air jump reset on floor, wall-jump, bouncer, or downward pogo)
 * - Skjold-Dash with brittle wall smashing & phase-through past Shield Draugr
 * - 4-way Rune-Blade Crescent Slash with Downward Pogo + smart airborne auto-pogo assist
 * - Masks (HP 5/5) + Rune-Spirit (0..100) + Focus Heal + Empowered Rune-Lantern Pulse
 * - Magnetizing Ori-style Spirit Shards, 4 distinct enemy types, Thorn/Ice hazards,
 *   expressive multi-line talking NPCs with proximity bubbles, and Zone 5 Boss Jarl Skallagrim.
 */
import {
  WORLD,
  ZONES,
  createWorldData,
  createEnemiesData,
  createBossData,
  getZoneAt,
} from './world.js';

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
  AIR_JUMP_VY: -555,
  POGO_VY: -560,
  WALL_JUMP_VX: 345,
  WALL_JUMP_VY: -565,
  COYOTE_TIME: 0.115,
  JUMP_BUFFER: 0.140,
  DASH_BUFFER: 0.110,
  DASH_SPEED: 700,
  DASH_DUR: 0.165,
  DASH_COOLDOWN: 0.42,
  SLASH_DUR: 0.16,
  SLASH_CD: 0.24,
  INVULN_DUR: 1.1,
  HEAL_COST: 35,
  PULSE_COST: 25,
  SPIRIT_PER_HIT: 18,
  SPIRIT_PER_ORB: 12,
};

export class VikingGame {
  constructor(onSound = () => {}, onVibrate = () => {}, onVoice = null) {
    this.onSound = onSound;
    this.onVibrate = onVibrate;
    this.onVoice = onVoice;
    this.reducedMotion = false;
    this._nextUid = 1;
    this.resetFull();
  }

  _playVoice(voiceId) {
    if (!voiceId) return;
    if (typeof this.onVoice === 'function') {
      this.onVoice(voiceId);
    } else {
      this.onSound(`voice_${voiceId}`);
    }
  }

  resetFull() {
    this.world = createWorldData();
    this.time = 0;
    this.mode = 'title'; // 'title' | 'play' | 'pause' | 'finale'
    this.hitstop = 0;
    this.shake = 0;
    this.lightningFlash = 0;
    this.nextLightning = 4.5;

    // Progression state (persists across deaths/falls, cleared on full reset)
    this.hasDash = false;
    this.solved = {};
    this.factsRead = {};
    this.litRunes = 0;
    this.shards = 0;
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
      hp: 5,
      maxHp: 5,
      invuln: 0,
      hurtFlash: 0,
      healFlash: 0,
      spirit: 0,
      maxSpirit: 100,
      onFloor: false,
      wading: false,
      wallDir: 0, // -1 touching left wall, +1 touching right wall
      coyote: 0,
      jumpBuf: 0,
      maxAirJumps: 1,
      airJumpsLeft: 1,
      windRingTimer: 0,
      dashBuf: 0,
      dashTimer: 0,
      dashCd: 0,
      dashReady: true,
      dashDir: 1,
      attackCd: 0,
      squashX: 1,
      squashY: 1,
      runCycle: 0,
      stepTimer: 0,
      lanternRaise: 0,
      expression: 'happy', // 'happy' | 'effort' | 'wow' | 'yay' | 'hurt'
      exprTimer: 0,
      ghosts: [],
    };

    // Active 4-way Rune-Blade crescent slash
    this.slash = {
      active: false,
      x: 0,
      y: 0,
      w: 0,
      h: 0,
      dirX: 1,
      dirY: 0,
      timer: 0,
      dur: PHYS.SLASH_DUR,
      angle: 0,
      hitIds: [],
      didPogo: false,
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

    // Visual effects & collectibles
    this.pulse = { active: false, empowered: false, x: 0, y: 0, r: 0, maxR: 230, alpha: 0 };
    this.pogoRings = [];
    this.orbs = [];
    this.particles = [];
    this.ripples = [];
    this.floatingBarks = [];

    // Contextual interaction, multi-line dialogue & proximity ambient speech bubble
    this.target = null;
    this.dialogue = null;
    this.ambientBubble = null;

    // Camera (critically smoothed with velocity look-ahead)
    this.cam = { x: 135, y: 470, lookX: 60 };
    this.zone = ZONES[0];

    // Input latches
    this.input = { left: false, right: false, up: false, down: false, jumpHeld: false };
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
    this.input.up = false;
    this.input.down = false;
    this.input.jumpHeld = false;
    this._prevJumpHeld = false;
  }

  /**
   * Opens a structured multi-line dialogue sequence and plays the first speaker's voice chirp.
   */
  _openDialogue(lines) {
    if (!lines || lines.length === 0) return;
    const first = lines[0];
    this.dialogue = {
      speaker: first.speaker,
      portrait: first.portrait || 'lore',
      voice: first.voice || 'hero',
      mood: first.mood || 'neutral',
      text: first.text,
      index: 0,
      total: lines.length,
      lines,
    };
    this._playVoice(first.voice);
  }

  /**
   * Steps to the next line in an active multi-line conversation, playing that line's voice chirp,
   * or closes the dialogue card cleanly after the final line.
   * Returns true if dialogue remains open, false if closed.
   */
  advanceDialogue() {
    if (!this.dialogue) return false;
    const nextIdx = this.dialogue.index + 1;
    if (nextIdx < this.dialogue.lines.length) {
      const line = this.dialogue.lines[nextIdx];
      this.dialogue.index = nextIdx;
      this.dialogue.speaker = line.speaker;
      this.dialogue.portrait = line.portrait || 'lore';
      this.dialogue.voice = line.voice || 'hero';
      this.dialogue.mood = line.mood || 'neutral';
      this.dialogue.text = line.text;
      this._playVoice(line.voice);
      return true;
    }
    this.dialogue = null;
    return false;
  }

  pressJump() {
    if (this.dialogue) {
      this.advanceDialogue();
      return;
    }
    if (this.mode !== 'play') return;
    this.p.jumpBuf = PHYS.JUMP_BUFFER;
    this.input.jumpHeld = true;
  }

  releaseJump() {
    this.input.jumpHeld = false;
    // Variable jump height (Silksong crisp short-hop feel)
    if (this.p.vy < -210 && this.p.dashTimer <= 0) {
      this.p.vy *= 0.50;
    }
  }

  pressDash() {
    if (this.dialogue) {
      this.advanceDialogue();
      return;
    }
    if (this.mode !== 'play' || !this.hasDash) return;
    this.p.dashBuf = PHYS.DASH_BUFFER;
  }

  /**
   * 4-way Hollow Knight Rune-Blade crescent slash (horizontal, upward, or downward pogo).
   * Pass explicit (dirX, dirY) or omit to read directional inputs + smart airborne auto-pogo assist.
   */
  pressAttack(dirX = 0, dirY = 0) {
    if (this.dialogue) {
      this.advanceDialogue();
      return false;
    }
    if (this.mode !== 'play') return false;
    const p = this.p;
    if (p.attackCd > 0) return false;

    let sx = Math.sign(dirX || 0);
    let sy = Math.sign(dirY || 0);

    if (sx === 0 && sy === 0) {
      sy = (this.input.down ? 1 : 0) - (this.input.up ? 1 : 0);
      sx = (this.input.right ? 1 : 0) - (this.input.left ? 1 : 0);
    }

    // Smart airborne auto-pogo: attacking while falling right above a pogoable target downward-pogos!
    if (!p.onFloor && sy === 0 && p.vy > -60 && this._hasPogoTargetBelow()) {
      sx = 0;
      sy = 1;
    }

    // Cannot downward slash while standing on solid ground
    if (sy > 0 && p.onFloor) {
      sy = 0;
    }

    if (sy !== 0) {
      sx = 0;
    } else {
      sx = sx !== 0 ? sx : p.face;
      p.face = sx;
    }

    p.attackCd = PHYS.SLASH_CD;
    p.expression = 'effort';
    p.exprTimer = 0.22;
    p.squashX = sy !== 0 ? 0.86 : 1.18;
    p.squashY = sy !== 0 ? 1.16 : 0.90;

    this.slash.active = true;
    this.slash.dirX = sx;
    this.slash.dirY = sy;
    this.slash.timer = PHYS.SLASH_DUR;
    this.slash.dur = PHYS.SLASH_DUR;
    this.slash.angle = sy < 0 ? -Math.PI * 0.5 : sy > 0 ? Math.PI * 0.5 : (sx > 0 ? 0 : Math.PI);
    this.slash.hitIds = [];
    this.slash.didPogo = false;
    this._positionSlashHitbox();

    this.onSound('slash', sy !== 0 ? 1.12 : 0.96 + Math.random() * 0.08);
    // Evaluate immediate overlap on swing frame for snappy zero-latency responsiveness
    this._checkSlashHits();
    return true;
  }

  /**
   * Focus Heal: spends 35 Rune-Spirit to restore +1 HP mask with a golden aura burst.
   */
  pressHeal() {
    if (this.dialogue) {
      this.advanceDialogue();
      return false;
    }
    if (this.mode !== 'play') return false;
    const p = this.p;
    if (p.spirit < PHYS.HEAL_COST || p.hp >= p.maxHp) return false;

    p.spirit = Math.max(0, p.spirit - PHYS.HEAL_COST);
    p.hp = Math.min(p.maxHp, p.hp + 1);
    p.healFlash = 0.55;
    p.expression = 'yay';
    p.exprTimer = 0.65;
    p.squashX = 0.86;
    p.squashY = 1.20;
    this.onSound('heal');
    this.onVibrate([15, 30, 22]);
    this._burst(p.x + PHYS.PW * 0.5, p.y + PHYS.PH * 0.5, '#ffe066', 18);
    this._spawnBark(p.x + PHYS.PW * 0.5, p.y - 18, '+1 Mask!');
    return true;
  }

  pressLantern() {
    if (this.dialogue) {
      this.advanceDialogue();
      return;
    }
    if (this.mode !== 'play') return;
    this.p.lanternRaise = 0.45;

    if (this.target) {
      this._spawnPulse(false);
      this._activateTarget(this.target);
      return;
    }

    // No target in range: unleash empowered Rune-Lantern Pulse if spirit >= 25 & enemies nearby,
    // otherwise cast a free warm cave-lighting lantern pulse.
    const empowered = this._tryEmpoweredLanternPulse();
    this._spawnPulse(empowered);
    if (!empowered) {
      this.onSound('lantern');
    }
  }

  teleportToZone(zoneId) {
    const z = ZONES.find((item) => item.id === zoneId);
    if (!z) return;
    if (zoneId === 'tingplass' || zoneId === 'storm' || zoneId === 'gildehall') {
      // Ensure player has Skjold-Dash when jumping ahead via Zone Select
      this.hasDash = true;
    }
    this.checkpoint = { x: z.spawn.x, y: z.spawn.y, id: `zone_${z.id}` };
    const varde = this.world.vardes.find((v) => v.zone === z.id);
    if (varde) varde.lit = true;
    this.respawnAtCheckpoint(true);
    this.mode = 'play';
  }

  respawnAtCheckpoint(silent = false) {
    const p = this.p;
    p.x = this.checkpoint.x;
    p.y = this.checkpoint.y;
    p.vx = 0;
    p.vy = 0;
    p.hp = p.maxHp;
    p.invuln = silent ? 0 : 0.8;
    p.hurtFlash = 0;
    p.healFlash = 0;
    p.dashTimer = 0;
    p.dashCd = 0;
    p.dashReady = true;
    p.attackCd = 0;
    p.airJumpsLeft = p.maxAirJumps;
    p.coyote = 0;
    p.jumpBuf = 0;
    p.wallDir = 0;
    p.squashX = 1;
    p.squashY = 1;
    p.expression = 'happy';
    p.exprTimer = 0;

    this.slash.active = false;
    this.slash.timer = 0;
    this.slash.hitIds = [];
    this.orbs = [];
    this.pogoRings = [];
    this.world.projectiles = [];
    this.dialogue = null;

    this._resetCloak();
    this.snute.x = p.x - 44 * p.face;
    this.snute.y = p.y + 26;
    this.snute.vx = 0;
    this.snute.vy = 0;

    // Restore cracking storm slabs cleanly & deactivate boss barrier if boss still stands
    for (const pl of this.world.platforms) {
      if (pl.kind === 'cracking') {
        pl.state = 'solid';
        pl.timer = 0;
      } else if (pl.kind === 'boss_barrier') {
        pl.active = false;
      }
    }

    // Reset regular enemies cleanly on respawn (retaining solved puzzles & abilities)
    this.world.enemies = createEnemiesData();

    // Reset boss fight cleanly if not yet defeated
    if (!this.world.boss.defeated) {
      this.world.boss = createBossData();
    }

    this.zone = getZoneAt(p.x + PHYS.PW * 0.5, p.y + PHYS.PH * 0.5);
    this.cam.x = p.x;
    this.cam.y = p.y - 40;
    if (!silent) {
      this.onSound('splash');
      this._burst(p.x + 17, p.y + 28, '#ffe082', 14);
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
    if (this.p.invuln > 0) this.p.invuln = Math.max(0, this.p.invuln - dt);
    if (this.p.hurtFlash > 0) this.p.hurtFlash = Math.max(0, this.p.hurtFlash - dt);
    if (this.p.healFlash > 0) this.p.healFlash = Math.max(0, this.p.healFlash - dt);
    if (this.p.windRingTimer > 0) this.p.windRingTimer = Math.max(0, this.p.windRingTimer - dt);
    if (this.p.attackCd > 0) this.p.attackCd = Math.max(0, this.p.attackCd - dt);
    if (this.p.exprTimer > 0) {
      this.p.exprTimer = Math.max(0, this.p.exprTimer - dt);
      if (this.p.exprTimer <= 0) this.p.expression = 'happy';
    }

    // Freeze character motion gently while reading comic dialogue
    const moveDir = this.dialogue ? 0 : (this.input.right ? 1 : 0) - (this.input.left ? 1 : 0);

    this._stepDynamicWorld(dt);
    this._stepPlayer(dt, moveDir);
    this._stepSlash(dt);
    this._stepEnemies(dt);
    this._stepBoss(dt);
    this._stepProjectiles(dt);
    this._stepHazards();
    this._stepOrbs(dt);
    this._stepCloak(dt);
    this._stepSnute(dt);
    this._stepGrass(dt);
    this._stepPulse(dt);
    this._stepParticles(dt);
    this._updateTarget();
    this._stepAmbientBubbles(dt);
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

    // Finale celebration timer -> show victory overlay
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

  // =========================================================================
  // PLAYER MOVEMENT & PHYSICS
  // =========================================================================

  _stepPlayer(dt, moveDir) {
    const p = this.p;
    if (p.jumpBuf > 0) p.jumpBuf = Math.max(0, p.jumpBuf - dt);
    if (p.dashBuf > 0) p.dashBuf = Math.max(0, p.dashBuf - dt);
    if (p.dashCd > 0) p.dashCd = Math.max(0, p.dashCd - dt);
    if (p.onFloor) {
      p.coyote = PHYS.COYOTE_TIME;
      p.dashReady = true;
      p.airJumpsLeft = p.maxAirJumps;
    } else {
      p.coyote = Math.max(0, p.coyote - dt);
    }

    if (moveDir !== 0 && p.dashTimer <= 0) {
      p.face = moveDir;
    }

    // Trigger Skjold-Dash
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

      // Jump execution: ground/coyote jump -> wall-jump -> Wind-Leap Double-Jump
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
          p.dashReady = true;
          p.airJumpsLeft = p.maxAirJumps;
          p.squashX = 0.78;
          p.squashY = 1.25;
          this.onSound('jump', 1.15);
          this._burst(p.x + (p.wallDir > 0 ? PHYS.PW : 0), p.y + PHYS.PH * 0.5, '#e8f5dc', 8);
        } else if (p.airJumpsLeft > 0) {
          // Wind-Leap Double-Jump (Ori/Hollow Knight crisp mid-air lift!)
          p.vy = PHYS.AIR_JUMP_VY;
          p.airJumpsLeft -= 1;
          p.jumpBuf = 0;
          p.windRingTimer = 0.28;
          p.squashX = 0.76;
          p.squashY = 1.28;
          p.expression = 'effort';
          p.exprTimer = 0.25;
          this.onSound('wind_jump');
          this.pogoRings.push({ x: p.x + PHYS.PW * 0.5, y: p.y + PHYS.PH, r: 8, maxR: 42, alpha: 0.9, color: '#9cf4ff' });
          this._burst(p.x + PHYS.PW * 0.5, p.y + PHYS.PH, '#a8f0ff', 10);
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
        // Smash brittle driftwood walls when Skjold-Dashing!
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
          if (pl.h >= 70 && pl.kind !== 'boss_barrier') p.wallDir = 1;
        } else if (p.vx < 0 && prevX >= pl.x + pl.w - 8) {
          p.x = pl.x + pl.w;
          p.vx = 0;
          if (pl.h >= 70 && pl.kind !== 'boss_barrier') p.wallDir = -1;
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

    // Check springy bounce shields / buoys / storm clouds
    if (p.vy >= 0) {
      for (const b of this.world.bouncers) {
        if (aabb(p.x, p.y, PHYS.PW, PHYS.PH, b.x, b.y, b.w, b.h) && prevY + PHYS.PH <= b.y + 22) {
          p.y = b.y - PHYS.PH;
          p.vy = b.vy;
          p.onFloor = false;
          p.dashReady = true;
          p.airJumpsLeft = p.maxAirJumps;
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
      p.airJumpsLeft = p.maxAirJumps;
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

    // Auto-light stone cairn checkpoints (Vardes) on pass + restore full HP!
    for (const v of this.world.vardes) {
      const dist = Math.hypot((p.x + PHYS.PW * 0.5) - v.x, (p.y + PHYS.PH) - v.y);
      if (dist < 62) {
        if (!v.lit) {
          v.lit = true;
          p.hp = p.maxHp;
          p.healFlash = 0.45;
          this.onSound('rune', 1.15);
          this._burst(v.x, v.y - 36, '#ffd257', 18);
          this._spawnBark(v.x, v.y - 68, 'Varde Lit! Full Health!');
        }
        this.checkpoint = { x: v.x - PHYS.PW * 0.5, y: v.y - PHYS.PH - 2, id: v.id };
      }
    }

    // Fall into deep fjord water -> splash & safe respawn at last lit Varde
    const inCave = p.x >= 1530 && p.x <= 3060 && p.y > 600;
    if (!inCave && p.y > WORLD.waterY + 12) {
      this._addRipple(p.x + PHYS.PW * 0.5, WORLD.waterY);
      this._burst(p.x + PHYS.PW * 0.5, WORLD.waterY, '#d8f6ff', 16);
      if (p.x > 4600 && p.x < 5550) {
        this._spawnBark(5050, 565, 'ACHOO! (Midgard-Morten sneezes!)');
      }
      this.respawnAtCheckpoint(false);
    } else if (p.y > WORLD.height + 60) {
      this.respawnAtCheckpoint(false);
    }
  }

  // =========================================================================
  // COMBAT: 4-WAY RUNE-BLADE SLASH, POGO, DAMAGE, SPIRIT ORBS & RUNE PULSE
  // =========================================================================

  _hasPogoTargetBelow() {
    const cx = this.p.x + PHYS.PW * 0.5;
    const footY = this.p.y + PHYS.PH;
    const maxDx = 58;
    const minDy = -8;
    const maxDy = 104;

    for (const node of this.world.pogoNodes) {
      const dx = Math.abs(node.x - cx);
      const dy = node.y - footY;
      if (dx <= maxDx + node.r * 0.5 && dy >= minDy && dy <= maxDy) return true;
    }
    for (const e of this.world.enemies) {
      if (!e.alive) continue;
      const dx = Math.abs((e.x + e.w * 0.5) - cx);
      const dy = (e.y + e.h * 0.35) - footY;
      if (dx <= maxDx + e.w * 0.35 && dy >= minDy && dy <= maxDy) return true;
    }
    const boss = this.world.boss;
    if (boss.active && !boss.defeated && boss.state !== 'intro') {
      const dx = Math.abs((boss.x + boss.w * 0.5) - cx);
      const dy = (boss.y + boss.h * 0.3) - footY;
      if (dx <= maxDx + boss.w * 0.45 && dy >= minDy && dy <= maxDy + 16) return true;
    }
    for (const hz of this.world.hazards) {
      const dx = Math.abs((hz.x + hz.w * 0.5) - cx);
      const dy = hz.y - footY;
      if (dx <= maxDx + hz.w * 0.4 && dy >= minDy && dy <= maxDy) return true;
    }
    for (const pr of this.world.projectiles) {
      if (!pr.pogoable) continue;
      const dx = Math.abs((pr.x + pr.w * 0.5) - cx);
      const dy = pr.y - footY;
      if (dx <= maxDx + pr.w * 0.4 && dy >= minDy && dy <= maxDy) return true;
    }
    return false;
  }

  _positionSlashHitbox() {
    const p = this.p;
    const s = this.slash;
    const cx = p.x + PHYS.PW * 0.5;
    const cy = p.y + PHYS.PH * 0.5;

    if (s.dirY < 0) {
      s.w = 58;
      s.h = 62;
      s.x = cx - s.w * 0.5;
      s.y = p.y - s.h + 12;
    } else if (s.dirY > 0) {
      s.w = 60;
      s.h = 64;
      s.x = cx - s.w * 0.5;
      s.y = p.y + PHYS.PH - 10;
    } else {
      s.w = 66;
      s.h = 48;
      s.x = s.dirX > 0 ? p.x + PHYS.PW - 6 : p.x - s.w + 6;
      s.y = cy - s.h * 0.5;
    }
  }

  _stepSlash(dt) {
    if (!this.slash.active) return;
    this.slash.timer -= dt;
    this._positionSlashHitbox();
    this._checkSlashHits();
    if (this.slash.timer <= 0) {
      this.slash.active = false;
      this.slash.timer = 0;
    }
  }

  _checkSlashHits() {
    const s = this.slash;
    if (!s.active) return;
    const p = this.p;
    const pcx = p.x + PHYS.PW * 0.5;

    // 1. Enemies
    for (const e of this.world.enemies) {
      if (!e.alive || s.hitIds.includes(e.id)) continue;
      if (!aabb(s.x, s.y, s.w, s.h, e.x, e.y, e.w, e.h)) continue;
      s.hitIds.push(e.id);

      // Shield Draugr blocks frontal horizontal slashes unless stunned!
      const fromFront = (pcx - (e.x + e.w * 0.5)) * e.face > 0;
      if (e.shielded && e.stunTimer <= 0 && s.dirY === 0 && fromFront) {
        e.clankTimer = 0.28;
        p.vx = -s.dirX * 165;
        this.hitstop = this.reducedMotion ? 0 : 0.025;
        this.shake = this.reducedMotion ? 0 : 2.5;
        this.onSound('clank');
        this.onVibrate(16);
        this._burst(e.x + (e.face > 0 ? e.w : 0), e.y + e.h * 0.45, '#e8f4ff', 10);
        this._spawnBark(e.x + e.w * 0.5, e.y - 14, 'CLANK!');
        continue;
      }

      e.hp -= 1;
      e.hitFlash = 0.20;
      p.spirit = Math.min(p.maxSpirit, p.spirit + PHYS.SPIRIT_PER_HIT);
      this.hitstop = this.reducedMotion ? 0 : 0.035;
      this.shake = this.reducedMotion ? 0 : 4.0;

      // Knockback enemy
      const kbDir = s.dirX !== 0 ? s.dirX : Math.sign((e.x + e.w * 0.5) - pcx || p.face);
      e.vx = kbDir * (e.type === 'brute' ? 140 : 220);
      if (e.type === 'crawler' || e.type === 'brute') {
        e.vy = -135;
      }

      if (s.dirY > 0 && !s.didPogo) {
        this._triggerPogo(e.x + e.w * 0.5, e.y + 4);
      } else {
        this.onSound('hit');
        this.onVibrate(20);
      }

      this._burst(e.x + e.w * 0.5, e.y + e.h * 0.5, '#fff0b3', 10);

      if (e.hp <= 0) {
        e.alive = false;
        this.onSound('enemy_die');
        this._burst(e.x + e.w * 0.5, e.y + e.h * 0.5, e.type === 'jelly' ? '#7ee8ff' : '#ffd257', 20);
        this._spawnOrbs(e.x + e.w * 0.5, e.y + e.h * 0.5, e.shardDrop);
      }
    }

    // 2. Boss: Jarl Skallagrim
    const boss = this.world.boss;
    if (boss.active && !boss.defeated && boss.state !== 'intro' && !s.hitIds.includes(boss.id)) {
      if (aabb(s.x, s.y, s.w, s.h, boss.x, boss.y, boss.w, boss.h)) {
        s.hitIds.push(boss.id);
        this._damageBoss(1, s.dirY > 0);
      }
    }

    // 3. Ori-style Spirit Lantern Crystals (pogoNodes)
    for (const node of this.world.pogoNodes) {
      if (s.hitIds.includes(node.id)) continue;
      const nr = node.r + 6;
      if (!aabb(s.x, s.y, s.w, s.h, node.x - nr, node.y - nr, nr * 2, nr * 2)) continue;
      s.hitIds.push(node.id);
      node.hitTimer = 0.38;

      if (s.dirY > 0 && !s.didPogo) {
        this._triggerPogo(node.x, node.y);
      } else {
        this.onSound('pogo', 1.2);
        this.pogoRings.push({ x: node.x, y: node.y, r: 8, maxR: 44, alpha: 0.9, color: '#8ef5ff' });
        this._burst(node.x, node.y, '#9cf4ff', 10);
      }

      if (node.orbCd <= 0) {
        node.orbCd = 4.5;
        this._spawnOrbs(node.x, node.y, 1);
      }
    }

    // 4. Downward Pogo off Spike/Thorn Hazards!
    if (s.dirY > 0 && !s.didPogo) {
      for (const hz of this.world.hazards) {
        if (s.hitIds.includes(hz.id)) continue;
        if (aabb(s.x, s.y, s.w, s.h, hz.x, hz.y, hz.w, hz.h)) {
          s.hitIds.push(hz.id);
          this._triggerPogo(pcx, hz.y);
          break;
        }
      }
    }

    // 5. Downward Pogo off Boss Shockwaves!
    if (s.dirY > 0 && !s.didPogo) {
      for (const pr of this.world.projectiles) {
        if (!pr.pogoable || s.hitIds.includes(pr.id)) continue;
        if (aabb(s.x, s.y, s.w, s.h, pr.x, pr.y, pr.w, pr.h)) {
          s.hitIds.push(pr.id);
          this._triggerPogo(pr.x + pr.w * 0.5, pr.y);
          break;
        }
      }
    }

    // 6. Slashing glowing Lore Crystal stones pops bonus Spirit Shards!
    for (const inter of this.world.interactables) {
      if (inter.type !== 'fact' || inter.crystalHit || s.hitIds.includes(inter.id)) continue;
      if (aabb(s.x, s.y, s.w, s.h, inter.x - 24, inter.y - 56, 48, 56)) {
        s.hitIds.push(inter.id);
        inter.crystalHit = true;
        this.onSound('rune', 1.35);
        this._burst(inter.x, inter.y - 32, '#9cf4ff', 14);
        this._spawnOrbs(inter.x, inter.y - 32, 2);
      }
    }
  }

  _triggerPogo(fx, fy) {
    const p = this.p;
    this.slash.didPogo = true;
    p.vy = PHYS.POGO_VY;
    p.onFloor = false;
    p.airJumpsLeft = p.maxAirJumps;
    p.dashReady = true;
    p.squashX = 0.74;
    p.squashY = 1.32;
    p.expression = 'wow';
    p.exprTimer = 0.28;
    this.hitstop = this.reducedMotion ? 0 : 0.035;
    this.shake = this.reducedMotion ? 0 : 3.5;
    this.onSound('pogo');
    this.onVibrate(18);
    this.pogoRings.push({ x: fx, y: fy, r: 8, maxR: 52, alpha: 1.0, color: '#ffe57a' });
    this._burst(fx, fy, '#9cf4ff', 12);
  }

  _damageBoss(amount, isPogo) {
    const boss = this.world.boss;
    const p = this.p;
    boss.hp = Math.max(0, boss.hp - amount);
    boss.hitFlash = 0.18;
    p.spirit = Math.min(p.maxSpirit, p.spirit + PHYS.SPIRIT_PER_HIT);
    this.hitstop = this.reducedMotion ? 0 : 0.035;
    this.shake = this.reducedMotion ? 0 : 4.5;

    if (isPogo && !this.slash.didPogo) {
      this._triggerPogo(boss.x + boss.w * 0.5, boss.y + 6);
    } else {
      this.onSound('hit', 0.86);
      this.onVibrate(24);
    }
    this._burst(boss.x + boss.w * 0.5, boss.y + boss.h * 0.4, '#ffd966', 14);

    // Phase 2 transition below 50% HP
    if (boss.hp > 0 && boss.hp <= Math.floor(boss.maxHp * 0.5) && boss.phase === 1) {
      boss.phase = 2;
      boss.phaseFlash = 1.4;
      this.shake = this.reducedMotion ? 0 : 9.0;
      this.lightningFlash = this.reducedMotion ? 0 : 0.55;
      this.onSound('boss_roar', 1.15);
      this._burst(boss.x + boss.w * 0.5, boss.y + boss.h * 0.5, '#7ef0ff', 28);
      this._spawnBark(boss.x + boss.w * 0.5, boss.y - 24, 'STORM FURY!');
    }

    // Boss Defeated!
    if (boss.hp <= 0) {
      boss.defeated = true;
      boss.active = false;
      boss.state = 'defeated';
      this.solved.boss_skallagrim = true;
      this.world.projectiles = [];
      const barrier = this.world.platforms.find((pl) => pl.id === 'boss_barrier');
      if (barrier) barrier.active = false;
      this.hitstop = this.reducedMotion ? 0 : 0.09;
      this.shake = this.reducedMotion ? 0 : 12.0;
      this.onSound('boss_roar', 0.78);
      this.onSound('rune', 1.4);
      this.onVibrate([50, 50, 90]);
      this._burst(boss.x + boss.w * 0.5, boss.y + boss.h * 0.5, '#ffd452', 42);
      this._burst(boss.x + boss.w * 0.5, boss.y + boss.h * 0.5, '#7ef0ff', 24);
      this._spawnOrbs(boss.x + boss.w * 0.5, boss.y + boss.h * 0.4, 10);
      this._spawnBark(boss.x + boss.w * 0.5, boss.y - 34, 'JARL SKALLAGRIM VANQUISHED! SOUND THE LUR!');
    }
  }

  _tryEmpoweredLanternPulse() {
    const p = this.p;
    if (p.spirit < PHYS.PULSE_COST) return false;
    const pcx = p.x + PHYS.PW * 0.5;
    const pcy = p.y + PHYS.PH * 0.5;
    const radius = 225;

    let affected = false;
    for (const e of this.world.enemies) {
      if (!e.alive) continue;
      const ecx = e.x + e.w * 0.5;
      const ecy = e.y + e.h * 0.5;
      if (Math.hypot(ecx - pcx, ecy - pcy) <= radius) {
        affected = true;
        e.stunTimer = 2.2;
        e.state = 'stunned';
        e.stateTimer = 2.2;
        e.hitFlash = 0.25;
        e.hp -= 1;
        const dir = Math.sign(ecx - pcx || p.face);
        e.vx = dir * 270;
        if (e.type === 'crawler' || e.type === 'brute') e.vy = -160;
        this._burst(ecx, ecy, '#ffe066', 12);
        if (e.hp <= 0) {
          e.alive = false;
          this.onSound('enemy_die');
          this._spawnOrbs(ecx, ecy, e.shardDrop);
        }
      }
    }

    const boss = this.world.boss;
    if (boss.active && !boss.defeated && boss.state !== 'intro') {
      const bcx = boss.x + boss.w * 0.5;
      const bcy = boss.y + boss.h * 0.5;
      if (Math.hypot(bcx - pcx, bcy - pcy) <= radius + 20) {
        affected = true;
        this._damageBoss(1, false);
      }
    }

    if (affected) {
      p.spirit = Math.max(0, p.spirit - PHYS.PULSE_COST);
      this.shake = this.reducedMotion ? 0 : 6.0;
      this.onSound('rune', 1.25);
      this.onVibrate(30);
      this._spawnBark(pcx, p.y - 22, 'RUNE PULSE!');
    }
    return affected;
  }

  _damagePlayer(amount, sourceX) {
    const p = this.p;
    if (p.invuln > 0 || this.mode !== 'play') return;

    p.hp = Math.max(0, p.hp - amount);
    p.invuln = PHYS.INVULN_DUR;
    p.hurtFlash = 0.36;
    p.dashTimer = 0;
    p.expression = 'hurt';
    p.exprTimer = 0.45;
    p.squashX = 1.26;
    p.squashY = 0.78;

    const pcx = p.x + PHYS.PW * 0.5;
    const kbDir = Math.sign(pcx - sourceX || -p.face);
    p.vx = kbDir * 255;
    p.vy = -290;
    p.onFloor = false;

    this.hitstop = this.reducedMotion ? 0 : 0.055;
    this.shake = this.reducedMotion ? 0 : 7.5;
    this.onSound('hurt');
    this.onVibrate(45);
    this._burst(pcx, p.y + PHYS.PH * 0.5, '#ff595e', 16);

    if (p.hp <= 0) {
      this._spawnBark(pcx, p.y - 20, 'Fallen! Rising at the Varde...');
      this.respawnAtCheckpoint(false);
    }
  }

  _spawnOrbs(x, y, count) {
    for (let i = 0; i < count; i++) {
      const spread = (i - (count - 1) * 0.5) * 42 + (Math.random() - 0.5) * 28;
      this.orbs.push({
        id: `orb_${this._nextUid++}`,
        x,
        y,
        vx: spread,
        vy: -180 - Math.random() * 110,
        r: 6,
        life: 14,
        age: 0,
        magnet: false,
        value: 1,
        spiritValue: PHYS.SPIRIT_PER_ORB,
      });
    }
  }

  _stepOrbs(dt) {
    const pcx = this.p.x + PHYS.PW * 0.5;
    const pcy = this.p.y + PHYS.PH * 0.5;

    for (let i = this.orbs.length - 1; i >= 0; i--) {
      const o = this.orbs[i];
      o.age += dt;
      o.life -= dt;
      if (o.life <= 0) {
        this.orbs.splice(i, 1);
        continue;
      }

      const dx = pcx - o.x;
      const dy = pcy - o.y;
      const dist = Math.hypot(dx, dy) || 0.001;

      if (o.age >= 0.32 && (dist < 240 || (o.age >= 0.75 && dist < 380))) {
        o.magnet = true;
      }

      if (o.magnet) {
        const pull = Math.min(720, 320 + o.age * 360);
        o.vx = approach(o.vx, (dx / dist) * pull, 1900 * dt);
        o.vy = approach(o.vy, (dy / dist) * pull, 1900 * dt);
      } else {
        o.vx *= Math.pow(0.18, dt);
        o.vy = Math.min(180, o.vy + 420 * dt);
      }

      o.x += o.vx * dt;
      o.y += o.vy * dt;

      if (o.age >= 0.16 && dist < 30) {
        this.shards += o.value;
        this.p.spirit = Math.min(this.p.maxSpirit, this.p.spirit + o.spiritValue);
        this.onSound('orb', 0.92 + Math.random() * 0.28);
        this._burst(o.x, o.y, '#9cf4ff', 5);
        this.orbs.splice(i, 1);
      }
    }
  }

  // =========================================================================
  // ENEMIES (4 DISTINCT TYPES) & HAZARDS
  // =========================================================================

  _stepEnemies(dt) {
    const p = this.p;
    const pcx = p.x + PHYS.PW * 0.5;
    const pcy = p.y + PHYS.PH * 0.5;

    for (const e of this.world.enemies) {
      if (!e.alive) continue;
      e.animPhase += dt * 6.5;
      if (e.hitFlash > 0) e.hitFlash = Math.max(0, e.hitFlash - dt);
      if (e.clankTimer > 0) e.clankTimer = Math.max(0, e.clankTimer - dt);
      if (e.attackCd > 0) e.attackCd = Math.max(0, e.attackCd - dt);

      const ecx = e.x + e.w * 0.5;
      const ecy = e.y + e.h * 0.5;
      const dx = pcx - ecx;
      const dy = pcy - ecy;
      const distX = Math.abs(dx);
      const distY = Math.abs(dy);

      if (e.stunTimer > 0) {
        e.stunTimer = Math.max(0, e.stunTimer - dt);
        e.vx = approach(e.vx, 0, 700 * dt);
        if (e.type === 'crawler' || e.type === 'brute') {
          e.vy = Math.min(PHYS.MAX_FALL, e.vy + PHYS.GRAVITY * dt);
          e.y = Math.min(e.spawnY, e.y + e.vy * dt);
          if (e.y >= e.spawnY) e.vy = 0;
        }
        e.x = clampVal(e.x + e.vx * dt, e.patrolMin, e.patrolMax);
        if (e.stunTimer <= 0) {
          e.state = 'patrol';
          e.stateTimer = 0;
        }
        continue;
      }

      // Skip AI aggression while player reads dialogue
      const canAggro = !this.dialogue;

      if (e.type === 'crawler') {
        this._stepCrawler(e, dt, dx, distX, distY, canAggro);
      } else if (e.type === 'raven') {
        this._stepRaven(e, dt, pcx, pcy, dx, dy, distX, distY, canAggro);
      } else if (e.type === 'brute') {
        this._stepBrute(e, dt, dx, distX, distY, canAggro);
      } else if (e.type === 'jelly') {
        this._stepJelly(e, dt, distX, distY, canAggro);
      }

      // Contact damage (Skjold-Dash cleanly phases through enemy bodies so you can dash behind Shield Draugr!)
      if (!this.dialogue && p.dashTimer <= 0 && aabb(p.x + 3, p.y + 4, PHYS.PW - 6, PHYS.PH - 6, e.x + 3, e.y + 3, e.w - 6, e.h - 6)) {
        this._damagePlayer(1, ecx);
      }
    }
  }

  _stepCrawler(e, dt, dx, distX, distY, canAggro) {
    if (e.state === 'patrol') {
      e.vx = approach(e.vx, e.face * 74, 520 * dt);
      e.x += e.vx * dt;
      if (e.x <= e.patrolMin) { e.x = e.patrolMin; e.face = 1; }
      if (e.x >= e.patrolMax) { e.x = e.patrolMax; e.face = -1; }
      if (canAggro && e.attackCd <= 0 && distX < 175 && distY < 75) {
        e.state = 'telegraph';
        e.stateTimer = 0.42;
        e.face = Math.sign(dx || e.face);
        e.vx = 0;
      }
    } else if (e.state === 'telegraph') {
      e.stateTimer -= dt;
      e.vx = approach(e.vx, 0, 900 * dt);
      if (e.stateTimer <= 0) {
        e.state = 'attack';
        e.stateTimer = 0.52;
        e.vx = e.face * 215;
        e.vy = -275;
      }
    } else if (e.state === 'attack') {
      e.stateTimer -= dt;
      e.x = clampVal(e.x + e.vx * dt, e.patrolMin - 16, e.patrolMax + 16);
      if (e.stateTimer <= 0 && e.y >= e.spawnY - 1) {
        e.state = 'recover';
        e.stateTimer = 0.45;
        e.attackCd = 1.2;
      }
    } else if (e.state === 'recover') {
      e.stateTimer -= dt;
      e.vx = approach(e.vx, 0, 800 * dt);
      if (e.stateTimer <= 0) e.state = 'patrol';
    }

    e.vy = Math.min(PHYS.MAX_FALL, e.vy + PHYS.GRAVITY * dt);
    e.y += e.vy * dt;
    if (e.y >= e.spawnY) {
      e.y = e.spawnY;
      e.vy = 0;
    }
  }

  _stepRaven(e, dt, pcx, pcy, dx, dy, distX, distY, canAggro) {
    if (e.state === 'patrol') {
      e.vx = approach(e.vx, e.face * 86, 400 * dt);
      e.x += e.vx * dt;
      e.y = e.homeY + Math.sin(e.animPhase * 0.7) * 14;
      if (e.x <= e.patrolMin) { e.x = e.patrolMin; e.face = 1; }
      if (e.x >= e.patrolMax) { e.x = e.patrolMax; e.face = -1; }
      if (canAggro && e.attackCd <= 0 && distX < 260 && dy > -20 && distY < 240) {
        e.state = 'telegraph';
        e.stateTimer = 0.48;
        e.face = Math.sign(dx || e.face);
        e.targetX = pcx - e.w * 0.5;
        e.targetY = pcy - e.h * 0.5;
        e.vx = 0;
        e.vy = 0;
      }
    } else if (e.state === 'telegraph') {
      e.stateTimer -= dt;
      e.y -= dt * 28; // Slight dramatic rise before crimson-eye swoop
      if (e.stateTimer <= 0) {
        e.state = 'attack';
        e.stateTimer = 0.65;
        const ddx = e.targetX - e.x;
        const ddy = e.targetY - e.y;
        const d = Math.hypot(ddx, ddy) || 1;
        e.vx = (ddx / d) * 320;
        e.vy = (ddy / d) * 320;
      }
    } else if (e.state === 'attack') {
      e.stateTimer -= dt;
      e.x += e.vx * dt;
      e.y += e.vy * dt;
      if (e.stateTimer <= 0) {
        e.state = 'recover';
        e.stateTimer = 0.95;
        e.attackCd = 1.6;
      }
    } else if (e.state === 'recover') {
      e.stateTimer -= dt;
      const hx = clampVal(e.x, e.patrolMin, e.patrolMax);
      e.x += (hx - e.x) * Math.min(1, dt * 3.5);
      e.y += (e.homeY - e.y) * Math.min(1, dt * 3.8);
      if (e.stateTimer <= 0) e.state = 'patrol';
    }
  }

  _stepBrute(e, dt, dx, distX, distY, canAggro) {
    if (e.state === 'patrol') {
      e.vx = approach(e.vx, e.face * 58, 420 * dt);
      e.x += e.vx * dt;
      if (e.x <= e.patrolMin) { e.x = e.patrolMin; e.face = 1; }
      if (e.x >= e.patrolMax) { e.x = e.patrolMax; e.face = -1; }
      if (canAggro && e.attackCd <= 0 && distX < 150 && distY < 75) {
        e.state = 'telegraph';
        e.stateTimer = 0.56;
        e.face = Math.sign(dx || e.face);
        e.vx = 0;
      }
    } else if (e.state === 'telegraph') {
      e.stateTimer -= dt;
      e.vx = approach(e.vx, 0, 800 * dt);
      if (e.stateTimer <= 0) {
        e.state = 'attack';
        e.stateTimer = 0.36;
        e.vx = e.face * 205;
      }
    } else if (e.state === 'attack') {
      e.stateTimer -= dt;
      e.x = clampVal(e.x + e.vx * dt, e.patrolMin, e.patrolMax);
      if (e.stateTimer <= 0) {
        e.state = 'recover';
        e.stateTimer = 0.68;
        e.attackCd = 1.3;
      }
    } else if (e.state === 'recover') {
      e.stateTimer -= dt;
      e.vx = approach(e.vx, 0, 900 * dt);
      if (e.stateTimer <= 0) e.state = 'patrol';
    }

    e.vy = Math.min(PHYS.MAX_FALL, e.vy + PHYS.GRAVITY * dt);
    e.y += e.vy * dt;
    if (e.y >= e.spawnY) {
      e.y = e.spawnY;
      e.vy = 0;
    }
  }

  _stepJelly(e, dt, distX, distY, canAggro) {
    if (e.state === 'patrol') {
      e.vx = approach(e.vx, e.face * 42, 260 * dt);
      e.x += e.vx * dt;
      e.y = e.homeY + Math.sin(e.animPhase * 0.55) * 16;
      if (e.x <= e.patrolMin) { e.x = e.patrolMin; e.face = 1; }
      if (e.x >= e.patrolMax) { e.x = e.patrolMax; e.face = -1; }
      if (canAggro && e.attackCd <= 0 && distX < 185 && distY < 165) {
        e.state = 'telegraph';
        e.stateTimer = 0.55;
        e.vx = 0;
      }
    } else if (e.state === 'telegraph') {
      e.stateTimer -= dt;
      e.y = e.homeY + Math.sin(e.animPhase * 2.2) * 4;
      if (e.stateTimer <= 0) {
        e.state = 'attack';
        e.stateTimer = 0.34;
        this._burst(e.x + e.w * 0.5, e.y + e.h * 0.5, '#8ef5ff', 8);
      }
    } else if (e.state === 'attack') {
      e.stateTimer -= dt;
      // Crackling storm aura radius during attack burst
      const pcx = this.p.x + PHYS.PW * 0.5;
      const pcy = this.p.y + PHYS.PH * 0.5;
      if (this.p.dashTimer <= 0 && Math.hypot(pcx - (e.x + e.w * 0.5), pcy - (e.y + e.h * 0.5)) < 46) {
        this._damagePlayer(1, e.x + e.w * 0.5);
      }
      if (e.stateTimer <= 0) {
        e.state = 'patrol';
        e.attackCd = 2.6;
      }
    }
  }

  _stepHazards() {
    if (this.dialogue) return;
    const p = this.p;
    for (const hz of this.world.hazards) {
      if (aabb(p.x + 5, p.y + 8, PHYS.PW - 10, PHYS.PH - 8, hz.x + 3, hz.y + 3, hz.w - 6, hz.h - 3)) {
        this._damagePlayer(1, hz.x + hz.w * 0.5);
        break;
      }
    }
  }

  // =========================================================================
  // ZONE 5 BOSS FIGHT: JARL SKALLAGRIM, THE STORM DRAUGR
  // =========================================================================

  _stepBoss(dt) {
    const boss = this.world.boss;
    if (boss.defeated) return;

    boss.animPhase += dt * (boss.phase === 2 ? 8.5 : 5.5);
    if (boss.hitFlash > 0) boss.hitFlash = Math.max(0, boss.hitFlash - dt);
    if (boss.phaseFlash > 0) boss.phaseFlash = Math.max(0, boss.phaseFlash - dt);

    const p = this.p;
    const pcx = p.x + PHYS.PW * 0.5;
    const bcx = boss.x + boss.w * 0.5;

    // Activate Boss Arena cleanly when Tore enters the Great Mead Hall (x >= 5856)
    if (!boss.active) {
      if (p.x >= boss.arenaTriggerX && this.zone.id === 'gildehall' && !this.dialogue) {
        boss.active = true;
        boss.state = 'intro';
        boss.stateTimer = 1.05;
        boss.face = -1;
        const barrier = this.world.platforms.find((pl) => pl.id === 'boss_barrier');
        if (barrier) barrier.active = true;
        this.shake = this.reducedMotion ? 0 : 7.5;
        this.onSound('boss_roar');
        this._playVoice('boss');
        this._burst(bcx, boss.y + boss.h * 0.4, '#7ef0ff', 24);
        this._spawnBark(bcx, boss.y - 30, 'JARL SKALLAGRIM AWAKENS!');
      }
      return;
    }

    const p2 = boss.phase === 2;

    if (boss.state === 'intro') {
      boss.stateTimer -= dt;
      if (boss.stateTimer <= 0) {
        boss.state = 'stalk';
        boss.stateTimer = 0.65;
      }
    } else if (boss.state === 'stalk') {
      boss.stateTimer -= dt;
      boss.face = Math.sign(pcx - bcx || boss.face);
      boss.vx = approach(boss.vx, boss.face * (p2 ? 145 : 105), 600 * dt);
      boss.x = clampVal(boss.x + boss.vx * dt, boss.arenaMinX, boss.arenaMaxX);

      if (boss.stateTimer <= 0) {
        const pattern = p2 ? ['leap_slam', 'charge', 'storm_call'] : ['leap_slam', 'charge'];
        boss.nextAttack = pattern[boss.attackIndex % pattern.length];
        boss.attackIndex += 1;
        boss.state = 'telegraph';
        boss.stateTimer = p2 ? 0.48 : 0.64;
        boss.vx = 0;
        boss.didSlam = false;
        boss.stormBoltsSpawned = false;
        this._playVoice('boss');
      }
    } else if (boss.state === 'telegraph') {
      boss.stateTimer -= dt;
      boss.face = Math.sign(pcx - bcx || boss.face);
      if (boss.stateTimer <= 0) {
        if (boss.nextAttack === 'leap_slam') {
          boss.state = 'leap_slam';
          boss.stateTimer = 1.4;
          const jumpTime = 0.85;
          boss.vx = clampVal((pcx - bcx) / jumpTime, -340, 340);
          boss.vy = p2 ? -680 : -640;
          boss.onFloor = false;
          this.onSound('jump', 0.68);
        } else if (boss.nextAttack === 'charge') {
          boss.state = 'charge';
          boss.stateTimer = p2 ? 0.78 : 0.88;
          boss.vx = boss.face * (p2 ? 460 : 385);
          this.onSound('boss_roar', 1.25);
        } else if (boss.nextAttack === 'storm_call') {
          boss.state = 'storm_call';
          boss.stateTimer = 0.95;
          boss.vx = 0;
          this._spawnStormBolts();
        }
      }
    } else if (boss.state === 'leap_slam') {
      boss.stateTimer -= dt;
      boss.x = clampVal(boss.x + boss.vx * dt, boss.arenaMinX, boss.arenaMaxX);
      boss.vy = Math.min(PHYS.MAX_FALL * 1.2, boss.vy + PHYS.GRAVITY * dt);
      boss.y += boss.vy * dt;

      if (boss.y + boss.h >= boss.floorY) {
        boss.y = boss.floorY - boss.h;
        boss.vy = 0;
        boss.vx = 0;
        boss.onFloor = true;
        if (!boss.didSlam) {
          boss.didSlam = true;
          this.shake = this.reducedMotion ? 0 : 9.0;
          this.onSound('smash', 0.85);
          this._burst(boss.x + boss.w * 0.5, boss.floorY - 6, '#ffd257', 22);
          const swSpeed = p2 ? 360 : 300;
          this.world.projectiles.push(
            {
              id: `sw_${this._nextUid++}`,
              kind: 'shockwave',
              x: boss.x - 16,
              y: boss.floorY - 28,
              w: 34,
              h: 28,
              vx: -swSpeed,
              vy: 0,
              life: 2.2,
              maxLife: 2.2,
              pogoable: true,
            },
            {
              id: `sw_${this._nextUid++}`,
              kind: 'shockwave',
              x: boss.x + boss.w - 18,
              y: boss.floorY - 28,
              w: 34,
              h: 28,
              vx: swSpeed,
              vy: 0,
              life: 2.2,
              maxLife: 2.2,
              pogoable: true,
            },
          );
          boss.state = 'recover';
          boss.stateTimer = p2 ? 0.58 : 0.78;
        }
      }
    } else if (boss.state === 'charge') {
      boss.stateTimer -= dt;
      boss.x += boss.vx * dt;
      if (boss.x <= boss.arenaMinX || boss.x >= boss.arenaMaxX) {
        boss.x = clampVal(boss.x, boss.arenaMinX, boss.arenaMaxX);
        boss.vx = 0;
        this.shake = this.reducedMotion ? 0 : 6.0;
        this.onSound('smash', 1.05);
        this._burst(boss.x + boss.w * 0.5, boss.y + boss.h * 0.5, '#d8e4ff', 14);
        boss.state = 'recover';
        boss.stateTimer = p2 ? 0.58 : 0.80;
      } else if (boss.stateTimer <= 0) {
        boss.vx = 0;
        boss.state = 'recover';
        boss.stateTimer = p2 ? 0.55 : 0.76;
      }
    } else if (boss.state === 'storm_call') {
      boss.stateTimer -= dt;
      if (boss.stateTimer <= 0) {
        boss.state = 'recover';
        boss.stateTimer = 0.65;
      }
    } else if (boss.state === 'recover') {
      boss.stateTimer -= dt;
      boss.vx = approach(boss.vx, 0, 900 * dt);
      if (boss.stateTimer <= 0) {
        boss.state = 'stalk';
        boss.stateTimer = p2 ? 0.42 : 0.65;
        boss.nextAttack = null;
      }
    }

    // Ensure boss stays grounded when not leaping
    if (boss.state !== 'leap_slam') {
      boss.y = boss.floorY - boss.h;
      boss.onFloor = true;
    }

    // Contact damage with Jarl Skallagrim (allow Skjold-Dash phase-through during stalk/recover, not charge!)
    const canPhaseBoss = p.dashTimer > 0 && boss.state !== 'charge';
    if (
      boss.state !== 'intro' &&
      !canPhaseBoss &&
      aabb(p.x + 4, p.y + 4, PHYS.PW - 8, PHYS.PH - 8, boss.x + 6, boss.y + 8, boss.w - 12, boss.h - 8)
    ) {
      this._damagePlayer(1, boss.x + boss.w * 0.5);
    }
  }

  _spawnStormBolts() {
    const boss = this.world.boss;
    const pcx = this.p.x + PHYS.PW * 0.5;
    const xs = [clampVal(pcx, boss.arenaMinX + 30, boss.arenaMaxX - 30)];
    const flank = pcx > 6150 ? pcx - 155 : pcx + 155;
    xs.push(clampVal(flank, boss.arenaMinX + 30, boss.arenaMaxX - 30));

    for (const bx of xs) {
      this.world.projectiles.push({
        id: `bolt_${this._nextUid++}`,
        kind: 'lightning',
        x: bx - 19,
        y: 120,
        w: 38,
        h: boss.floorY - 120,
        vx: 0,
        vy: 0,
        telegraph: 0.72,
        active: false,
        life: 1.02,
        maxLife: 1.02,
        pogoable: false,
      });
    }
    this.onSound('rune', 1.45);
  }

  _stepProjectiles(dt) {
    const p = this.p;
    for (let i = this.world.projectiles.length - 1; i >= 0; i--) {
      const pr = this.world.projectiles[i];
      pr.life -= dt;
      if (pr.life <= 0) {
        this.world.projectiles.splice(i, 1);
        continue;
      }

      if (pr.kind === 'shockwave') {
        pr.x += pr.vx * dt;
        if (pr.x < 5830 || pr.x > 6520) {
          this.world.projectiles.splice(i, 1);
          continue;
        }
        if (aabb(p.x + 4, p.y + 6, PHYS.PW - 8, PHYS.PH - 6, pr.x + 3, pr.y + 4, pr.w - 6, pr.h - 4)) {
          this._damagePlayer(1, pr.x + pr.w * 0.5);
        }
      } else if (pr.kind === 'lightning') {
        if (pr.telegraph > 0) {
          pr.telegraph = Math.max(0, pr.telegraph - dt);
          if (pr.telegraph <= 0) {
            pr.active = true;
            this.lightningFlash = this.reducedMotion ? 0 : 0.45;
            this.shake = this.reducedMotion ? 0 : 5.5;
            this.onSound('lightning');
            this._burst(pr.x + pr.w * 0.5, pr.y + pr.h - 8, '#a6f4ff', 16);
          }
        }
        if (pr.active && aabb(p.x + 4, p.y + 4, PHYS.PW - 8, PHYS.PH - 8, pr.x + 4, pr.y, pr.w - 8, pr.h)) {
          this._damagePlayer(1, pr.x + pr.w * 0.5);
        }
      }
    }
  }

  // =========================================================================
  // DYNAMIC WORLD, INTERACTABLES & PROXIMITY SPEECH BUBBLES
  // =========================================================================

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

    for (const node of this.world.pogoNodes) {
      if (node.hitTimer > 0) node.hitTimer = Math.max(0, node.hitTimer - dt);
      if (node.orbCd > 0) node.orbCd = Math.max(0, node.orbCd - dt);
    }
  }

  _isSolid(pl) {
    if (pl.kind === 'brittle' && pl.broken) return false;
    if (pl.kind === 'drawbridge' && pl.progress < 0.72) return false;
    if (pl.kind === 'cracking' && pl.state === 'gone') return false;
    if (pl.kind === 'boss_barrier' && !pl.active) return false;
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
      if (inter.type === 'lur' && (this.finaleTriggered || !this.world.boss.defeated)) continue;
      const d = Math.hypot(cx - inter.x, cy - (inter.y - 26));
      if (d <= inter.r && d < bestD) {
        bestD = d;
        best = inter;
      }
    }

    // Allow resting at a nearby Varde bonfire if no higher-priority target is closer & player is injured
    if (!best && this.p.hp < this.p.maxHp) {
      for (const v of this.world.vardes) {
        const d = Math.hypot(cx - v.x, cy - (v.y - 26));
        if (d <= 78 && d < bestD) {
          bestD = d;
          best = {
            id: v.id,
            type: 'varde',
            x: v.x,
            y: v.y,
            vardeRef: v,
            prompt: v.lit ? 'Rest at Varde (Full Health)' : 'Light Varde',
          };
        }
      }
    }

    this.target = best;
  }

  _stepAmbientBubbles(dt) {
    const cx = this.p.x + PHYS.PW * 0.5;
    const cy = this.p.y + PHYS.PH * 0.5;
    let closest = null;
    let bestD = Infinity;

    for (const inter of this.world.interactables) {
      if (inter.type !== 'npc') continue;
      if (inter.ambientChirpCd > 0) inter.ambientChirpCd = Math.max(0, inter.ambientChirpCd - dt);

      const dx = Math.abs(cx - inter.x);
      const dy = Math.abs(cy - (inter.y - 28));
      const inRange = !this.dialogue && dx < 170 && dy < 105;

      if (inRange) {
        if (inter.ambientAlpha <= 0.02 && inter.ambientChirpCd <= 0) {
          this._playVoice(inter.voice);
          inter.ambientChirpCd = 7.0;
        }
        inter.ambientAlpha = approach(inter.ambientAlpha, 1, dt * 5.0);
        const d = Math.hypot(dx, dy);
        if (d < bestD) {
          bestD = d;
          const txt =
            inter.id === 'npc_bjarne' && this.litRunes >= 3 && inter.solvedAmbientBubble
              ? inter.solvedAmbientBubble
              : inter.ambientBubble;
          closest = {
            npcId: inter.id,
            x: inter.x,
            y: inter.y - 84,
            text: txt,
            alpha: inter.ambientAlpha,
          };
        }
      } else {
        inter.ambientAlpha = approach(inter.ambientAlpha, 0, dt * 4.2);
      }
    }

    this.ambientBubble = closest;
  }

  _activateTarget(inter) {
    if (inter.type === 'varde') {
      if (inter.vardeRef) inter.vardeRef.lit = true;
      this.p.hp = this.p.maxHp;
      this.p.healFlash = 0.55;
      this.checkpoint = { x: inter.x - PHYS.PW * 0.5, y: inter.y - PHYS.PH - 2, id: inter.id };
      this.onSound('heal');
      this._burst(inter.x, inter.y - 36, '#ffd257', 20);
      this._spawnBark(inter.x, inter.y - 70, 'Health Restored!');
    } else if (inter.type === 'npc') {
      const seq =
        inter.id === 'npc_bjarne' && this.litRunes >= 3 && inter.solvedLines
          ? inter.solvedLines
          : inter.lines;
      this._openDialogue(seq);
    } else if (inter.type === 'fact') {
      const firstTime = !inter.read;
      this.factsRead[inter.id] = true;
      inter.read = true;
      this._openDialogue([
        {
          speaker: inter.title,
          portrait: 'lore',
          voice: 'skald',
          mood: 'curious',
          text: inter.text,
        },
      ]);
      this.onSound('rune', 1.25);
      this.snute.barkTimer = 0.6;
      this._burst(inter.x, inter.y - 30, '#ffd466', 14);
      if (firstTime) {
        this._spawnOrbs(inter.x, inter.y - 30, 2);
      }
    } else if (inter.type === 'crank') {
      inter.triggered = true;
      this.solved.sail_crank = true;
      const br = this.world.platforms.find((pl) => pl.id === 'bridge_z1');
      if (br) br.open = true;
      this.onSound('rune', 0.95);
      this.onVibrate(28);
      this.shake = this.reducedMotion ? 0 : 4.5;
      this._burst(inter.x, inter.y - 45, '#ffd466', 18);
      this._spawnBark(inter.x, inter.y - 80, 'Sail Hoisted! Drawbridge Lowering!');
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
      this._openDialogue([
        {
          speaker: 'Skjold-Dash Unlocked!',
          portrait: 'lore',
          voice: 'smith',
          mood: 'proud',
          text: 'The Wind-Shield Rune awakens! Press [Shift] or the Shield button to dash through the air, shatter rotted walls, and zip cleanly behind Shield Draugr!',
        },
      ]);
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
        this._playVoice('goat');
        this._spawnBark(4235, 460, 'BAAA! The Gate is Open!');
      } else {
        this._spawnBark(inter.x, inter.y - 74, `Runestone ${this.litRunes}/3 Lit!`);
      }
    } else if (inter.type === 'lur') {
      if (this.finaleTriggered || !this.world.boss.defeated) return;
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
      this._spawnBark(inter.x, inter.y - 115, 'BRAAAWWW! The Whole Fjord Hears You!');
    }
  }

  _spawnPulse(empowered = false) {
    this.pulse.active = true;
    this.pulse.empowered = empowered;
    this.pulse.x = this.p.x + PHYS.PW * 0.5 + this.p.face * 10;
    this.pulse.y = this.p.y + PHYS.PH * 0.48;
    this.pulse.r = 16;
    this.pulse.alpha = 1.0;
  }

  _stepPulse(dt) {
    if (!this.pulse.active) return;
    this.pulse.r += dt * (this.pulse.empowered ? 540 : 440);
    this.pulse.alpha = Math.max(0, 1 - this.pulse.r / this.pulse.maxR);
    if (this.pulse.r >= this.pulse.maxR) this.pulse.active = false;
  }

  // =========================================================================
  // CLOAK, SNUTE, GRASS, PARTICLES & CAMERA
  // =========================================================================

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
    for (let i = this.pogoRings.length - 1; i >= 0; i--) {
      const rg = this.pogoRings[i];
      rg.r += dt * 220;
      rg.alpha = Math.max(0, 1 - rg.r / rg.maxR);
      if (rg.r >= rg.maxR) this.pogoRings.splice(i, 1);
    }
    for (let i = this.floatingBarks.length - 1; i >= 0; i--) {
      const fb = this.floatingBarks[i];
      fb.life -= dt;
      fb.y -= dt * 22;
      if (fb.life <= 0) this.floatingBarks.splice(i, 1);
    }
  }

  _stepCamera(dt) {
    // Center gently toward boss hall during active boss fight so both Tore & Jarl Skallagrim stay visible
    let targetX;
    let targetY;
    if (this.world.boss.active && !this.world.boss.defeated) {
      const bossMid = (this.p.x + this.world.boss.x) * 0.5;
      targetX = clampVal(bossMid, 6080, 6260);
      targetY = 278;
    } else {
      const desiredLook = this.reducedMotion ? 40 * this.p.face : this.p.face * 78 + this.p.vx * 0.12;
      this.cam.lookX = approach(this.cam.lookX, desiredLook, dt * 260);
      targetX = clampVal(this.p.x + PHYS.PW * 0.5 + this.cam.lookX, 260, WORLD.width - 260);
      targetY = clampVal(this.p.y - 36, 210, WORLD.height - 170);
    }
    const smooth = Math.min(1, dt * (this.reducedMotion ? 9 : 6.2));
    this.cam.x += (targetX - this.cam.x) * smooth;
    this.cam.y += (targetY - this.cam.y) * smooth;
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

function clampVal(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function aabb(ax, ay, aw, ah, bx, by, bw, bh) {
  return ax < bx + bw && ax + aw > bx && ay < by + bh && ay + ah > by;
}

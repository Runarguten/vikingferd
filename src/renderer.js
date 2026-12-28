/**
 * Hand-inked 2D Canvas renderer for Vikingferd (v2).
 * Art direction: Ori × Hollow Knight: Silksong × Martin Aas ("Det kuleste fra Vikingtiden").
 * Features baked painterly offscreen texture patterns, volumetric diagonal god-rays,
 * atmospheric horizon mist, bioluminescent flora, 1.28x foreground parallax framing,
 * 4-way sweeping crescent slash & combat VFX, 4 Draugr/Storm enemies, Spirit Lantern
 * pogo crystals, thorn/ice hazards, Jarl Skallagrim Boss & health bar, talking NPCs
 * with ambient speech bubbles, and animated close-up comic portraits.
 */
import { WORLD, ZONES } from './world.js';
import { PHYS } from './engine.js';

const INK = '#121118';

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function hexToRgb(hex) {
  const h = hex.charCodeAt(0) === 35 ? hex.slice(1) : hex;
  const n = parseInt(h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function rgbToHex(r, g, b) {
  const toHex = (c) => clamp(Math.round(c), 0, 255).toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

function lerpColor(hexA, hexB, t) {
  if (t <= 0) return hexA;
  if (t >= 1) return hexB;
  const a = hexToRgb(hexA);
  const b = hexToRgb(hexB);
  return rgbToHex(lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t));
}

function hasProp(obj, key) {
  return Object.prototype.hasOwnProperty.call(obj, key);
}

function roundRectPath(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

export class VikingRenderer {
  constructor() {
    this._pal = { ...ZONES[0].palette };
    this._lastTime = 0;
    this._lastCamX = 135;
    this._lastCamY = 470;
    this._lightCanvas = null;
    this._lightCtx = null;

    // Baked painterly offscreen pattern cache (graceful fallback in headless Node)
    this._patternsInit = false;
    this._stonePat = null;
    this._timberPat = null;
    this._mossPat = null;

    // Deterministic starfield for Zone 4/5 night sky & Aurora
    this._stars = [];
    for (let i = 0; i < 95; i++) {
      const s1 = Math.sin(i * 127.1 + 311.7) * 43758.5453;
      const s2 = Math.sin(i * 269.5 + 183.3) * 43758.5453;
      const s3 = Math.sin(i * 419.2 + 71.9) * 43758.5453;
      this._stars.push({
        u: s1 - Math.floor(s1),
        v: (s2 - Math.floor(s2)) * 0.62,
        r: 0.9 + (s3 - Math.floor(s3)) * 2.0,
        phase: (s3 - Math.floor(s3)) * Math.PI * 2,
      });
    }

    // Deterministic ambient drifting atmosphere particles (spores, pollen, embers, rain)
    this._motes = [];
    for (let i = 0; i < 42; i++) {
      const a = Math.sin(i * 91.7 + 17.3) * 43758.5453;
      const b = Math.sin(i * 213.9 + 53.1) * 43758.5453;
      const c = Math.sin(i * 347.3 + 89.7) * 43758.5453;
      this._motes.push({
        u: a - Math.floor(a),
        v: b - Math.floor(b),
        size: 1.6 + (c - Math.floor(c)) * 2.8,
        speed: 0.35 + (c - Math.floor(c)) * 0.85,
        phase: (a - Math.floor(a)) * Math.PI * 2,
      });
    }

    // Deterministic stalactites inside Zone 2 sea cave ceiling
    this._stalactites = [];
    for (let x = 1835; x < 2965; x += 42) {
      const s = Math.abs(Math.sin(x * 0.137));
      this._stalactites.push({
        x: x + (s - 0.5) * 18,
        w: 16 + s * 18,
        h: 24 + ((x * 29) % 38),
        dripPhase: (x * 0.031) % (Math.PI * 2),
      });
    }

    // Deterministic bioluminescent mushrooms & flora clusters in Longship Cave & Thingstead
    this._bioFlora = [
      // Zone 2 Longship Cave
      { x: 1635, y: 1030, col: '#5ef2e6', sc: 1.0, zone: 'hola' },
      { x: 1790, y: 1030, col: '#69ffc8', sc: 0.85, zone: 'hola' },
      { x: 2005, y: 1030, col: '#5ef2e6', sc: 1.1, zone: 'hola' },
      { x: 2290, y: 1030, col: '#84c9ff', sc: 0.95, zone: 'hola' },
      { x: 2415, y: 830, col: '#69ffc8', sc: 0.8, zone: 'hola' },
      { x: 2605, y: 830, col: '#5ef2e6', sc: 0.9, zone: 'hola' },
      { x: 2690, y: 1030, col: '#74e8ff', sc: 1.05, zone: 'hola' },
      // Zone 3 Thingstead mossy spirits
      { x: 3060, y: 540, col: '#8df5b2', sc: 0.95, zone: 'tingplass' },
      { x: 3330, y: 540, col: '#b8ff9c', sc: 0.8, zone: 'tingplass' },
      { x: 3455, y: 455, col: '#8df5b2', sc: 0.78, zone: 'tingplass' },
      { x: 3690, y: 315, col: '#7ef2d4', sc: 0.85, zone: 'tingplass' },
      { x: 4010, y: 425, col: '#a8ffaa', sc: 0.9, zone: 'tingplass' },
      { x: 4165, y: 540, col: '#8df5b2', sc: 0.82, zone: 'tingplass' },
    ];
  }

  _ensureTextures(ctx) {
    if (this._patternsInit) return;
    this._patternsInit = true;
    if (typeof document === 'undefined' || typeof ctx.createPattern !== 'function') return;

    try {
      // 1. Painterly Nordic Stone Grain & Micro-Cracks Tile (96x96)
      const sc = document.createElement('canvas');
      sc.width = 96;
      sc.height = 96;
      const sctx = sc.getContext('2d');
      if (sctx) {
        for (let i = 0; i < 48; i++) {
          const x = (Math.sin(i * 41.3) * 0.5 + 0.5) * 96;
          const y = (Math.sin(i * 87.7 + 1.2) * 0.5 + 0.5) * 96;
          const w = 6 + (i % 5) * 3;
          sctx.fillStyle = i % 2 === 0 ? 'rgba(255,250,240,0.08)' : 'rgba(10,12,20,0.14)';
          sctx.fillRect(x, y, w, 3);
        }
        sctx.strokeStyle = 'rgba(14,14,22,0.22)';
        sctx.lineWidth = 1.4;
        sctx.beginPath();
        sctx.moveTo(10, 18);
        sctx.lineTo(26, 30);
        sctx.lineTo(20, 46);
        sctx.moveTo(62, 12);
        sctx.lineTo(74, 28);
        sctx.lineTo(86, 24);
        sctx.moveTo(38, 66);
        sctx.lineTo(54, 78);
        sctx.lineTo(48, 90);
        sctx.stroke();
        this._stonePat = ctx.createPattern(sc, 'repeat');
      }

      // 2. Weathered Norse Timber Plank Woodgrain Tile (96x96)
      const tc = document.createElement('canvas');
      tc.width = 96;
      tc.height = 96;
      const tctx = tc.getContext('2d');
      if (tctx) {
        tctx.strokeStyle = 'rgba(20,12,8,0.22)';
        tctx.lineWidth = 1.5;
        for (let y = 8; y < 96; y += 16) {
          tctx.beginPath();
          tctx.moveTo(0, y);
          tctx.quadraticCurveTo(48, y + (y % 32 === 8 ? 3 : -3), 96, y);
          tctx.stroke();
        }
        tctx.strokeStyle = 'rgba(255,220,170,0.10)';
        tctx.lineWidth = 1.2;
        for (let y = 4; y < 96; y += 16) {
          tctx.beginPath();
          tctx.moveTo(0, y);
          tctx.lineTo(96, y);
          tctx.stroke();
        }
        // Subtle timber knot
        tctx.strokeStyle = 'rgba(22,12,8,0.24)';
        tctx.beginPath();
        tctx.ellipse(34, 42, 7, 3, 0.1, 0, Math.PI * 2);
        tctx.stroke();
        this._timberPat = ctx.createPattern(tc, 'repeat');
      }

      // 3. Lush Nordic Moss & Lichen Stipple Tile (64x64)
      const mc = document.createElement('canvas');
      mc.width = 64;
      mc.height = 64;
      const mctx = mc.getContext('2d');
      if (mctx) {
        for (let i = 0; i < 36; i++) {
          const x = (Math.sin(i * 53.7) * 0.5 + 0.5) * 64;
          const y = (Math.sin(i * 119.3 + 2.4) * 0.5 + 0.5) * 64;
          mctx.fillStyle = i % 3 === 0 ? 'rgba(180,255,155,0.16)' : 'rgba(16,46,28,0.18)';
          mctx.beginPath();
          mctx.arc(x, y, 2 + (i % 3), 0, Math.PI * 2);
          mctx.fill();
        }
        this._mossPat = ctx.createPattern(mc, 'repeat');
      }
    } catch {
      this._stonePat = null;
      this._timberPat = null;
      this._mossPat = null;
    }
  }

  _updatePalette(game) {
    const target = (game.zone && game.zone.palette) || ZONES[0].palette;
    const dt = game.time - this._lastTime;
    const camJump =
      Math.abs(game.cam.x - this._lastCamX) > 320 ||
      Math.abs(game.cam.y - this._lastCamY) > 320;
    this._lastTime = game.time;
    this._lastCamX = game.cam.x;
    this._lastCamY = game.cam.y;

    if (camJump || dt < 0 || dt > 0.6) {
      this._pal = { ...target };
      return this._pal;
    }

    const blend = clamp(dt * 3.6, 0, 1);
    const p = this._pal;
    p.skyTop = lerpColor(p.skyTop, target.skyTop, blend);
    p.skyMid = lerpColor(p.skyMid, target.skyMid, blend);
    p.skyLow = lerpColor(p.skyLow, target.skyLow, blend);
    p.horizon = lerpColor(p.horizon, target.horizon, blend);
    p.mountainFar = lerpColor(p.mountainFar, target.mountainFar, blend);
    p.mountainNear = lerpColor(p.mountainNear, target.mountainNear, blend);
    p.waterTop = lerpColor(p.waterTop, target.waterTop, blend);
    p.waterDeep = lerpColor(p.waterDeep, target.waterDeep, blend);
    p.darkness = lerp(p.darkness, target.darkness, blend);
    return p;
  }

  render(ctx, game, vw, vh) {
    if (!ctx || vw <= 0 || vh <= 0) return;

    this._ensureTextures(ctx);
    const pal = this._updatePalette(game);
    const t = game.reducedMotion ? 0 : game.time;

    // Safeguard HiDPI scaling if caller hasn't already applied DPR transform
    const curXform = typeof ctx.getTransform === 'function' ? ctx.getTransform() : null;
    const scaleX = ctx.canvas && vw > 0 ? ctx.canvas.width / vw : 1;
    const scaleY = ctx.canvas && vh > 0 ? ctx.canvas.height / vh : 1;

    ctx.save();
    if (curXform && Math.abs(curXform.a - 1) < 0.01 && scaleX > 1.05) {
      ctx.scale(scaleX, scaleY);
    }
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    // Responsive zoom: ~590 vertical world px on desktop & landscape mobile,
    // adapting cleanly on narrow portrait phones
    const zoomByH = vh / 590;
    const zoomByW = vw / 560;
    const zoom = Math.max(0.48, Math.min(zoomByH, zoomByW));
    const visW = vw / zoom;
    const visH = vh / zoom;

    // Camera framing + impact shake
    let camX = game.cam.x;
    let camY = game.cam.y;
    if (visW < WORLD.width) {
      camX = clamp(camX, visW * 0.5 - 24, WORLD.width - visW * 0.5 + 24);
    } else {
      camX = WORLD.width * 0.5;
    }
    camY = clamp(camY, Math.min(260, visH * 0.35), WORLD.height - Math.min(180, visH * 0.25));

    const shakeMag = game.reducedMotion ? 0 : game.shake;
    const shakeX = shakeMag > 0 ? Math.sin(game.time * 92) * shakeMag : 0;
    const shakeY = shakeMag > 0 ? Math.cos(game.time * 113) * shakeMag * 0.7 : 0;

    const viewLeft = camX - visW * 0.5 + shakeX;
    const viewTop = camY - visH * 0.5 + shakeY;
    const viewRight = viewLeft + visW;
    const viewBottom = viewTop + visH;

    // 1. Sky, Aurora Borealis, Ori volumetric god-rays, parallax fjord & atmospheric mist
    this._drawSkyAndParallax(ctx, game, pal, vw, vh, camX, camY, t);

    // 2. Enter World Space
    ctx.save();
    ctx.scale(zoom, zoom);
    ctx.translate(-viewLeft, -viewTop);

    // 3. World Scenic Backdrops (Cave cavern + shaft rays, Boathouse, Longship, Ting arch, Storm mast, Gildehall)
    this._drawCaveBackdrop(ctx, game, viewLeft, viewRight, viewTop, viewBottom, t);
    this._drawBoathouse(ctx, viewLeft, viewRight, t);
    this._drawLongship(ctx, game, viewLeft, viewRight, t);
    this._drawTingplassScenery(ctx, game, viewLeft, viewRight, t);
    this._drawStormMast(ctx, viewLeft, viewRight, t);
    this._drawGildehallBackdrop(ctx, game, viewLeft, viewRight, t);

    // 4. Deep Fjord Water back-fill & atmospheric horizon mist band
    this._drawFjordWaterBack(ctx, pal, viewLeft, viewRight, viewBottom);
    this._drawWorldMistBands(ctx, game, viewLeft, viewRight, viewBottom, t);

    // 5. Platforms & Terrain (with painterly texture overlay & boss rune barrier)
    this._drawPlatforms(ctx, game, viewLeft, viewRight, viewTop, viewBottom, t);

    // 6. Bioluminescent Flora, Swaying Grass & Spike/Thorn Hazards
    this._drawBioFlora(ctx, viewLeft, viewRight, viewBottom, t);
    this._drawGrass(ctx, game, viewLeft, viewRight, viewTop, viewBottom);
    this._drawHazards(ctx, game, viewLeft, viewRight, t);

    // 7. Bouncers & Hanging Ori-style Spirit Lantern Pogo Crystals
    this._drawBouncers(ctx, game, viewLeft, viewRight, t);
    this._drawPogoNodes(ctx, game, viewLeft, viewRight, t);

    // 8. Vardes (Checkpoints) & Interactables (Crank, Shrine, Runestones, Lore Crystals, Great Lur)
    this._drawVardes(ctx, game, viewLeft, viewRight, t);
    this._drawRunestoneBeams(ctx, game, t);
    this._drawInteractables(ctx, game, viewLeft, viewRight, t);

    // 9. Midgard-Morten (Zone 4 giant sleeping sea serpent)
    this._drawMidgardMorten(ctx, game, viewLeft, viewRight, t);

    // 10. Talking NPCs (Gyda, Astrid the Shieldsmith, Eirik the Skald, Bjarne the Goat)
    this._drawNPCs(ctx, game, viewLeft, viewRight, t);

    // 11. Enemies (Crawler, Raven, Shield Draugr Brute, Storm Wisp) & Boss Jarl Skallagrim
    this._drawEnemies(ctx, game, viewLeft, viewRight, t);
    this._drawBoss(ctx, game, viewLeft, viewRight, t);
    this._drawProjectiles(ctx, game, viewLeft, viewRight, t);

    // 12. Puppy Snute & Hero Tore (with dash ghosts, Verlet cloak, wind ring, lantern & 4-way slash!)
    this._drawSnute(ctx, game, t);
    this._drawTore(ctx, game, t);
    this._drawSlash(ctx, game);

    // 13. Magnetizing Ori-style Spirit Orbs, Pogo Rings, Pulse & Particles
    this._drawOrbs(ctx, game, t);
    this._drawPogoRings(ctx, game);

    // 14. Foreground Animated Water, Mirrored Cave Reflections, Comic Foam Crests & Ripples
    this._drawCaveWater(ctx, game, pal, viewLeft, viewRight, viewBottom, t);
    this._drawFjordWaterFront(ctx, game, pal, viewLeft, viewRight, viewBottom, t);

    // 15. Expanding Lantern Pulse & Particles
    this._drawPulse(ctx, game);
    this._drawParticles(ctx, game);

    ctx.restore(); // exit World Space

    // 16. Drifting Zone Atmosphere Particles & 1.28x Foreground Framing Silhouettes (Screen Space)
    this._drawAtmosphereMotes(ctx, game, vw, vh, camX, t);
    this._drawForegroundParallax(ctx, game, vw, vh, camX, t);

    // 17. Dynamic Radial Darkness Mask + Warm Lantern, Crystal, Varde & Boss Glow Pools
    if (pal.darkness > 0.015) {
      this._drawDarknessMask(ctx, game, pal.darkness, vw, vh, zoom, viewLeft, viewTop, t);
    }

    // 18. Hurt / Heal / Storm Lightning Screen Vignettes
    this._drawScreenFeedbackVignettes(ctx, game, vw, vh);

    // 19. World-space Ambient NPC Speech Bubbles & Floating Comic Callouts (above darkness!)
    ctx.save();
    ctx.scale(zoom, zoom);
    ctx.translate(-viewLeft, -viewTop);
    this._drawAmbientBubble(ctx, game, t);
    this._drawFloatingBarks(ctx, game);
    ctx.restore();

    // 20. Hollow Knight-style Boss Health Bar (bottom-center while Jarl Skallagrim is active)
    if (game.world.boss.active && !game.world.boss.defeated) {
      this._drawBossHealthBar(ctx, game.world.boss, vw, vh, t);
    }

    ctx.restore();
  }

  // =========================================================================
  // 1. SKY, AURORA, VOLUMETRIC GOD-RAYS & MULTI-LAYERED PARALLAX
  // =========================================================================

  _drawSkyAndParallax(ctx, game, pal, vw, vh, camX, camY, t) {
    const skyGrad = ctx.createLinearGradient(0, 0, 0, vh);
    skyGrad.addColorStop(0, pal.skyTop);
    skyGrad.addColorStop(0.44, pal.skyMid);
    skyGrad.addColorStop(0.76, pal.skyLow);
    skyGrad.addColorStop(1, pal.horizon);
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, vw, vh);

    const zoneId = game.zone ? game.zone.id : 'brygge';
    const gildeWeight = clamp((camX - 5150) / 700, 0, 1);
    const stormWeight = clamp(1 - Math.abs(camX - 5050) / 750, 0, 1);
    const sunWeight = clamp(1 - Math.max(0, camX - 3800) / 750, 0, 1) * (zoneId === 'hola' ? 0 : 1);

    // Twinkling stars in Storm & Great Mead Hall skies
    const starAlpha = Math.max(gildeWeight * 0.96, stormWeight * 0.38);
    if (starAlpha > 0.02) {
      ctx.save();
      for (const st of this._stars) {
        const tw = 0.55 + 0.45 * Math.sin(t * 2.3 + st.phase);
        ctx.fillStyle = `rgba(255, 248, 224, ${(starAlpha * tw).toFixed(3)})`;
        const sx = ((st.u * vw * 1.4 - camX * 0.03) % vw + vw) % vw;
        const sy = st.v * vh;
        ctx.beginPath();
        ctx.arc(sx, sy, st.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // Shimmering Aurora Borealis in Zone 5 (dramatically boosted by game.auroraBoost!)
    const auroraAlpha = Math.max(gildeWeight * 0.78, game.auroraBoost * 0.98);
    if (auroraAlpha > 0.02) {
      this._drawAurora(ctx, vw, vh, camX, t, auroraAlpha, game.auroraBoost);
    }

    // Nordic Sun or Crescent Moon
    if (sunWeight > 0.05) {
      const sunX = vw * 0.74 - (camX * 0.025) % (vw * 0.35);
      const sunY = vh * 0.27;
      const halo = ctx.createRadialGradient(sunX, sunY, 10, sunX, sunY, 130);
      halo.addColorStop(0, `rgba(255, 246, 204, ${(0.88 * sunWeight).toFixed(3)})`);
      halo.addColorStop(0.4, `rgba(255, 210, 132, ${(0.36 * sunWeight).toFixed(3)})`);
      halo.addColorStop(1, 'rgba(255, 190, 110, 0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(sunX, sunY, 130, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = `rgba(255, 249, 224, ${(0.95 * sunWeight).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(sunX, sunY, 30, 0, Math.PI * 2);
      ctx.fill();
    } else if (gildeWeight > 0.1) {
      const moonX = vw * 0.22;
      const moonY = vh * 0.20;
      ctx.save();
      ctx.globalAlpha = gildeWeight;
      const mh = ctx.createRadialGradient(moonX, moonY, 8, moonX, moonY, 82);
      mh.addColorStop(0, 'rgba(235, 248, 255, 0.52)');
      mh.addColorStop(1, 'rgba(180, 220, 255, 0)');
      ctx.fillStyle = mh;
      ctx.beginPath();
      ctx.arc(moonX, moonY, 82, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fff8dc';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(moonX, moonY, 21, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = pal.skyTop;
      ctx.beginPath();
      ctx.arc(moonX + 8, moonY - 4, 17, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Ori-style Volumetric Diagonal God-Rays piercing through the sky!
    if (zoneId !== 'hola') {
      this._drawVolumetricGodRays(ctx, vw, vh, camX, t, zoneId, game.auroraBoost);
    }

    // Periodic Zone 4 Lightning Bolt in sky
    if (game.lightningFlash > 0.08 && stormWeight > 0.15) {
      ctx.save();
      ctx.globalAlpha = clamp(game.lightningFlash, 0, 1);
      const lx = vw * 0.62 + Math.sin(Math.floor(game.time * 2) * 7.1) * vw * 0.22;
      ctx.strokeStyle = '#fff9d6';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(lx, 0);
      ctx.lineTo(lx - 22, vh * 0.18);
      ctx.lineTo(lx + 14, vh * 0.24);
      ctx.lineTo(lx - 18, vh * 0.44);
      ctx.lineTo(lx + 6, vh * 0.56);
      ctx.stroke();
      ctx.strokeStyle = '#9be8ff';
      ctx.lineWidth = 11;
      ctx.globalAlpha = clamp(game.lightningFlash * 0.35, 0, 1);
      ctx.stroke();
      ctx.restore();
    }

    // Hand-inked comic clouds
    if (zoneId !== 'hola') {
      this._drawParallaxClouds(ctx, vw, vh, camX, t, stormWeight, gildeWeight);
    }

    // Far misty fjord peaks (0.14x parallax)
    const horizonY = vh * 0.72 - (camY - 470) * 0.07;
    this._drawMountainLayer(ctx, vw, vh, camX * 0.14, horizonY - 35, 115, 290, pal.mountainFar, pal.horizon, true);

    // Near fjord ridges (0.30x parallax)
    this._drawMountainLayer(ctx, vw, vh, camX * 0.30, horizonY + 18, 82, 210, pal.mountainNear, pal.mountainFar, false);

    // Midground Nordic pine/stave silhouettes (0.48x parallax)
    if (zoneId !== 'hola') {
      this._drawMidgroundSilhouettes(ctx, vw, vh, camX * 0.48, horizonY + 46, pal, zoneId);
    }

    // Crisp atmospheric horizon mist band separating background depth from foreground action
    const mistGrad = ctx.createLinearGradient(0, horizonY - 26, 0, vh);
    if (zoneId === 'hola') {
      mistGrad.addColorStop(0, 'rgba(20, 62, 78, 0)');
      mistGrad.addColorStop(0.6, 'rgba(26, 86, 102, 0.18)');
      mistGrad.addColorStop(1, 'rgba(10, 28, 40, 0.28)');
    } else if (zoneId === 'storm') {
      mistGrad.addColorStop(0, 'rgba(194, 124, 146, 0)');
      mistGrad.addColorStop(0.55, 'rgba(148, 108, 172, 0.18)');
      mistGrad.addColorStop(1, 'rgba(30, 24, 58, 0.26)');
    } else if (zoneId === 'gildehall') {
      mistGrad.addColorStop(0, 'rgba(94, 240, 198, 0)');
      mistGrad.addColorStop(0.55, `rgba(94, 216, 192, ${(0.08 + game.auroraBoost * 0.14).toFixed(3)})`);
      mistGrad.addColorStop(1, 'rgba(12, 24, 48, 0.22)');
    } else {
      mistGrad.addColorStop(0, 'rgba(255, 232, 184, 0)');
      mistGrad.addColorStop(0.5, 'rgba(242, 236, 206, 0.20)');
      mistGrad.addColorStop(1, 'rgba(210, 236, 224, 0.08)');
    }
    ctx.fillStyle = mistGrad;
    ctx.fillRect(0, horizonY - 26, vw, vh - (horizonY - 26));
  }

  _drawVolumetricGodRays(ctx, vw, vh, camX, t, zoneId, auroraBoost) {
    ctx.save();
    let col = '255, 236, 176';
    let baseAlpha = 0.12;
    if (zoneId === 'tingplass') {
      col = '210, 255, 212';
      baseAlpha = 0.13;
    } else if (zoneId === 'storm') {
      col = '192, 176, 255';
      baseAlpha = 0.09;
    } else if (zoneId === 'gildehall') {
      col = '126, 255, 212';
      baseAlpha = 0.09 + auroraBoost * 0.11;
    }

    for (let i = 0; i < 4; i++) {
      const sway = Math.sin(t * 0.45 + i * 1.7) * 28;
      const topX = ((vw * (0.18 + i * 0.24) - camX * 0.05) % (vw + 240) + (vw + 240)) % (vw + 240) - 120 + sway;
      const beamW = 58 + (i % 2) * 34;
      const slant = 165;
      const alpha = baseAlpha * (0.72 + 0.28 * Math.sin(t * 0.8 + i * 2.1));

      const g = ctx.createLinearGradient(topX, 0, topX - slant * 0.6, vh * 0.85);
      g.addColorStop(0, `rgba(${col}, ${(alpha * 1.15).toFixed(3)})`);
      g.addColorStop(0.55, `rgba(${col}, ${(alpha * 0.55).toFixed(3)})`);
      g.addColorStop(1, `rgba(${col}, 0)`);

      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(topX - beamW * 0.35, -10);
      ctx.lineTo(topX + beamW * 0.35, -10);
      ctx.lineTo(topX + beamW * 0.85 - slant, vh * 0.9);
      ctx.lineTo(topX - beamW * 0.85 - slant, vh * 0.9);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  _drawAurora(ctx, vw, vh, camX, t, alpha, boost) {
    ctx.save();
    const ribbons = boost > 0.05 ? 3 : 2;
    for (let r = 0; r < ribbons; r++) {
      const baseH = vh * (0.14 + r * 0.09);
      const curtainH = vh * (0.25 + boost * 0.18);
      const step = Math.max(16, Math.floor(vw / 42));
      for (let x = -step; x <= vw + step; x += step) {
        const u = (x + camX * (0.06 + r * 0.02)) * 0.008;
        const wave = Math.sin(u + t * (0.7 + r * 0.25) + r * 2.1) * 28
                   + Math.cos(u * 2.1 - t * 0.5) * 14;
        const yTop = baseH + wave;
        const h = curtainH * (0.65 + 0.35 * Math.sin(u * 1.4 - t * 0.9 + r));
        const g = ctx.createLinearGradient(x, yTop, x, yTop + h);
        const aTop = alpha * (0.04 + boost * 0.06);
        const aMid = alpha * (0.24 + boost * 0.22);
        if (r === 0) {
          g.addColorStop(0, `rgba(115, 255, 200, ${aTop.toFixed(3)})`);
          g.addColorStop(0.55, `rgba(68, 240, 178, ${aMid.toFixed(3)})`);
          g.addColorStop(1, 'rgba(68, 240, 178, 0)');
        } else if (r === 1) {
          g.addColorStop(0, `rgba(155, 118, 255, ${aTop.toFixed(3)})`);
          g.addColorStop(0.5, `rgba(74, 214, 245, ${aMid.toFixed(3)})`);
          g.addColorStop(1, 'rgba(74, 214, 245, 0)');
        } else {
          g.addColorStop(0, `rgba(255, 216, 102, ${(aTop * 1.2).toFixed(3)})`);
          g.addColorStop(0.5, `rgba(126, 255, 198, ${(aMid * 1.1).toFixed(3)})`);
          g.addColorStop(1, 'rgba(126, 255, 198, 0)');
        }
        ctx.fillStyle = g;
        ctx.fillRect(x, yTop, step + 2, h);
      }
    }
    ctx.restore();
  }

  _drawParallaxClouds(ctx, vw, vh, camX, t, stormWeight, gildeWeight) {
    ctx.save();
    const span = vw + 420;
    const isStorm = stormWeight > 0.35;
    const fill = isStorm
      ? lerpColor('#5c4f7a', '#352e54', stormWeight)
      : lerpColor('#fff6e2', '#64799e', gildeWeight * 0.7);
    const shade = isStorm ? '#292242' : lerpColor('#ebd5b4', '#405375', gildeWeight * 0.7);

    for (let i = 0; i < 6; i++) {
      const rawX = i * 280 + t * (6 + (i % 3) * 3) - camX * 0.12;
      const cx = ((rawX % span) + span) % span - 160;
      const cy = vh * (0.13 + (i % 3) * 0.085);
      const sc = 0.75 + (i % 3) * 0.22;

      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(sc, sc);
      ctx.globalAlpha = gildeWeight > 0.5 ? 0.42 : 0.86;

      ctx.fillStyle = fill;
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(-58, 16);
      ctx.bezierCurveTo(-72, 16, -74, -8, -48, -10);
      ctx.bezierCurveTo(-44, -34, -8, -38, 4, -18);
      ctx.bezierCurveTo(22, -32, 54, -22, 54, -2);
      ctx.bezierCurveTo(72, -2, 74, 16, 54, 16);
      ctx.closePath();
      ctx.fill();

      ctx.save();
      ctx.clip();
      ctx.fillStyle = shade;
      ctx.fillRect(-75, 6, 150, 14);
      ctx.restore();

      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();
  }

  _drawMountainLayer(ctx, vw, vh, scrollX, baseY, amp, period, fillCol, mistCol, withSnow) {
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(-20, vh + 20);
    const step = 36;
    for (let sx = -step; sx <= vw + step * 2; sx += step) {
      const wx = sx + scrollX;
      const h =
        Math.abs(Math.sin(wx / period)) * amp * 0.72 +
        Math.sin(wx / (period * 0.47) + 1.4) * amp * 0.28 +
        Math.cos(wx / (period * 1.9)) * amp * 0.18;
      ctx.lineTo(sx, baseY - h);
    }
    ctx.lineTo(vw + 40, vh + 20);
    ctx.closePath();

    const grad = ctx.createLinearGradient(0, baseY - amp, 0, vh);
    grad.addColorStop(0, fillCol);
    grad.addColorStop(0.75, fillCol);
    grad.addColorStop(1, mistCol);
    ctx.fillStyle = grad;
    ctx.fill();

    ctx.strokeStyle = 'rgba(18, 17, 24, 0.35)';
    ctx.lineWidth = 2;
    ctx.stroke();

    if (withSnow) {
      ctx.fillStyle = 'rgba(255, 248, 235, 0.24)';
      for (let sx = -period; sx <= vw + period; sx += period * 0.85) {
        const peakX = Math.floor((sx + scrollX) / (period * 0.85)) * (period * 0.85) - scrollX;
        const wx = peakX + scrollX;
        const h =
          Math.abs(Math.sin(wx / period)) * amp * 0.72 +
          Math.sin(wx / (period * 0.47) + 1.4) * amp * 0.28 +
          Math.cos(wx / (period * 1.9)) * amp * 0.18;
        if (h > amp * 0.62) {
          const py = baseY - h;
          ctx.beginPath();
          ctx.moveTo(peakX, py);
          ctx.lineTo(peakX - 24, py + 28);
          ctx.lineTo(peakX - 6, py + 22);
          ctx.lineTo(peakX + 8, py + 31);
          ctx.lineTo(peakX + 26, py + 24);
          ctx.closePath();
          ctx.fill();
        }
      }
    }
    ctx.restore();
  }

  _drawMidgroundSilhouettes(ctx, vw, vh, scrollX, baseY, pal, zoneId) {
    ctx.save();
    ctx.fillStyle = pal.mountainNear;
    ctx.globalAlpha = 0.64;
    const spacing = 110;
    const first = Math.floor(scrollX / spacing) - 1;
    const count = Math.ceil(vw / spacing) + 3;

    for (let i = 0; i < count; i++) {
      const idx = first + i;
      const sx = idx * spacing - scrollX;
      const seed = Math.abs(Math.sin(idx * 17.3));

      if (zoneId === 'gildehall' && idx % 5 === 0) {
        const y = baseY - 8;
        ctx.beginPath();
        ctx.moveTo(sx - 28, y + 60);
        ctx.lineTo(sx - 28, y);
        ctx.lineTo(sx, y - 36);
        ctx.lineTo(sx + 28, y);
        ctx.lineTo(sx + 28, y + 60);
        ctx.closePath();
        ctx.fill();
      } else if (zoneId === 'tingplass' && idx % 4 === 0) {
        ctx.beginPath();
        ctx.moveTo(sx - 10, baseY + 60);
        ctx.lineTo(sx - 7, baseY - 38 - seed * 22);
        ctx.lineTo(sx + 6, baseY - 42 - seed * 22);
        ctx.lineTo(sx + 11, baseY + 60);
        ctx.closePath();
        ctx.fill();
      } else {
        const h = 38 + seed * 42;
        const w = 16 + seed * 12;
        const lean = zoneId === 'storm' ? 9 : 0;
        const py = baseY + 12;
        ctx.beginPath();
        ctx.moveTo(sx + lean, py - h);
        ctx.lineTo(sx - w, py - h * 0.35);
        ctx.lineTo(sx - w * 0.45, py - h * 0.38);
        ctx.lineTo(sx - w * 1.15, py + 15);
        ctx.lineTo(sx + w * 1.15, py + 15);
        ctx.lineTo(sx + w * 0.45 + lean * 0.4, py - h * 0.38);
        ctx.lineTo(sx + w + lean * 0.5, py - h * 0.35);
        ctx.closePath();
        ctx.fill();
      }
    }
    ctx.restore();
  }

  // =========================================================================
  // 2. WORLD SCENIC BACKDROPS (Cave, Boathouse, Longship, Ting, Mast, Hall)
  // =========================================================================

  _drawCaveBackdrop(ctx, game, viewLeft, viewRight, viewTop, viewBottom, t) {
    if (viewRight < 1480 || viewLeft > 3140 || viewBottom < 540) return;

    ctx.save();
    const grad = ctx.createLinearGradient(1520, 680, 1520, 1180);
    grad.addColorStop(0, '#091521');
    grad.addColorStop(0.55, '#102434');
    grad.addColorStop(1, '#081722');
    ctx.fillStyle = grad;
    ctx.fillRect(1505, 680, 1610, 560);

    // Subtle painterly stone pattern on cavern wall
    if (this._stonePat) {
      ctx.save();
      ctx.globalAlpha = 0.25;
      ctx.fillStyle = this._stonePat;
      ctx.fillRect(1505, 680, 1610, 560);
      ctx.restore();
    }

    // Ori-style cool volumetric light shafts piercing down the cave entry & exit chimneys!
    const shafts = [
      { x0: 1620, x1: 1790, y0: 560, y1: 1030, col: '132, 232, 255' },
      { x0: 2925, x1: 3055, y0: 540, y1: 1020, col: '165, 245, 210' },
    ];
    for (const sh of shafts) {
      const sg = ctx.createLinearGradient(sh.x0, sh.y0, sh.x0, sh.y1);
      sg.addColorStop(0, `rgba(${sh.col}, 0.26)`);
      sg.addColorStop(0.65, `rgba(${sh.col}, 0.08)`);
      sg.addColorStop(1, `rgba(${sh.col}, 0)`);
      ctx.fillStyle = sg;
      ctx.beginPath();
      ctx.moveTo(sh.x0 + 14, sh.y0);
      ctx.lineTo(sh.x1 - 10, sh.y0);
      ctx.lineTo(sh.x1 + 30, sh.y1);
      ctx.lineTo(sh.x0 - 20, sh.y1);
      ctx.closePath();
      ctx.fill();
    }

    // Vaulted cavern strata arches
    ctx.strokeStyle = 'rgba(42, 94, 118, 0.26)';
    ctx.lineWidth = 4;
    for (let ax = 1780; ax <= 2860; ax += 270) {
      ctx.beginPath();
      ctx.arc(ax, 1030, 210, Math.PI, Math.PI * 2);
      ctx.stroke();
    }

    // Glowing cave crystals along back rock
    const crystals = [
      { x: 1840, y: 880 }, { x: 2140, y: 810 }, { x: 2430, y: 770 },
      { x: 2680, y: 865 }, { x: 2810, y: 810 }, { x: 2990, y: 745 },
    ];
    for (const c of crystals) {
      const pulse = 0.55 + 0.45 * Math.sin(t * 2.2 + c.x * 0.02);
      const glow = ctx.createRadialGradient(c.x, c.y, 2, c.x, c.y, 38);
      glow.addColorStop(0, `rgba(90, 232, 224, ${(0.40 * pulse).toFixed(3)})`);
      glow.addColorStop(1, 'rgba(90, 232, 224, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(c.x, c.y, 38, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#6cf0e2';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(c.x - 5, c.y + 8);
      ctx.lineTo(c.x, c.y - 10);
      ctx.lineTo(c.x + 5, c.y + 8);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    // Sunken ancient Viking longship hull & arching oak ribs
    ctx.save();
    ctx.fillStyle = '#2d241f';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(1820, 1030);
    ctx.quadraticCurveTo(1865, 920, 1985, 912);
    ctx.lineTo(2275, 928);
    ctx.quadraticCurveTo(2340, 955, 2365, 1030);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    for (let rx = 1865; rx <= 2310; rx += 56) {
      const h = 95 + Math.sin(rx * 0.012) * 28;
      ctx.strokeStyle = INK;
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.moveTo(rx, 1028);
      ctx.quadraticCurveTo(rx - 14, 1028 - h * 0.6, rx + 8, 1028 - h);
      ctx.stroke();
      ctx.strokeStyle = '#5c4331';
      ctx.lineWidth = 5;
      ctx.stroke();
    }
    ctx.restore();

    // Hanging cave stalactites along ceiling
    ctx.fillStyle = '#183345';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.6;
    for (const s of this._stalactites) {
      if (s.x + s.w < viewLeft || s.x - s.w > viewRight) continue;
      ctx.beginPath();
      ctx.moveTo(s.x - s.w * 0.5, 728);
      ctx.lineTo(s.x - s.w * 0.15, 728 + s.h * 0.72);
      ctx.lineTo(s.x, 728 + s.h);
      ctx.lineTo(s.x + s.w * 0.22, 728 + s.h * 0.65);
      ctx.lineTo(s.x + s.w * 0.5, 728);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    ctx.restore();
  }

  _drawBoathouse(ctx, viewLeft, viewRight, t) {
    if (viewRight < 40 || viewLeft > 330) return;

    ctx.save();
    const x = 86;
    const w = 202;
    const roofY = 408;
    const baseY = 560;

    ctx.fillStyle = '#5e3924';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3.2;
    ctx.fillRect(x, roofY, w, baseY - roofY);

    if (this._timberPat) {
      ctx.save();
      ctx.globalAlpha = 0.4;
      ctx.fillStyle = this._timberPat;
      ctx.fillRect(x, roofY, w, baseY - roofY);
      ctx.restore();
    }

    ctx.fillStyle = '#73472d';
    ctx.fillRect(x + 4, roofY + 6, w - 8, 22);
    ctx.strokeStyle = 'rgba(18, 17, 24, 0.55)';
    ctx.lineWidth = 2;
    for (let py = roofY + 18; py < baseY; py += 17) {
      ctx.beginPath();
      ctx.moveTo(x, py);
      ctx.lineTo(x + w, py);
      ctx.stroke();
    }
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3.2;
    ctx.strokeRect(x, roofY, w, baseY - roofY);

    // Arched dark boat-storage doorway
    ctx.fillStyle = '#1b1721';
    ctx.beginPath();
    ctx.moveTo(x + 70, baseY);
    ctx.lineTo(x + 70, baseY - 74);
    ctx.quadraticCurveTo(x + 106, baseY - 112, x + 142, baseY - 74);
    ctx.lineTo(x + 142, baseY);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    const doorGlow = ctx.createRadialGradient(x + 106, baseY - 62, 3, x + 106, baseY - 62, 46);
    doorGlow.addColorStop(0, 'rgba(255, 206, 102, 0.48)');
    doorGlow.addColorStop(1, 'rgba(255, 165, 65, 0)');
    ctx.fillStyle = doorGlow;
    ctx.beginPath();
    ctx.arc(x + 106, baseY - 62, 46, 0, Math.PI * 2);
    ctx.fill();

    // Leaning oar
    ctx.strokeStyle = INK;
    ctx.lineWidth = 6.5;
    ctx.beginPath();
    ctx.moveTo(x + 28, baseY - 2);
    ctx.lineTo(x + 48, baseY - 94);
    ctx.stroke();
    ctx.strokeStyle = '#c88c4b';
    ctx.lineWidth = 3;
    ctx.stroke();

    this._drawMiniShield(ctx, x + 170, baseY - 82, 16, '#c83428', '#ffd257');

    // Gable roof peak
    ctx.fillStyle = '#3d281c';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(x - 18, roofY + 6);
    ctx.lineTo(x + w * 0.5, roofY - 46);
    ctx.lineTo(x + w + 18, roofY + 6);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.strokeStyle = '#3c854b';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(x - 10, roofY + 1);
    ctx.lineTo(x + w * 0.5, roofY - 42);
    ctx.lineTo(x + w + 10, roofY + 1);
    ctx.stroke();

    // Crossed wooden stave gable finials
    ctx.strokeStyle = INK;
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(x + w * 0.5 - 12, roofY - 34);
    ctx.lineTo(x + w * 0.5 + 14, roofY - 60);
    ctx.moveTo(x + w * 0.5 + 12, roofY - 34);
    ctx.lineTo(x + w * 0.5 - 14, roofY - 60);
    ctx.stroke();
    ctx.strokeStyle = '#b4743d';
    ctx.lineWidth = 3;
    ctx.stroke();

    const wave = Math.sin(t * 4.2) * 5;
    ctx.fillStyle = '#d43428';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(x + w * 0.5 + 12, roofY - 58);
    ctx.quadraticCurveTo(x + w * 0.5 + 32, roofY - 62 + wave, x + w * 0.5 + 50, roofY - 52 + wave * 0.8);
    ctx.lineTo(x + w * 0.5 + 12, roofY - 46);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.restore();
  }

  _drawLongship(ctx, game, viewLeft, viewRight, t) {
    if (viewRight < 910 || viewLeft > 1270) return;

    const bridge = game.world.platforms.find((pl) => pl.id === 'bridge_z1');
    const sailProg = bridge ? clamp(bridge.progress, 0, 1) : 0;
    const bob = Math.sin(t * 2.1) * 3.5;

    ctx.save();
    ctx.translate(0, bob);

    const mastX = 1072;
    const deckY = 532;
    const mastTopY = 308;

    ctx.strokeStyle = '#2a201c';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(mastX, mastTopY + 12);
    ctx.lineTo(975, deckY - 12);
    ctx.moveTo(mastX, mastTopY + 12);
    ctx.lineTo(1168, deckY - 26);
    ctx.stroke();

    ctx.fillStyle = '#8b572d';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3;
    roundRectPath(ctx, mastX - 6, mastTopY, 12, deckY - mastTopY + 10, 4);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#ffd257';
    ctx.beginPath();
    ctx.moveTo(mastX, mastTopY);
    ctx.lineTo(mastX + 26, mastTopY - 8 + Math.sin(t * 5) * 3);
    ctx.lineTo(mastX + 20, mastTopY + 6 + Math.sin(t * 5) * 2);
    ctx.lineTo(mastX, mastTopY + 8);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Red-and-white striped sail hoisting smoothly with bridge_z1.progress
    const yardY = lerp(deckY - 46, mastTopY + 34, sailProg);
    const sailH = lerp(24, 154, sailProg);
    const sailW = 114;
    const billow = (10 + Math.sin(t * 3.6) * 5) * (0.25 + sailProg * 0.85);

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(mastX - sailW * 0.5, yardY);
    ctx.lineTo(mastX + sailW * 0.5, yardY);
    ctx.quadraticCurveTo(mastX + sailW * 0.5 + billow, yardY + sailH * 0.5, mastX + sailW * 0.5 - 4, yardY + sailH);
    ctx.quadraticCurveTo(mastX + billow * 0.6, yardY + sailH + 8, mastX - sailW * 0.5 + 4, yardY + sailH);
    ctx.quadraticCurveTo(mastX - sailW * 0.5 + billow * 0.7, yardY + sailH * 0.5, mastX - sailW * 0.5, yardY);
    ctx.closePath();
    ctx.fillStyle = '#fff6e4';
    ctx.fill();

    ctx.save();
    ctx.clip();
    ctx.fillStyle = '#cc2c22';
    const stripes = 7;
    const sw = (sailW + 30) / stripes;
    for (let i = 0; i < stripes; i += 2) {
      ctx.fillRect(mastX - sailW * 0.5 - 8 + i * sw, yardY - 6, sw, sailH + 24);
    }
    ctx.fillStyle = 'rgba(20, 16, 30, 0.14)';
    ctx.fillRect(mastX - sailW, yardY + sailH - 18, sailW * 2, 24);
    ctx.restore();

    ctx.strokeStyle = INK;
    ctx.lineWidth = 3;
    ctx.stroke();

    ctx.fillStyle = '#734523';
    roundRectPath(ctx, mastX - sailW * 0.55, yardY - 6, sailW * 1.1, 10, 5);
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // Clinker oak hull
    ctx.fillStyle = '#8d5329';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(962, deckY - 12);
    ctx.quadraticCurveTo(954, deckY - 46, 976, deckY - 56);
    ctx.quadraticCurveTo(990, deckY - 42, 982, deckY - 8);
    ctx.quadraticCurveTo(1075, deckY + 8, 1152, deckY - 16);
    ctx.quadraticCurveTo(1176, deckY - 42, 1172, deckY - 82);
    ctx.lineTo(1188, deckY - 82);
    ctx.quadraticCurveTo(1196, deckY - 24, 1178, deckY + 26);
    ctx.lineTo(975, deckY + 26);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.strokeStyle = 'rgba(18, 17, 24, 0.5)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(980, deckY + 4);
    ctx.quadraticCurveTo(1075, deckY + 18, 1174, deckY + 2);
    ctx.stroke();

    const shieldCols = [
      ['#d6362a', '#ffd257'],
      ['#2a78a8', '#fff5dc'],
      ['#3b8f54', '#ffd257'],
      ['#d6362a', '#fff5dc'],
      ['#2a78a8', '#ffd257'],
    ];
    for (let i = 0; i < shieldCols.length; i++) {
      this._drawMiniShield(ctx, 1002 + i * 33, deckY + 2, 13, shieldCols[i][0], shieldCols[i][1]);
    }

    // Smiling wooden dragon prow
    ctx.save();
    ctx.translate(1178, deckY - 86);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3;

    ctx.fillStyle = '#d98a38';
    ctx.beginPath();
    ctx.moveTo(-10, 26);
    ctx.lineTo(-22, 14);
    ctx.lineTo(-10, 6);
    ctx.lineTo(-24, -6);
    ctx.lineTo(-8, -14);
    ctx.lineTo(-16, -28);
    ctx.lineTo(2, -20);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#a86531';
    ctx.beginPath();
    ctx.moveTo(-10, 12);
    ctx.quadraticCurveTo(-12, -22, 8, -22);
    ctx.quadraticCurveTo(32, -22, 36, -6);
    ctx.quadraticCurveTo(40, 8, 22, 12);
    ctx.quadraticCurveTo(8, 16, -10, 12);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#e5a44c';
    ctx.beginPath();
    ctx.arc(32, -10, 5.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(10, -8, 7.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = INK;
    ctx.beginPath();
    ctx.arc(12, -8, 3.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(13.5, -10, 1.6, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(4, 3);
    ctx.quadraticCurveTo(18, 11, 31, 1);
    ctx.stroke();
    ctx.fillStyle = '#fff8e2';
    ctx.beginPath();
    ctx.moveTo(20, 5);
    ctx.lineTo(23, 12);
    ctx.lineTo(26, 4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    ctx.restore();
  }

  _drawTingplassScenery(ctx, game, viewLeft, viewRight, t) {
    if (viewRight < 3000 || viewLeft > 4480) return;

    ctx.save();
    if (viewRight > 3160 && viewLeft < 3380) {
      const px = 3210;
      const py = 540;
      ctx.fillStyle = '#6c4529';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.8;
      roundRectPath(ctx, px - 8, py - 92, 16, 92, 5);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#2c7e74';
      ctx.beginPath();
      ctx.moveTo(px + 8, py - 84);
      ctx.lineTo(px + 42, py - 76 + Math.sin(t * 3.1) * 3);
      ctx.lineTo(px + 34, py - 60 + Math.sin(t * 3.1) * 3);
      ctx.lineTo(px + 8, py - 62);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    if (viewRight > 4260 && viewLeft < 4440) {
      const gx = 4351;
      const runes = game.world.interactables.filter((i) => i.type === 'runestone');

      ctx.fillStyle = '#4e5d5e';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 3.2;
      roundRectPath(ctx, gx - 42, 222, 22, 318, 6);
      ctx.fill();
      ctx.stroke();
      roundRectPath(ctx, gx + 20, 222, 22, 318, 6);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#5c6d6c';
      roundRectPath(ctx, gx - 58, 198, 116, 44, 10);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#4a8f58';
      ctx.beginPath();
      ctx.moveTo(gx - 48, 202);
      ctx.quadraticCurveTo(gx - 20, 188, gx + 6, 200);
      ctx.quadraticCurveTo(gx + 32, 190, gx + 48, 202);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      for (let i = 0; i < 3; i++) {
        const sx = gx - 30 + i * 30;
        const sy = 220;
        const isLit = runes[i] ? runes[i].lit : false;
        ctx.fillStyle = isLit ? '#ffd862' : '#253133';
        ctx.strokeStyle = INK;
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.arc(sx, sy, 10, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        if (isLit) {
          const glow = ctx.createRadialGradient(sx, sy, 2, sx, sy, 24);
          glow.addColorStop(0, 'rgba(255, 222, 110, 0.72)');
          glow.addColorStop(1, 'rgba(255, 210, 90, 0)');
          ctx.fillStyle = glow;
          ctx.beginPath();
          ctx.arc(sx, sy, 24, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.fillStyle = isLit ? '#542600' : '#657a7c';
        ctx.font = 'bold 12px VikingText, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(runes[i] ? runes[i].glyph : 'ᚱ', sx, sy + 1);
      }
    }
    ctx.restore();
  }

  _drawStormMast(ctx, viewLeft, viewRight, t) {
    if (viewRight < 4920 || viewLeft > 5160) return;

    ctx.save();
    const mx = 5032;
    ctx.fillStyle = '#5c3c28';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3;
    roundRectPath(ctx, mx - 10, 220, 20, 440, 5);
    ctx.fill();
    ctx.stroke();

    ctx.lineWidth = 7;
    ctx.strokeStyle = INK;
    ctx.beginPath();
    ctx.moveTo(mx - 8, 345);
    ctx.lineTo(mx - 58, 294);
    ctx.moveTo(mx + 8, 345);
    ctx.lineTo(mx + 58, 294);
    ctx.stroke();
    ctx.lineWidth = 3.2;
    ctx.strokeStyle = '#805536';
    ctx.stroke();

    const whip = Math.sin(t * 10.5) * 8;
    ctx.fillStyle = '#cf362a';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(mx + 4, 224);
    ctx.quadraticCurveTo(mx + 34, 216 + whip, mx + 64, 228 - whip * 0.6);
    ctx.lineTo(mx + 4, 242);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  _drawGildehallBackdrop(ctx, game, viewLeft, viewRight, t) {
    if (viewRight < 5740 || viewLeft > 6580) return;

    ctx.save();
    const hx0 = 5820;
    const hx1 = 6535;
    const floorY = 380;
    const roofY = 66;
    const boost = game.auroraBoost;
    const bossStorm = game.world.boss.active && !game.world.boss.defeated && game.world.boss.phase === 2 ? 0.5 : 0;

    ctx.fillStyle = 'rgba(24, 19, 32, 0.88)';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(hx0, floorY);
    ctx.lineTo(hx0, roofY + 60);
    ctx.lineTo((hx0 + hx1) * 0.5, roofY);
    ctx.lineTo(hx1, roofY + 60);
    ctx.lineTo(hx1, floorY);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    if (this._timberPat) {
      ctx.save();
      ctx.globalAlpha = 0.22;
      ctx.fillStyle = this._timberPat;
      ctx.fill();
      ctx.restore();
    }

    // Arched stave windows letting Aurora & storm glow shine through + diagonal light shafts
    const windows = [5910, 6065, 6385];
    for (const wx of windows) {
      const wg = ctx.createLinearGradient(wx, 155, wx, 320);
      wg.addColorStop(0, boost > 0.1 ? '#36d6a9' : bossStorm > 0 ? '#4d5cb8' : '#142a4f');
      wg.addColorStop(0.55, boost > 0.1 ? '#5768b8' : '#24426e');
      wg.addColorStop(1, '#3d5878');
      ctx.fillStyle = wg;
      ctx.strokeStyle = INK;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(wx - 28, 320);
      ctx.lineTo(wx - 28, 195);
      ctx.arc(wx, 195, 28, Math.PI, 0);
      ctx.lineTo(wx + 28, 320);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Volumetric window light beam onto hall floor
      const lg = ctx.createLinearGradient(wx, 180, wx - 40, floorY);
      lg.addColorStop(0, boost > 0.1 ? 'rgba(116, 255, 210, 0.18)' : 'rgba(165, 212, 255, 0.12)');
      lg.addColorStop(1, 'rgba(165, 212, 255, 0)');
      ctx.fillStyle = lg;
      ctx.beginPath();
      ctx.moveTo(wx - 24, 195);
      ctx.lineTo(wx + 24, 195);
      ctx.lineTo(wx - 10, floorY);
      ctx.lineTo(wx - 72, floorY);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = 'rgba(18, 17, 24, 0.55)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(wx, 167);
      ctx.lineTo(wx, 320);
      ctx.moveTo(wx - 28, 245);
      ctx.lineTo(wx + 28, 245);
      ctx.stroke();
    }

    // Carved Norse stave rafters
    ctx.fillStyle = '#5a3520';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(hx0 - 24, roofY + 72);
    ctx.lineTo((hx0 + hx1) * 0.5, roofY - 12);
    ctx.lineTo(hx1 + 24, roofY + 72);
    ctx.lineTo(hx1 + 10, roofY + 94);
    ctx.lineTo((hx0 + hx1) * 0.5, roofY + 14);
    ctx.lineTo(hx0 - 10, roofY + 94);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    roundRectPath(ctx, hx0 + 30, 126, hx1 - hx0 - 60, 18, 6);
    ctx.fill();
    ctx.stroke();

    const pillars = [5845, 5990, 6135, 6315, 6465];
    for (const px of pillars) {
      ctx.fillStyle = '#683d25';
      roundRectPath(ctx, px - 13, 134, 26, floorY - 134, 5);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#d49a3a';
      ctx.fillRect(px - 11, 210, 22, 10);
      ctx.strokeRect(px - 11, 210, 22, 10);
      ctx.fillRect(px - 11, 315, 22, 10);
      ctx.strokeRect(px - 11, 315, 22, 10);
    }

    const banners = [5910, 6065, 6385];
    for (let i = 0; i < banners.length; i++) {
      const bx = banners[i];
      const sway = Math.sin(t * 2.2 + i * 1.4) * 4;
      ctx.fillStyle = i === 1 ? '#1f6c78' : '#b82820';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(bx - 16, 144);
      ctx.lineTo(bx + 16, 144);
      ctx.lineTo(bx + 16 + sway, 210);
      ctx.lineTo(bx + sway, 228);
      ctx.lineTo(bx - 16 + sway, 210);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = '#ffd257';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(bx - 9 + sway * 0.4, 156);
      ctx.lineTo(bx + 9 + sway * 0.4, 156);
      ctx.moveTo(bx + sway * 0.5, 165);
      ctx.lineTo(bx + sway * 0.65, 198);
      ctx.stroke();
    }

    const chandeliers = [5985, 6135, 6320];
    for (let i = 0; i < chandeliers.length; i++) {
      const cx = chandeliers[i];
      const cy = 186 + (i === 1 ? -14 : 0);
      const sw = Math.sin(t * 1.8 + i) * 2.5;
      ctx.strokeStyle = INK;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(cx, 136);
      ctx.lineTo(cx + sw, cy);
      ctx.stroke();
      ctx.fillStyle = '#333642';
      roundRectPath(ctx, cx + sw - 34, cy - 4, 68, 9, 4);
      ctx.fill();
      ctx.stroke();
      const aura = ctx.createRadialGradient(cx + sw, cy - 10, 4, cx + sw, cy - 10, 74);
      aura.addColorStop(0, 'rgba(255, 216, 108, 0.44)');
      aura.addColorStop(1, 'rgba(255, 175, 64, 0)');
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.arc(cx + sw, cy - 10, 74, 0, Math.PI * 2);
      ctx.fill();
      for (let c = -24; c <= 24; c += 24) {
        const fl = Math.sin(t * 14 + c + i) * 2;
        ctx.fillStyle = '#fff5d6';
        ctx.fillRect(cx + sw + c - 3, cy - 14, 6, 10);
        ctx.fillStyle = '#ffbf3b';
        ctx.beginPath();
        ctx.ellipse(cx + sw + c, cy - 19 + fl * 0.3, 4, 7 + fl * 0.3, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Monumental Solhjul (Solar Wheel) behind the Great Bronze Lur
    const sx = 6225;
    const sy = 228;
    const solR = 72;
    const solGlow = ctx.createRadialGradient(sx, sy, 14, sx, sy, 118 + boost * 65);
    solGlow.addColorStop(0, `rgba(255, 226, 118, ${(0.35 + boost * 0.55).toFixed(3)})`);
    solGlow.addColorStop(0.6, `rgba(255, 180, 68, ${(0.14 + boost * 0.32).toFixed(3)})`);
    solGlow.addColorStop(1, 'rgba(255, 180, 68, 0)');
    ctx.fillStyle = solGlow;
    ctx.beginPath();
    ctx.arc(sx, sy, 118 + boost * 65, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(t * (0.06 + boost * 0.25));
    ctx.strokeStyle = INK;
    ctx.lineWidth = 13;
    ctx.beginPath();
    ctx.arc(0, 0, solR, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = boost > 0.1 ? '#ffe06b' : '#d69c3c';
    ctx.lineWidth = 7.5;
    ctx.stroke();

    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      ctx.strokeStyle = INK;
      ctx.lineWidth = 8.5;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(a) * (solR + 18), Math.sin(a) * (solR + 18));
      ctx.stroke();
      ctx.strokeStyle = boost > 0.1 ? '#ffe680' : '#d69c3c';
      ctx.lineWidth = 4;
      ctx.stroke();
    }
    ctx.fillStyle = boost > 0.1 ? '#fff1a6' : '#f2be4e';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, 19, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    ctx.restore();
  }

  _drawWorldMistBands(ctx, game, viewLeft, viewRight, viewBottom, t) {
    // Low drifting mist ribbon hugging fjord waterline & sea-cave floor for rich Ori depth!
    ctx.save();
    if (viewBottom > 520 && viewLeft < 5800) {
      const x0 = Math.max(viewLeft - 40, -60);
      const x1 = Math.min(viewRight + 40, 5800);
      const mg = ctx.createLinearGradient(0, 545, 0, WORLD.waterY + 12);
      mg.addColorStop(0, 'rgba(220, 248, 255, 0)');
      mg.addColorStop(0.65, 'rgba(210, 245, 250, 0.14)');
      mg.addColorStop(1, 'rgba(180, 236, 248, 0.04)');
      ctx.fillStyle = mg;
      ctx.fillRect(x0, 545, x1 - x0, WORLD.waterY - 533);
    }
    if (viewRight > 1540 && viewLeft < 3080 && viewBottom > 930) {
      const sway = Math.sin(t * 0.9) * 18;
      const cg = ctx.createLinearGradient(0, 955, 0, 1032);
      cg.addColorStop(0, 'rgba(92, 224, 232, 0)');
      cg.addColorStop(0.7, 'rgba(92, 224, 232, 0.12)');
      cg.addColorStop(1, 'rgba(92, 224, 232, 0.03)');
      ctx.fillStyle = cg;
      ctx.fillRect(1560 + sway * 0.3, 955, 1500, 77);
    }
    ctx.restore();
  }

  // =========================================================================
  // 3. PLATFORMS, TERRAIN & BOSS RUNE BARRIER
  // =========================================================================

  _platformY(pl, game) {
    if (pl.kind === 'shield_dip') {
      const bob = game.reducedMotion ? 0 : Math.sin(game.time * 2.4 + pl.x * 0.02) * 3.2;
      return pl.baseY + pl.dip + bob;
    }
    return pl.y;
  }

  _drawPlatforms(ctx, game, viewLeft, viewRight, viewTop, viewBottom, t) {
    for (const pl of game.world.platforms) {
      if (pl.kind === 'boss_barrier') {
        if (pl.active && pl.x + pl.w >= viewLeft - 60 && pl.x <= viewRight + 60) {
          this._drawBossBarrier(ctx, pl, t);
        }
        continue;
      }
      const py = this._platformY(pl, game);
      if (pl.x + pl.w < viewLeft - 80 || pl.x > viewRight + 80) continue;
      if (pl.kind !== 'drawbridge' && (py + pl.h < viewTop - 80 || py > viewBottom + 80)) continue;

      switch (pl.kind) {
        case 'pier':
          this._drawPier(ctx, pl, py);
          break;
        case 'timber':
          this._drawTimber(ctx, pl, py);
          break;
        case 'shield_dip':
          this._drawDipShield(ctx, pl, py);
          break;
        case 'drawbridge':
          this._drawDrawbridge(ctx, pl);
          break;
        case 'cliff':
          this._drawCliff(ctx, pl, py, game.zone.id);
          break;
        case 'stone':
          this._drawStone(ctx, pl, py);
          break;
        case 'cave_stone':
        case 'cave_floor':
          this._drawCaveStone(ctx, pl, py);
          break;
        case 'brittle':
          this._drawBrittle(ctx, pl, py, t);
          break;
        case 'gate':
          this._drawGate(ctx, pl, py, game.litRunes);
          break;
        case 'cracking':
          this._drawCrackingSlab(ctx, pl, py, t);
          break;
        case 'hall_floor':
          this._drawHallFloor(ctx, pl, py);
          break;
        default:
          this._drawStone(ctx, pl, py);
      }
    }
  }

  _drawBossBarrier(ctx, pl, t) {
    // Glowing cyan-gold Norse rune wall sealing Great Mead Hall entrance during boss fight!
    ctx.save();
    const cx = pl.x + pl.w * 0.5;
    const pulse = 0.78 + 0.22 * Math.sin(t * 7.2);

    const halo = ctx.createLinearGradient(pl.x - 28, pl.y, pl.x + pl.w + 28, pl.y);
    halo.addColorStop(0, 'rgba(104, 232, 255, 0)');
    halo.addColorStop(0.5, `rgba(104, 232, 255, ${(0.42 * pulse).toFixed(3)})`);
    halo.addColorStop(1, 'rgba(104, 232, 255, 0)');
    ctx.fillStyle = halo;
    ctx.fillRect(pl.x - 28, pl.y, pl.w + 56, pl.h);

    const g = ctx.createLinearGradient(pl.x, pl.y, pl.x + pl.w, pl.y);
    g.addColorStop(0, 'rgba(72, 212, 255, 0.78)');
    g.addColorStop(0.5, 'rgba(235, 252, 255, 0.92)');
    g.addColorStop(1, 'rgba(255, 216, 108, 0.78)');
    ctx.fillStyle = g;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.8;
    roundRectPath(ctx, pl.x + 2, pl.y, pl.w - 4, pl.h, 8);
    ctx.fill();
    ctx.stroke();

    // Floating runic seals drifting vertically inside the barrier
    ctx.fillStyle = '#0e283b';
    ctx.font = 'bold 16px VikingTitle, serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const glyphs = ['ᚦ', 'ᛇ', 'ᛏ', 'ᛉ', 'ᛋ'];
    for (let i = 0; i < glyphs.length; i++) {
      const gy = pl.y + 32 + ((i * 64 + t * 34) % (pl.h - 48));
      ctx.fillText(glyphs[i], cx, gy);
    }
    ctx.restore();
  }

  _drawPier(ctx, pl, py) {
    ctx.save();
    const spacing = 82;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3;
    for (let px = pl.x + 28; px < pl.x + pl.w - 16; px += spacing) {
      ctx.fillStyle = '#4f301d';
      ctx.fillRect(px - 10, py + 18, 20, pl.h - 18);
      ctx.strokeRect(px - 10, py + 18, 20, pl.h - 18);
      if (py + pl.h > WORLD.waterY - 12) {
        ctx.fillStyle = '#2d6b4e';
        ctx.fillRect(px - 10, WORLD.waterY - 12, 20, 14);
      }
    }

    ctx.fillStyle = '#5e3922';
    ctx.fillRect(pl.x, py + 18, pl.w, 16);
    ctx.strokeRect(pl.x, py + 18, pl.w, 16);

    ctx.fillStyle = '#9c6236';
    roundRectPath(ctx, pl.x - 2, py, pl.w + 4, 22, 6);
    ctx.fill();
    if (this._timberPat) {
      ctx.save();
      ctx.clip();
      ctx.globalAlpha = 0.35;
      ctx.fillStyle = this._timberPat;
      ctx.fillRect(pl.x - 2, py, pl.w + 4, 22);
      ctx.restore();
    }
    ctx.fillStyle = '#bd7f4c';
    ctx.fillRect(pl.x + 2, py + 2, pl.w - 4, 6);
    roundRectPath(ctx, pl.x - 2, py, pl.w + 4, 22, 6);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(18, 17, 24, 0.55)';
    ctx.lineWidth = 2;
    for (let sx = pl.x + 36; sx < pl.x + pl.w - 10; sx += 38) {
      ctx.beginPath();
      ctx.moveTo(sx, py + 2);
      ctx.lineTo(sx, py + 20);
      ctx.stroke();
    }

    if (hasProp(pl, 'grass') && pl.grass) {
      ctx.fillStyle = '#479450';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.6;
      roundRectPath(ctx, pl.x, py - 2, Math.min(pl.w - 45, 310), 14, 6);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }

  _drawTimber(ctx, pl, py) {
    ctx.save();
    ctx.fillStyle = '#8e5830';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3;
    roundRectPath(ctx, pl.x, py, pl.w, pl.h, 6);
    ctx.fill();
    if (this._timberPat) {
      ctx.save();
      ctx.clip();
      ctx.globalAlpha = 0.38;
      ctx.fillStyle = this._timberPat;
      ctx.fillRect(pl.x, py, pl.w, pl.h);
      ctx.restore();
    }
    ctx.fillStyle = '#b47745';
    ctx.fillRect(pl.x + 4, py + 3, pl.w - 8, 5);
    ctx.fillStyle = '#623a1d';
    ctx.fillRect(pl.x + 4, py + pl.h - 6, pl.w - 8, 4);
    roundRectPath(ctx, pl.x, py, pl.w, pl.h, 6);
    ctx.stroke();

    ctx.fillStyle = '#475061';
    ctx.fillRect(pl.x + 8, py + 2, 7, pl.h - 4);
    ctx.strokeRect(pl.x + 8, py + 2, 7, pl.h - 4);
    ctx.fillRect(pl.x + pl.w - 15, py + 2, 7, pl.h - 4);
    ctx.strokeRect(pl.x + pl.w - 15, py + 2, 7, pl.h - 4);
    ctx.restore();
  }

  _drawDipShield(ctx, pl, py) {
    ctx.save();
    const idx = parseInt(pl.id.replace(/\D/g, ''), 10) || 1;
    const schemes = [
      ['#cc3127', '#ffd354'],
      ['#2474a6', '#fff5dc'],
      ['#368b52', '#ffd354'],
    ];
    const [c1, c2] = schemes[(idx - 1) % schemes.length];
    const cx = pl.x + pl.w * 0.5;
    const cy = py + pl.h * 0.5;

    ctx.fillStyle = '#5c3820';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3;
    roundRectPath(ctx, pl.x, py + 4, pl.w, pl.h - 2, 10);
    ctx.fill();
    ctx.stroke();

    ctx.save();
    roundRectPath(ctx, pl.x, py, pl.w, pl.h - 4, 10);
    ctx.fillStyle = c1;
    ctx.fill();
    ctx.clip();
    ctx.fillStyle = c2;
    ctx.fillRect(pl.x + pl.w * 0.25, py, pl.w * 0.25, pl.h);
    ctx.fillRect(pl.x + pl.w * 0.75, py, pl.w * 0.25, pl.h);
    ctx.restore();

    roundRectPath(ctx, pl.x, py, pl.w, pl.h - 4, 10);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3;
    ctx.stroke();

    ctx.fillStyle = '#a9bac9';
    ctx.beginPath();
    ctx.ellipse(cx, py + 2, 13, 6, 0, Math.PI, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#ffd97a';
    for (const rx of [pl.x + 12, cx - 22, cx + 22, pl.x + pl.w - 12]) {
      ctx.beginPath();
      ctx.arc(rx, cy - 2, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  _drawDrawbridge(ctx, pl) {
    ctx.save();
    const hx = pl.x;
    const hy = pl.y + pl.h * 0.5;
    const angle = -(1 - clamp(pl.progress, 0, 1)) * 1.42;

    ctx.fillStyle = '#5a361f';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3;
    roundRectPath(ctx, hx - 12, hy - 115, 16, 125, 4);
    ctx.fill();
    ctx.stroke();

    const ringDist = pl.w * 0.72;
    const tipX = hx + Math.cos(angle) * ringDist;
    const tipY = hy + Math.sin(angle) * ringDist;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(hx - 2, hy - 102);
    ctx.lineTo(tipX, tipY);
    ctx.stroke();
    ctx.strokeStyle = '#9aa6b8';
    ctx.lineWidth = 2;
    ctx.setLineDash([5, 4]);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.save();
    ctx.translate(hx, hy);
    ctx.rotate(angle);
    ctx.fillStyle = '#995f34';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3.2;
    roundRectPath(ctx, 0, -pl.h * 0.5, pl.w, pl.h, 6);
    ctx.fill();
    ctx.fillStyle = '#bd7f4c';
    ctx.fillRect(6, -pl.h * 0.5 + 3, pl.w - 12, 5);
    ctx.stroke();

    ctx.fillStyle = '#475061';
    for (let sx = 24; sx < pl.w - 14; sx += 52) {
      ctx.fillRect(sx, -pl.h * 0.5 + 2, 10, pl.h - 4);
      ctx.strokeRect(sx, -pl.h * 0.5 + 2, 10, pl.h - 4);
    }
    ctx.restore();

    ctx.fillStyle = '#d8a647';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.arc(hx, hy, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  _drawCliff(ctx, pl, py, zoneId) {
    ctx.save();
    const rockBase = zoneId === 'storm' ? '#46415c' : '#535f6b';
    const rockDark = zoneId === 'storm' ? '#2c2840' : '#35404d';
    const rockLight = zoneId === 'storm' ? '#655d80' : '#738291';
    const grassCol = zoneId === 'storm' ? '#447a57' : '#4a9b54';
    const grassHi = zoneId === 'storm' ? '#629c72' : '#70be68';

    ctx.fillStyle = rockBase;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3.2;
    roundRectPath(ctx, pl.x, py, pl.w, pl.h, 8);
    ctx.fill();

    ctx.save();
    ctx.clip();
    ctx.fillStyle = rockDark;
    ctx.fillRect(pl.x, py + 34, pl.w, pl.h);
    ctx.fillStyle = rockLight;
    for (let rx = pl.x + 12; rx < pl.x + pl.w; rx += 68) {
      ctx.beginPath();
      ctx.moveTo(rx, py + 12);
      ctx.lineTo(rx + 42, py + 12);
      ctx.lineTo(rx + 28, py + 52);
      ctx.lineTo(rx - 6, py + 44);
      ctx.closePath();
      ctx.fill();
    }
    if (this._stonePat) {
      ctx.globalAlpha = 0.42;
      ctx.fillStyle = this._stonePat;
      ctx.fillRect(pl.x, py, pl.w, pl.h);
      ctx.globalAlpha = 1;
    }
    ctx.strokeStyle = 'rgba(18, 17, 24, 0.45)';
    ctx.lineWidth = 2.2;
    for (let rx = pl.x + 48; rx < pl.x + pl.w - 16; rx += 74) {
      ctx.beginPath();
      ctx.moveTo(rx, py + 22);
      ctx.lineTo(rx - 8, py + 58);
      ctx.lineTo(rx + 4, py + Math.min(pl.h - 10, 108));
      ctx.stroke();
    }
    ctx.restore();

    roundRectPath(ctx, pl.x, py, pl.w, pl.h, 8);
    ctx.stroke();

    if (hasProp(pl, 'grass') && pl.grass) {
      ctx.fillStyle = grassCol;
      ctx.strokeStyle = INK;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(pl.x - 3, py + 4);
      ctx.quadraticCurveTo(pl.x + pl.w * 0.5, py - 4, pl.x + pl.w + 3, py + 4);
      ctx.lineTo(pl.x + pl.w + 3, py + 17);
      for (let gx = pl.x + pl.w; gx >= pl.x; gx -= 26) {
        const drop = 16 + ((gx * 7) % 10);
        ctx.quadraticCurveTo(gx - 13, py + drop + 5, Math.max(pl.x - 3, gx - 26), py + 16);
      }
      ctx.closePath();
      ctx.fill();
      if (this._mossPat) {
        ctx.save();
        ctx.clip();
        ctx.globalAlpha = 0.45;
        ctx.fillStyle = this._mossPat;
        ctx.fillRect(pl.x - 4, py - 4, pl.w + 8, 34);
        ctx.restore();
      }
      ctx.stroke();

      ctx.fillStyle = grassHi;
      ctx.fillRect(pl.x + 4, py + 1, pl.w - 8, 5);
    }
    ctx.restore();
  }

  _drawStone(ctx, pl, py) {
    ctx.save();
    ctx.fillStyle = '#5e6b74';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3;
    roundRectPath(ctx, pl.x, py, pl.w, pl.h, 7);
    ctx.fill();

    ctx.save();
    ctx.clip();
    ctx.fillStyle = '#7e8f99';
    ctx.fillRect(pl.x, py, pl.w, 8);
    ctx.fillStyle = '#3f4a54';
    ctx.fillRect(pl.x, py + pl.h - 8, pl.w, 10);
    if (this._stonePat) {
      ctx.globalAlpha = 0.35;
      ctx.fillStyle = this._stonePat;
      ctx.fillRect(pl.x, py, pl.w, pl.h);
      ctx.globalAlpha = 1;
    }

    ctx.strokeStyle = 'rgba(18, 17, 24, 0.42)';
    ctx.lineWidth = 2;
    if (pl.h > 80) {
      for (let sy = py + 34; sy < py + pl.h - 14; sy += 34) {
        ctx.beginPath();
        ctx.moveTo(pl.x + 2, sy);
        ctx.lineTo(pl.x + pl.w - 2, sy);
        ctx.stroke();
      }
      ctx.fillStyle = '#4e965a';
      ctx.fillRect(pl.x, py + 18, 6, 36);
      ctx.fillRect(pl.x + pl.w - 6, py + 58, 6, 42);
    } else {
      for (let sx = pl.x + 44; sx < pl.x + pl.w - 12; sx += 46) {
        ctx.beginPath();
        ctx.moveTo(sx, py + 2);
        ctx.lineTo(sx, py + pl.h - 2);
        ctx.stroke();
      }
    }
    ctx.restore();

    roundRectPath(ctx, pl.x, py, pl.w, pl.h, 7);
    ctx.stroke();

    if (hasProp(pl, 'grass') && pl.grass) {
      ctx.fillStyle = '#4a9b54';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.6;
      roundRectPath(ctx, pl.x - 2, py - 2, pl.w + 4, 11, 5);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }

  _drawCaveStone(ctx, pl, py) {
    ctx.save();
    ctx.fillStyle = '#1d3345';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3.2;
    roundRectPath(ctx, pl.x, py, pl.w, pl.h, 6);
    ctx.fill();

    ctx.save();
    ctx.clip();
    ctx.fillStyle = '#2d4d63';
    ctx.fillRect(pl.x, py, pl.w, 10);
    ctx.fillStyle = '#11202e';
    ctx.fillRect(pl.x, py + 32, pl.w, pl.h);
    if (this._stonePat) {
      ctx.globalAlpha = 0.3;
      ctx.fillStyle = this._stonePat;
      ctx.fillRect(pl.x, py, pl.w, pl.h);
      ctx.globalAlpha = 1;
    }
    ctx.fillStyle = 'rgba(110, 224, 224, 0.25)';
    ctx.fillRect(pl.x + 6, py + 2, pl.w - 12, 3);
    ctx.restore();

    roundRectPath(ctx, pl.x, py, pl.w, pl.h, 6);
    ctx.stroke();
    ctx.restore();
  }

  _drawBrittle(ctx, pl, py, t) {
    ctx.save();
    if (pl.broken) {
      ctx.fillStyle = '#9c6c42';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(pl.x + 2, py + pl.h);
      ctx.lineTo(pl.x + 8, py + pl.h - 20);
      ctx.lineTo(pl.x + 18, py + pl.h - 10);
      ctx.lineTo(pl.x + 26, py + pl.h - 24);
      ctx.lineTo(pl.x + pl.w - 2, py + pl.h);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      return;
    }

    ctx.fillStyle = '#b4804c';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3;
    roundRectPath(ctx, pl.x, py, pl.w, pl.h, 5);
    ctx.fill();
    ctx.stroke();

    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.2;
    for (let sy = py + 22; sy < py + pl.h - 10; sy += 24) {
      ctx.beginPath();
      ctx.moveTo(pl.x + 2, sy);
      ctx.lineTo(pl.x + pl.w - 2, sy);
      ctx.stroke();
    }

    const pulse = 0.55 + 0.45 * Math.sin(t * 4.5);
    ctx.strokeStyle = `rgba(126, 232, 255, ${(0.75 * pulse + 0.2).toFixed(3)})`;
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.moveTo(pl.x + pl.w * 0.5, py + 12);
    ctx.lineTo(pl.x + 8, py + pl.h * 0.35);
    ctx.lineTo(pl.x + pl.w - 7, py + pl.h * 0.58);
    ctx.lineTo(pl.x + 10, py + pl.h * 0.82);
    ctx.stroke();

    ctx.strokeStyle = '#634125';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(pl.x + 4, py + 16);
    ctx.lineTo(pl.x + pl.w - 4, py + pl.h - 16);
    ctx.stroke();
    ctx.restore();
  }

  _drawGate(ctx, pl, py, litRunes) {
    ctx.save();
    ctx.fillStyle = '#536264';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3.2;
    roundRectPath(ctx, pl.x, py, pl.w, pl.h, 6);
    ctx.fill();
    ctx.stroke();

    const glow = litRunes >= 3 ? '#ffd85e' : '#354144';
    ctx.strokeStyle = glow;
    ctx.lineWidth = 3;
    const cx = pl.x + pl.w * 0.5;
    ctx.beginPath();
    ctx.moveTo(cx, py + 18);
    ctx.lineTo(cx, py + pl.h - 18);
    ctx.moveTo(cx - 10, py + pl.h * 0.5);
    ctx.lineTo(cx, py + pl.h * 0.5 - 16);
    ctx.lineTo(cx + 10, py + pl.h * 0.5);
    ctx.lineTo(cx, py + pl.h * 0.5 + 16);
    ctx.closePath();
    ctx.stroke();
    ctx.restore();
  }

  _drawCrackingSlab(ctx, pl, py, t) {
    ctx.save();
    if (pl.state === 'gone') {
      const alpha = 0.25 + 0.15 * Math.sin(t * 6);
      ctx.strokeStyle = `rgba(182, 168, 232, ${alpha.toFixed(3)})`;
      ctx.lineWidth = 2.4;
      ctx.setLineDash([7, 6]);
      roundRectPath(ctx, pl.x, py, pl.w, pl.h, 7);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
      return;
    }

    let jx = 0;
    let jy = 0;
    if (pl.state === 'shaking') {
      const intensity = 2.2 + pl.timer * 5.5;
      jx = Math.sin(t * 78 + pl.x) * intensity;
      jy = Math.cos(t * 94 + pl.y) * intensity * 0.65;
    }

    ctx.translate(jx, jy);
    ctx.fillStyle = pl.state === 'shaking' ? '#584e75' : '#4a4566';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3;
    roundRectPath(ctx, pl.x, py, pl.w, pl.h, 7);
    ctx.fill();
    ctx.fillStyle = '#6f6894';
    ctx.fillRect(pl.x + 5, py + 3, pl.w - 10, 5);
    ctx.stroke();

    ctx.strokeStyle = pl.state === 'shaking' ? '#ffe072' : 'rgba(18, 17, 24, 0.55)';
    ctx.lineWidth = pl.state === 'shaking' ? 3 : 2;
    const cx = pl.x + pl.w * 0.5;
    ctx.beginPath();
    ctx.moveTo(cx - 26, py + 2);
    ctx.lineTo(cx - 12, py + 14);
    ctx.lineTo(cx + 8, py + 11);
    ctx.lineTo(cx + 28, py + pl.h - 2);
    ctx.moveTo(cx - 12, py + 14);
    ctx.lineTo(cx - 22, py + pl.h - 2);
    ctx.stroke();
    ctx.restore();
  }

  _drawHallFloor(ctx, pl, py) {
    ctx.save();
    ctx.fillStyle = '#3b4254';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3.2;
    roundRectPath(ctx, pl.x, py, pl.w, pl.h, 6);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#8b542c';
    roundRectPath(ctx, pl.x, py, pl.w, 28, 5);
    ctx.fill();
    if (this._timberPat) {
      ctx.save();
      ctx.clip();
      ctx.globalAlpha = 0.35;
      ctx.fillStyle = this._timberPat;
      ctx.fillRect(pl.x, py, pl.w, 28);
      ctx.restore();
    }
    ctx.fillStyle = '#b57440';
    ctx.fillRect(pl.x + 4, py + 3, pl.w - 8, 6);
    roundRectPath(ctx, pl.x, py, pl.w, 28, 5);
    ctx.stroke();

    ctx.fillStyle = '#b52820';
    ctx.fillRect(5840, py + 1, 560, 10);
    ctx.fillStyle = '#ffd257';
    ctx.fillRect(5840, py + 1, 560, 2.5);
    ctx.fillRect(5840, py + 9, 560, 2);
    ctx.restore();
  }

  // =========================================================================
  // 4. BIOLUMINESCENT FLORA, GRASS, HAZARDS, BOUNCERS & POGO CRYSTALS
  // =========================================================================

  _drawBioFlora(ctx, viewLeft, viewRight, viewBottom, t) {
    ctx.save();
    for (const fl of this._bioFlora) {
      if (fl.x < viewLeft - 60 || fl.x > viewRight + 60 || fl.y - 45 > viewBottom) continue;
      const pulse = 0.72 + 0.28 * Math.sin(t * 2.6 + fl.x * 0.03);
      ctx.save();
      ctx.translate(fl.x, fl.y);
      ctx.scale(fl.sc, fl.sc);

      const halo = ctx.createRadialGradient(0, -14, 2, 0, -14, 34);
      halo.addColorStop(0, `rgba(110, 250, 232, ${(0.34 * pulse).toFixed(3)})`);
      halo.addColorStop(1, 'rgba(110, 250, 232, 0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(0, -14, 34, 0, Math.PI * 2);
      ctx.fill();

      // Cluster of 2 glowing Ori-style Nordic cave mushrooms
      const caps = [
        { sx: -7, h: 14, r: 8 },
        { sx: 6, h: 22, r: 10.5 },
      ];
      for (const m of caps) {
        const sw = Math.sin(t * 1.8 + fl.x + m.sx) * 1.5;
        ctx.strokeStyle = INK;
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.moveTo(m.sx, 0);
        ctx.quadraticCurveTo(m.sx + sw * 0.5, -m.h * 0.5, m.sx + sw, -m.h);
        ctx.stroke();
        ctx.strokeStyle = '#d4f7f0';
        ctx.lineWidth = 2.4;
        ctx.stroke();

        ctx.fillStyle = fl.col;
        ctx.strokeStyle = INK;
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.arc(m.sx + sw, -m.h, m.r, Math.PI, Math.PI * 2);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Luminous cap dots
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(m.sx + sw - m.r * 0.3, -m.h - m.r * 0.45, 1.5, 0, Math.PI * 2);
        ctx.arc(m.sx + sw + m.r * 0.25, -m.h - m.r * 0.55, 1.2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
    ctx.restore();
  }

  _drawGrass(ctx, game, viewLeft, viewRight, viewTop, viewBottom) {
    ctx.save();
    const isStorm = game.zone.id === 'storm';
    ctx.lineCap = 'round';
    for (const g of game.world.grass) {
      if (g.x < viewLeft - 20 || g.x > viewRight + 20 || g.y < viewTop - 20 || g.y > viewBottom + 20) continue;
      const tipX = g.x + g.bend * g.h * 1.1;
      const tipY = g.y - g.h;
      ctx.strokeStyle = INK;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(g.x, g.y + 1);
      ctx.quadraticCurveTo(g.x + g.bend * g.h * 0.4, g.y - g.h * 0.55, tipX, tipY);
      ctx.stroke();

      ctx.strokeStyle = isStorm ? '#5b9e6c' : '#65c462';
      ctx.lineWidth = 2.6;
      ctx.stroke();
    }
    ctx.restore();
  }

  _drawHazards(ctx, game, viewLeft, viewRight, t) {
    // Jagged dark-inked fjord thorns & glacial ice spikes (pogo-bounceable!)
    ctx.save();
    for (const hz of game.world.hazards) {
      if (hz.x + hz.w < viewLeft - 30 || hz.x > viewRight + 30) continue;
      const isIce = hz.kind === 'ice_spikes';
      const baseY = hz.y + hz.h;
      const spikes = Math.max(3, Math.floor(hz.w / 13));
      const sw = hz.w / spikes;

      // Subtle pale danger sheen underneath tips
      const sheen = 0.25 + 0.15 * Math.sin(t * 4.5 + hz.x);
      ctx.fillStyle = isIce
        ? `rgba(155, 240, 255, ${sheen.toFixed(3)})`
        : `rgba(255, 110, 128, ${(sheen * 0.85).toFixed(3)})`;
      ctx.fillRect(hz.x, hz.y + 2, hz.w, hz.h - 2);

      for (let i = 0; i < spikes; i++) {
        const sx = hz.x + i * sw;
        const tipH = hz.h + (i % 2 === 0 ? 3 : -1);
        const lean = isIce ? 0 : (i % 2 === 0 ? 2 : -2);

        ctx.fillStyle = isIce ? '#70d8f2' : '#4a2335';
        ctx.strokeStyle = INK;
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.moveTo(sx, baseY);
        ctx.lineTo(sx + sw * 0.5 + lean, baseY - tipH);
        ctx.lineTo(sx + sw, baseY);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Crisp pale glint along sharp leading edge (signals pogo-ability!)
        ctx.strokeStyle = isIce ? '#eefcff' : '#f7dce0';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(sx + sw * 0.28, baseY - tipH * 0.38);
        ctx.lineTo(sx + sw * 0.5 + lean, baseY - tipH + 2);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  _drawBouncers(ctx, game, viewLeft, viewRight, t) {
    for (const b of game.world.bouncers) {
      if (b.x + b.w < viewLeft - 40 || b.x > viewRight + 40) continue;

      const cx = b.x + b.w * 0.5;
      const by = b.y + b.h;
      const sx = 1 + b.squash * 0.28;
      const sy = 1 - b.squash * 0.34;
      const bob = b.style === 'cloud' ? Math.sin(t * 3.1 + b.x * 0.02) * 3 : 0;

      ctx.save();
      ctx.translate(cx, by + bob);
      ctx.scale(sx, sy);

      if (b.style === 'shield') {
        ctx.strokeStyle = INK;
        ctx.lineWidth = 5.5;
        ctx.beginPath();
        ctx.moveTo(-12, 0);
        ctx.lineTo(12, -5);
        ctx.lineTo(-10, -10);
        ctx.lineTo(10, -15);
        ctx.stroke();
        ctx.strokeStyle = '#b4c2d1';
        ctx.lineWidth = 2.4;
        ctx.stroke();

        ctx.fillStyle = '#d9372a';
        ctx.strokeStyle = INK;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.ellipse(0, -18, b.w * 0.52, 11, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#ffd456';
        ctx.beginPath();
        ctx.ellipse(0, -19, b.w * 0.30, 6.5, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#e8f4ff';
        ctx.beginPath();
        ctx.ellipse(0, -21, 9, 4, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else if (b.style === 'buoy') {
        const pulse = 0.75 + 0.25 * Math.sin(t * 3.6 + b.x * 0.03);
        const halo = ctx.createRadialGradient(0, -14, 4, 0, -14, 48);
        halo.addColorStop(0, `rgba(118, 245, 255, ${(0.45 * pulse).toFixed(3)})`);
        halo.addColorStop(1, 'rgba(118, 245, 255, 0)');
        ctx.fillStyle = halo;
        ctx.beginPath();
        ctx.arc(0, -14, 48, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#4ad5e0';
        ctx.strokeStyle = INK;
        ctx.lineWidth = 3;
        roundRectPath(ctx, -b.w * 0.5, -b.h, b.w, b.h, 13);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#a8f8ff';
        ctx.beginPath();
        ctx.ellipse(-6, -b.h + 7, b.w * 0.28, 3.6, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = '#754e28';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(-14, -b.h + 2);
        ctx.lineTo(-14, -2);
        ctx.moveTo(14, -b.h + 2);
        ctx.lineTo(14, -2);
        ctx.stroke();
      } else {
        const glow = ctx.createRadialGradient(0, -14, 6, 0, -14, 58);
        glow.addColorStop(0, 'rgba(255, 232, 145, 0.34)');
        glow.addColorStop(1, 'rgba(255, 232, 145, 0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(0, -14, 58, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#f2eefc';
        ctx.strokeStyle = INK;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(-b.w * 0.44, -2);
        ctx.arc(-b.w * 0.32, -13, 15, Math.PI * 0.5, Math.PI * 1.65);
        ctx.arc(0, -21, 19, Math.PI * 1.05, Math.PI * 1.95);
        ctx.arc(b.w * 0.32, -13, 15, Math.PI * 1.35, Math.PI * 0.5);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#ffd452';
        ctx.strokeStyle = INK;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(2, -23);
        ctx.lineTo(-7, -11);
        ctx.lineTo(0, -11);
        ctx.lineTo(-3, -2);
        ctx.lineTo(8, -14);
        ctx.lineTo(1, -14);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  _drawPogoNodes(ctx, game, viewLeft, viewRight, t) {
    // Hanging Ori-style glowing cyan-gold Runic Spirit Lantern Crystals!
    for (const node of game.world.pogoNodes) {
      if (node.x < viewLeft - 60 || node.x > viewRight + 60) continue;

      const bob = Math.sin(t * 2.8 + node.glowPhase) * 4.5;
      const hitPulse = clamp(node.hitTimer / 0.38, 0, 1);
      const sc = 1 + hitPulse * 0.32;
      const nx = node.x;
      const ny = node.y + bob;

      ctx.save();
      ctx.translate(nx, ny);

      // Luminous Ori spirit aura
      const auraR = 46 + hitPulse * 24 + Math.sin(t * 4 + node.glowPhase) * 5;
      const halo = ctx.createRadialGradient(0, 0, 4, 0, 0, auraR);
      halo.addColorStop(0, hitPulse > 0.1 ? 'rgba(255, 245, 165, 0.85)' : 'rgba(126, 245, 255, 0.62)');
      halo.addColorStop(0.55, 'rgba(92, 215, 248, 0.22)');
      halo.addColorStop(1, 'rgba(92, 215, 248, 0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(0, 0, auraR, 0, Math.PI * 2);
      ctx.fill();

      // Subtle orbiting spirit wisp ring (signals pogo-bounce anchor!)
      ctx.strokeStyle = hitPulse > 0.1 ? '#ffe878' : 'rgba(170, 250, 255, 0.65)';
      ctx.lineWidth = 2;
      ctx.setLineDash([7, 7]);
      ctx.lineDashOffset = -t * 24;
      ctx.beginPath();
      ctx.arc(0, 0, node.r - 1, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      // Delicate hanging brass lantern ring on top
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.arc(0, -19, 5, 0, Math.PI * 2);
      ctx.stroke();

      // Faceted cyan-gold diamond crystal core
      ctx.scale(sc, sc);
      ctx.fillStyle = hitPulse > 0.15 ? '#fff6b0' : '#7ef4ff';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.8;
      ctx.beginPath();
      ctx.moveTo(0, -16);
      ctx.lineTo(13, 0);
      ctx.lineTo(0, 17);
      ctx.lineTo(-13, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Inner crystal facet & golden highlight core
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(0, -9);
      ctx.lineTo(5.5, 0);
      ctx.lineTo(0, 8);
      ctx.lineTo(-5.5, 0);
      ctx.closePath();
      ctx.fill();

      // Bronze Nordic cradle chevrons top & bottom
      ctx.fillStyle = '#e5b048';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(-8, -11);
      ctx.lineTo(0, -17);
      ctx.lineTo(8, -11);
      ctx.lineTo(0, -13);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.restore();
    }
  }

  // =========================================================================
  // 5. VARDES, RUNESTONES & INTERACTABLES
  // =========================================================================

  _drawVardes(ctx, game, viewLeft, viewRight, t) {
    for (const v of game.world.vardes) {
      if (v.x < viewLeft - 80 || v.x > viewRight + 80) continue;

      ctx.save();
      ctx.translate(v.x, v.y);

      if (v.lit) {
        const pulse = 0.85 + 0.15 * Math.sin(t * 7.5 + v.x);
        const halo = ctx.createRadialGradient(0, -48, 4, 0, -48, 68 * pulse);
        halo.addColorStop(0, 'rgba(255, 224, 108, 0.58)');
        halo.addColorStop(0.55, 'rgba(255, 148, 48, 0.22)');
        halo.addColorStop(1, 'rgba(255, 130, 32, 0)');
        ctx.fillStyle = halo;
        ctx.beginPath();
        ctx.arc(0, -48, 68 * pulse, 0, Math.PI * 2);
        ctx.fill();
      }

      const stones = [
        { y: -9, w: 40, h: 18, c: '#5c6773' },
        { y: -24, w: 32, h: 16, c: '#6e7c8a' },
        { y: -37, w: 24, h: 14, c: '#7d8c99' },
      ];
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.8;
      for (const s of stones) {
        ctx.fillStyle = s.c;
        roundRectPath(ctx, -s.w * 0.5, s.y - s.h * 0.5, s.w, s.h, 7);
        ctx.fill();
        ctx.stroke();
      }

      ctx.fillStyle = '#383d4a';
      ctx.beginPath();
      ctx.moveTo(-13, -44);
      ctx.lineTo(13, -44);
      ctx.lineTo(16, -53);
      ctx.lineTo(-16, -53);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      if (v.lit) {
        const sw = Math.sin(t * 11 + v.x) * 3.5;
        const fh = 24 + Math.cos(t * 14 + v.x) * 4;
        ctx.fillStyle = '#ff6b26';
        ctx.strokeStyle = INK;
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(-11, -52);
        ctx.quadraticCurveTo(-13, -52 - fh * 0.6, sw, -52 - fh);
        ctx.quadraticCurveTo(13, -52 - fh * 0.6, 11, -52);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#ffe56b';
        ctx.beginPath();
        ctx.moveTo(-6, -52);
        ctx.quadraticCurveTo(-6, -52 - fh * 0.4, sw * 0.6, -52 - fh * 0.68);
        ctx.quadraticCurveTo(6, -52 - fh * 0.4, 6, -52);
        ctx.closePath();
        ctx.fill();
      } else {
        ctx.fillStyle = '#4e3729';
        ctx.fillRect(-9, -57, 18, 5);
        ctx.strokeRect(-9, -57, 18, 5);
      }

      ctx.restore();

      if (game.target && game.target.type === 'varde' && game.target.id === v.id) {
        this._drawTargetMarker(ctx, v.x, v.y - 88, t);
      }
    }
  }

  _drawRunestoneBeams(ctx, game, t) {
    const gateX = 4351;
    const gateY = 220;
    const runes = game.world.interactables.filter((i) => i.type === 'runestone' && i.lit);
    if (runes.length === 0) return;

    ctx.save();
    for (let i = 0; i < runes.length; i++) {
      const r = runes[i];
      const sx = r.x;
      const sy = r.y - 46;
      const ex = gateX - 30 + i * 30;
      const ey = gateY;
      const midX = (sx + ex) * 0.5;
      const midY = Math.min(sy, ey) - 65 + Math.sin(t * 3.5 + i) * 10;

      ctx.strokeStyle = 'rgba(255, 214, 92, 0.28)';
      ctx.lineWidth = 11;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.quadraticCurveTo(midX, midY, ex, ey);
      ctx.stroke();

      ctx.strokeStyle = '#ffea85';
      ctx.lineWidth = 3.2;
      ctx.setLineDash([12, 8]);
      ctx.lineDashOffset = -t * 54;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.quadraticCurveTo(midX, midY, ex, ey);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.restore();
  }

  _drawInteractables(ctx, game, viewLeft, viewRight, t) {
    for (const inter of game.world.interactables) {
      if (inter.type === 'npc') continue;
      if (inter.x < viewLeft - 110 || inter.x > viewRight + 110) continue;

      const isTarget = game.target && game.target.id === inter.id;

      if (inter.type === 'crank') {
        this._drawSailCrank(ctx, inter, t);
      } else if (inter.type === 'shrine') {
        this._drawDashShrine(ctx, inter, t);
      } else if (inter.type === 'runestone') {
        this._drawRunestone(ctx, inter, t);
      } else if (inter.type === 'fact') {
        this._drawFactStone(ctx, inter, t);
      } else if (inter.type === 'lur') {
        this._drawGreatLur(ctx, inter, game, t);
      }

      if (isTarget) {
        this._drawTargetMarker(ctx, inter.x, inter.y - (inter.type === 'lur' ? 114 : 92), t);
      }
    }
  }

  _drawSailCrank(ctx, inter, t) {
    ctx.save();
    ctx.translate(inter.x, inter.y);
    ctx.fillStyle = '#734525';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3;
    roundRectPath(ctx, -18, -44, 36, 44, 6);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#d4b072';
    roundRectPath(ctx, -13, -36, 26, 22, 4);
    ctx.fill();
    ctx.stroke();

    const rot = inter.triggered ? Math.PI * 1.4 : Math.sin(t * 2.2) * 0.2;
    ctx.save();
    ctx.translate(0, -48);
    ctx.rotate(rot);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.arc(0, 0, 15, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = inter.triggered ? '#ffd456' : '#c89b44';
    ctx.lineWidth = 3.5;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-15, 0);
    ctx.lineTo(15, 0);
    ctx.moveTo(0, -15);
    ctx.lineTo(0, 15);
    ctx.stroke();
    ctx.restore();
    ctx.restore();
  }

  _drawDashShrine(ctx, inter, t) {
    ctx.save();
    ctx.translate(inter.x, inter.y);

    const pulse = 0.78 + 0.22 * Math.sin(t * 4.0);
    const halo = ctx.createRadialGradient(0, -48, 8, 0, -48, 86);
    halo.addColorStop(0, `rgba(116, 234, 255, ${(0.58 * pulse).toFixed(3)})`);
    halo.addColorStop(1, 'rgba(116, 234, 255, 0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(0, -48, 86, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#2d4559';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3.2;
    roundRectPath(ctx, -34, -18, 68, 18, 6);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#3c5c75';
    ctx.beginPath();
    ctx.moveTo(-24, -18);
    ctx.lineTo(-18, -86);
    ctx.lineTo(0, -100);
    ctx.lineTo(18, -86);
    ctx.lineTo(24, -18);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    const bob = Math.sin(t * 3.4) * 5;
    ctx.save();
    ctx.translate(0, -56 + bob);
    ctx.fillStyle = inter.triggered ? '#a6f4ff' : '#58d6ff';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.arc(0, 0, 19, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-9, 0);
    ctx.lineTo(8, 0);
    ctx.moveTo(2, -7);
    ctx.lineTo(9, 0);
    ctx.lineTo(2, 7);
    ctx.stroke();
    ctx.restore();
    ctx.restore();
  }

  _drawRunestone(ctx, inter, t) {
    ctx.save();
    ctx.translate(inter.x, inter.y);

    if (inter.lit) {
      const g = ctx.createRadialGradient(0, -42, 6, 0, -42, 72);
      g.addColorStop(0, 'rgba(255, 224, 102, 0.62)');
      g.addColorStop(1, 'rgba(255, 200, 68, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, -42, 72, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.fillStyle = inter.lit ? '#667573' : '#4a5759';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(-22, 0);
    ctx.lineTo(-18, -66);
    ctx.quadraticCurveTo(0, -86, 18, -66);
    ctx.lineTo(22, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.strokeStyle = inter.lit ? '#ffd85e' : 'rgba(18, 17, 24, 0.45)';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(-13, -10);
    ctx.lineTo(-11, -58);
    ctx.quadraticCurveTo(0, -72, 11, -58);
    ctx.lineTo(13, -10);
    ctx.stroke();

    const pulse = 0.7 + 0.3 * Math.sin(t * 4 + inter.x);
    ctx.fillStyle = inter.lit ? '#fff2a6' : `rgba(255, 212, 102, ${(0.35 * pulse).toFixed(3)})`;
    ctx.font = 'bold 28px VikingTitle, serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(inter.glyph || 'ᚱ', 0, -38);
    ctx.restore();
  }

  _drawFactStone(ctx, inter, t) {
    ctx.save();
    ctx.translate(inter.x, inter.y);

    const pulse = 0.7 + 0.3 * Math.sin(t * 3.8 + inter.x * 0.04);
    const halo = ctx.createRadialGradient(0, -30, 3, 0, -30, 48);
    halo.addColorStop(
      0,
      inter.read
        ? 'rgba(126, 240, 176, 0.34)'
        : `rgba(255, 218, 102, ${(0.48 * pulse).toFixed(3)})`,
    );
    halo.addColorStop(1, 'rgba(255, 218, 102, 0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(0, -30, 48, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#5c544e';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.8;
    roundRectPath(ctx, -18, -54, 36, 54, 8);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = inter.read ? '#3c524a' : '#4a433e';
    roundRectPath(ctx, -12, -48, 24, 38, 5);
    ctx.fill();
    ctx.stroke();

    // Glowing Spirit Crystal cluster tucked at top if crystalHit === false
    if (!inter.crystalHit) {
      ctx.fillStyle = '#7ef4ff';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(8, -51);
      ctx.lineTo(14, -63);
      ctx.lineTo(19, -51);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    ctx.fillStyle = inter.read ? '#8af2b6' : '#ffd862';
    ctx.font = 'bold 20px VikingTitle, serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('ᚱ', 0, -28);

    if (!inter.read) {
      const sy = -64 + Math.sin(t * 4.2 + inter.x) * 4;
      ctx.fillStyle = '#ffe57a';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(0, sy - 6);
      ctx.lineTo(2.5, sy - 2);
      ctx.lineTo(6, sy);
      ctx.lineTo(2.5, sy + 2);
      ctx.lineTo(0, sy + 6);
      ctx.lineTo(-2.5, sy + 2);
      ctx.lineTo(-6, sy);
      ctx.lineTo(-2.5, sy - 2);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }

  _drawGreatLur(ctx, inter, game, t) {
    ctx.save();
    ctx.translate(inter.x, inter.y);

    const locked = !game.world.boss.defeated;
    const active = inter.triggered || game.finaleTriggered;
    const vib = active ? Math.sin(t * 48) * 2.5 : 0;

    if (active) {
      for (let i = 0; i < 3; i++) {
        const phase = (t * 1.4 + i * 0.33) % 1;
        const r = 24 + phase * 115;
        ctx.strokeStyle = `rgba(255, 224, 108, ${((1 - phase) * 0.8).toFixed(3)})`;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(24, -84, r, -Math.PI * 0.65, Math.PI * 0.35);
        ctx.stroke();
      }
    }

    ctx.fillStyle = '#6c3e22';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3.2;
    roundRectPath(ctx, -36, -24, 72, 24, 6);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#d49a3a';
    ctx.fillRect(-30, -18, 60, 5);

    ctx.save();
    ctx.translate(vib, 0);
    ctx.globalAlpha = locked ? 0.65 : 1.0;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 17;
    ctx.beginPath();
    ctx.moveTo(-22, -46);
    ctx.bezierCurveTo(-40, -18, 12, -16, 10, -54);
    ctx.bezierCurveTo(8, -88, -16, -98, 22, -88);
    ctx.stroke();

    ctx.strokeStyle = active ? '#ffe474' : '#e0a93e';
    ctx.lineWidth = 10;
    ctx.stroke();

    ctx.strokeStyle = '#fff5bd';
    ctx.lineWidth = 2.8;
    ctx.stroke();

    ctx.fillStyle = '#f4c756';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.arc(-23, -47, 6.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = active ? '#ffea80' : '#ebb544';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.ellipse(26, -86, 20, 26, -0.25, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#4a2912';
    ctx.beginPath();
    ctx.ellipse(24, -86, 8, 11, -0.25, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#fff3b8';
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3;
      ctx.beginPath();
      ctx.arc(26 + Math.cos(a) * 14, -86 + Math.sin(a) * 18, 2.4, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // Storm-rune lock halo around Great Lur while Jarl Skallagrim still guards it!
    if (locked) {
      ctx.strokeStyle = 'rgba(116, 226, 255, 0.55)';
      ctx.lineWidth = 2.4;
      ctx.setLineDash([8, 6]);
      ctx.lineDashOffset = -t * 28;
      ctx.beginPath();
      ctx.ellipse(4, -64, 48, 36, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    ctx.restore();
  }

  _drawTargetMarker(ctx, x, y, t) {
    const bob = Math.sin(t * 6.5) * 4.5;
    ctx.save();
    ctx.translate(x, y + bob);
    ctx.fillStyle = '#ffe066';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(0, 9);
    ctx.lineTo(-9, -4);
    ctx.lineTo(9, -4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  // =========================================================================
  // 6. EXPRESSIVE NPCs, MIDGARD-MORTEN, 4 ENEMIES & BOSS JARL SKALLAGRIM
  // =========================================================================

  _drawMidgardMorten(ctx, game, viewLeft, viewRight, t) {
    if (viewRight < 4700 || viewLeft > 5420) return;

    ctx.save();
    const bob = Math.sin(t * 1.45) * 6.5;
    const breathe = Math.sin(t * 2.1) * 3;

    const coils = [
      { x: 4825, r: 58, phase: 0.4 },
      { x: 5275, r: 50, phase: 1.9 },
    ];
    for (const c of coils) {
      const cy = 656 + Math.sin(t * 1.45 + c.phase) * 5;
      ctx.fillStyle = '#258a7c';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.arc(c.x, cy, c.r, Math.PI, Math.PI * 2);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(c.x, cy, c.r - 12, Math.PI * 1.12, Math.PI * 1.88);
      ctx.strokeStyle = '#6fe0c8';
      ctx.lineWidth = 5;
      ctx.stroke();

      ctx.fillStyle = '#e89838';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.8;
      for (let a = -0.65; a <= 0.65; a += 0.42) {
        const fx = c.x + Math.sin(a) * c.r;
        const fy = cy - Math.cos(a) * c.r;
        ctx.beginPath();
        ctx.moveTo(fx - 9, fy + 4);
        ctx.lineTo(fx + Math.sin(a) * 18, fy - Math.cos(a) * 18);
        ctx.lineTo(fx + 9, fy + 4);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
    }

    ctx.save();
    ctx.translate(5050, 640 + bob);

    ctx.fillStyle = '#2a9686';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3.6;
    ctx.beginPath();
    ctx.ellipse(0, -10, 64, 44 + breathe * 0.5, 0, Math.PI * 0.92, Math.PI * 2.08);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#38ab98';
    ctx.beginPath();
    ctx.ellipse(38, -4, 34, 24, 0.08, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#ef9d3a';
    ctx.beginPath();
    ctx.moveTo(-46, -26);
    ctx.lineTo(-74, -44);
    ctx.lineTo(-56, -16);
    ctx.lineTo(-76, -18);
    ctx.lineTo(-54, -2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = 'rgba(255, 148, 152, 0.48)';
    ctx.beginPath();
    ctx.ellipse(12, -4, 11, 7, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = INK;
    ctx.beginPath();
    ctx.ellipse(52, -10, 4.5, 3, -0.2, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = INK;
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.arc(8, -22, 13, 0.15, Math.PI - 0.15);
    ctx.stroke();
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(-5, -34);
    ctx.quadraticCurveTo(8, -40, 22, -33);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(14, 8);
    ctx.quadraticCurveTo(38, 16, 62, 4);
    ctx.stroke();
    ctx.fillStyle = '#fff9e6';
    ctx.beginPath();
    ctx.moveTo(42, 10);
    ctx.lineTo(46, 20);
    ctx.lineTo(52, 9);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    const zLabels = ['z', 'Z', 'Zzz'];
    for (let i = 0; i < 3; i++) {
      const cycle = (t * 0.48 + i * 0.33) % 1;
      const zx = 58 + cycle * 42 + Math.sin(t * 2.5 + i) * 6;
      const zy = -34 - cycle * 78;
      const alpha = Math.sin(cycle * Math.PI);
      ctx.save();
      ctx.globalAlpha = clamp(alpha, 0, 1);
      ctx.fillStyle = '#fff8e2';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.4;
      const br = 11 + i * 3;
      ctx.beginPath();
      ctx.arc(zx, zy, br, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = INK;
      ctx.font = `800 ${11 + i * 2}px VikingText, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(zLabels[i], zx, zy + 1);
      ctx.restore();
    }

    ctx.restore();
    ctx.restore();
  }

  _drawNPCs(ctx, game, viewLeft, viewRight, t) {
    for (const inter of game.world.interactables) {
      if (inter.type !== 'npc') continue;
      if (inter.x < viewLeft - 110 || inter.x > viewRight + 110) continue;

      const isTarget = game.target && game.target.id === inter.id;
      const faceToPlayer = game.p.x + PHYS.PW * 0.5 >= inter.x ? 1 : -1;

      if (inter.npcKind === 'hen') {
        this._drawHonaGyda(ctx, inter.x, inter.y, faceToPlayer, isTarget, t);
      } else if (inter.npcKind === 'smith') {
        this._drawAstridSmith(ctx, inter.x, inter.y, faceToPlayer, t);
      } else if (inter.npcKind === 'skald') {
        this._drawSkaldenEirik(ctx, inter.x, inter.y, faceToPlayer, t);
      } else if (inter.npcKind === 'goat') {
        this._drawBukkenBjarne(ctx, inter.x, inter.y, faceToPlayer, game.litRunes >= 3, t);
      }

      if (isTarget) {
        this._drawTargetMarker(ctx, inter.x, inter.y - (inter.npcKind === 'hen' ? 58 : 88), t);
      }
    }
  }

  _drawHonaGyda(ctx, x, y, face, excited, t) {
    ctx.save();
    const bob = Math.abs(Math.sin(t * (excited ? 8 : 3.2))) * (excited ? 5 : 2);
    ctx.translate(x, y - bob);
    ctx.scale(face, 1);

    ctx.strokeStyle = INK;
    ctx.lineWidth = 4.5;
    ctx.beginPath();
    ctx.moveTo(-5, -10);
    ctx.lineTo(-5, 0);
    ctx.moveTo(5, -10);
    ctx.lineTo(5, 0);
    ctx.stroke();
    ctx.strokeStyle = '#f2a436';
    ctx.lineWidth = 2.2;
    ctx.stroke();

    ctx.fillStyle = '#cf5a32';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(-2, -20, 18, 14, -0.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(-17, -22);
    ctx.lineTo(-27, -34);
    ctx.lineTo(-19, -28);
    ctx.lineTo(-28, -22);
    ctx.lineTo(-16, -15);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#e88b52';
    ctx.beginPath();
    ctx.ellipse(-4, -19, 10, 6.5, 0.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#fff1d4';
    ctx.beginPath();
    ctx.arc(10, -32, 11, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#e02f28';
    for (const [cx, cy, cr] of [[6, -44, 4.5], [16, -43, 4], [11, -46, 5]]) {
      ctx.beginPath();
      ctx.arc(cx, cy, cr, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(8, -33, 6.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(17, -34, 5.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = INK;
    ctx.beginPath();
    ctx.arc(9.5, -33, 2.7, 0, Math.PI * 2);
    ctx.arc(18.5, -34.5, 2.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(8.5, -34.5, 1.2, 0, Math.PI * 2);
    ctx.arc(17.5, -35.8, 1.1, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#ffbe33';
    ctx.beginPath();
    ctx.moveTo(20, -31);
    ctx.lineTo(29, -28);
    ctx.lineTo(20, -25);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.restore();
  }

  _drawAstridSmith(ctx, x, y, face, t) {
    // Wise Viking shieldmaiden smith Astrid with braided hair, anvil & warm forge glow!
    ctx.save();
    ctx.translate(x, y);

    // Warm forge brazier & anvil beside Astrid (to her left so she faces cliff edge/Tore cleanly)
    const fx = -34;
    const forgePulse = 0.8 + 0.2 * Math.sin(t * 9.5);
    const fg = ctx.createRadialGradient(fx, -24, 4, fx, -24, 58 * forgePulse);
    fg.addColorStop(0, 'rgba(255, 196, 84, 0.56)');
    fg.addColorStop(0.55, 'rgba(255, 118, 42, 0.20)');
    fg.addColorStop(1, 'rgba(255, 110, 32, 0)');
    ctx.fillStyle = fg;
    ctx.beginPath();
    ctx.arc(fx, -24, 58 * forgePulse, 0, Math.PI * 2);
    ctx.fill();

    // Iron anvil
    ctx.fillStyle = '#3b4252';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.moveTo(fx - 15, 0);
    ctx.lineTo(fx - 11, -13);
    ctx.lineTo(fx - 20, -17);
    ctx.lineTo(fx - 18, -23);
    ctx.lineTo(fx + 14, -23);
    ctx.lineTo(fx + 22, -18);
    ctx.lineTo(fx + 10, -13);
    ctx.lineTo(fx + 14, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Glowing red-hot ingot on anvil + drifting forge spark
    ctx.fillStyle = '#ff7b36';
    roundRectPath(ctx, fx - 7, -27, 15, 5, 2);
    ctx.fill();
    ctx.stroke();
    const sparkY = -30 - ((t * 28) % 26);
    ctx.fillStyle = '#ffe57a';
    ctx.beginPath();
    ctx.arc(fx + Math.sin(t * 7) * 6, sparkY, 2.2, 0, Math.PI * 2);
    ctx.fill();

    // Astrid character
    ctx.scale(face, 1);

    // Boots
    ctx.fillStyle = '#4e301d';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3;
    roundRectPath(ctx, -11, -12, 10, 12, 4);
    ctx.fill();
    ctx.stroke();
    roundRectPath(ctx, 2, -12, 10, 12, 4);
    ctx.fill();
    ctx.stroke();

    // Deep burgundy Viking tunic + heavy leather smith's apron
    ctx.fillStyle = '#7e2a34';
    roundRectPath(ctx, -14, -48, 28, 38, 8);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#6c4529';
    roundRectPath(ctx, -10, -40, 20, 30, 4);
    ctx.fill();
    ctx.stroke();
    // Brass apron clasp & belt
    ctx.fillStyle = '#e5b044';
    ctx.fillRect(-13, -25, 26, 5);
    ctx.strokeRect(-13, -25, 26, 5);

    // Long braided golden-auburn hair behind shoulder
    ctx.fillStyle = '#cf7b30';
    ctx.beginPath();
    ctx.ellipse(-12, -46, 5.5, 11, 0.25, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(-13, -34, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Warm expressive face
    ctx.fillStyle = '#ffdbb8';
    ctx.beginPath();
    ctx.arc(0, -58, 13.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Hair bangs & forged iron/bronze brow band
    ctx.fillStyle = '#cf7b30';
    ctx.beginPath();
    ctx.arc(0, -61, 14, Math.PI * 1.05, Math.PI * 1.95);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#d49d3c';
    roundRectPath(ctx, -14, -66, 28, 5, 2.5);
    ctx.fill();
    ctx.stroke();

    // Glossy confident comic eyes + warm smile
    ctx.fillStyle = INK;
    ctx.beginPath();
    ctx.arc(3.5, -58, 2.8, 0, Math.PI * 2);
    ctx.arc(10.5, -58, 2.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(2.9, -59.2, 1.1, 0, Math.PI * 2);
    ctx.arc(9.9, -59.2, 1.0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(7, -53, 3.6, 0.15, Math.PI * 0.85);
    ctx.stroke();

    // Forging hammer held proudly in hand (rhythmic gentle tap!)
    const swing = Math.sin(t * 4.4) * 0.32;
    ctx.save();
    ctx.translate(15, -34);
    ctx.rotate(-0.4 + swing);
    ctx.fillStyle = '#8b572d';
    roundRectPath(ctx, -2.5, -18, 5, 22, 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#6c7c8e';
    roundRectPath(ctx, -9, -24, 18, 9, 3);
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    ctx.restore();
  }

  _drawSkaldenEirik(ctx, x, y, face, t) {
    ctx.save();
    const sway = Math.sin(t * 2.6) * 2;
    ctx.translate(x, y);
    ctx.scale(face, 1);

    ctx.fillStyle = '#a82722';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-8, -46);
    ctx.quadraticCurveTo(-24 - sway, -24, -22 - sway, -4);
    ctx.lineTo(4, -4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#5c3820';
    roundRectPath(ctx, -11, -12, 10, 12, 4);
    ctx.fill();
    ctx.stroke();
    roundRectPath(ctx, 2, -12, 10, 12, 4);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#256c6a';
    roundRectPath(ctx, -14, -48, 28, 38, 8);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#e0ad42';
    ctx.fillRect(-14, -25, 28, 6);
    ctx.strokeRect(-14, -25, 28, 6);

    ctx.fillStyle = '#ffd9b3';
    ctx.beginPath();
    ctx.arc(0, -58, 14, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#d46b28';
    ctx.beginPath();
    ctx.moveTo(-11, -54);
    ctx.quadraticCurveTo(-14, -36, 0, -32);
    ctx.quadraticCurveTo(15, -36, 12, -54);
    ctx.quadraticCurveTo(2, -48, -11, -54);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = INK;
    ctx.beginPath();
    ctx.arc(4, -60, 2.8, 0, Math.PI * 2);
    ctx.arc(11, -60, 2.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(3.3, -61.2, 1.1, 0, Math.PI * 2);
    ctx.arc(10.3, -61.2, 1.0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#1f536e';
    ctx.beginPath();
    ctx.arc(0, -64, 15, Math.PI, Math.PI * 2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#efe5d1';
    roundRectPath(ctx, -16, -68, 32, 8, 4);
    ctx.fill();
    ctx.stroke();

    ctx.save();
    ctx.translate(18, -38 + sway * 0.6);
    ctx.fillStyle = '#c4833d';
    ctx.beginPath();
    ctx.moveTo(-7, 12);
    ctx.lineTo(-9, -10);
    ctx.lineTo(-4, -10);
    ctx.lineTo(-4, 4);
    ctx.lineTo(4, 4);
    ctx.lineTo(4, -10);
    ctx.lineTo(9, -10);
    ctx.lineTo(7, 12);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillRect(-10, -13, 20, 4);
    ctx.strokeRect(-10, -13, 20, 4);
    ctx.strokeStyle = '#ffe58c';
    ctx.lineWidth = 1.2;
    for (const sx of [-2.5, 0, 2.5]) {
      ctx.beginPath();
      ctx.moveTo(sx, -9);
      ctx.lineTo(sx, 5);
      ctx.stroke();
    }
    ctx.restore();

    const ny = -62 - ((t * 18) % 24);
    const na = 1 - ((t * 18) % 24) / 24;
    ctx.fillStyle = `rgba(255, 224, 118, ${na.toFixed(3)})`;
    ctx.font = 'bold 15px VikingText, sans-serif';
    ctx.fillText('♪', 24 + Math.sin(t * 4) * 3, ny);

    ctx.restore();
  }

  _drawBukkenBjarne(ctx, x, y, face, happy, t) {
    ctx.save();
    const paw = happy ? Math.abs(Math.sin(t * 7)) * 4 : Math.max(0, Math.sin(t * 5)) * 4;
    ctx.translate(x, y - (happy ? paw * 0.5 : 0));
    ctx.scale(face, 1);

    ctx.strokeStyle = INK;
    ctx.lineWidth = 3;
    const legs = [-14, -6, 8, 16];
    for (let i = 0; i < legs.length; i++) {
      const lift = i === 3 && !happy ? paw : 0;
      ctx.fillStyle = '#ddd4c4';
      roundRectPath(ctx, legs[i] - 3.5, -18 - lift, 7, 18, 3);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#24222b';
      ctx.fillRect(legs[i] - 3.5, -5 - lift, 7, 5);
    }

    ctx.fillStyle = '#ebe4d6';
    ctx.beginPath();
    ctx.ellipse(0, -28, 24, 16, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.beginPath();
    ctx.ellipse(-24, -32, 6, 4, -0.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.strokeStyle = '#c42e24';
    ctx.lineWidth = 4.5;
    ctx.beginPath();
    ctx.moveTo(12, -38);
    ctx.lineTo(18, -22);
    ctx.stroke();
    ctx.fillStyle = '#ffd254';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(19, -20, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#e0d6c5';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(22, -40, 13, 11, 0.15, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#8b8378';
    ctx.beginPath();
    ctx.moveTo(24, -31);
    ctx.lineTo(29, -20);
    ctx.lineTo(34, -31);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.strokeStyle = INK;
    ctx.lineWidth = 9.5;
    ctx.beginPath();
    ctx.moveTo(16, -49);
    ctx.quadraticCurveTo(6, -70, -8, -58);
    ctx.stroke();
    ctx.strokeStyle = '#a88c66';
    ctx.lineWidth = 4.5;
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(25, -42, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = INK;
    ctx.beginPath();
    ctx.arc(26.5, -42, 2.2, 0, Math.PI * 2);
    ctx.fill();

    if (!happy) {
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(18, -49);
      ctx.lineTo(31, -45);
      ctx.stroke();
    } else {
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(27, -36, 5, 0.1, Math.PI * 0.85);
      ctx.stroke();
    }
    ctx.restore();
  }

  _drawEnemies(ctx, game, viewLeft, viewRight, t) {
    for (const e of game.world.enemies) {
      if (!e.alive) continue;
      if (e.x + e.w < viewLeft - 70 || e.x > viewRight + 70) continue;

      const cx = e.x + e.w * 0.5;
      const cy = e.y + e.h * 0.5;
      const flash = e.hitFlash > 0;
      const tele = e.state === 'telegraph';

      ctx.save();
      // Telegraph warning red-amber aura
      if (tele) {
        const g = ctx.createRadialGradient(cx, cy, 4, cx, cy, Math.max(e.w, e.h) * 0.95);
        g.addColorStop(0, 'rgba(255, 88, 66, 0.48)');
        g.addColorStop(1, 'rgba(255, 88, 66, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(cx, cy, Math.max(e.w, e.h) * 0.95, 0, Math.PI * 2);
        ctx.fill();
      }

      if (e.type === 'crawler') {
        this._drawEnemyCrawler(ctx, e, flash, tele, t);
      } else if (e.type === 'raven') {
        this._drawEnemyRaven(ctx, e, flash, tele, t);
      } else if (e.type === 'brute') {
        this._drawEnemyBrute(ctx, e, flash, tele, t);
      } else if (e.type === 'jelly') {
        this._drawEnemyJelly(ctx, e, flash, tele, t);
      }

      // Telegraph crisp exclamation warning pip
      if (tele) {
        ctx.fillStyle = '#ffdf5e';
        ctx.strokeStyle = INK;
        ctx.lineWidth = 2.4;
        ctx.font = '900 17px VikingText, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.strokeText('!', cx, e.y - 14);
        ctx.fillText('!', cx, e.y - 14);
      }

      // Stunned orbiting daze stars
      if (e.state === 'stunned' || e.stunTimer > 0) {
        for (let i = 0; i < 3; i++) {
          const a = t * 6.5 + (i * Math.PI * 2) / 3;
          const sx = cx + Math.cos(a) * 14;
          const sy = e.y - 10 + Math.sin(a) * 4;
          ctx.fillStyle = '#ffe56b';
          ctx.strokeStyle = INK;
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.arc(sx, sy, 3.2, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
      }

      // Crisp mini HP pips when damaged
      if (e.hp < e.maxHp) {
        const pipW = 8;
        const gap = 3;
        const totalW = e.maxHp * pipW + (e.maxHp - 1) * gap;
        const px0 = cx - totalW * 0.5;
        const py0 = e.y - 12;
        for (let i = 0; i < e.maxHp; i++) {
          ctx.fillStyle = i < e.hp ? '#ff5247' : '#252330';
          ctx.strokeStyle = INK;
          ctx.lineWidth = 1.6;
          ctx.fillRect(px0 + i * (pipW + gap), py0, pipW, 5);
          ctx.strokeRect(px0 + i * (pipW + gap), py0, pipW, 5);
        }
      }

      ctx.restore();
    }
  }

  _drawEnemyCrawler(ctx, e, flash, tele) {
    // Draugr Skitterer (36x28): horned bone-armored beetle/crab
    ctx.save();
    ctx.translate(e.x + e.w * 0.5, e.y + e.h);
    ctx.scale(e.face, tele ? 0.85 : 1);

    // 6 scuttling legs
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3;
    for (let i = -1; i <= 1; i++) {
      const lift = Math.sin(e.animPhase * 2.2 + i * 2) * 3.5;
      ctx.beginPath();
      ctx.moveTo(i * 9, -8);
      ctx.lineTo(i * 12 - 3, -2 - Math.max(0, lift));
      ctx.stroke();
    }

    // Domed mossy Draugr bone carapace
    ctx.fillStyle = flash ? '#fffdf0' : '#4a5c66';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, -8, 17, Math.PI, Math.PI * 2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Ribbed bone ridges on shell
    if (!flash) {
      ctx.strokeStyle = '#8fa6a8';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(-4, -9, 11, Math.PI * 1.15, Math.PI * 1.75);
      ctx.stroke();
    }

    // Little spiky bone horns + snappy mandibles
    ctx.fillStyle = flash ? '#ffffff' : '#d6cbb8';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(10, -20);
    ctx.lineTo(19, -27);
    ctx.lineTo(14, -15);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Glowing Draugr eyes (turquoise normally -> crimson on telegraph!)
    ctx.fillStyle = tele ? '#ff4d42' : '#7ef4ff';
    ctx.beginPath();
    ctx.arc(9, -13, 3.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.restore();
  }

  _drawEnemyRaven(ctx, e, flash, tele) {
    // Shadow Raven (38x30): swooping dark Nordic raven with crimson eyes on telegraph!
    ctx.save();
    ctx.translate(e.x + e.w * 0.5, e.y + e.h * 0.5);
    ctx.scale(e.face, 1);

    const flap = Math.sin(e.animPhase * (e.state === 'attack' ? 3.2 : 1.7)) * 13;

    // Back wing
    ctx.fillStyle = flash ? '#ffffff' : '#231c36';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.moveTo(-4, -2);
    ctx.quadraticCurveTo(-18, -18 + flap, -24, -4 + flap);
    ctx.lineTo(-8, 6);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Sleek feathered body
    ctx.fillStyle = flash ? '#fffdf0' : '#31284a';
    ctx.beginPath();
    ctx.ellipse(0, 2, 16, 11, -0.15, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Front wing
    ctx.fillStyle = flash ? '#ffffff' : '#3f3261';
    ctx.beginPath();
    ctx.moveTo(2, -1);
    ctx.quadraticCurveTo(-12, -20 - flap * 0.8, -20, -2 - flap * 0.8);
    ctx.lineTo(0, 7);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Hooked bone beak
    ctx.fillStyle = '#d9cfb8';
    ctx.beginPath();
    ctx.moveTo(13, -4);
    ctx.lineTo(25, 0);
    ctx.lineTo(13, 5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Piercing glowing eye (blazes crimson on telegraph/swoop!)
    const eyeCol = tele || e.state === 'attack' ? '#ff3838' : '#a8e6ff';
    if (tele || e.state === 'attack') {
      const eg = ctx.createRadialGradient(10, -2, 1, 10, -2, 14);
      eg.addColorStop(0, 'rgba(255, 56, 56, 0.85)');
      eg.addColorStop(1, 'rgba(255, 56, 56, 0)');
      ctx.fillStyle = eg;
      ctx.beginPath();
      ctx.arc(10, -2, 14, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = eyeCol;
    ctx.beginPath();
    ctx.arc(10, -2, 3.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.restore();
  }

  _drawEnemyBrute(ctx, e, flash, tele) {
    // Shield Draugr (44x56): armored undead Viking with iron front shield + metallic clank sparks!
    ctx.save();
    ctx.translate(e.x + e.w * 0.5, e.y + e.h);
    ctx.scale(e.face, 1);

    const stride = Math.abs(e.vx) > 15 ? Math.sin(e.animPhase * 1.5) * 4 : 0;

    // Armored legs
    ctx.fillStyle = flash ? '#ffffff' : '#383d4d';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3;
    roundRectPath(ctx, -11 - stride, -15, 9, 15, 3);
    ctx.fill();
    ctx.stroke();
    roundRectPath(ctx, 2 + stride, -15, 9, 15, 3);
    ctx.fill();
    ctx.stroke();

    // Heavy armored Draugr torso & tattered cloak
    ctx.fillStyle = flash ? '#fffdf0' : '#324854';
    roundRectPath(ctx, -16, -44, 30, 32, 7);
    ctx.fill();
    ctx.stroke();

    // Raised Norse battleaxe (cocks high on telegraph!)
    ctx.save();
    ctx.translate(-8, -36);
    ctx.rotate(tele ? -1.15 : e.state === 'attack' ? 0.55 : -0.35);
    ctx.fillStyle = '#6c4224';
    roundRectPath(ctx, -3, -24, 6, 26, 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = tele ? '#ffae42' : '#8ea2b5';
    ctx.beginPath();
    ctx.moveTo(2, -22);
    ctx.quadraticCurveTo(17, -25, 16, -10);
    ctx.lineTo(2, -13);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // Draugr skull & battered iron helmet
    ctx.fillStyle = flash ? '#ffffff' : '#586d75';
    ctx.beginPath();
    ctx.arc(-1, -50, 12.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Iron war helmet cap
    ctx.fillStyle = flash ? '#ffffff' : '#6c7c8c';
    ctx.beginPath();
    ctx.arc(-1, -53, 13.5, Math.PI, Math.PI * 2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Glowing Draugr eyes
    ctx.fillStyle = tele ? '#ff5442' : '#74f5ff';
    ctx.beginPath();
    ctx.arc(4, -50, 3.2, 0, Math.PI * 2);
    ctx.fill();

    // MASSIVE FRONT IRON-RIMMED VIKING SHIELD (telegraphs front block!)
    const shieldShake = e.clankTimer > 0 ? Math.sin(e.clankTimer * 85) * 3 : 0;
    ctx.save();
    ctx.translate(16 + shieldShake, -28);
    ctx.fillStyle = e.clankTimer > 0 ? '#eefaff' : '#5b6c7d';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3.2;
    roundRectPath(ctx, -6, -18, 12, 36, 5);
    ctx.fill();
    ctx.stroke();
    // Iron boss & rivets
    ctx.fillStyle = '#cbd8e6';
    ctx.beginPath();
    ctx.ellipse(6, 0, 4, 8, 0, -Math.PI * 0.5, Math.PI * 0.5);
    ctx.fill();
    ctx.stroke();

    // Bright metallic CLANK star sparks!
    if (e.clankTimer > 0) {
      ctx.strokeStyle = '#fff5a6';
      ctx.lineWidth = 2.6;
      for (let i = 0; i < 6; i++) {
        const a = (i * Math.PI) / 3;
        ctx.beginPath();
        ctx.moveTo(8 + Math.cos(a) * 5, Math.sin(a) * 5);
        ctx.lineTo(8 + Math.cos(a) * 18, Math.sin(a) * 18);
        ctx.stroke();
      }
    }
    ctx.restore();

    ctx.restore();
  }

  _drawEnemyJelly(ctx, e, flash, tele, t) {
    // Storm Wisp (36x36): floating crackling cyan-violet thunder orb!
    const cx = e.x + e.w * 0.5;
    const cy = e.y + e.h * 0.5;
    const pulse = 1 + Math.sin(t * 7 + e.animPhase) * 0.08 + (tele ? 0.14 : 0);

    ctx.save();
    ctx.translate(cx, cy);

    // Expanding electric arc blast during attack
    if (e.state === 'attack') {
      ctx.strokeStyle = '#b4f8ff';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(0, 0, 42, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = 'rgba(130, 240, 255, 0.22)';
      ctx.fill();
    }

    // Luminous storm halo
    const g = ctx.createRadialGradient(0, 0, 4, 0, 0, 38);
    g.addColorStop(0, tele ? 'rgba(255, 224, 118, 0.72)' : 'rgba(128, 232, 255, 0.58)');
    g.addColorStop(0.55, 'rgba(156, 118, 255, 0.24)');
    g.addColorStop(1, 'rgba(156, 118, 255, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, 38, 0, Math.PI * 2);
    ctx.fill();

    // Trailing storm tentacles below orb
    ctx.strokeStyle = INK;
    ctx.lineWidth = 4.6;
    for (let i = -1; i <= 1; i++) {
      const sw = Math.sin(t * 8 + i * 1.8) * 5;
      ctx.beginPath();
      ctx.moveTo(i * 7, 10);
      ctx.quadraticCurveTo(i * 8 + sw, 18, i * 6 - sw * 0.6, 25);
      ctx.stroke();
      ctx.strokeStyle = '#9b82ff';
      ctx.lineWidth = 2.2;
      ctx.stroke();
      ctx.strokeStyle = INK;
      ctx.lineWidth = 4.6;
    }

    // Core crackling orb bell
    ctx.scale(pulse, pulse);
    ctx.fillStyle = flash ? '#ffffff' : tele ? '#ffe378' : '#7ce8ff';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, 16, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Cute fierce glowing storm eyes
    ctx.fillStyle = INK;
    ctx.beginPath();
    ctx.arc(-5, -1, 2.8, 0, Math.PI * 2);
    ctx.arc(5, -1, 2.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(-5.8, -2, 1.1, 0, Math.PI * 2);
    ctx.arc(4.2, -2, 1.1, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  _drawBoss(ctx, game, viewLeft, viewRight, t) {
    // Zone 5 Boss: Jarl Skallagrim, The Storm Draugr (64x86)
    const boss = game.world.boss;
    if (boss.defeated) return;
    if (boss.x + boss.w < viewLeft - 140 || boss.x > viewRight + 140) return;

    const cx = boss.x + boss.w * 0.5;
    const bottomY = boss.y + boss.h;
    const p2 = boss.phase === 2;
    const flash = boss.hitFlash > 0;
    const tele = boss.state === 'telegraph';
    const bob = boss.onFloor ? Math.sin(boss.animPhase) * 2.5 : 0;

    ctx.save();
    ctx.translate(cx, bottomY);

    // Phase-2 crackling storm aura & phase shift burst
    if (p2 || boss.phaseFlash > 0) {
      const auraR = 78 + boss.phaseFlash * 45 + Math.sin(t * 10) * 6;
      const g = ctx.createRadialGradient(0, -44, 10, 0, -44, auraR);
      g.addColorStop(0, 'rgba(128, 242, 255, 0.52)');
      g.addColorStop(0.55, 'rgba(255, 214, 92, 0.22)');
      g.addColorStop(1, 'rgba(128, 242, 255, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, -44, auraR, 0, Math.PI * 2);
      ctx.fill();

      // Orbiting jagged storm arcs
      ctx.strokeStyle = '#a8f8ff';
      ctx.lineWidth = 2.4;
      for (let i = 0; i < 3; i++) {
        const a = t * 5 + (i * Math.PI * 2) / 3;
        const ax = Math.cos(a) * 44;
        const ay = -46 + Math.sin(a) * 34;
        ctx.beginPath();
        ctx.moveTo(ax - 8, ay - 6);
        ctx.lineTo(ax, ay + 2);
        ctx.lineTo(ax + 7, ay - 3);
        ctx.stroke();
      }
    }

    // Telegraph color-coded warning aura
    if (tele) {
      const tg = ctx.createRadialGradient(0, -46, 8, 0, -46, 76);
      tg.addColorStop(0, boss.nextAttack === 'storm_call' ? 'rgba(116, 238, 255, 0.6)' : 'rgba(255, 96, 68, 0.56)');
      tg.addColorStop(1, 'rgba(255, 96, 68, 0)');
      ctx.fillStyle = tg;
      ctx.beginPath();
      ctx.arc(0, -46, 76, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.scale(boss.face, 1);
    const crouch = tele && boss.nextAttack === 'leap_slam' ? 0.88 : 1;
    ctx.scale(1, crouch);

    // Tattered royal midnight Draugr war-cloak billowing behind
    const cloakWave = Math.sin(t * 6.5) * 8;
    ctx.fillStyle = flash ? '#ffffff' : '#241c3c';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3.4;
    ctx.beginPath();
    ctx.moveTo(-12, -68 - bob);
    ctx.quadraticCurveTo(-44 - cloakWave, -38, -38 - cloakWave, -2);
    ctx.lineTo(-22, -8);
    ctx.lineTo(-14, -2);
    ctx.lineTo(6, -10);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Heavy armored war-greaves
    const stride = Math.abs(boss.vx) > 20 ? Math.sin(boss.animPhase * 1.4) * 7 : 0;
    ctx.fillStyle = flash ? '#ffffff' : '#3a4254';
    roundRectPath(ctx, -19 - stride, -22, 15, 22, 5);
    ctx.fill();
    ctx.stroke();
    roundRectPath(ctx, 5 + stride, -22, 15, 22, 5);
    ctx.fill();
    ctx.stroke();

    // Towering runic iron cuirass + shaggy Nordic fur mantle
    ctx.save();
    ctx.translate(0, -bob);

    ctx.fillStyle = flash ? '#fffdf0' : '#2f3d4f';
    roundRectPath(ctx, -26, -68, 52, 50, 12);
    ctx.fill();
    ctx.stroke();

    // Glowing chest storm-rune sigil
    ctx.strokeStyle = p2 ? '#ffe36e' : '#7ef0ff';
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(0, -56);
    ctx.lineTo(0, -28);
    ctx.moveTo(-10, -48);
    ctx.lineTo(10, -36);
    ctx.moveTo(10, -48);
    ctx.lineTo(-10, -36);
    ctx.stroke();

    // Fur war-mantle across shoulders
    ctx.fillStyle = flash ? '#ffffff' : '#584e5e';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3.2;
    roundRectPath(ctx, -31, -72, 62, 16, 8);
    ctx.fill();
    ctx.stroke();

    // Head: Shadowy Draugr skull-visage & towering HORNED IRON WAR-CROWN!
    ctx.fillStyle = flash ? '#ffffff' : '#394b54';
    ctx.beginPath();
    ctx.arc(2, -78, 17, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Horned iron war-crown (dramatic warlord silhouette!)
    ctx.strokeStyle = INK;
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.moveTo(-10, -86);
    ctx.quadraticCurveTo(-28, -98, -22, -115);
    ctx.moveTo(14, -86);
    ctx.quadraticCurveTo(32, -98, 26, -115);
    ctx.stroke();
    ctx.strokeStyle = p2 ? '#ffd95e' : '#a8b8c9';
    ctx.lineWidth = 4.6;
    ctx.stroke();

    // Crown brow band
    ctx.fillStyle = flash ? '#ffffff' : '#5b6c7d';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3;
    roundRectPath(ctx, -16, -93, 36, 12, 4);
    ctx.fill();
    ctx.stroke();

    // Blazing cyan/gold Draugr eyes!
    ctx.fillStyle = p2 ? '#ffe56b' : '#7ef4ff';
    ctx.beginPath();
    ctx.arc(0, -78, 4.2, 0, Math.PI * 2);
    ctx.arc(11, -78, 4.2, 0, Math.PI * 2);
    ctx.fill();

    // Massive Two-Handed Runic Storm Battleaxe!
    let axeAngle = -0.35;
    if (boss.state === 'intro' || boss.state === 'storm_call' || (tele && boss.nextAttack === 'storm_call')) {
      axeAngle = -1.55;
    } else if (tele && boss.nextAttack === 'leap_slam') {
      axeAngle = -2.1;
    } else if (boss.state === 'leap_slam') {
      axeAngle = 0.65;
    } else if (boss.state === 'charge') {
      axeAngle = -0.9;
    }

    ctx.save();
    ctx.translate(16, -54);
    ctx.rotate(axeAngle);
    ctx.fillStyle = '#5e3820';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3.2;
    roundRectPath(ctx, -4, -56, 8, 72, 3);
    ctx.fill();
    ctx.stroke();
    // Double-bearded glowing runic axe head
    ctx.fillStyle = p2 ? '#ffe16e' : '#96b4cc';
    ctx.beginPath();
    ctx.moveTo(4, -52);
    ctx.quadraticCurveTo(30, -60, 28, -28);
    ctx.lineTo(4, -36);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-4, -50);
    ctx.quadraticCurveTo(-22, -55, -20, -32);
    ctx.lineTo(-4, -38);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // Lowered horned war-shield during Charge / Charge Telegraph!
    if (boss.state === 'charge' || (tele && boss.nextAttack === 'charge')) {
      ctx.fillStyle = p2 ? '#d68928' : '#4a5a6e';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 3.4;
      roundRectPath(ctx, 20, -64, 15, 50, 6);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#ffe16e';
      ctx.beginPath();
      ctx.arc(35, -39, 7, -Math.PI * 0.5, Math.PI * 0.5);
      ctx.fill();
      ctx.stroke();
    }

    ctx.restore();
    ctx.restore();
  }

  _drawProjectiles(ctx, game, viewLeft, viewRight, t) {
    for (const pr of game.world.projectiles) {
      if (pr.x + pr.w < viewLeft - 60 || pr.x > viewRight + 60) continue;

      ctx.save();
      if (pr.kind === 'shockwave') {
        // Pogo-able ground shockwave crescent from Jarl Skallagrim's leap_slam!
        const cx = pr.x + pr.w * 0.5;
        const dir = pr.vx >= 0 ? 1 : -1;
        ctx.translate(cx, pr.y + pr.h);
        ctx.scale(dir, 1);

        const g = ctx.createRadialGradient(0, -14, 4, 0, -14, 34);
        g.addColorStop(0, 'rgba(130, 245, 255, 0.65)');
        g.addColorStop(1, 'rgba(130, 245, 255, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(0, -14, 34, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#8ef5ff';
        ctx.strokeStyle = INK;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(-18, 0);
        ctx.quadraticCurveTo(6, -34, 20, -24);
        ctx.quadraticCurveTo(14, -8, 12, 0);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#fff9d1';
        ctx.beginPath();
        ctx.moveTo(-8, -2);
        ctx.quadraticCurveTo(6, -24, 15, -18);
        ctx.quadraticCurveTo(10, -8, 7, -2);
        ctx.closePath();
        ctx.fill();
      } else if (pr.kind === 'lightning') {
        const cx = pr.x + pr.w * 0.5;
        if (pr.telegraph > 0) {
          // Vertical warning beam & pulsing floor rune target before strike!
          const prog = 1 - clamp(pr.telegraph / 0.72, 0, 1);
          const beamW = lerp(pr.w, 8, prog * 0.7);
          ctx.fillStyle = `rgba(130, 240, 255, ${(0.18 + prog * 0.32).toFixed(3)})`;
          ctx.fillRect(cx - beamW * 0.5, pr.y, beamW, pr.h);

          ctx.strokeStyle = '#ffe57a';
          ctx.lineWidth = 2.6;
          ctx.beginPath();
          ctx.ellipse(cx, pr.y + pr.h - 2, 22 - prog * 8, 6, 0, 0, Math.PI * 2);
          ctx.stroke();
        } else if (pr.active) {
          // Blazing jagged storm lightning bolt!
          ctx.fillStyle = 'rgba(140, 245, 255, 0.35)';
          ctx.fillRect(pr.x, pr.y, pr.w, pr.h);

          ctx.strokeStyle = '#7ef0ff';
          ctx.lineWidth = 13;
          ctx.beginPath();
          ctx.moveTo(cx, pr.y);
          const segs = 7;
          for (let i = 1; i <= segs; i++) {
            const jy = pr.y + (pr.h * i) / segs;
            const jx = i === segs ? cx : cx + Math.sin(t * 60 + i * 3.7 + pr.x) * 14;
            ctx.lineTo(jx, jy);
          }
          ctx.stroke();
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 5;
          ctx.stroke();
        }
      }
      ctx.restore();
    }
  }

  // =========================================================================
  // 7. SNUTE, HERO TORE, 4-WAY CRESCENT SLASH, ORBS & POGO RINGS
  // =========================================================================

  _drawSnute(ctx, game, t) {
    const s = game.snute;
    const moving = Math.abs(s.vx) > 25;
    const hop = moving ? Math.abs(Math.sin(s.hopPhase)) * 7.5 : Math.sin(t * 3.5) * 1.2;

    ctx.save();
    ctx.translate(s.x, s.y - hop);
    ctx.scale(s.face, 1);

    const wag = Math.sin(t * (moving ? 18 : 11)) * 0.45;
    ctx.save();
    ctx.translate(-14, -13);
    ctx.rotate(-0.6 + wag);
    ctx.fillStyle = '#c98846';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.ellipse(-6, 0, 8, 4, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    const stride = moving ? Math.sin(s.hopPhase) * 4 : 0;
    ctx.fillStyle = '#e8b679';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.6;
    roundRectPath(ctx, -11 - stride, -8, 6, 9, 3);
    ctx.fill();
    ctx.stroke();
    roundRectPath(ctx, 5 + stride, -8, 6, 9, 3);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#d4934e';
    ctx.beginPath();
    ctx.ellipse(-1, -14, 15, 10, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#fff0d1';
    ctx.beginPath();
    ctx.ellipse(9, -13, 6, 7, 0.2, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#cc2c22';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(6, -21);
    ctx.lineTo(13, -10);
    ctx.stroke();
    this._drawMiniShield(ctx, 13, -9, 6.2, '#2a78a8', '#ffd257');

    ctx.fillStyle = '#df9e58';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.arc(11, -24, 11.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#fff1d4';
    ctx.beginPath();
    ctx.ellipse(19, -22, 6, 4.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = INK;
    ctx.beginPath();
    ctx.arc(23.5, -23.5, 2.8, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.translate(4, -27);
    ctx.rotate(0.25 + (moving ? Math.sin(s.hopPhase) * 0.35 : 0));
    ctx.fillStyle = '#734222';
    ctx.beginPath();
    ctx.ellipse(-2, 7, 5, 9, 0.15, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    ctx.fillStyle = INK;
    ctx.beginPath();
    ctx.arc(14, -26, 3.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(15.2, -27.4, 1.5, 0, Math.PI * 2);
    ctx.arc(12.8, -24.8, 0.85, 0, Math.PI * 2);
    ctx.fill();

    if (s.barkTimer > 0) {
      ctx.scale(s.face, 1);
      ctx.fillStyle = '#fff8e2';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.2;
      roundRectPath(ctx, -20, -56, 46, 20, 9);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = INK;
      ctx.font = '800 11px VikingText, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('Woof!', 3, -46);
    }

    ctx.restore();
  }

  _drawTore(ctx, game, t) {
    const p = game.p;
    const cx = p.x + PHYS.PW * 0.5;
    const feetY = p.y + PHYS.PH;

    // 1. Skjold-Dash after-images
    for (const g of p.ghosts) {
      ctx.save();
      ctx.globalAlpha = clamp(g.alpha * 0.55, 0, 0.65);
      ctx.translate(g.x + PHYS.PW * 0.5, g.y + PHYS.PH);
      ctx.scale(g.face, 1);
      ctx.fillStyle = '#74e6ff';
      roundRectPath(ctx, -13, -44, 26, 34, 9);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(0, -45, 14, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 2. Wind-Leap double-jump luminous wind ring beneath boots!
    if (p.windRingTimer > 0) {
      const prog = 1 - clamp(p.windRingTimer / 0.28, 0, 1);
      ctx.save();
      ctx.strokeStyle = `rgba(156, 245, 255, ${(1 - prog).toFixed(3)})`;
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.ellipse(cx, feetY + 2, 14 + prog * 28, 5 + prog * 6, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // 3. Heal flash golden radiance around Tore
    if (p.healFlash > 0) {
      const ha = clamp(p.healFlash / 0.55, 0, 1);
      const hg = ctx.createRadialGradient(cx, feetY - 27, 6, cx, feetY - 27, 52);
      hg.addColorStop(0, `rgba(255, 232, 118, ${(ha * 0.65).toFixed(3)})`);
      hg.addColorStop(0.6, `rgba(128, 250, 198, ${(ha * 0.35).toFixed(3)})`);
      hg.addColorStop(1, 'rgba(128, 250, 198, 0)');
      ctx.fillStyle = hg;
      ctx.beginPath();
      ctx.arc(cx, feetY - 27, 52, 0, Math.PI * 2);
      ctx.fill();
    }

    // 4. Verlet flowing crimson Viking cloak
    this._drawVerletCloak(ctx, game.cloak, p.face);

    // 5. Hero Tore body (with invuln blink & hurt flash)
    ctx.save();
    if (p.invuln > 0 && Math.floor(game.time * 18) % 2 === 0 && p.hurtFlash <= 0) {
      ctx.globalAlpha = 0.45;
    }

    ctx.translate(cx, feetY);
    const lean = clamp(p.vx * 0.00028, -0.11, 0.11);
    ctx.rotate(lean);
    ctx.scale(p.squashX * p.face, p.squashY);

    const running = p.onFloor && Math.abs(p.vx) > 35;
    const stride = running ? Math.sin(p.runCycle) : 0;
    const bob = running ? Math.abs(Math.cos(p.runCycle)) * 2.5 : Math.sin(t * 3.2) * 1.1;

    if (game.hasDash && p.dashTimer <= 0) {
      this._drawMiniShield(ctx, -12, -26 - bob, 11, '#2788b8', '#9cf2ff');
    }

    const leg1X = -5 + stride * 7;
    const leg2X = 5 - stride * 7;
    const leg1Y = !p.onFloor ? -4 : Math.min(0, -stride * 4);
    const leg2Y = !p.onFloor ? -2 : Math.min(0, stride * 4);

    ctx.fillStyle = '#6c3f24';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.8;
    roundRectPath(ctx, leg1X - 5, -13 + leg1Y, 10, 13, 4);
    ctx.fill();
    ctx.stroke();
    roundRectPath(ctx, leg2X - 5, -13 + leg2Y, 10, 13, 4);
    ctx.fill();
    ctx.stroke();

    ctx.save();
    ctx.translate(0, -bob);

    ctx.fillStyle = p.hurtFlash > 0.16 ? '#ff7c74' : '#226591';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-12, -33);
    ctx.lineTo(12, -33);
    ctx.lineTo(14, -10);
    ctx.lineTo(-14, -10);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#184a6c';
    ctx.fillRect(-12, -32, 8, 20);
    ctx.fillStyle = '#f2c44e';
    ctx.fillRect(-13, -14, 26, 4);
    ctx.stroke();

    ctx.fillStyle = '#5c331c';
    ctx.fillRect(-13, -22, 26, 6);
    ctx.strokeRect(-13, -22, 26, 6);
    ctx.fillStyle = '#ffd456';
    ctx.fillRect(1, -22, 7, 6);
    ctx.strokeRect(1, -22, 7, 6);

    ctx.fillStyle = '#ffdbb8';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(1, -42, 13.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#e5a73c';
    ctx.beginPath();
    ctx.moveTo(-12, -44);
    ctx.lineTo(-15, -36);
    ctx.lineTo(-8, -39);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = 'rgba(244, 118, 118, 0.36)';
    ctx.beginPath();
    ctx.ellipse(2, -37, 3.6, 2.2, 0, 0, Math.PI * 2);
    ctx.ellipse(12.5, -37, 3, 2, 0, 0, Math.PI * 2);
    ctx.fill();

    this._drawToreFace(ctx, p.expression);

    // Authentic rounded hornless iron nasal helmet
    ctx.fillStyle = '#97acc0';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, -47, 15.2, Math.PI * 1.03, Math.PI * 1.97);
    ctx.closePath();
    ctx.fill();

    ctx.save();
    ctx.clip();
    ctx.fillStyle = '#5d738a';
    ctx.fillRect(-16, -63, 12, 20);
    ctx.fillStyle = '#edf6ff';
    ctx.beginPath();
    ctx.ellipse(5, -56, 6.5, 2.8, 0.35, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.beginPath();
    ctx.arc(0, -47, 15.2, Math.PI * 1.03, Math.PI * 1.97);
    ctx.closePath();
    ctx.stroke();

    ctx.fillStyle = '#c88d3a';
    roundRectPath(ctx, -16, -50, 32, 6, 3);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#ffe585';
    for (const rx of [-11, -3, 5, 12]) {
      ctx.beginPath();
      ctx.arc(rx, -47, 1.5, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.fillStyle = '#a9bdcf';
    roundRectPath(ctx, 5.5, -47, 4.2, 10, 2);
    ctx.fill();
    ctx.stroke();

    // Swinging warm glowing Rune-Lantern
    const raise = clamp(p.lanternRaise / 0.45, 0, 1);
    const handX = lerp(12, 18, raise);
    const handY = lerp(-24, -44, raise);
    const swing = Math.sin(t * 5.2) * 0.14 - clamp(p.vx * 0.0011, -0.4, 0.4);

    ctx.strokeStyle = INK;
    ctx.lineWidth = 7.5;
    ctx.beginPath();
    ctx.moveTo(6, -29);
    ctx.lineTo(handX, handY);
    ctx.stroke();
    ctx.strokeStyle = '#226591';
    ctx.lineWidth = 3.6;
    ctx.stroke();

    ctx.save();
    ctx.translate(handX, handY);
    ctx.rotate(swing);

    const lGlowR = 26 + raise * 26 + Math.sin(t * 9) * 3;
    const lg = ctx.createRadialGradient(0, 10, 2, 0, 10, lGlowR);
    lg.addColorStop(0, 'rgba(255, 232, 126, 0.85)');
    lg.addColorStop(0.5, 'rgba(255, 178, 62, 0.30)');
    lg.addColorStop(1, 'rgba(255, 160, 48, 0)');
    ctx.fillStyle = lg;
    ctx.beginPath();
    ctx.arc(0, 10, lGlowR, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(0, 2, 3.5, Math.PI, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = '#ffe272';
    roundRectPath(ctx, -5.5, 4, 11, 13, 3);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(0, 10.5, 2.8, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#47434d';
    ctx.fillRect(-7, 3, 14, 3);
    ctx.strokeRect(-7, 3, 14, 3);
    ctx.fillRect(-6.5, 16, 13, 3);
    ctx.strokeRect(-6.5, 16, 13, 3);
    ctx.restore();

    if (p.dashTimer > 0) {
      ctx.save();
      ctx.strokeStyle = '#d9fcff';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(16, -28, 22, -Math.PI * 0.48, Math.PI * 0.48);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(110, 232, 255, 0.65)';
      ctx.lineWidth = 11;
      ctx.stroke();
      ctx.restore();
    }

    ctx.restore();
    ctx.restore();
  }

  _drawToreFace(ctx, expr) {
    if (expr === 'hurt') {
      // Wincing comic > < hurt eyes & grimace
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(0, -42.5);
      ctx.lineTo(4.2, -40);
      ctx.lineTo(0, -37.5);
      ctx.moveTo(14, -42.5);
      ctx.lineTo(9.8, -40);
      ctx.lineTo(14, -37.5);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(7.2, -32.2, 3.5, Math.PI * 1.15, Math.PI * 1.85);
      ctx.stroke();
      return;
    }

    if (expr === 'yay') {
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.8;
      ctx.beginPath();
      ctx.arc(2.5, -40, 3.5, Math.PI * 1.1, Math.PI * 1.9);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(11.5, -40, 3.2, Math.PI * 1.1, Math.PI * 1.9);
      ctx.stroke();
      ctx.fillStyle = '#b82e2a';
      ctx.beginPath();
      ctx.arc(7.5, -34.5, 4.2, 0, Math.PI);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      return;
    }

    const eyeR = expr === 'wow' ? 4.3 : 3.7;
    ctx.fillStyle = INK;
    ctx.beginPath();
    ctx.arc(2.2, -40.5, eyeR, 0, Math.PI * 2);
    ctx.arc(11.6, -40.5, eyeR * 0.92, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(3.3, -42, 1.5, 0, Math.PI * 2);
    ctx.arc(1.1, -39.2, 0.85, 0, Math.PI * 2);
    ctx.arc(12.6, -42, 1.4, 0, Math.PI * 2);
    ctx.arc(10.6, -39.2, 0.8, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.2;
    if (expr === 'wow') {
      ctx.fillStyle = '#7d2626';
      ctx.beginPath();
      ctx.ellipse(7.5, -33.5, 3, 3.6, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else if (expr === 'effort') {
      ctx.beginPath();
      ctx.moveTo(-1, -45.5);
      ctx.lineTo(5, -43.5);
      ctx.moveTo(14.5, -45.5);
      ctx.lineTo(9.5, -43.5);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(5, -34);
      ctx.lineTo(10, -34.5);
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.arc(7.2, -35.8, 3.6, 0.15, Math.PI * 0.85);
      ctx.stroke();
    }
  }

  _drawSlash(ctx, game) {
    // Dramatic Hollow Knight sweeping 4-way crescent slash arc oriented along slash.angle!
    const s = game.slash;
    if (!s || !s.active || s.timer <= 0) return;

    const prog = 1 - clamp(s.timer / (s.dur || 0.16), 0, 1);
    const alpha = clamp(1 - prog * 0.85, 0, 1);
    const cx = s.x + s.w * 0.5;
    const cy = s.y + s.h * 0.5;

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(s.angle);
    ctx.globalAlpha = alpha;

    // Outer cyan-white wind wash
    const rOut = 34 + prog * 10;
    const sweepStart = -1.18 + prog * 0.35;
    const sweepEnd = 1.18 + prog * 0.18;

    ctx.beginPath();
    ctx.arc(-10, 0, rOut + 5, sweepStart, sweepEnd);
    ctx.arc(-18, 0, rOut * 0.58, sweepEnd, sweepStart, true);
    ctx.closePath();
    ctx.fillStyle = 'rgba(130, 240, 255, 0.45)';
    ctx.fill();

    // Luminous ivory-gold razor crescent core!
    ctx.beginPath();
    ctx.arc(-8, 0, rOut, sweepStart, sweepEnd);
    ctx.arc(-18, 0, rOut * 0.64, sweepEnd, sweepStart, true);
    ctx.closePath();
    const grad = ctx.createLinearGradient(-14, -rOut, rOut, rOut);
    grad.addColorStop(0, '#fffbe6');
    grad.addColorStop(0.55, '#ffe57a');
    grad.addColorStop(1, '#ffffff');
    ctx.fillStyle = grad;
    ctx.fill();

    // Crisp outer specular rim & subtle dark comic ink edge
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.arc(-8, 0, rOut, sweepStart, sweepEnd);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(18, 17, 24, 0.55)';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(-8, 0, rOut + 2, sweepStart + 0.1, sweepEnd - 0.1);
    ctx.stroke();

    ctx.restore();
  }

  _drawOrbs(ctx, game, t) {
    // Magnetizing glowing Ori-style Spirit Shards!
    if (!game.orbs.length) return;
    ctx.save();
    for (const o of game.orbs) {
      const pulse = 0.8 + 0.2 * Math.sin(t * 11 + o.x * 0.1);
      // Comet motion trail when magnetizing into Tore
      if (o.magnet) {
        ctx.strokeStyle = 'rgba(146, 245, 255, 0.55)';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(o.x, o.y);
        ctx.lineTo(o.x - o.vx * 0.045, o.y - o.vy * 0.045);
        ctx.stroke();
      }

      const halo = ctx.createRadialGradient(o.x, o.y, 1, o.x, o.y, o.r * 3.4);
      halo.addColorStop(0, `rgba(165, 250, 255, ${(0.8 * pulse).toFixed(3)})`);
      halo.addColorStop(0.5, 'rgba(92, 224, 255, 0.28)');
      halo.addColorStop(1, 'rgba(92, 224, 255, 0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(o.x, o.y, o.r * 3.4, 0, Math.PI * 2);
      ctx.fill();

      // Faceted cyan-white Spirit Shard diamond
      ctx.fillStyle = '#eefdff';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(o.x, o.y - o.r);
      ctx.lineTo(o.x + o.r * 0.78, o.y);
      ctx.lineTo(o.x, o.y + o.r);
      ctx.lineTo(o.x - o.r * 0.78, o.y);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }

  _drawPogoRings(ctx, game) {
    if (!game.pogoRings.length) return;
    ctx.save();
    for (const rg of game.pogoRings) {
      const a = clamp(rg.alpha, 0, 1);
      ctx.globalAlpha = a;
      ctx.strokeStyle = rg.color || '#ffe57a';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(rg.x, rg.y, rg.r, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(rg.x, rg.y, Math.max(2, rg.r - 3), 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  _drawVerletCloak(ctx, cloak, face) {
    if (!cloak || cloak.length < 2) return;

    ctx.save();
    const leftPts = [];
    const rightPts = [];
    for (let i = 0; i < cloak.length; i++) {
      const curr = cloak[i];
      const prev = cloak[Math.max(0, i - 1)];
      const next = cloak[Math.min(cloak.length - 1, i + 1)];
      let dx = next.x - prev.x;
      let dy = next.y - prev.y;
      const len = Math.hypot(dx, dy) || 1;
      dx /= len;
      dy /= len;
      const nx = -dy;
      const ny = dx;
      const halfW = 4.5 + (i / (cloak.length - 1)) * 7.5;
      leftPts.push({ x: curr.x + nx * halfW, y: curr.y + ny * halfW });
      rightPts.push({ x: curr.x - nx * halfW, y: curr.y - ny * halfW });
    }

    ctx.beginPath();
    ctx.moveTo(leftPts[0].x, leftPts[0].y);
    for (let i = 1; i < leftPts.length; i++) ctx.lineTo(leftPts[i].x, leftPts[i].y);
    for (let i = rightPts.length - 1; i >= 0; i--) ctx.lineTo(rightPts[i].x, rightPts[i].y);
    ctx.closePath();

    ctx.fillStyle = '#cf2a20';
    ctx.fill();

    ctx.strokeStyle = '#991b14';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(cloak[0].x, cloak[0].y);
    for (let i = 1; i < cloak.length; i++) ctx.lineTo(cloak[i].x, cloak[i].y);
    ctx.stroke();

    const last = cloak.length - 1;
    ctx.strokeStyle = '#ffd257';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(leftPts[last].x, leftPts[last].y);
    ctx.lineTo(rightPts[last].x, rightPts[last].y);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(leftPts[0].x, leftPts[0].y);
    for (let i = 1; i < leftPts.length; i++) ctx.lineTo(leftPts[i].x, leftPts[i].y);
    for (let i = rightPts.length - 1; i >= 0; i--) ctx.lineTo(rightPts[i].x, rightPts[i].y);
    ctx.closePath();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.8;
    ctx.stroke();

    ctx.fillStyle = '#ffd456';
    ctx.beginPath();
    ctx.arc(cloak[0].x + face * 2, cloak[0].y, 3.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.restore();
  }

  _drawMiniShield(ctx, x, y, r, col1, col2) {
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = col1;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = col2;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, r - 1, 0, Math.PI * 0.5);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, r - 1, Math.PI, Math.PI * 1.5);
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = '#c5d4e0';
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  // =========================================================================
  // 8. WATER, PULSE, PARTICLES, ATMOSPHERE MOTES, FOREGROUND PARALLAX & MASK
  // =========================================================================

  _drawFjordWaterBack(ctx, pal, viewLeft, viewRight, viewBottom) {
    if (viewBottom < WORLD.waterY - 12) return;
    const spans = [
      [Math.max(viewLeft - 40, -160), Math.min(viewRight + 40, 1508)],
      [Math.max(viewLeft - 40, 3115), Math.min(viewRight + 40, WORLD.width + 200)],
    ];
    for (const [x0, x1] of spans) {
      if (x1 <= x0) continue;
      const g = ctx.createLinearGradient(0, WORLD.waterY, 0, Math.max(viewBottom, WORLD.waterY + 220));
      g.addColorStop(0, pal.waterTop);
      g.addColorStop(0.55, pal.waterDeep);
      g.addColorStop(1, '#051a26');
      ctx.fillStyle = g;
      ctx.fillRect(x0, WORLD.waterY + 4, x1 - x0, Math.max(260, viewBottom - WORLD.waterY + 40));
    }
  }

  _drawFjordWaterFront(ctx, game, pal, viewLeft, viewRight, viewBottom, t) {
    if (viewBottom < WORLD.waterY - 24) return;

    const spans = [
      [Math.max(viewLeft - 40, -160), Math.min(viewRight + 40, 1508)],
      [Math.max(viewLeft - 40, 3115), Math.min(viewRight + 40, WORLD.width + 200)],
    ];

    ctx.save();
    for (const [x0, x1] of spans) {
      if (x1 <= x0) continue;

      const g = ctx.createLinearGradient(0, WORLD.waterY, 0, WORLD.waterY + 120);
      g.addColorStop(0, 'rgba(34, 156, 182, 0.52)');
      g.addColorStop(1, 'rgba(8, 42, 62, 0.72)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(x0, WORLD.waterY + 140);
      const step = 28;
      for (let wx = x0; wx <= x1 + step; wx += step) {
        const wy = WORLD.waterY + Math.sin(wx * 0.032 + t * 2.8) * 4.5 + Math.cos(wx * 0.017 - t * 1.9) * 2.5;
        ctx.lineTo(wx, wy);
      }
      ctx.lineTo(x1 + step, WORLD.waterY + 140);
      ctx.closePath();
      ctx.fill();

      ctx.beginPath();
      for (let wx = x0; wx <= x1 + step; wx += step) {
        const wy = WORLD.waterY + Math.sin(wx * 0.032 + t * 2.8) * 4.5 + Math.cos(wx * 0.017 - t * 1.9) * 2.5;
        if (wx === x0) ctx.moveTo(wx, wy);
        else ctx.lineTo(wx, wy);
      }
      ctx.strokeStyle = INK;
      ctx.lineWidth = 7.5;
      ctx.stroke();
      ctx.strokeStyle = '#fffaf0';
      ctx.lineWidth = 3.8;
      ctx.stroke();

      const firstCrest = Math.floor(x0 / 95) * 95;
      ctx.fillStyle = '#fffaf0';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.2;
      for (let cx = firstCrest; cx <= x1; cx += 95) {
        if (cx < x0 + 8 || cx > x1 - 8) continue;
        const wy = WORLD.waterY + Math.sin(cx * 0.032 + t * 2.8) * 4.5;
        ctx.beginPath();
        ctx.arc(cx, wy - 2, 5.5, Math.PI * 0.9, Math.PI * 2.2);
        ctx.fill();
        ctx.stroke();
      }
    }

    for (const rp of game.ripples) {
      if (Math.abs(rp.y - WORLD.waterY) > 40) continue;
      ctx.strokeStyle = `rgba(255, 250, 240, ${clamp(rp.alpha, 0, 1).toFixed(3)})`;
      ctx.lineWidth = 2.8;
      ctx.beginPath();
      ctx.ellipse(rp.x, rp.y + 2, rp.r, rp.r * 0.24, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  _drawCaveWater(ctx, game, pal, viewLeft, viewRight, viewBottom, t) {
    if (viewRight < 1550 || viewLeft > 3080 || viewBottom < 980) return;

    const x0 = Math.max(1560, viewLeft - 20);
    const x1 = Math.min(3065, viewRight + 20);
    if (x1 <= x0) return;

    ctx.save();
    const g = ctx.createLinearGradient(0, WORLD.caveWaterY, 0, WORLD.caveWaterY + 18);
    g.addColorStop(0, 'rgba(56, 186, 206, 0.58)');
    g.addColorStop(1, 'rgba(14, 72, 92, 0.72)');
    ctx.fillStyle = g;
    ctx.fillRect(x0, WORLD.caveWaterY, x1 - x0, 16);

    const px = game.p.x + PHYS.PW * 0.5;
    if (px >= 1560 && px <= 3060 && game.p.y > 700) {
      const refl = ctx.createRadialGradient(px, WORLD.caveWaterY + 7, 2, px, WORLD.caveWaterY + 7, 46);
      refl.addColorStop(0, 'rgba(255, 224, 118, 0.48)');
      refl.addColorStop(1, 'rgba(255, 224, 118, 0)');
      ctx.fillStyle = refl;
      ctx.fillRect(px - 46, WORLD.caveWaterY, 92, 16);
    }

    const shrineRefl = ctx.createRadialGradient(2745, WORLD.caveWaterY + 7, 2, 2745, WORLD.caveWaterY + 7, 54);
    shrineRefl.addColorStop(0, 'rgba(116, 238, 255, 0.50)');
    shrineRefl.addColorStop(1, 'rgba(116, 238, 255, 0)');
    ctx.fillStyle = shrineRefl;
    ctx.fillRect(2690, WORLD.caveWaterY, 110, 16);

    ctx.strokeStyle = 'rgba(170, 246, 255, 0.78)';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    for (let wx = x0; wx <= x1; wx += 22) {
      const wy = WORLD.caveWaterY + Math.sin(wx * 0.05 + t * 3.2) * 1.4;
      if (wx === x0) ctx.moveTo(wx, wy);
      else ctx.lineTo(wx, wy);
    }
    ctx.stroke();

    for (const rp of game.ripples) {
      if (Math.abs(rp.y - WORLD.caveWaterY) > 40) continue;
      ctx.strokeStyle = `rgba(190, 250, 255, ${clamp(rp.alpha, 0, 1).toFixed(3)})`;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.ellipse(rp.x, rp.y + 1, rp.r * 0.75, rp.r * 0.16, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  _drawPulse(ctx, game) {
    const pulse = game.pulse;
    if (!pulse || !pulse.active || pulse.alpha <= 0) return;

    ctx.save();
    if (pulse.empowered) {
      // Empowered blue-gold shockwave pulse!
      const rad = pulse.r * 1.06;
      ctx.strokeStyle = `rgba(110, 238, 255, ${(pulse.alpha * 0.45).toFixed(3)})`;
      ctx.lineWidth = 20;
      ctx.beginPath();
      ctx.arc(pulse.x, pulse.y, rad, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = `rgba(255, 224, 108, ${(pulse.alpha * 0.95).toFixed(3)})`;
      ctx.lineWidth = 4.5;
      ctx.beginPath();
      ctx.arc(pulse.x, pulse.y, rad, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = `rgba(225, 252, 255, ${(pulse.alpha * 0.85).toFixed(3)})`;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.arc(pulse.x, pulse.y, Math.max(4, rad - 16), 0, Math.PI * 2);
      ctx.stroke();
    } else {
      ctx.strokeStyle = `rgba(255, 224, 108, ${(pulse.alpha * 0.4).toFixed(3)})`;
      ctx.lineWidth = 12;
      ctx.beginPath();
      ctx.arc(pulse.x, pulse.y, pulse.r, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = `rgba(255, 246, 178, ${(pulse.alpha * 0.95).toFixed(3)})`;
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.arc(pulse.x, pulse.y, pulse.r, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.strokeStyle = pulse.empowered
      ? `rgba(140, 245, 255, ${(pulse.alpha * 0.85).toFixed(3)})`
      : `rgba(255, 214, 86, ${(pulse.alpha * 0.7).toFixed(3)})`;
    ctx.lineWidth = 2.2;
    for (let i = 0; i < 12; i++) {
      const a = (i * Math.PI) / 6;
      ctx.beginPath();
      ctx.moveTo(pulse.x + Math.cos(a) * (pulse.r - 6), pulse.y + Math.sin(a) * (pulse.r - 6));
      ctx.lineTo(pulse.x + Math.cos(a) * (pulse.r + 6), pulse.y + Math.sin(a) * (pulse.r + 6));
      ctx.stroke();
    }
    ctx.restore();
  }

  _drawParticles(ctx, game) {
    if (!game.particles.length) return;
    ctx.save();
    for (const pt of game.particles) {
      const a = clamp(pt.life / (pt.maxLife || 0.5), 0, 1);
      ctx.globalAlpha = a;
      ctx.fillStyle = pt.color;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, pt.r, 0, Math.PI * 2);
      ctx.fill();
      if (pt.r >= 3) {
        ctx.strokeStyle = INK;
        ctx.lineWidth = 1.6;
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  _drawAtmosphereMotes(ctx, game, vw, vh, camX, t) {
    // Drifting per-zone Ori atmosphere motes (pollen, cave spores, fireflies, storm rain, aurora embers)
    if (game.reducedMotion) return;
    const zoneId = game.zone ? game.zone.id : 'brygge';
    ctx.save();

    if (zoneId === 'storm') {
      // Diagonal driving Norse storm rain streaks!
      ctx.strokeStyle = 'rgba(196, 218, 255, 0.32)';
      ctx.lineWidth = 1.5;
      for (const m of this._motes) {
        const rx = ((m.u * vw - camX * 0.3 - t * 210 * m.speed) % vw + vw) % vw;
        const ry = ((m.v * vh + t * 440 * m.speed) % vh + vh) % vh;
        ctx.beginPath();
        ctx.moveTo(rx, ry);
        ctx.lineTo(rx - 9, ry + 22);
        ctx.stroke();
      }
      ctx.restore();
      return;
    }

    for (const m of this._motes) {
      const driftX = Math.sin(t * 0.9 * m.speed + m.phase) * 26;
      const sx = ((m.u * vw - camX * 0.25 + driftX) % vw + vw) % vw;
      const rise = zoneId === 'gildehall' ? -t * 36 * m.speed : -t * 14 * m.speed;
      const sy = ((m.v * vh + rise) % vh + vh) % vh;
      const alpha = 0.28 + 0.45 * (0.5 + 0.5 * Math.sin(t * 2.4 + m.phase));

      if (zoneId === 'hola') {
        ctx.fillStyle = `rgba(116, 245, 240, ${alpha.toFixed(3)})`;
      } else if (zoneId === 'tingplass') {
        ctx.fillStyle = m.size > 3 ? `rgba(182, 255, 168, ${alpha.toFixed(3)})` : `rgba(255, 234, 132, ${alpha.toFixed(3)})`;
      } else if (zoneId === 'gildehall') {
        ctx.fillStyle = m.size > 3 ? `rgba(126, 255, 206, ${(alpha * (0.7 + game.auroraBoost * 0.3)).toFixed(3)})` : `rgba(255, 204, 96, ${alpha.toFixed(3)})`;
      } else {
        ctx.fillStyle = `rgba(255, 242, 186, ${(alpha * 0.72).toFixed(3)})`;
      }

      ctx.beginPath();
      ctx.arc(sx, sy, m.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  _drawForegroundParallax(ctx, game, vw, vh, camX, t) {
    // 1.28x foreground parallax framing silhouettes cleanly at top/bottom screen edges away from play center!
    const zoneId = game.zone ? game.zone.id : 'brygge';
    const scroll = camX * 1.28;
    const spacing = 460;
    const first = Math.floor(scroll / spacing) - 1;
    const count = Math.ceil(vw / spacing) + 3;

    ctx.save();
    ctx.fillStyle = zoneId === 'hola' ? '#07111a' : '#0f131f';
    ctx.globalAlpha = 0.72;

    for (let i = 0; i < count; i++) {
      const idx = first + i;
      const sx = idx * spacing - scroll;
      const sway = game.reducedMotion ? 0 : Math.sin(t * 1.5 + idx * 1.7) * 5;

      // Top hanging Nordic pine boughs / cave stalactite clusters (confined to very top 42px edge)
      if (zoneId === 'hola') {
        ctx.beginPath();
        ctx.moveTo(sx - 44, -4);
        ctx.lineTo(sx - 18, 34);
        ctx.lineTo(sx + 6, 18);
        ctx.lineTo(sx + 28, 42);
        ctx.lineTo(sx + 58, -4);
        ctx.closePath();
        ctx.fill();
      } else if (zoneId !== 'gildehall') {
        ctx.beginPath();
        ctx.moveTo(sx - 56, -4);
        ctx.quadraticCurveTo(sx - 20 + sway, 32, sx + 10 + sway, 16);
        ctx.quadraticCurveTo(sx + 42 + sway * 0.6, 36, sx + 74, -4);
        ctx.closePath();
        ctx.fill();
      }

      // Low bottom foreground reeds/rocks along bottom 28px screen rim
      const bx = sx + 210;
      ctx.beginPath();
      ctx.moveTo(bx - 52, vh + 6);
      ctx.quadraticCurveTo(bx - 16, vh - 24, bx + 18, vh - 12);
      ctx.quadraticCurveTo(bx + 44, vh - 28, bx + 72, vh + 6);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  _drawDarknessMask(ctx, game, darkness, vw, vh, zoom, viewLeft, viewTop, t) {
    if (typeof document === 'undefined') return;
    if (!this._lightCanvas) {
      this._lightCanvas = document.createElement('canvas');
      this._lightCtx = this._lightCanvas.getContext('2d');
    }
    const lw = Math.max(1, Math.ceil(vw * 0.5));
    const lh = Math.max(1, Math.ceil(vh * 0.5));
    if (this._lightCanvas.width !== lw || this._lightCanvas.height !== lh) {
      this._lightCanvas.width = lw;
      this._lightCanvas.height = lh;
    }

    const lctx = this._lightCtx;
    const scale = 0.5;
    const toSx = (wx) => (wx - viewLeft) * zoom * scale;
    const toSy = (wy) => (wy - viewTop) * zoom * scale;
    const toSr = (wr) => wr * zoom * scale;

    lctx.save();
    lctx.globalCompositeOperation = 'source-over';
    lctx.clearRect(0, 0, lw, lh);
    lctx.fillStyle = `rgba(7, 13, 24, ${clamp(darkness, 0, 0.85).toFixed(3)})`;
    lctx.fillRect(0, 0, lw, lh);

    lctx.globalCompositeOperation = 'destination-out';
    const punch = (wx, wy, wr, strength = 1) => {
      const sx = toSx(wx);
      const sy = toSy(wy);
      const sr = toSr(wr);
      if (sx + sr < 0 || sx - sr > lw || sy + sr < 0 || sy - sr > lh) return;
      const g = lctx.createRadialGradient(sx, sy, sr * 0.12, sx, sy, sr);
      g.addColorStop(0, `rgba(0, 0, 0, ${clamp(strength, 0, 1).toFixed(3)})`);
      g.addColorStop(0.55, `rgba(0, 0, 0, ${(clamp(strength, 0, 1) * 0.58).toFixed(3)})`);
      g.addColorStop(1, 'rgba(0, 0, 0, 0)');
      lctx.fillStyle = g;
      lctx.beginPath();
      lctx.arc(sx, sy, sr, 0, Math.PI * 2);
      lctx.fill();
    };

    // Tore's warm glowing Rune-Lantern pool
    const raiseBoost = clamp(game.p.lanternRaise / 0.45, 0, 1) * 85;
    const flicker = Math.sin(t * 9.5) * 6;
    const lanternX = game.p.x + PHYS.PW * 0.5 + game.p.face * 12;
    const lanternY = game.p.y + PHYS.PH * 0.42;
    punch(lanternX, lanternY, 220 + raiseBoost + flicker, 1.0);

    if (game.pulse.active) {
      punch(game.pulse.x, game.pulse.y, game.pulse.r + 56, game.pulse.alpha * 0.92);
    }

    for (const v of game.world.vardes) {
      if (v.lit) punch(v.x, v.y - 44, 165 + Math.sin(t * 7 + v.x) * 6, 0.92);
    }

    for (const b of game.world.bouncers) {
      if (b.style === 'buoy') punch(b.x + b.w * 0.5, b.y + 10, 95, 0.72);
    }

    // Glowing Spirit Lantern Pogo Crystals illuminate the dark cavern & strait!
    for (const node of game.world.pogoNodes) {
      punch(node.x, node.y, 108 + node.hitTimer * 60, 0.80);
    }

    // Glowing Ori Spirit Orbs
    for (const o of game.orbs) {
      punch(o.x, o.y, 44, 0.55);
    }

    // Storm Wisps & active Boss Jarl Skallagrim aura
    for (const e of game.world.enemies) {
      if (e.alive && e.type === 'jelly') {
        punch(e.x + e.w * 0.5, e.y + e.h * 0.5, 85, 0.72);
      }
    }
    const boss = game.world.boss;
    if (boss.active && !boss.defeated) {
      punch(boss.x + boss.w * 0.5, boss.y + boss.h * 0.5, boss.phase === 2 ? 190 : 135, 0.85);
    }

    for (const inter of game.world.interactables) {
      if (inter.type === 'shrine') punch(inter.x, inter.y - 52, 175, 0.95);
      else if (inter.type === 'runestone' && inter.lit) punch(inter.x, inter.y - 42, 145, 0.88);
      else if (inter.type === 'fact') punch(inter.x, inter.y - 30, 86, 0.65);
      else if (inter.type === 'lur') punch(inter.x, inter.y - 60, 210 + game.auroraBoost * 120, 0.95);
    }

    if (game.zone.id === 'gildehall') {
      for (const cx of [5985, 6135, 6320]) punch(cx, 185, 165, 0.8);
    }

    lctx.restore();

    ctx.drawImage(this._lightCanvas, 0, 0, vw, vh);

    // Subtle warm golden lantern tint over Tore
    const lx = (lanternX - viewLeft) * zoom;
    const ly = (lanternY - viewTop) * zoom;
    const lr = (145 + raiseBoost * 0.6) * zoom;
    ctx.save();
    const warm = ctx.createRadialGradient(lx, ly, lr * 0.05, lx, ly, lr);
    warm.addColorStop(0, `rgba(255, 216, 112, ${(0.18 * darkness).toFixed(3)})`);
    warm.addColorStop(1, 'rgba(255, 180, 68, 0)');
    ctx.fillStyle = warm;
    ctx.beginPath();
    ctx.arc(lx, ly, lr, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  _drawScreenFeedbackVignettes(ctx, game, vw, vh) {
    // Hurt crimson vignette
    if (game.p.hurtFlash > 0.01) {
      const a = clamp(game.p.hurtFlash / 0.36, 0, 1) * 0.42;
      const g = ctx.createRadialGradient(vw * 0.5, vh * 0.5, Math.min(vw, vh) * 0.25, vw * 0.5, vh * 0.5, Math.max(vw, vh) * 0.72);
      g.addColorStop(0, 'rgba(255, 45, 55, 0)');
      g.addColorStop(1, `rgba(235, 34, 48, ${a.toFixed(3)})`);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, vw, vh);
    }

    // Heal golden-emerald vignette
    if (game.p.healFlash > 0.01) {
      const a = clamp(game.p.healFlash / 0.55, 0, 1) * 0.26;
      const g = ctx.createRadialGradient(vw * 0.5, vh * 0.5, Math.min(vw, vh) * 0.3, vw * 0.5, vh * 0.5, Math.max(vw, vh) * 0.75);
      g.addColorStop(0, 'rgba(255, 232, 128, 0)');
      g.addColorStop(1, `rgba(116, 245, 186, ${a.toFixed(3)})`);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, vw, vh);
    }

    // Storm lightning wash
    if (game.lightningFlash > 0.01) {
      ctx.fillStyle = `rgba(235, 240, 255, ${(game.lightningFlash * 0.24).toFixed(3)})`;
      ctx.fillRect(0, 0, vw, vh);
    }
  }

  // =========================================================================
  // 9. WORLD-SPACE AMBIENT SPEECH BUBBLES, FLOATING BARKS & BOSS HEALTH BAR
  // =========================================================================

  _drawAmbientBubble(ctx, game, t) {
    const ab = game.ambientBubble;
    if (!ab || ab.alpha <= 0.02 || !ab.text) return;

    ctx.save();
    const bob = Math.sin(t * 3.4) * 2.5;
    const bx = ab.x;
    const by = ab.y - 12 + bob;

    ctx.globalAlpha = clamp(ab.alpha, 0, 1);
    ctx.font = '800 12.5px VikingText, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const tw = ctx.measureText(ab.text).width;
    const bw = tw + 22;
    const bh = 28;

    // Subtle crisp drop shadow
    ctx.fillStyle = 'rgba(18, 17, 24, 0.35)';
    roundRectPath(ctx, bx - bw * 0.5 + 2, by - bh * 0.5 + 3, bw, bh, 12);
    ctx.fill();

    // Hand-inked parchment speech bubble + pointing tail
    ctx.fillStyle = '#fff9ea';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.6;
    roundRectPath(ctx, bx - bw * 0.5, by - bh * 0.5, bw, bh, 12);
    ctx.fill();
    ctx.stroke();

    // Tail triangle seamlessly joined to bubble bottom
    ctx.beginPath();
    ctx.moveTo(bx - 6, by + bh * 0.5 - 2);
    ctx.lineTo(bx, by + bh * 0.5 + 8);
    ctx.lineTo(bx + 6, by + bh * 0.5 - 2);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(bx - 6, by + bh * 0.5);
    ctx.lineTo(bx, by + bh * 0.5 + 8);
    ctx.lineTo(bx + 6, by + bh * 0.5);
    ctx.stroke();

    ctx.fillStyle = '#17151f';
    ctx.fillText(ab.text, bx, by + 1);
    ctx.restore();
  }

  _drawFloatingBarks(ctx, game) {
    if (!game.floatingBarks.length) return;
    ctx.save();
    ctx.font = '800 14px VikingText, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    for (const fb of game.floatingBarks) {
      const alpha = clamp(Math.min(1, fb.life * 2.2), 0, 1);
      ctx.globalAlpha = alpha;
      const tw = ctx.measureText(fb.text).width;
      const bw = tw + 22;
      const bh = 28;

      ctx.fillStyle = '#fff9e6';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.8;
      roundRectPath(ctx, fb.x - bw * 0.5, fb.y - bh * 0.5, bw, bh, 12);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#17151f';
      ctx.fillText(fb.text, fb.x, fb.y + 1);
    }
    ctx.restore();
  }

  _drawBossHealthBar(ctx, boss, vw, vh, t) {
    // Sleek Hollow Knight-style ornate Norse Boss Health Bar at bottom-center!
    ctx.save();
    const barW = clamp(vw * 0.48, 220, 440);
    const barH = 14;
    const x0 = (vw - barW) * 0.5;
    // Stay cleanly centered near bottom without overlapping mobile side thumb pads
    const y0 = vh - (vh < 500 ? 32 : 44);
    const frac = clamp(boss.hp / Math.max(1, boss.maxHp), 0, 1);
    const p2 = boss.phase === 2;

    // Subtle dark atmospheric plate behind nameplate
    ctx.fillStyle = 'rgba(14, 16, 26, 0.78)';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.8;
    roundRectPath(ctx, x0 - 14, y0 - 30, barW + 28, barH + 40, 12);
    ctx.fill();
    ctx.stroke();

    // Boss Name & Title
    ctx.font = '800 15px VikingTitle, serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'bottom';
    ctx.fillStyle = p2 ? '#ffe57a' : '#fff5dc';
    ctx.fillText(boss.name.toUpperCase(), x0, y0 - 6);

    ctx.font = '700 11px VikingText, system-ui, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillStyle = p2 ? '#7ef4ff' : '#b8c9dc';
    ctx.fillText(p2 ? '⚡ STORM FURY' : boss.title.toUpperCase(), x0 + barW, y0 - 7);

    // Health bar track
    ctx.fillStyle = '#1c1824';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.6;
    roundRectPath(ctx, x0, y0, barW, barH, 7);
    ctx.fill();

    // Crimson-to-gold fill (shifts to blazing cyan-gold edge in Phase 2!)
    if (frac > 0) {
      const fillW = Math.max(8, barW * frac);
      const fg = ctx.createLinearGradient(x0, y0, x0 + fillW, y0);
      if (p2) {
        fg.addColorStop(0, '#c82b24');
        fg.addColorStop(0.6, '#f07b28');
        fg.addColorStop(1, '#ffe46e');
      } else {
        fg.addColorStop(0, '#a8221e');
        fg.addColorStop(1, '#e64933');
      }
      ctx.fillStyle = fg;
      roundRectPath(ctx, x0 + 1.5, y0 + 1.5, fillW - 3, barH - 3, 5);
      ctx.fill();

      // Glossy highlight strip
      ctx.fillStyle = 'rgba(255, 250, 225, 0.28)';
      ctx.fillRect(x0 + 4, y0 + 2.5, Math.max(2, fillW - 8), 3.5);
    }

    // 50% Phase-2 notch & crisp outer frame
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.6;
    roundRectPath(ctx, x0, y0, barW, barH, 7);
    ctx.stroke();

    ctx.strokeStyle = '#ffd456';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x0 + barW * 0.5, y0 - 2);
    ctx.lineTo(x0 + barW * 0.5, y0 + barH + 2);
    ctx.stroke();

    // Bronze diamond end-caps
    const glint = 0.8 + 0.2 * Math.sin(t * 6);
    ctx.fillStyle = p2 ? `rgba(126, 244, 255, ${glint.toFixed(3)})` : '#e5b044';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2;
    for (const ex of [x0 - 2, x0 + barW + 2]) {
      ctx.beginPath();
      ctx.moveTo(ex, y0 + barH * 0.5 - 6);
      ctx.lineTo(ex + 5, y0 + barH * 0.5);
      ctx.lineTo(ex, y0 + barH * 0.5 + 6);
      ctx.lineTo(ex - 5, y0 + barH * 0.5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    ctx.restore();
  }

  // =========================================================================
  // 10. ANIMATED EXPRESSIVE CLOSE-UP COMIC PORTRAITS (renderPortrait)
  // =========================================================================

  renderPortrait(ctx, portraitId, mood = 'happy', time = 0) {
    if (!ctx) return;
    const cw = ctx.canvas ? ctx.canvas.width : 76;
    const ch = ctx.canvas ? ctx.canvas.height : 76;
    if (cw <= 0 || ch <= 0) return;

    const id = portraitId === 'rune' ? 'lore' : (portraitId || 'lore');
    const m = mood || 'happy';
    const t = Number.isFinite(time) ? time : 0;
    const blink = (t % 3.7) > 3.52;
    const bob = Math.sin(t * 3.4) * 1.6;

    ctx.save();
    ctx.clearRect(0, 0, cw, ch);
    ctx.scale(cw / 76, ch / 76);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    // Themed storybook medallion backdrop
    const bgMap = {
      hen: ['#f8cb73', '#d9783b'],
      smith: ['#e88948', '#7d2828'],
      skald: ['#4ea89a', '#1b474d'],
      goat: ['#8cb8a2', '#355259'],
      hero: ['#63a8db', '#1e4b7a'],
      boss: ['#4b3975', '#131026'],
      lore: ['#3b5e7a', '#142336'],
    };
    const [bgTop, bgBot] = bgMap[id] || bgMap.lore;
    const grad = ctx.createLinearGradient(0, 0, 0, 76);
    grad.addColorStop(0, bgTop);
    grad.addColorStop(1, bgBot);
    ctx.fillStyle = grad;
    roundRectPath(ctx, 2, 2, 72, 72, 14);
    ctx.fill();

    // Subtle radial comic glow behind face
    const rg = ctx.createRadialGradient(38, 36, 4, 38, 36, 34);
    rg.addColorStop(0, 'rgba(255, 250, 224, 0.34)');
    rg.addColorStop(1, 'rgba(255, 250, 224, 0)');
    ctx.fillStyle = rg;
    ctx.fillRect(2, 2, 72, 72);

    ctx.save();
    roundRectPath(ctx, 3, 3, 70, 70, 13);
    ctx.clip();
    ctx.translate(38, 42 + bob);

    if (id === 'hen') {
      this._portraitHen(ctx, m, blink, t);
    } else if (id === 'smith') {
      this._portraitSmith(ctx, m, blink);
    } else if (id === 'skald') {
      this._portraitSkald(ctx, m, blink, t);
    } else if (id === 'goat') {
      this._portraitGoat(ctx, m, blink);
    } else if (id === 'hero') {
      this._portraitHero(ctx, m, blink);
    } else if (id === 'boss') {
      this._portraitBoss(ctx, m, t);
    } else {
      this._portraitLore(ctx, t);
    }
    ctx.restore();

    // Crisp hand-inked outer portrait medallion border
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3.2;
    roundRectPath(ctx, 2, 2, 72, 72, 14);
    ctx.stroke();

    ctx.restore();
  }

  _portraitHen(ctx, mood, blink, t) {
    // Gyda the Seer Hen close-up: huge bug eyes, wobbly red comb, rune pendant!
    ctx.fillStyle = '#cf5a32';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.ellipse(0, 28, 25, 18, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#fff1d4';
    ctx.beginPath();
    ctx.arc(0, 2, 21, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Wobbly red comb
    ctx.fillStyle = '#e02f28';
    for (const [cx, cy, r] of [[-9, -20, 7], [10, -19, 6.5], [1, -24, 8]]) {
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // Huge expressive asymmetrical bug-eyes!
    const lR = mood === 'excited' || mood === 'curious' ? 10.5 : 9;
    const rR = mood === 'smug' ? 7.8 : 9.5;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(-9, -2, lR, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(10, -3, rR, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    if (blink) {
      ctx.beginPath();
      ctx.moveTo(-15, -2);
      ctx.lineTo(-3, -2);
      ctx.moveTo(4, -3);
      ctx.lineTo(16, -3);
      ctx.stroke();
    } else {
      ctx.fillStyle = INK;
      ctx.beginPath();
      ctx.arc(-8, -2, 4, 0, Math.PI * 2);
      ctx.arc(11, -3, 3.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(-9.5, -4, 1.8, 0, Math.PI * 2);
      ctx.arc(9.5, -5, 1.5, 0, Math.PI * 2);
      ctx.fill();
    }

    if (mood === 'smug' || mood === 'proud') {
      ctx.fillStyle = '#fff1d4';
      ctx.fillRect(-19, -13, 38, 7);
      ctx.beginPath();
      ctx.moveTo(-18, -6);
      ctx.lineTo(-1, -7);
      ctx.moveTo(2, -7);
      ctx.lineTo(19, -6);
      ctx.stroke();
    }

    // Open chattering yellow beak
    const open = mood === 'excited' || mood === 'dramatic' ? 3 + Math.abs(Math.sin(t * 14)) * 3 : 1;
    ctx.fillStyle = '#ffbe33';
    ctx.beginPath();
    ctx.moveTo(-6, 7);
    ctx.lineTo(2, 3);
    ctx.lineTo(14, 9);
    ctx.lineTo(1, 13 + open);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  _portraitSmith(ctx, mood, blink) {
    // Astrid the Shieldsmith close-up: braided golden-auburn hair, forged headband, confident eyes!
    ctx.fillStyle = '#7e2a34';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.6;
    roundRectPath(ctx, -26, 16, 52, 24, 10);
    ctx.fill();
    ctx.stroke();

    // Braided locks framing face
    ctx.fillStyle = '#cf7b30';
    for (const sx of [-20, 20]) {
      ctx.beginPath();
      ctx.ellipse(sx, 8, 7.5, 16, sx < 0 ? 0.12 : -0.12, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // Warm storybook face
    ctx.fillStyle = '#ffdbb8';
    ctx.beginPath();
    ctx.arc(0, 0, 20, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Hair bangs & bronze brow band
    ctx.fillStyle = '#cf7b30';
    ctx.beginPath();
    ctx.arc(0, -4, 21, Math.PI * 1.04, Math.PI * 1.96);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#e5b044';
    roundRectPath(ctx, -21, -12, 42, 6.5, 3);
    ctx.fill();
    ctx.stroke();

    // Eyes
    if (blink) {
      ctx.beginPath();
      ctx.moveTo(-12, 0);
      ctx.lineTo(-4, 0);
      ctx.moveTo(4, 0);
      ctx.lineTo(12, 0);
      ctx.stroke();
    } else {
      ctx.fillStyle = INK;
      ctx.beginPath();
      ctx.arc(-8, 0, 3.6, 0, Math.PI * 2);
      ctx.arc(8, 0, 3.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(-6.8, -1.5, 1.4, 0, Math.PI * 2);
      ctx.arc(9.2, -1.5, 1.4, 0, Math.PI * 2);
      ctx.fill();
    }

    // Brows & smile reacting to mood
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.4;
    if (mood === 'fierce' || mood === 'determined') {
      ctx.beginPath();
      ctx.moveTo(-13, -7);
      ctx.lineTo(-4, -4.5);
      ctx.moveTo(13, -7);
      ctx.lineTo(4, -4.5);
      ctx.stroke();
    }
    ctx.beginPath();
    if (mood === 'fierce') {
      ctx.moveTo(-6, 10);
      ctx.quadraticCurveTo(0, 8, 7, 10);
    } else {
      ctx.arc(0, 8, 6.5, 0.15, Math.PI * 0.85);
    }
    ctx.stroke();
  }

  _portraitSkald(ctx, mood, blink, t) {
    // Eirik the Skald close-up: dramatic fur-trimmed cap, magnificent braided red-gold beard!
    ctx.fillStyle = '#256c6a';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.6;
    roundRectPath(ctx, -26, 16, 52, 24, 10);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#ffd9b3';
    ctx.beginPath();
    ctx.arc(0, -1, 19.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Magnificent braided beard
    ctx.fillStyle = '#d46b28';
    ctx.beginPath();
    ctx.moveTo(-19, 3);
    ctx.quadraticCurveTo(-20, 26, 0, 29);
    ctx.quadraticCurveTo(20, 26, 19, 3);
    ctx.quadraticCurveTo(0, 12, -19, 3);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Fur-trimmed skald cap
    ctx.fillStyle = '#1f536e';
    ctx.beginPath();
    ctx.arc(0, -10, 20.5, Math.PI, Math.PI * 2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#efe5d1';
    roundRectPath(ctx, -22, -16, 44, 9, 4.5);
    ctx.fill();
    ctx.stroke();

    // Expressive eyes & dramatic brows
    if (blink) {
      ctx.beginPath();
      ctx.moveTo(-12, -2);
      ctx.lineTo(-4, -2);
      ctx.moveTo(4, -2);
      ctx.lineTo(12, -2);
      ctx.stroke();
    } else {
      ctx.fillStyle = INK;
      ctx.beginPath();
      ctx.arc(-8, -2, 3.6, 0, Math.PI * 2);
      ctx.arc(8, -2, 3.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(-6.8, -3.4, 1.4, 0, Math.PI * 2);
      ctx.arc(9.2, -3.4, 1.4, 0, Math.PI * 2);
      ctx.fill();
    }

    const browLift = mood === 'dramatic' || mood === 'excited' ? -3 : mood === 'worried' ? 1 : 0;
    ctx.strokeStyle = '#994214';
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.moveTo(-14, -7 + browLift);
    ctx.quadraticCurveTo(-8, -11 + browLift, -3, -7 + browLift);
    ctx.moveTo(3, -7 + browLift);
    ctx.quadraticCurveTo(8, -11 + browLift, 14, -7 + browLift);
    ctx.stroke();

    // Dramatic open singing mouth
    if (mood === 'dramatic' || mood === 'excited') {
      ctx.fillStyle = '#8a2323';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(0, 10, 5.5, 4 + Math.abs(Math.sin(t * 10)) * 2, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  }

  _portraitGoat(ctx, mood, blink) {
    // Bjarne the Goat close-up: big curved ridged horns, bushy goatee, grumpy/proud eyes!
    ctx.strokeStyle = INK;
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.moveTo(-10, -14);
    ctx.quadraticCurveTo(-24, -30, -30, -14);
    ctx.moveTo(10, -14);
    ctx.quadraticCurveTo(24, -30, 30, -14);
    ctx.stroke();
    ctx.strokeStyle = '#a88c66';
    ctx.lineWidth = 5;
    ctx.stroke();

    // Bushy chin goatee
    ctx.fillStyle = '#8b8378';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(-9, 14);
    ctx.lineTo(0, 30);
    ctx.lineTo(9, 14);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Chunky goat head
    ctx.fillStyle = '#ebe4d6';
    ctx.beginPath();
    ctx.ellipse(0, 2, 20, 18, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Eyes
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(-8.5, -2, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(8.5, -2, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    if (!blink) {
      ctx.fillStyle = INK;
      ctx.fillRect(-11.5, -3.5, 6, 3);
      ctx.fillRect(5.5, -3.5, 6, 3);
    }

    // Stubborn grumpy brow vs proud excited grin!
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.8;
    if (mood === 'grumpy' || mood === 'fierce') {
      ctx.beginPath();
      ctx.moveTo(-15, -10);
      ctx.lineTo(-3, -6);
      ctx.moveTo(15, -10);
      ctx.lineTo(3, -6);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-6, 11);
      ctx.lineTo(6, 10);
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.arc(0, 8, 7, 0.15, Math.PI * 0.85);
      ctx.stroke();
    }
  }

  _portraitHero(ctx, mood, blink) {
    // Hero Tore close-up: rounded hornless iron nasal helmet, huge glossy eyes with double catchlights!
    ctx.fillStyle = '#226591';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.6;
    roundRectPath(ctx, -24, 16, 48, 22, 10);
    ctx.fill();
    ctx.stroke();

    // Crimson cloak shoulder trim
    ctx.fillStyle = '#cf2a20';
    ctx.beginPath();
    ctx.arc(-18, 22, 11, 0, Math.PI * 2);
    ctx.arc(18, 22, 11, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Face
    ctx.fillStyle = '#ffdbb8';
    ctx.beginPath();
    ctx.arc(0, 2, 19.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Rosy cheeks
    ctx.fillStyle = 'rgba(244, 118, 118, 0.36)';
    ctx.beginPath();
    ctx.ellipse(-11, 7, 4.5, 2.8, 0, 0, Math.PI * 2);
    ctx.ellipse(11, 7, 4.5, 2.8, 0, 0, Math.PI * 2);
    ctx.fill();

    // Huge glossy dark eyes with double white catchlights
    if (blink) {
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.8;
      ctx.beginPath();
      ctx.moveTo(-12, 1);
      ctx.lineTo(-4, 1);
      ctx.moveTo(4, 1);
      ctx.lineTo(12, 1);
      ctx.stroke();
    } else {
      ctx.fillStyle = INK;
      ctx.beginPath();
      ctx.arc(-8.5, 1, 5.2, 0, Math.PI * 2);
      ctx.arc(8.5, 1, 5.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(-6.8, -1, 2.0, 0, Math.PI * 2);
      ctx.arc(-10, 2.6, 1.1, 0, Math.PI * 2);
      ctx.arc(10.2, -1, 2.0, 0, Math.PI * 2);
      ctx.arc(7, 2.6, 1.1, 0, Math.PI * 2);
      ctx.fill();
    }

    // Smile or determined expression
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.4;
    if (mood === 'determined' || mood === 'fierce') {
      ctx.beginPath();
      ctx.moveTo(-5, 11);
      ctx.lineTo(5, 10.5);
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.arc(0, 8.5, 6, 0.15, Math.PI * 0.85);
      ctx.stroke();
    }

    // Hornless iron nasal helmet + brass rivets!
    ctx.fillStyle = '#97acc0';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.arc(0, -6, 21, Math.PI * 1.02, Math.PI * 1.98);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#edf6ff';
    ctx.beginPath();
    ctx.ellipse(7, -18, 7.5, 3.2, 0.35, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#c88d3a';
    roundRectPath(ctx, -22, -11, 44, 7.5, 3.5);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#ffe585';
    for (const rx of [-15, -5, 5, 15]) {
      ctx.beginPath();
      ctx.arc(rx, -7.2, 1.8, 0, Math.PI * 2);
      ctx.fill();
    }

    // Nasal guard
    ctx.fillStyle = '#a9bdcf';
    roundRectPath(ctx, -2.5, -7, 5, 12, 2);
    ctx.fill();
    ctx.stroke();
  }

  _portraitBoss(ctx, mood, t) {
    // Jarl Skallagrim close-up: horned iron crown, shadowy skull visage, blazing cyan/gold eyes!
    ctx.strokeStyle = INK;
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.moveTo(-12, -14);
    ctx.quadraticCurveTo(-28, -22, -26, -34);
    ctx.moveTo(12, -14);
    ctx.quadraticCurveTo(28, -22, 26, -34);
    ctx.stroke();
    ctx.strokeStyle = mood === 'fierce' ? '#ffd95e' : '#a8b8c9';
    ctx.lineWidth = 5;
    ctx.stroke();

    ctx.fillStyle = '#2c3c47';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.arc(0, 4, 20, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Heavy iron crown brow
    ctx.fillStyle = '#5b6c7d';
    roundRectPath(ctx, -22, -15, 44, 13, 4);
    ctx.fill();
    ctx.stroke();

    // Blazing pulsing Draugr eyes
    const glow = 0.8 + 0.2 * Math.sin(t * 9);
    ctx.fillStyle = mood === 'fierce' ? `rgba(255, 229, 107, ${glow.toFixed(3)})` : '#7ef4ff';
    ctx.beginPath();
    ctx.ellipse(-8, 3, 5.2, 3.6, 0.2, 0, Math.PI * 2);
    ctx.ellipse(8, 3, 5.2, 3.6, -0.2, 0, Math.PI * 2);
    ctx.fill();

    // Grim iron-jaw teeth
    ctx.fillStyle = '#c8d4d8';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2;
    roundRectPath(ctx, -10, 12, 20, 7, 3);
    ctx.fill();
    ctx.stroke();
  }

  _portraitLore(ctx, t) {
    // Glowing carved Norse Runestone Medallion ('lore' / 'rune')
    const pulse = 0.78 + 0.22 * Math.sin(t * 4);
    const halo = ctx.createRadialGradient(0, -2, 4, 0, -2, 32);
    halo.addColorStop(0, `rgba(255, 224, 112, ${(0.55 * pulse).toFixed(3)})`);
    halo.addColorStop(1, 'rgba(255, 224, 112, 0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(0, -2, 32, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#536066';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.moveTo(-20, 26);
    ctx.lineTo(-17, -16);
    ctx.quadraticCurveTo(0, -32, 17, -16);
    ctx.lineTo(20, 26);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.strokeStyle = '#ffd862';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-12, 18);
    ctx.lineTo(-10, -12);
    ctx.quadraticCurveTo(0, -22, 10, -12);
    ctx.lineTo(12, 18);
    ctx.stroke();

    ctx.fillStyle = '#fff0a6';
    ctx.font = 'bold 26px VikingTitle, serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('ᚱ', 0, 2);
  }

  // =========================================================================
  // 11. INTERCONNECTED 5-ZONE WORLD MINIMAP (320×110 canvas, English)
  // =========================================================================

  renderMinimap(ctx, game) {
    if (!ctx) return;
    const w = ctx.canvas ? ctx.canvas.width : 320;
    const h = ctx.canvas ? ctx.canvas.height : 110;
    const padX = 10;
    const padY = 12;
    const sx = (w - padX * 2) / WORLD.width;
    const sy = (h - padY * 2 - 12) / WORLD.height;
    const mx = (wx) => padX + wx * sx;
    const my = (wy) => padY + wy * sy;

    ctx.save();
    ctx.clearRect(0, 0, w, h);

    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, '#131d31');
    bg.addColorStop(1, '#0c1322');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    const zoneColors = {
      brygge: 'rgba(90, 155, 205, 0.20)',
      hola: 'rgba(32, 118, 138, 0.28)',
      tingplass: 'rgba(82, 175, 132, 0.22)',
      storm: 'rgba(130, 96, 186, 0.24)',
      gildehall: 'rgba(255, 208, 92, 0.22)',
    };

    for (let i = 0; i < ZONES.length; i++) {
      const z = ZONES[i];
      const rx = mx(z.x0);
      const ry = my(z.y0);
      const rw = (z.x1 - z.x0) * sx;
      const rh = (z.y1 - z.y0) * sy;
      const isActive = game.zone && game.zone.id === z.id;

      ctx.fillStyle = zoneColors[z.id] || 'rgba(120, 150, 180, 0.2)';
      roundRectPath(ctx, rx, ry, rw, rh, 4);
      ctx.fill();

      ctx.strokeStyle = isActive ? '#ffd456' : 'rgba(180, 206, 232, 0.25)';
      ctx.lineWidth = isActive ? 1.8 : 1;
      ctx.stroke();

      ctx.fillStyle = isActive ? '#ffe078' : 'rgba(220, 234, 248, 0.72)';
      ctx.font = 'bold 9px VikingText, system-ui, sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText(`${i + 1}`, rx + 3, ry + 2);
    }

    ctx.strokeStyle = 'rgba(56, 184, 212, 0.45)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(mx(0), my(WORLD.waterY));
    ctx.lineTo(mx(1520), my(WORLD.waterY));
    ctx.moveTo(mx(3120), my(WORLD.waterY));
    ctx.lineTo(mx(WORLD.width), my(WORLD.waterY));
    ctx.moveTo(mx(1560), my(WORLD.caveWaterY));
    ctx.lineTo(mx(3060), my(WORLD.caveWaterY));
    ctx.stroke();

    for (const pl of game.world.platforms) {
      if (pl.kind === 'brittle' && pl.broken) continue;
      if (pl.kind === 'cracking' && pl.state === 'gone') continue;
      if (pl.kind === 'drawbridge' && pl.progress < 0.72) continue;
      if (pl.kind === 'boss_barrier' && !pl.active) continue;

      const py = pl.kind === 'shield_dip' ? pl.baseY : pl.y;
      ctx.fillStyle =
        pl.kind === 'boss_barrier'
          ? '#7ef4ff'
          : pl.kind === 'cave_stone' || pl.kind === 'cave_floor'
            ? '#355c74'
            : pl.kind === 'hall_floor'
              ? '#c98842'
              : '#8ba3b8';
      ctx.fillRect(
        mx(pl.x),
        my(py),
        Math.max(2, pl.w * sx),
        Math.max(1.8, Math.min(pl.h * sy, 7)),
      );
    }

    // Vardes (Checkpoints)
    for (const v of game.world.vardes) {
      const vx = mx(v.x);
      const vy = my(v.y - 26);
      if (v.lit) {
        ctx.fillStyle = 'rgba(255, 212, 82, 0.35)';
        ctx.beginPath();
        ctx.arc(vx, vy, 5.5, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = v.lit ? '#ffd452' : '#5e6b7a';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(vx, vy - 3.6);
      ctx.lineTo(vx + 3.2, vy);
      ctx.lineTo(vx, vy + 3.6);
      ctx.lineTo(vx - 3.2, vy);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    // Lore Stones & Great Lur
    for (const inter of game.world.interactables) {
      if (inter.type === 'fact') {
        const fx = mx(inter.x);
        const fy = my(inter.y - 28);
        const discovered = Boolean(
          inter.read || (game.factsRead && hasProp(game.factsRead, inter.id) && game.factsRead[inter.id]),
        );
        ctx.fillStyle = discovered ? '#74f0b2' : 'rgba(255, 232, 165, 0.35)';
        ctx.strokeStyle = discovered ? INK : 'rgba(255, 218, 112, 0.75)';
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.arc(fx, fy, discovered ? 3.2 : 2.3, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else if (inter.type === 'lur') {
        const lx = mx(inter.x);
        const ly = my(inter.y - 45);
        ctx.fillStyle = '#ffe066';
        ctx.strokeStyle = INK;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(lx, ly, 3.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    }

    // Boss marker while Jarl Skallagrim still guards the Great Mead Hall
    const boss = game.world.boss;
    if (!boss.defeated) {
      const bx = mx(boss.x + boss.w * 0.5);
      const by = my(boss.y + boss.h * 0.5);
      ctx.fillStyle = '#b97aff';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(bx, by, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // Tore's live pulsing crimson dot
    const px = mx(game.p.x + PHYS.PW * 0.5);
    const py = my(game.p.y + PHYS.PH * 0.5);
    const pulseR = 5.5 + (game.reducedMotion ? 0 : Math.sin(game.time * 6) * 1.6);
    ctx.strokeStyle = 'rgba(255, 92, 74, 0.85)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(px, py, pulseR, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = '#ff4433';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(px, py, 3.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Compact English bottom legend
    const ly = h - 7;
    ctx.font = '700 8.5px VikingText, system-ui, sans-serif';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';

    ctx.fillStyle = '#ff4433';
    ctx.beginPath();
    ctx.arc(14, ly, 2.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#dce8f6';
    ctx.fillText('Tore', 20, ly);

    ctx.fillStyle = '#ffd452';
    ctx.beginPath();
    ctx.arc(52, ly, 2.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#dce8f6';
    ctx.fillText('Varde', 58, ly);

    ctx.fillStyle = '#74f0b2';
    ctx.beginPath();
    ctx.arc(96, ly, 2.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#dce8f6';
    ctx.fillText('Lore', 102, ly);

    ctx.fillStyle = '#b97aff';
    ctx.beginPath();
    ctx.arc(132, ly, 2.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#dce8f6';
    ctx.fillText('Boss', 138, ly);

    ctx.textAlign = 'right';
    ctx.fillStyle = '#ffd452';
    ctx.fillText(game.zone ? game.zone.shortName : '', w - 8, ly);

    ctx.restore();
  }
}

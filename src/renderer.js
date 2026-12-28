/**
 * Hand-inked 2D Canvas renderer for Vikingferd.
 * Art direction: Well Dweller × Hollow Knight: Silksong × Martin Aas ("Det kuleste fra Vikingtiden").
 * Crisp charcoal ink outlines (#121118), multi-layered Nordic fjord parallax,
 * dynamic Aurora Borealis, Verlet crimson cloak, expressive Viking cast,
 * shallow cave reflections, and warm lantern lighting in dark zones.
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

    // Pre-generate deterministic starfield for Zone 4/5 night sky & aurora
    this._stars = [];
    for (let i = 0; i < 85; i++) {
      const s1 = Math.sin(i * 127.1 + 311.7) * 43758.5453;
      const s2 = Math.sin(i * 269.5 + 183.3) * 43758.5453;
      const s3 = Math.sin(i * 419.2 + 71.9) * 43758.5453;
      this._stars.push({
        u: s1 - Math.floor(s1),
        v: (s2 - Math.floor(s2)) * 0.62,
        r: 0.9 + (s3 - Math.floor(s3)) * 1.9,
        phase: (s3 - Math.floor(s3)) * Math.PI * 2,
      });
    }

    // Pre-generate deterministic stalactites inside Zone 2 sea cave ceiling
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
    // gracefully zooming out horizontally on narrow portrait phones
    const zoomByH = vh / 590;
    const zoomByW = vw / 560;
    const zoom = Math.max(0.48, Math.min(zoomByH, zoomByW));
    const visW = vw / zoom;
    const visH = vh / zoom;

    // Camera framing + crisp impact shake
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

    // 1. Sky, celestial bodies, Aurora Borealis, parallax fjord & silhouettes (screen space)
    this._drawSkyAndParallax(ctx, game, pal, vw, vh, camX, camY, t);

    // 2. Enter World Space
    ctx.save();
    ctx.scale(zoom, zoom);
    ctx.translate(-viewLeft, -viewTop);

    // 3. World Backdrops (Cave cavern, Boathouse, Longship, Ting arch, Storm mast, Gildehallen)
    this._drawCaveBackdrop(ctx, game, viewLeft, viewRight, viewTop, viewBottom, t);
    this._drawBoathouse(ctx, viewLeft, viewRight, t);
    this._drawLongship(ctx, game, viewLeft, viewRight, t);
    this._drawTingplassScenery(ctx, game, viewLeft, viewRight, t);
    this._drawStormMast(ctx, viewLeft, viewRight, t);
    this._drawGildehallBackdrop(ctx, game, viewLeft, viewRight, t);

    // 4. Deep Fjord Water back-fill (behind piers & Midgard-Morten)
    this._drawFjordWaterBack(ctx, pal, viewLeft, viewRight, viewBottom);

    // 5. Platforms & Terrain
    this._drawPlatforms(ctx, game, viewLeft, viewRight, viewTop, viewBottom, t);

    // 6. Swaying Grass
    this._drawGrass(ctx, game, viewLeft, viewRight, viewTop, viewBottom);

    // 7. Bouncers (shields, buoys, storm clouds)
    this._drawBouncers(ctx, game, viewLeft, viewRight, t);

    // 8. Vardes (checkpoints) & Interactables (crank, shrine, runestones, facts, great lur)
    this._drawVardes(ctx, game, viewLeft, viewRight, t);
    this._drawRunestoneBeams(ctx, game, t);
    this._drawInteractables(ctx, game, viewLeft, viewRight, t);

    // 9. Midgard-Morten (Zone 4 giant sleeping sea serpent in the strait!)
    this._drawMidgardMorten(ctx, game, viewLeft, viewRight, t);

    // 10. NPCs (Høna Gyda, Skalden Eirik, Bukken Bjarne)
    this._drawNPCs(ctx, game, viewLeft, viewRight, t);

    // 11. Puppy Snute & Hero Tore (with ghosts, Verlet cloak, and Rune-Lantern)
    this._drawSnute(ctx, game, t);
    this._drawTore(ctx, game, t);

    // 12. Foreground Animated Water, Cave Reflections, Foam Crests & Splash Ripples
    this._drawCaveWater(ctx, game, pal, viewLeft, viewRight, viewBottom, t);
    this._drawFjordWaterFront(ctx, game, pal, viewLeft, viewRight, viewBottom, t);

    // 13. Expanding Lantern Pulse & Particles
    this._drawPulse(ctx, game);
    this._drawParticles(ctx, game);

    ctx.restore(); // exit World Space

    // 14. Dynamic Darkness Mask + Warm Golden Lantern & Firelight Pools (screen space)
    if (pal.darkness > 0.015) {
      this._drawDarknessMask(ctx, game, pal.darkness, vw, vh, zoom, viewLeft, viewTop, t);
    }

    // 15. Storm Lightning Flash screen wash
    if (game.lightningFlash > 0.01) {
      ctx.save();
      ctx.fillStyle = `rgba(235, 240, 255, ${(game.lightningFlash * 0.24).toFixed(3)})`;
      ctx.fillRect(0, 0, vw, vh);
      ctx.restore();
    }

    // 16. Floating Comic Callout Bubbles (drawn above darkness so always crisp!)
    ctx.save();
    ctx.scale(zoom, zoom);
    ctx.translate(-viewLeft, -viewTop);
    this._drawFloatingBarks(ctx, game);
    ctx.restore();

    ctx.restore();
  }

  // =========================================================================
  // 1. SKY, AURORA, CLOUDS & MULTI-LAYERED PARALLAX
  // =========================================================================

  _drawSkyAndParallax(ctx, game, pal, vw, vh, camX, camY, t) {
    // Sky vertical gradient
    const skyGrad = ctx.createLinearGradient(0, 0, 0, vh);
    skyGrad.addColorStop(0, pal.skyTop);
    skyGrad.addColorStop(0.44, pal.skyMid);
    skyGrad.addColorStop(0.76, pal.skyLow);
    skyGrad.addColorStop(1, pal.horizon);
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, vw, vh);

    // Zone proximity blends for sky celestial elements
    const gildeWeight = clamp((camX - 5150) / 700, 0, 1);
    const stormWeight = clamp(1 - Math.abs(camX - 5050) / 750, 0, 1);
    const sunWeight = clamp(1 - Math.max(0, camX - 3800) / 750, 0, 1) * (game.zone.id === 'hola' ? 0 : 1);

    // Stars (Zone 5 + dark storm upper sky)
    const starAlpha = Math.max(gildeWeight * 0.95, stormWeight * 0.35);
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

    // Shimmering Aurora Borealis in Zone 5 (boosted dramatically by game.auroraBoost!)
    const auroraAlpha = Math.max(gildeWeight * 0.72, game.auroraBoost * 0.98);
    if (auroraAlpha > 0.02) {
      this._drawAurora(ctx, vw, vh, camX, t, auroraAlpha, game.auroraBoost);
    }

    // Warm Nordic Sun (Zone 1 & Zone 3) or Crescent Moon (Zone 5)
    if (sunWeight > 0.05) {
      const sunX = vw * 0.74 - (camX * 0.025) % (vw * 0.35);
      const sunY = vh * 0.28;
      const halo = ctx.createRadialGradient(sunX, sunY, 10, sunX, sunY, 115);
      halo.addColorStop(0, `rgba(255, 245, 198, ${(0.85 * sunWeight).toFixed(3)})`);
      halo.addColorStop(0.4, `rgba(255, 210, 130, ${(0.35 * sunWeight).toFixed(3)})`);
      halo.addColorStop(1, 'rgba(255, 190, 110, 0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(sunX, sunY, 115, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = `rgba(255, 248, 218, ${(0.95 * sunWeight).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(sunX, sunY, 30, 0, Math.PI * 2);
      ctx.fill();
    } else if (gildeWeight > 0.1) {
      const moonX = vw * 0.22;
      const moonY = vh * 0.20;
      ctx.save();
      ctx.globalAlpha = gildeWeight;
      const mh = ctx.createRadialGradient(moonX, moonY, 8, moonX, moonY, 72);
      mh.addColorStop(0, 'rgba(235, 245, 255, 0.5)');
      mh.addColorStop(1, 'rgba(180, 220, 255, 0)');
      ctx.fillStyle = mh;
      ctx.beginPath();
      ctx.arc(moonX, moonY, 72, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fff8dc';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(moonX, moonY, 21, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // Crescent cutout
      ctx.fillStyle = pal.skyTop;
      ctx.beginPath();
      ctx.arc(moonX + 8, moonY - 4, 17, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Zone 4 periodic inked lightning bolt in sky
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
      ctx.lineWidth = 10;
      ctx.globalAlpha = clamp(game.lightningFlash * 0.35, 0, 1);
      ctx.stroke();
      ctx.restore();
    }

    // Hand-inked stylized comic clouds (outside cave)
    if (game.zone.id !== 'hola') {
      this._drawParallaxClouds(ctx, vw, vh, camX, t, stormWeight, gildeWeight);
    }

    // Far misty fjord mountains (0.14x parallax)
    const horizonY = vh * 0.72 - (camY - 470) * 0.07;
    this._drawMountainLayer(ctx, vw, vh, camX * 0.14, horizonY - 35, 115, 290, pal.mountainFar, pal.horizon, true);

    // Near fjord peaks & silhouettes (0.30x parallax)
    this._drawMountainLayer(ctx, vw, vh, camX * 0.30, horizonY + 18, 82, 210, pal.mountainNear, pal.mountainFar, false);

    // Midground Nordic pine/stave silhouettes (0.48x parallax)
    if (game.zone.id !== 'hola') {
      this._drawMidgroundSilhouettes(ctx, vw, vh, camX * 0.48, horizonY + 46, pal, game.zone.id);
    }
  }

  _drawAurora(ctx, vw, vh, camX, t, alpha, boost) {
    ctx.save();
    const ribbons = boost > 0.05 ? 3 : 2;
    for (let r = 0; r < ribbons; r++) {
      const baseH = vh * (0.15 + r * 0.09);
      const curtainH = vh * (0.24 + boost * 0.16);
      const step = Math.max(16, Math.floor(vw / 42));
      for (let x = -step; x <= vw + step; x += step) {
        const u = (x + camX * (0.06 + r * 0.02)) * 0.008;
        const wave = Math.sin(u + t * (0.7 + r * 0.25) + r * 2.1) * 28
                   + Math.cos(u * 2.1 - t * 0.5) * 14;
        const yTop = baseH + wave;
        const h = curtainH * (0.65 + 0.35 * Math.sin(u * 1.4 - t * 0.9 + r));
        const g = ctx.createLinearGradient(x, yTop, x, yTop + h);
        const aTop = alpha * (0.04 + boost * 0.06);
        const aMid = alpha * (0.22 + boost * 0.20);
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
      ctx.globalAlpha = gildeWeight > 0.5 ? 0.42 : 0.85;

      // Puff silhouette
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

      // Underside comic shadow band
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

    // Subtle crisp inked ridge line
    ctx.strokeStyle = 'rgba(18, 17, 24, 0.35)';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Snow highlight caps on far Norwegian peaks
    if (withSnow) {
      ctx.fillStyle = 'rgba(255, 248, 235, 0.22)';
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
    ctx.globalAlpha = 0.62;
    const spacing = 110;
    const first = Math.floor(scrollX / spacing) - 1;
    const count = Math.ceil(vw / spacing) + 3;

    for (let i = 0; i < count; i++) {
      const idx = first + i;
      const sx = idx * spacing - scrollX;
      const seed = Math.abs(Math.sin(idx * 17.3));

      if (zoneId === 'gildehall' && idx % 5 === 0) {
        // Distant stave-roof silhouette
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
        // Tall standing stone silhouette in mist
        ctx.beginPath();
        ctx.moveTo(sx - 10, baseY + 60);
        ctx.lineTo(sx - 7, baseY - 38 - seed * 22);
        ctx.lineTo(sx + 6, baseY - 42 - seed * 22);
        ctx.lineTo(sx + 11, baseY + 60);
        ctx.closePath();
        ctx.fill();
      } else {
        // Stylized Nordic spruce pine silhouettes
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
    // Cavern rock interior enclosure
    const grad = ctx.createLinearGradient(1520, 680, 1520, 1180);
    grad.addColorStop(0, '#091521');
    grad.addColorStop(0.55, '#102434');
    grad.addColorStop(1, '#081722');
    ctx.fillStyle = grad;
    ctx.fillRect(1505, 680, 1610, 560);

    // Subtle vaulted cavern arch strata
    ctx.strokeStyle = 'rgba(42, 94, 118, 0.25)';
    ctx.lineWidth = 4;
    for (let ax = 1780; ax <= 2860; ax += 270) {
      ctx.beginPath();
      ctx.arc(ax, 1030, 210, Math.PI, Math.PI * 2);
      ctx.stroke();
    }

    // Bioluminescent moss crystals glowing softly along cave back wall
    const crystals = [
      { x: 1840, y: 880 }, { x: 2140, y: 810 }, { x: 2430, y: 770 },
      { x: 2680, y: 865 }, { x: 2810, y: 810 }, { x: 2990, y: 745 },
    ];
    for (const c of crystals) {
      const pulse = 0.55 + 0.45 * Math.sin(t * 2.2 + c.x * 0.02);
      const glow = ctx.createRadialGradient(c.x, c.y, 2, c.x, c.y, 32);
      glow.addColorStop(0, `rgba(90, 232, 224, ${(0.36 * pulse).toFixed(3)})`);
      glow.addColorStop(1, 'rgba(90, 232, 224, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(c.x, c.y, 32, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#6cf0e2';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(c.x - 5, c.y + 8);
      ctx.lineTo(c.x, c.y - 9);
      ctx.lineTo(c.x + 5, c.y + 8);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    // Sunken ancient Viking longship hull ribs in the cave background!
    ctx.save();
    ctx.fillStyle = '#2d241f';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3;
    // Curved weathered keel & hull planks
    ctx.beginPath();
    ctx.moveTo(1820, 1030);
    ctx.quadraticCurveTo(1865, 920, 1985, 912);
    ctx.lineTo(2275, 928);
    ctx.quadraticCurveTo(2340, 955, 2365, 1030);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Rib arches rising out of the sunken wreck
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

    // Hanging hand-inked cave stalactites along ceiling (y = 730)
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
    // Classic tarred-timber Norwegian naust at x=60..285 behind z1_roof (90..285, y=390)
    if (viewRight < 40 || viewLeft > 330) return;

    ctx.save();
    const x = 86;
    const w = 202;
    const roofY = 408;
    const baseY = 560;

    // Main timber walls
    ctx.fillStyle = '#5e3924';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3.2;
    ctx.fillRect(x, roofY, w, baseY - roofY);

    // Horizontal log/plank lines + warm wood sheen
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

    // Warm lantern glowing softly inside doorway
    const doorGlow = ctx.createRadialGradient(x + 106, baseY - 62, 3, x + 106, baseY - 62, 42);
    doorGlow.addColorStop(0, 'rgba(255, 206, 102, 0.42)');
    doorGlow.addColorStop(1, 'rgba(255, 165, 65, 0)');
    ctx.fillStyle = doorGlow;
    ctx.beginPath();
    ctx.arc(x + 106, baseY - 62, 42, 0, Math.PI * 2);
    ctx.fill();

    // Leaning wooden oars & coiled rope beside door
    ctx.strokeStyle = INK;
    ctx.lineWidth = 6.5;
    ctx.beginPath();
    ctx.moveTo(x + 28, baseY - 2);
    ctx.lineTo(x + 48, baseY - 94);
    ctx.stroke();
    ctx.strokeStyle = '#c88c4b';
    ctx.lineWidth = 3;
    ctx.stroke();

    // Decorative Viking shield mounted on the naust wall
    this._drawMiniShield(ctx, x + 170, baseY - 82, 16, '#c83428', '#ffd257');

    // Gable roof peak rising slightly behind the climbable z1_roof ledge (y=390)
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

    // Turf-moss strips on roof slope + crossed dragon gable finials!
    ctx.strokeStyle = '#3c854b';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(x - 10, roofY + 1);
    ctx.lineTo(x + w * 0.5, roofY - 42);
    ctx.lineTo(x + w + 10, roofY + 1);
    ctx.stroke();

    // Crossed wooden roof-ridge horns (traditional Norwegian naust/stave gable!)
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

    // Fluttering little red pennant from gable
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
    // Smiling wooden dragon-prow Viking longship at x=1040..1180 (hull spanning 960..1205)
    // whose red-and-white striped sail hoists smoothly with bridge_z1.progress!
    if (viewRight < 910 || viewLeft > 1270) return;

    const bridge = game.world.platforms.find((pl) => pl.id === 'bridge_z1');
    const sailProg = bridge ? clamp(bridge.progress, 0, 1) : 0;
    const bob = Math.sin(t * 2.1) * 3.5;

    ctx.save();
    ctx.translate(0, bob);

    const mastX = 1072;
    const deckY = 532;
    const mastTopY = 308;

    // Back rigging ropes from mast top to stern & prow
    ctx.strokeStyle = '#2a201c';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(mastX, mastTopY + 12);
    ctx.lineTo(975, deckY - 12);
    ctx.moveTo(mastX, mastTopY + 12);
    ctx.lineTo(1168, deckY - 26);
    ctx.stroke();

    // Tall wooden mast
    ctx.fillStyle = '#8b572d';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3;
    roundRectPath(ctx, mastX - 6, mastTopY, 12, deckY - mastTopY + 10, 4);
    ctx.fill();
    ctx.stroke();

    // Golden weathervane at mast top
    ctx.fillStyle = '#ffd257';
    ctx.beginPath();
    ctx.moveTo(mastX, mastTopY);
    ctx.lineTo(mastX + 26, mastTopY - 8 + Math.sin(t * 5) * 3);
    ctx.lineTo(mastX + 20, mastTopY + 6 + Math.sin(t * 5) * 2);
    ctx.lineTo(mastX, mastTopY + 8);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Hoisting red-and-white striped Viking square sail!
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

    // Red vertical Viking sail stripes clipped inside sail shape
    ctx.save();
    ctx.clip();
    ctx.fillStyle = '#cc2c22';
    const stripes = 7;
    const sw = (sailW + 30) / stripes;
    for (let i = 0; i < stripes; i += 2) {
      ctx.fillRect(mastX - sailW * 0.5 - 8 + i * sw, yardY - 6, sw, sailH + 24);
    }
    // Subtle fold shade near bottom
    ctx.fillStyle = 'rgba(20, 16, 30, 0.14)';
    ctx.fillRect(mastX - sailW, yardY + sailH - 18, sailW * 2, 24);
    ctx.restore();

    ctx.strokeStyle = INK;
    ctx.lineWidth = 3;
    ctx.stroke();

    // Wooden yardarm spar
    ctx.fillStyle = '#734523';
    roundRectPath(ctx, mastX - sailW * 0.55, yardY - 6, sailW * 1.1, 10, 5);
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // Clinker-built wooden longship hull (behind z1_mid pier)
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

    // Clinker plank lines
    ctx.strokeStyle = 'rgba(18, 17, 24, 0.5)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(980, deckY + 4);
    ctx.quadraticCurveTo(1075, deckY + 18, 1174, deckY + 2);
    ctx.stroke();

    // Row of painted Viking shields along gunwale!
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

    // SMILING CARVED WOODEN DRAGON PROW (Martin-Aas comic charm at x=1160..1210!)
    ctx.save();
    ctx.translate(1178, deckY - 86);
    ctx.fillStyle = '#a86531';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3;

    // Carved mane spikes along neck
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

    // Snout & head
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

    // Cheeky curly nose-horn
    ctx.fillStyle = '#e5a44c';
    ctx.beginPath();
    ctx.arc(32, -10, 5.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Big glossy Martin-Aas comic eye!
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

    // Big goofy happy toothy Viking dragon smile!
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(4, 3);
    ctx.quadraticCurveTo(18, 11, 31, 1);
    ctx.stroke();
    // Cute wooden fang sticking out of grin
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
    // Carved wooden Viking assembly post near Skalden Eirik
    if (viewRight > 3160 && viewLeft < 3380) {
      const px = 3210;
      const py = 540;
      ctx.fillStyle = '#6c4529';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.8;
      roundRectPath(ctx, px - 8, py - 92, 16, 92, 5);
      ctx.fill();
      ctx.stroke();
      // Hanging little painted banner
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

    // Monumental stone archway framing gate_ting (x=4330, w=42, openY=230, restY=395)
    if (viewRight > 4260 && viewLeft < 4440) {
      const gx = 4351;
      const runes = game.world.interactables.filter((i) => i.type === 'runestone');

      // Stone side pillars & heavy carved top lintel
      ctx.fillStyle = '#4e5d5e';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 3.2;
      roundRectPath(ctx, gx - 42, 222, 22, 318, 6);
      ctx.fill();
      ctx.stroke();
      roundRectPath(ctx, gx + 20, 222, 22, 318, 6);
      ctx.fill();
      ctx.stroke();

      // Overhead carved lintel capstone housing the 3 rune sockets
      ctx.fillStyle = '#5c6d6c';
      roundRectPath(ctx, gx - 58, 198, 116, 44, 10);
      ctx.fill();
      ctx.stroke();

      // Moss cushion on top of arch
      ctx.fillStyle = '#4a8f58';
      ctx.beginPath();
      ctx.moveTo(gx - 48, 202);
      ctx.quadraticCurveTo(gx - 20, 188, gx + 6, 200);
      ctx.quadraticCurveTo(gx + 32, 190, gx + 48, 202);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // 3 Rune sockets on lintel (light up as each Runestone awakens!)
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
          glow.addColorStop(0, 'rgba(255, 222, 110, 0.7)');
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
    // Sunken Viking ship mast rising out of Zone 4 strait to support z4_mast_top (4950..5115, y=280)
    if (viewRight < 4920 || viewLeft > 5160) return;

    ctx.save();
    const mx = 5032;
    ctx.fillStyle = '#5c3c28';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3;
    roundRectPath(ctx, mx - 10, 220, 20, 440, 5);
    ctx.fill();
    ctx.stroke();

    // Diagonal bracing struts under crow's nest platform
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

    // Fluttering storm pennant at very top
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
    // Zone 5 Gildehallen på Høgda (x=5810..6530, floor y=380)
    if (viewRight < 5740 || viewLeft > 6580) return;

    ctx.save();
    const hx0 = 5820;
    const hx1 = 6535;
    const floorY = 380;
    const roofY = 66;
    const boost = game.auroraBoost;

    // Warm dark timber back wall with tall arched windows letting Aurora shine through!
    ctx.fillStyle = 'rgba(26, 20, 32, 0.86)';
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

    // Tall arched stave windows revealing starry night & Aurora glow
    const windows = [5910, 6065, 6385];
    for (const wx of windows) {
      const wg = ctx.createLinearGradient(wx, 155, wx, 320);
      wg.addColorStop(0, boost > 0.1 ? '#36d6a9' : '#142a4f');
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
      // Window diamond lattice
      ctx.strokeStyle = 'rgba(18, 17, 24, 0.55)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(wx, 167);
      ctx.lineTo(wx, 320);
      ctx.moveTo(wx - 28, 245);
      ctx.lineTo(wx + 28, 245);
      ctx.stroke();
    }

    // Carved Norse stave rafters & roof beams
    ctx.fillStyle = '#5a3520';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3.2;
    // Main sloped rafters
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

    // Horizontal tie-beam
    roundRectPath(ctx, hx0 + 30, 126, hx1 - hx0 - 60, 18, 6);
    ctx.fill();
    ctx.stroke();

    // Carved stave pillars
    const pillars = [5845, 5990, 6135, 6315, 6465];
    for (const px of pillars) {
      ctx.fillStyle = '#683d25';
      roundRectPath(ctx, px - 13, 134, 26, floorY - 134, 5);
      ctx.fill();
      ctx.stroke();
      // Carved golden Norse knotwork band
      ctx.fillStyle = '#d49a3a';
      ctx.fillRect(px - 11, 210, 22, 10);
      ctx.strokeRect(px - 11, 210, 22, 10);
      ctx.fillRect(px - 11, 315, 22, 10);
      ctx.strokeRect(px - 11, 315, 22, 10);
    }

    // Swaying crimson & gold Viking banners hanging from the rafters!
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
      // Gold trim & rune emblem
      ctx.strokeStyle = '#ffd257';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(bx - 9 + sway * 0.4, 156);
      ctx.lineTo(bx + 9 + sway * 0.4, 156);
      ctx.moveTo(bx + sway * 0.5, 165);
      ctx.lineTo(bx + sway * 0.65, 198);
      ctx.stroke();
    }

    // Wrought-iron ring chandeliers with flickering golden candles!
    const chandeliers = [5985, 6135, 6320];
    for (let i = 0; i < chandeliers.length; i++) {
      const cx = chandeliers[i];
      const cy = 186 + (i === 1 ? -14 : 0);
      const sw = Math.sin(t * 1.8 + i) * 2.5;
      // Suspension chain
      ctx.strokeStyle = INK;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(cx, 136);
      ctx.lineTo(cx + sw, cy);
      ctx.stroke();
      // Iron wheel
      ctx.fillStyle = '#333642';
      roundRectPath(ctx, cx + sw - 34, cy - 4, 68, 9, 4);
      ctx.fill();
      ctx.stroke();
      // Flickering candles & warm aura
      const aura = ctx.createRadialGradient(cx + sw, cy - 10, 4, cx + sw, cy - 10, 74);
      aura.addColorStop(0, 'rgba(255, 216, 108, 0.42)');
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

    // MONUMENTAL SOLHJUL (Solar Wheel) behind the Great Bronze Lur at x=6225, y=230!
    const sx = 6225;
    const sy = 228;
    const solR = 72;
    const solGlow = ctx.createRadialGradient(sx, sy, 14, sx, sy, 115 + boost * 65);
    solGlow.addColorStop(0, `rgba(255, 226, 118, ${(0.35 + boost * 0.55).toFixed(3)})`);
    solGlow.addColorStop(0.6, `rgba(255, 180, 68, ${(0.14 + boost * 0.32).toFixed(3)})`);
    solGlow.addColorStop(1, 'rgba(255, 180, 68, 0)');
    ctx.fillStyle = solGlow;
    ctx.beginPath();
    ctx.arc(sx, sy, 115 + boost * 65, 0, Math.PI * 2);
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

    // 8 Solar Wheel spokes & outer sun-rays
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
    // Center bronze sun boss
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

  // =========================================================================
  // 3. PLATFORMS & TERRAIN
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

  _drawPier(ctx, pl, py) {
    ctx.save();
    // Wooden support pilings plunging into harbor water
    const spacing = 82;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3;
    for (let px = pl.x + 28; px < pl.x + pl.w - 16; px += spacing) {
      ctx.fillStyle = '#4f301d';
      ctx.fillRect(px - 10, py + 18, 20, pl.h - 18);
      ctx.strokeRect(px - 10, py + 18, 20, pl.h - 18);
      // Seaweed & waterline accent near WORLD.waterY
      if (py + pl.h > WORLD.waterY - 12) {
        ctx.fillStyle = '#2d6b4e';
        ctx.fillRect(px - 10, WORLD.waterY - 12, 20, 14);
      }
    }

    // Cross-beam under deck
    ctx.fillStyle = '#5e3922';
    ctx.fillRect(pl.x, py + 18, pl.w, 16);
    ctx.strokeRect(pl.x, py + 18, pl.w, 16);

    // Top oak deck planks
    ctx.fillStyle = '#9c6236';
    roundRectPath(ctx, pl.x - 2, py, pl.w + 4, 22, 6);
    ctx.fill();
    // Warm sunlit top edge highlight
    ctx.fillStyle = '#bd7f4c';
    ctx.fillRect(pl.x + 2, py + 2, pl.w - 4, 6);
    ctx.stroke();

    // Plank seams & iron nail studs
    ctx.strokeStyle = 'rgba(18, 17, 24, 0.55)';
    ctx.lineWidth = 2;
    for (let sx = pl.x + 36; sx < pl.x + pl.w - 10; sx += 38) {
      ctx.beginPath();
      ctx.moveTo(sx, py + 2);
      ctx.lineTo(sx, py + 20);
      ctx.stroke();
    }

    // Turf grass cap if pl.grass (like z1_start)
    if (pl.grass) {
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

    // Highlight strip + shadow strip
    ctx.fillStyle = '#b47745';
    ctx.fillRect(pl.x + 4, py + 3, pl.w - 8, 5);
    ctx.fillStyle = '#623a1d';
    ctx.fillRect(pl.x + 4, py + pl.h - 6, pl.w - 8, 4);
    ctx.stroke();

    // Woodgrain line & end iron brackets
    ctx.fillStyle = '#475061';
    ctx.fillRect(pl.x + 8, py + 2, 7, pl.h - 4);
    ctx.strokeRect(pl.x + 8, py + 2, 7, pl.h - 4);
    ctx.fillRect(pl.x + pl.w - 15, py + 2, 7, pl.h - 4);
    ctx.strokeRect(pl.x + pl.w - 15, py + 2, 7, pl.h - 4);
    ctx.restore();
  }

  _drawDipShield(ctx, pl, py) {
    // Floating painted Viking shield platform dipping on harbor waves!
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

    // Lower hull curve of buoyant shield
    ctx.fillStyle = '#5c3820';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3;
    roundRectPath(ctx, pl.x, py + 4, pl.w, pl.h - 2, 10);
    ctx.fill();
    ctx.stroke();

    // Painted top plank edge with alternating Viking shield wedges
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

    // Gleaming central iron shield boss (skjoldbule)
    ctx.fillStyle = '#a9bac9';
    ctx.beginPath();
    ctx.ellipse(cx, py + 2, 13, 6, 0, Math.PI, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Rim rivets
    ctx.fillStyle = '#ffd97a';
    for (const rx of [pl.x + 12, cx - 22, cx + 22, pl.x + pl.w - 12]) {
      ctx.beginPath();
      ctx.arc(rx, cy - 2, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  _drawDrawbridge(ctx, pl) {
    // Hinged oak drawbridge (bridge_z1) at x=1200, y=550, w=265, h=24
    ctx.save();
    const hx = pl.x;
    const hy = pl.y + pl.h * 0.5;
    const angle = -(1 - clamp(pl.progress, 0, 1)) * 1.42;

    // Timber winch frame tower at hinge
    ctx.fillStyle = '#5a361f';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3;
    roundRectPath(ctx, hx - 12, hy - 115, 16, 125, 4);
    ctx.fill();
    ctx.stroke();

    // Iron anchor chain from tower pulley to bridge outer ring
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

    // Rotating oak bridge plank slab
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

    // Iron strap hinges & rivets
    ctx.fillStyle = '#475061';
    for (let sx = 24; sx < pl.w - 14; sx += 52) {
      ctx.fillRect(sx, -pl.h * 0.5 + 2, 10, pl.h - 4);
      ctx.strokeRect(sx, -pl.h * 0.5 + 2, 10, pl.h - 4);
    }
    ctx.restore();

    // Hinge axle hub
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

    // Faceted comic rock bands clipped inside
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
    // Hand-inked vertical rock fissures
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

    // Lush overhanging turf cap
    if (pl.grass) {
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
      ctx.stroke();

      // Sunlit grass top rim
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

    // Chiseled ashlar stone seams
    ctx.strokeStyle = 'rgba(18, 17, 24, 0.42)';
    ctx.lineWidth = 2;
    if (pl.h > 80) {
      // Vertical wall-jump cliff pillar markings (helps telegraph wall-slide!)
      for (let sy = py + 34; sy < py + pl.h - 14; sy += 34) {
        ctx.beginPath();
        ctx.moveTo(pl.x + 2, sy);
        ctx.lineTo(pl.x + pl.w - 2, sy);
        ctx.stroke();
      }
      // Subtle moss vines on edges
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

    if (pl.grass) {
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
    // Wet teal specular edge
    ctx.fillStyle = 'rgba(110, 224, 224, 0.22)';
    ctx.fillRect(pl.x + 6, py + 2, pl.w - 12, 3);
    ctx.restore();

    roundRectPath(ctx, pl.x, py, pl.w, pl.h, 6);
    ctx.stroke();
    ctx.restore();
  }

  _drawBrittle(ctx, pl, py, t) {
    ctx.save();
    if (pl.broken) {
      // Splintered stumps at bottom showing smashed shortcut!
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

    // Intact brittle driftwood barricade lashed together with cyan-glinting cracks!
    ctx.fillStyle = '#b4804c';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3;
    roundRectPath(ctx, pl.x, py, pl.w, pl.h, 5);
    ctx.fill();
    ctx.stroke();

    // Stacked horizontal driftwood slats & frayed rope bindings
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.2;
    for (let sy = py + 22; sy < py + pl.h - 10; sy += 24) {
      ctx.beginPath();
      ctx.moveTo(pl.x + 2, sy);
      ctx.lineTo(pl.x + pl.w - 2, sy);
      ctx.stroke();
    }

    // Glowing fracture crack lines pulsing softly to signal Skjold-dash!
    const pulse = 0.55 + 0.45 * Math.sin(t * 4.5);
    ctx.strokeStyle = `rgba(126, 232, 255, ${(0.75 * pulse + 0.2).toFixed(3)})`;
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.moveTo(pl.x + pl.w * 0.5, py + 12);
    ctx.lineTo(pl.x + 8, py + pl.h * 0.35);
    ctx.lineTo(pl.x + pl.w - 7, py + pl.h * 0.58);
    ctx.lineTo(pl.x + 10, py + pl.h * 0.82);
    ctx.stroke();

    // Crossed weathered timber brace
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

    // Carved Norse diamond & rune channel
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
      // Shimmering faint dotted outline indicating imminent respawn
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

    // Glowing fracture cracks when shaking (and subtle hairline cracks when solid)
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
    // Stone foundation beneath the Great Hall
    ctx.fillStyle = '#3b4254';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3.2;
    roundRectPath(ctx, pl.x, py, pl.w, pl.h, 6);
    ctx.fill();
    ctx.stroke();

    // Warm polished oak Gildehall planks
    ctx.fillStyle = '#8b542c';
    roundRectPath(ctx, pl.x, py, pl.w, 28, 5);
    ctx.fill();
    ctx.fillStyle = '#b57440';
    ctx.fillRect(pl.x + 4, py + 3, pl.w - 8, 6);
    ctx.stroke();

    // Festive crimson & gold carpet runner toward the Great Bronze Lur!
    ctx.fillStyle = '#b52820';
    ctx.fillRect(5840, py + 1, 560, 10);
    ctx.fillStyle = '#ffd257';
    ctx.fillRect(5840, py + 1, 560, 2.5);
    ctx.fillRect(5840, py + 9, 560, 2);
    ctx.restore();
  }

  // =========================================================================
  // 4. SWAYING GRASS, BOUNCERS, VARDES, RUNESTONES & INTERACTABLES
  // =========================================================================

  _drawGrass(ctx, game, viewLeft, viewRight, viewTop, viewBottom) {
    ctx.save();
    const isStorm = game.zone.id === 'storm';
    ctx.strokeStyle = INK;
    ctx.lineCap = 'round';
    for (const g of game.world.grass) {
      if (g.x < viewLeft - 20 || g.x > viewRight + 20 || g.y < viewTop - 20 || g.y > viewBottom + 20) continue;
      const tipX = g.x + g.bend * g.h * 1.1;
      const tipY = g.y - g.h;
      // Dark outline stroke + bright emerald blade stroke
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
        // Coiled steel bounce spring underneath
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

        // Painted bouncy Viking shield cap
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
        // Glowing sea-cave glass buoy wrapped in braided netting!
        const pulse = 0.75 + 0.25 * Math.sin(t * 3.6 + b.x * 0.03);
        const halo = ctx.createRadialGradient(0, -14, 4, 0, -14, 46);
        halo.addColorStop(0, `rgba(118, 245, 255, ${(0.45 * pulse).toFixed(3)})`);
        halo.addColorStop(1, 'rgba(118, 245, 255, 0)');
        ctx.fillStyle = halo;
        ctx.beginPath();
        ctx.arc(0, -14, 46, 0, Math.PI * 2);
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

        // Rope net cross-bands
        ctx.strokeStyle = '#754e28';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(-14, -b.h + 2);
        ctx.lineTo(-14, -2);
        ctx.moveTo(14, -b.h + 2);
        ctx.lineTo(14, -2);
        ctx.stroke();
      } else {
        // Bouncy comic storm cloud cushion with golden lightning trim!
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

        // Little golden lightning bolt badge on cloud belly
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

  _drawVardes(ctx, game, viewLeft, viewRight, t) {
    for (const v of game.world.vardes) {
      if (v.x < viewLeft - 80 || v.x > viewRight + 80) continue;

      ctx.save();
      ctx.translate(v.x, v.y);

      // Warm checkpoint glow halo when lit
      if (v.lit) {
        const pulse = 0.85 + 0.15 * Math.sin(t * 7.5 + v.x);
        const halo = ctx.createRadialGradient(0, -48, 4, 0, -48, 66 * pulse);
        halo.addColorStop(0, 'rgba(255, 224, 108, 0.55)');
        halo.addColorStop(0.55, 'rgba(255, 148, 48, 0.20)');
        halo.addColorStop(1, 'rgba(255, 130, 32, 0)');
        ctx.fillStyle = halo;
        ctx.beginPath();
        ctx.arc(0, -48, 66 * pulse, 0, Math.PI * 2);
        ctx.fill();
      }

      // Stacked Norwegian stone cairn (Varde)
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

      // Iron fire brazier bowl on top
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
        // Hand-inked lively Norse beacon flame!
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
        // Dormant logs waiting for Tore's lantern
        ctx.fillStyle = '#4e3729';
        ctx.fillRect(-9, -57, 18, 5);
        ctx.strokeRect(-9, -57, 18, 5);
      }

      ctx.restore();
    }
  }

  _drawRunestoneBeams(ctx, game, t) {
    // Golden energy ribbons arcing from lit Zone 3 Runestones to gate_ting arch!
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

      // Soft outer glow beam
      ctx.strokeStyle = 'rgba(255, 214, 92, 0.28)';
      ctx.lineWidth = 11;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.quadraticCurveTo(midX, midY, ex, ey);
      ctx.stroke();

      // Crisp animated golden core thread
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

      // Bouncing golden comic pointer chevron above active interactable target!
      if (isTarget) {
        this._drawTargetMarker(ctx, inter.x, inter.y - (inter.type === 'lur' ? 114 : 92), t);
      }
    }
  }

  _drawSailCrank(ctx, inter, t) {
    ctx.save();
    ctx.translate(inter.x, inter.y);
    // Wooden capstan base
    ctx.fillStyle = '#734525';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3;
    roundRectPath(ctx, -18, -44, 36, 44, 6);
    ctx.fill();
    ctx.stroke();

    // Coiled rope drum
    ctx.fillStyle = '#d4b072';
    roundRectPath(ctx, -13, -36, 26, 22, 4);
    ctx.fill();
    ctx.stroke();

    // Spinning brass crank wheel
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
    // Skjold-vindruna shrine in Zone 2 sea cave (x=2745, y=1030)
    ctx.save();
    ctx.translate(inter.x, inter.y);

    const pulse = 0.78 + 0.22 * Math.sin(t * 4.0);
    const halo = ctx.createRadialGradient(0, -48, 8, 0, -48, 84);
    halo.addColorStop(0, `rgba(116, 234, 255, ${(0.58 * pulse).toFixed(3)})`);
    halo.addColorStop(1, 'rgba(116, 234, 255, 0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(0, -48, 84, 0, Math.PI * 2);
    ctx.fill();

    // Carved Norse pedestal & standing monolith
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

    // Hovering luminous Skjold-dash emblem!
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

    // Wind-dash arrow rune inside shield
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

    // Tapered Norse runestone silhouette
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

    // Carved inner serpent-band border
    ctx.strokeStyle = inter.lit ? '#ffd85e' : 'rgba(18, 17, 24, 0.45)';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(-13, -10);
    ctx.lineTo(-11, -58);
    ctx.quadraticCurveTo(0, -72, 11, -58);
    ctx.lineTo(13, -10);
    ctx.stroke();

    // Carved rune glyph (ᚠ / ᚢ / ᚦ)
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

    // Subtle sparkle halo inviting discovery
    const pulse = 0.7 + 0.3 * Math.sin(t * 3.8 + inter.x * 0.04);
    const halo = ctx.createRadialGradient(0, -30, 3, 0, -30, 44);
    halo.addColorStop(
      0,
      inter.read
        ? 'rgba(126, 240, 176, 0.30)'
        : `rgba(255, 218, 102, ${(0.45 * pulse).toFixed(3)})`,
    );
    halo.addColorStop(1, 'rgba(255, 218, 102, 0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(0, -30, 44, 0, Math.PI * 2);
    ctx.fill();

    // Carved wooden/stone Norse rune tablet
    ctx.fillStyle = '#5c544e';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.8;
    roundRectPath(ctx, -18, -54, 36, 54, 8);
    ctx.fill();
    ctx.stroke();

    // Inner parchment-stone inset
    ctx.fillStyle = inter.read ? '#3c524a' : '#4a433e';
    roundRectPath(ctx, -12, -48, 24, 38, 5);
    ctx.fill();
    ctx.stroke();

    // Glowing 'ᚱ' Viking-fact crest
    ctx.fillStyle = inter.read ? '#8af2b6' : '#ffd862';
    ctx.font = 'bold 20px VikingTitle, serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('ᚱ', 0, -28);

    // Little sparkle stars above unread fact stones
    if (!inter.read) {
      const sy = -62 + Math.sin(t * 4.2 + inter.x) * 4;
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
    // Monumental Great Bronze Lur (great_lur at x=6225, y=380)
    ctx.save();
    ctx.translate(inter.x, inter.y);

    const active = inter.triggered || game.finaleTriggered;
    const vib = active ? Math.sin(t * 48) * 2.5 : 0;

    // Expanding golden celebratory soundwaves when blown!
    if (active) {
      for (let i = 0; i < 3; i++) {
        const phase = ((t * 1.4 + i * 0.33) % 1);
        const r = 24 + phase * 115;
        ctx.strokeStyle = `rgba(255, 224, 108, ${((1 - phase) * 0.8).toFixed(3)})`;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(24, -84, r, -Math.PI * 0.65, Math.PI * 0.35);
        ctx.stroke();
      }
    }

    // Carved oak presentation pedestal
    ctx.fillStyle = '#6c3e22';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3.2;
    roundRectPath(ctx, -36, -24, 72, 24, 6);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#d49a3a';
    ctx.fillRect(-30, -18, 60, 5);

    // Sweeping S-curved Bronze Lur horn!
    ctx.save();
    ctx.translate(vib, 0);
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

    // Specular highlight along bronze tube
    ctx.strokeStyle = '#fff5bd';
    ctx.lineWidth = 2.8;
    ctx.stroke();

    // Mouthpiece
    ctx.fillStyle = '#f4c756';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.arc(-23, -47, 6.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Ornate circular Bronze-Age Lur bell plate with sun-bosses!
    ctx.fillStyle = active ? '#ffea80' : '#ebb544';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.ellipse(26, -86, 20, 26, -0.25, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Dark resonant horn throat
    ctx.fillStyle = '#4a2912';
    ctx.beginPath();
    ctx.ellipse(24, -86, 8, 11, -0.25, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Embossed sun-studs around bell disc
    ctx.fillStyle = '#fff3b8';
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3;
      ctx.beginPath();
      ctx.arc(26 + Math.cos(a) * 14, -86 + Math.sin(a) * 18, 2.4, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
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
  // 5. EXPRESSIVE HAND-INKED CHARACTERS (Midgard-Morten, NPCs, Snute, Tore)
  // =========================================================================

  _drawMidgardMorten(ctx, game, viewLeft, viewRight, t) {
    // Goofy giant sleeping sea serpent bobbing in Zone 4 water (x=5050, y=640) with comic "Zzz" bubbles!
    if (viewRight < 4700 || viewLeft > 5420) return;

    ctx.save();
    const bob = Math.sin(t * 1.45) * 6.5;
    const breathe = Math.sin(t * 2.1) * 3;

    // Two giant scaly coils arching out of the stormy strait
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

      // Lighter mint belly-scale stripe
      ctx.fillStyle = '#48b8a4';
      ctx.beginPath();
      ctx.arc(c.x, cy, c.r - 12, Math.PI * 1.12, Math.PI * 1.88);
      ctx.strokeStyle = '#6fe0c8';
      ctx.lineWidth = 5;
      ctx.stroke();

      // Coral-gold comic dorsal fins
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

    // Giant goofy sleeping dragon-serpent head at x=5050, y=640!
    ctx.save();
    ctx.translate(5050, 640 + bob);

    // Neck & head base
    ctx.fillStyle = '#2a9686';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3.6;
    ctx.beginPath();
    ctx.ellipse(0, -10, 64, 44 + breathe * 0.5, 0, Math.PI * 0.92, Math.PI * 2.08);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Big rounded goofy snout resting on the waves
    ctx.fillStyle = '#38ab98';
    ctx.beginPath();
    ctx.ellipse(38, -4, 34, 24, 0.08, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Cute Viking sea-serpent fin-crests behind head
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

    // Rosy sleeping cheek & big snoring nostrils
    ctx.fillStyle = 'rgba(255, 148, 152, 0.48)';
    ctx.beginPath();
    ctx.ellipse(12, -4, 11, 7, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = INK;
    ctx.beginPath();
    ctx.ellipse(52, -10, 4.5, 3, -0.2, 0, Math.PI * 2);
    ctx.fill();

    // Peacefully closed happy comic sleeping eye (︶)
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.arc(8, -22, 13, 0.15, Math.PI - 0.15);
    ctx.stroke();
    // Little sleepy brow
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(-5, -34);
    ctx.quadraticCurveTo(8, -40, 22, -33);
    ctx.stroke();

    // Content goofy grin + cute snaggletooth poking out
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

    // Floating hand-inked comic "Zzz" snooze bubbles!
    const zLabels = ['z', 'Z', 'Zzz'];
    for (let i = 0; i < 3; i++) {
      const cycle = ((t * 0.48 + i * 0.33) % 1);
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
      if (inter.x < viewLeft - 90 || inter.x > viewRight + 90) continue;

      const isTarget = game.target && game.target.id === inter.id;
      const faceToPlayer = game.p.x + PHYS.PW * 0.5 >= inter.x ? 1 : -1;

      if (inter.npcKind === 'hen') {
        this._drawHonaGyda(ctx, inter.x, inter.y, faceToPlayer, isTarget, t);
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
    // Bug-eyed comic Høna Gyda!
    ctx.save();
    const bob = Math.abs(Math.sin(t * (excited ? 8 : 3.2))) * (excited ? 5 : 2);
    ctx.translate(x, y - bob);
    ctx.scale(face, 1);

    // Little orange chicken legs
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

    // Plump rust-red & cream feathered body
    ctx.fillStyle = '#cf5a32';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(-2, -20, 18, 14, -0.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Ruffled tail feathers
    ctx.beginPath();
    ctx.moveTo(-17, -22);
    ctx.lineTo(-27, -34);
    ctx.lineTo(-19, -28);
    ctx.lineTo(-28, -22);
    ctx.lineTo(-16, -15);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Wing & cozy Viking scarf
    ctx.fillStyle = '#e88b52';
    ctx.beginPath();
    ctx.ellipse(-4, -19, 10, 6.5, 0.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Head
    ctx.fillStyle = '#fff1d4';
    ctx.beginPath();
    ctx.arc(10, -32, 11, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Bright red wobbly comb
    ctx.fillStyle = '#e02f28';
    for (const [cx, cy, cr] of [[6, -44, 4.5], [16, -43, 4], [11, -46, 5]]) {
      ctx.beginPath();
      ctx.arc(cx, cy, cr, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // HUGE hilarious bug-eyed Martin-Aas comic eyes!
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

    // Expressive yellow beak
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

  _drawSkaldenEirik(ctx, x, y, face, t) {
    // Dramatic Viking bard Skalden Eirik with braided beard, fur-trimmed cap (NO horns!) & Norse lyre
    ctx.save();
    const sway = Math.sin(t * 2.6) * 2;
    ctx.translate(x, y);
    ctx.scale(face, 1);

    // Flowing crimson storyteller cape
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

    // Boots
    ctx.fillStyle = '#5c3820';
    roundRectPath(ctx, -11, -12, 10, 12, 4);
    ctx.fill();
    ctx.stroke();
    roundRectPath(ctx, 2, -12, 10, 12, 4);
    ctx.fill();
    ctx.stroke();

    // Emerald-teal Nordic tunic with gold belt
    ctx.fillStyle = '#256c6a';
    roundRectPath(ctx, -14, -48, 28, 38, 8);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#e0ad42';
    ctx.fillRect(-14, -25, 28, 6);
    ctx.strokeRect(-14, -25, 28, 6);

    // Head & expressive face
    ctx.fillStyle = '#ffd9b3';
    ctx.beginPath();
    ctx.arc(0, -58, 14, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Magnificent braided red-gold skald beard!
    ctx.fillStyle = '#d46b28';
    ctx.beginPath();
    ctx.moveTo(-11, -54);
    ctx.quadraticCurveTo(-14, -36, 0, -32);
    ctx.quadraticCurveTo(15, -36, 12, -54);
    ctx.quadraticCurveTo(2, -48, -11, -54);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Dramatic eyes & bushy eyebrows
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

    // Cozy fur-trimmed Norse skald cap (authentic hornless cap!)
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

    // Hand-inked wooden Norse Lyre held out dramatically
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
    // Lyre crossbar & strings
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

    // Gentle floating musical note above lyre
    const ny = -62 - ((t * 18) % 24);
    const na = 1 - ((t * 18) % 24) / 24;
    ctx.fillStyle = `rgba(255, 224, 118, ${na.toFixed(3)})`;
    ctx.font = 'bold 15px VikingText, sans-serif';
    ctx.fillText('♪', 24 + Math.sin(t * 4) * 3, ny);

    ctx.restore();
  }

  _drawBukkenBjarne(ctx, x, y, face, happy, t) {
    // Stubborn horned billy goat Bukken Bjarne!
    ctx.save();
    const paw = happy ? Math.abs(Math.sin(t * 7)) * 4 : Math.max(0, Math.sin(t * 5)) * 4;
    ctx.translate(x, y - (happy ? paw * 0.5 : 0));
    ctx.scale(face, 1);

    // 4 sturdy goat legs & black hooves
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

    // Scruffy chunky wool body
    ctx.fillStyle = '#ebe4d6';
    ctx.beginPath();
    ctx.ellipse(0, -28, 24, 16, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Cute stubby tail
    ctx.beginPath();
    ctx.ellipse(-24, -32, 6, 4, -0.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Red collar & brass goat bell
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

    // Goat head & goatee
    ctx.fillStyle = '#e0d6c5';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(22, -40, 13, 11, 0.15, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Bushy chin goatee!
    ctx.fillStyle = '#8b8378';
    ctx.beginPath();
    ctx.moveTo(24, -31);
    ctx.lineTo(29, -20);
    ctx.lineTo(34, -31);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // BIG curved ridged billy-goat horns!
    ctx.strokeStyle = INK;
    ctx.lineWidth = 9.5;
    ctx.beginPath();
    ctx.moveTo(16, -49);
    ctx.quadraticCurveTo(6, -70, -8, -58);
    ctx.stroke();
    ctx.strokeStyle = '#a88c66';
    ctx.lineWidth = 4.5;
    ctx.stroke();

    // Expressive eye (stubborn furrowed glare vs proud happy grin!)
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
      // Stubborn angled brow
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(18, -49);
      ctx.lineTo(31, -45);
      ctx.stroke();
    } else {
      // Big proud grin
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(27, -36, 5, 0.1, Math.PI * 0.85);
      ctx.stroke();
    }
    ctx.restore();
  }

  _drawSnute(ctx, game, t) {
    // Adorable scruffy wide-eyed Viking puppy sidekick Snute!
    const s = game.snute;
    const moving = Math.abs(s.vx) > 25;
    const hop = moving ? Math.abs(Math.sin(s.hopPhase)) * 7.5 : Math.sin(t * 3.5) * 1.2;

    ctx.save();
    ctx.translate(s.x, s.y - hop);
    ctx.scale(s.face, 1);

    // Wagging bushy puppy tail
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

    // Bouncy little paws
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

    // Scruffy warm-caramel puppy body
    ctx.fillStyle = '#d4934e';
    ctx.beginPath();
    ctx.ellipse(-1, -14, 15, 10, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Cream chest fluff
    ctx.fillStyle = '#fff0d1';
    ctx.beginPath();
    ctx.ellipse(9, -13, 6, 7, 0.2, 0, Math.PI * 2);
    ctx.fill();

    // Red collar + mini round painted wooden Viking shield charm!
    ctx.strokeStyle = '#cc2c22';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(6, -21);
    ctx.lineTo(13, -10);
    ctx.stroke();
    this._drawMiniShield(ctx, 13, -9, 6.2, '#2a78a8', '#ffd257');

    // Big adorable scruffy head
    ctx.fillStyle = '#df9e58';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.arc(11, -24, 11.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Cream snout & shiny black button nose
    ctx.fillStyle = '#fff1d4';
    ctx.beginPath();
    ctx.ellipse(19, -22, 6, 4.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = INK;
    ctx.beginPath();
    ctx.arc(23.5, -23.5, 2.8, 0, Math.PI * 2);
    ctx.fill();

    // Floppy bouncing dark-brown ear!
    ctx.save();
    ctx.translate(4, -27);
    ctx.rotate(0.25 + (moving ? Math.sin(s.hopPhase) * 0.35 : 0));
    ctx.fillStyle = '#734222';
    ctx.beginPath();
    ctx.ellipse(-2, 7, 5, 9, 0.15, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // Huge glossy dark puppy eye with double white catchlights!
    ctx.fillStyle = INK;
    ctx.beginPath();
    ctx.arc(14, -26, 3.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(15.2, -27.4, 1.5, 0, Math.PI * 2);
    ctx.arc(12.8, -24.8, 0.85, 0, Math.PI * 2);
    ctx.fill();

    // Cute "Voff!" bark pop when reading facts!
    if (s.barkTimer > 0) {
      ctx.scale(s.face, 1); // unflip text
      ctx.fillStyle = '#fff8e2';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.2;
      roundRectPath(ctx, -20, -56, 44, 20, 9);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = INK;
      ctx.font = '800 11px VikingText, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('Voff!', 2, -46);
    }

    ctx.restore();
  }

  _drawTore(ctx, game, t) {
    const p = game.p;
    const cx = p.x + PHYS.PW * 0.5;
    const feetY = p.y + PHYS.PH;

    // 1. Skjold-dash translucent cyan after-images (p.ghosts)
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

    // 2. Verlet flowing crimson Viking cloak (drawn in world coordinates behind Tore!)
    this._drawVerletCloak(ctx, game.cloak, p.face);

    // 3. Hero Tore body with squash-and-stretch & velocity lean
    ctx.save();
    ctx.translate(cx, feetY);
    const lean = clamp(p.vx * 0.00028, -0.11, 0.11);
    ctx.rotate(lean);
    ctx.scale(p.squashX * p.face, p.squashY);

    const running = p.onFloor && Math.abs(p.vx) > 35;
    const stride = running ? Math.sin(p.runCycle) : 0;
    const bob = running ? Math.abs(Math.cos(p.runCycle)) * 2.5 : Math.sin(t * 3.2) * 1.1;

    // Back arm / shield strapped on back (when hasDash unlocked!)
    if (game.hasDash && p.dashTimer <= 0) {
      this._drawMiniShield(ctx, -12, -26 - bob, 11, '#2788b8', '#9cf2ff');
    }

    // Sturdy brown leather Viking boots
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

    // Fjord-blue Viking tunic with woven golden trim & leather belt
    ctx.save();
    ctx.translate(0, -bob);

    ctx.fillStyle = '#226591';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-12, -33);
    ctx.lineTo(12, -33);
    ctx.lineTo(14, -10);
    ctx.lineTo(-14, -10);
    ctx.closePath();
    ctx.fill();

    // Shading & golden woven tunic hem
    ctx.fillStyle = '#184a6c';
    ctx.fillRect(-12, -32, 8, 20);
    ctx.fillStyle = '#f2c44e';
    ctx.fillRect(-13, -14, 26, 4);
    ctx.stroke();

    // Leather belt & gleaming brass buckle
    ctx.fillStyle = '#5c331c';
    ctx.fillRect(-13, -22, 26, 6);
    ctx.strokeRect(-13, -22, 26, 6);
    ctx.fillStyle = '#ffd456';
    ctx.fillRect(1, -22, 7, 6);
    ctx.strokeRect(1, -22, 7, 6);

    // Head (warm storybook face)
    ctx.fillStyle = '#ffdbb8';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(1, -42, 13.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Cute tousled golden hair tufts peeking beneath helmet
    ctx.fillStyle = '#e5a73c';
    ctx.beginPath();
    ctx.moveTo(-12, -44);
    ctx.lineTo(-15, -36);
    ctx.lineTo(-8, -39);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Rosy comic cheeks
    ctx.fillStyle = 'rgba(244, 118, 118, 0.36)';
    ctx.beginPath();
    ctx.ellipse(2, -37, 3.6, 2.2, 0, 0, Math.PI * 2);
    ctx.ellipse(12.5, -37, 3, 2, 0, 0, Math.PI * 2);
    ctx.fill();

    // HUGE glossy dark eyes with double white catchlights & reactive expressions!
    this._drawToreFace(ctx, p.expression);

    // AUTHENTIC ROUNDED HORNLESS IRON NASAL HELMET (with specular gleam & brass rivets!)
    ctx.fillStyle = '#97acc0';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, -47, 15.2, Math.PI * 1.03, Math.PI * 1.97);
    ctx.closePath();
    ctx.fill();

    // Deep steel shading + bright curved specular gleam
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

    // Riveted bronze brow band
    ctx.fillStyle = '#c88d3a';
    roundRectPath(ctx, -16, -50, 32, 6, 3);
    ctx.fill();
    ctx.stroke();

    // Gleaming brass rivets
    ctx.fillStyle = '#ffe585';
    for (const rx of [-11, -3, 5, 12]) {
      ctx.beginPath();
      ctx.arc(rx, -47, 1.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Iconic Viking iron nasal guard
    ctx.fillStyle = '#a9bdcf';
    roundRectPath(ctx, 5.5, -47, 4.2, 10, 2);
    ctx.fill();
    ctx.stroke();

    // Swinging warm glowing Rune-Lantern in Tore's front hand!
    const raise = clamp(p.lanternRaise / 0.45, 0, 1);
    const handX = lerp(12, 18, raise);
    const handY = lerp(-24, -44, raise);
    const swing = Math.sin(t * 5.2) * 0.14 - clamp(p.vx * 0.0011, -0.4, 0.4);

    // Front tunic arm reaching to lantern handle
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

    // Warm golden lantern halo
    const lGlowR = 26 + raise * 26 + Math.sin(t * 9) * 3;
    const lg = ctx.createRadialGradient(0, 10, 2, 0, 10, lGlowR);
    lg.addColorStop(0, 'rgba(255, 232, 126, 0.85)');
    lg.addColorStop(0.5, 'rgba(255, 178, 62, 0.30)');
    lg.addColorStop(1, 'rgba(255, 160, 48, 0)');
    ctx.fillStyle = lg;
    ctx.beginPath();
    ctx.arc(0, 10, lGlowR, 0, Math.PI * 2);
    ctx.fill();

    // Lantern handle & brass-iron cage
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(0, 2, 3.5, Math.PI, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = '#ffe272';
    roundRectPath(ctx, -5.5, 4, 11, 13, 3);
    ctx.fill();
    ctx.stroke();

    // Inner bright flame dot
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(0, 10.5, 2.8, 0, Math.PI * 2);
    ctx.fill();

    // Brass lantern cap & base
    ctx.fillStyle = '#47434d';
    ctx.fillRect(-7, 3, 14, 3);
    ctx.strokeRect(-7, 3, 14, 3);
    ctx.fillRect(-6.5, 16, 13, 3);
    ctx.strokeRect(-6.5, 16, 13, 3);
    ctx.restore();

    // Luminous Skjold-dash forward wind-shield energy prow while dashing!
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

    ctx.restore(); // end bob group
    ctx.restore(); // end Tore transform
  }

  _drawToreFace(ctx, expr) {
    if (expr === 'yay') {
      // Joyful curved happy eyes ^ ^
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.8;
      ctx.beginPath();
      ctx.arc(2.5, -40, 3.5, Math.PI * 1.1, Math.PI * 1.9);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(11.5, -40, 3.2, Math.PI * 1.1, Math.PI * 1.9);
      ctx.stroke();
      // Beaming open smile
      ctx.fillStyle = '#b82e2a';
      ctx.beginPath();
      ctx.arc(7.5, -34.5, 4.2, 0, Math.PI);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      return;
    }

    const eyeR = expr === 'wow' ? 4.3 : 3.7;
    // Left & right huge glossy dark comic eyes
    ctx.fillStyle = INK;
    ctx.beginPath();
    ctx.arc(2.2, -40.5, eyeR, 0, Math.PI * 2);
    ctx.arc(11.6, -40.5, eyeR * 0.92, 0, Math.PI * 2);
    ctx.fill();

    // Double white catchlights in each eye!
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(3.3, -42, 1.5, 0, Math.PI * 2);
    ctx.arc(1.1, -39.2, 0.85, 0, Math.PI * 2);
    ctx.arc(12.6, -42, 1.4, 0, Math.PI * 2);
    ctx.arc(10.6, -39.2, 0.8, 0, Math.PI * 2);
    ctx.fill();

    // Reactive mouth & brows
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.2;
    if (expr === 'wow') {
      ctx.fillStyle = '#7d2626';
      ctx.beginPath();
      ctx.ellipse(7.5, -33.5, 3, 3.6, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else if (expr === 'effort') {
      // Determined brows & focused mouth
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
      // Warm cheerful Viking smile
      ctx.beginPath();
      ctx.arc(7.2, -35.8, 3.6, 0.15, Math.PI * 0.85);
      ctx.stroke();
    }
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
    for (let i = 1; i < leftPts.length; i++) {
      ctx.lineTo(leftPts[i].x, leftPts[i].y);
    }
    for (let i = rightPts.length - 1; i >= 0; i--) {
      ctx.lineTo(rightPts[i].x, rightPts[i].y);
    }
    ctx.closePath();

    ctx.fillStyle = '#cf2a20';
    ctx.fill();

    // Inner crimson shadow fold
    ctx.strokeStyle = '#991b14';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(cloak[0].x, cloak[0].y);
    for (let i = 1; i < cloak.length; i++) {
      ctx.lineTo(cloak[i].x, cloak[i].y);
    }
    ctx.stroke();

    // Golden Viking cloak trim at hem
    const last = cloak.length - 1;
    ctx.strokeStyle = '#ffd257';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(leftPts[last].x, leftPts[last].y);
    ctx.lineTo(rightPts[last].x, rightPts[last].y);
    ctx.stroke();

    // Crisp charcoal outer outline
    ctx.beginPath();
    ctx.moveTo(leftPts[0].x, leftPts[0].y);
    for (let i = 1; i < leftPts.length; i++) ctx.lineTo(leftPts[i].x, leftPts[i].y);
    for (let i = rightPts.length - 1; i >= 0; i--) ctx.lineTo(rightPts[i].x, rightPts[i].y);
    ctx.closePath();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.8;
    ctx.stroke();

    // Golden cloak clasp brooch at shoulder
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

    // Opposite painted quadrants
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

    // Steel center boss
    ctx.fillStyle = '#c5d4e0';
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  // =========================================================================
  // 6. ANIMATED FJORD WATER, CAVE WATER, FOAM CRESTS, RIPPLES, PULSE & FX
  // =========================================================================

  _drawFjordWaterBack(ctx, pal, viewLeft, viewRight, viewBottom) {
    if (viewBottom < WORLD.waterY - 12) return;
    // Draw fjord spans excluding Zone 2 cave interior (1505..3115)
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

      // Translucent foreground turquoise wash over lower pilings & serpent base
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

      // Curling white Martin-Aas comic foam crest ribbon with crisp #121118 ink outlines!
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

      // Little curling comic wave-crest swirls along the surface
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

    // Animated splash ripples on fjord water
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
    // Shallow mirrored cave water in Zone 2 (WORLD.caveWaterY = 1018, x=1560..3060)
    if (viewRight < 1550 || viewLeft > 3080 || viewBottom < 980) return;

    const x0 = Math.max(1560, viewLeft - 20);
    const x1 = Math.min(3065, viewRight + 20);
    if (x1 <= x0) return;

    ctx.save();
    // Translucent turquoise cave water sheet (y=1018..1034)
    const g = ctx.createLinearGradient(0, WORLD.caveWaterY, 0, WORLD.caveWaterY + 18);
    g.addColorStop(0, 'rgba(56, 186, 206, 0.58)');
    g.addColorStop(1, 'rgba(14, 72, 92, 0.72)');
    ctx.fillStyle = g;
    ctx.fillRect(x0, WORLD.caveWaterY, x1 - x0, 16);

    // Mirrored shimmering light reflections on shallow cave water!
    const px = game.p.x + PHYS.PW * 0.5;
    if (px >= 1560 && px <= 3060 && game.p.y > 700) {
      const refl = ctx.createRadialGradient(px, WORLD.caveWaterY + 7, 2, px, WORLD.caveWaterY + 7, 46);
      refl.addColorStop(0, 'rgba(255, 224, 118, 0.45)');
      refl.addColorStop(1, 'rgba(255, 224, 118, 0)');
      ctx.fillStyle = refl;
      ctx.fillRect(px - 46, WORLD.caveWaterY, 92, 16);
    }

    // Dash shrine & lit Varde 2 mirrored reflections
    const shrineRefl = ctx.createRadialGradient(2745, WORLD.caveWaterY + 7, 2, 2745, WORLD.caveWaterY + 7, 54);
    shrineRefl.addColorStop(0, 'rgba(116, 238, 255, 0.48)');
    shrineRefl.addColorStop(1, 'rgba(116, 238, 255, 0)');
    ctx.fillStyle = shrineRefl;
    ctx.fillRect(2690, WORLD.caveWaterY, 110, 16);

    // Crisp shimmering surface line
    ctx.strokeStyle = 'rgba(170, 246, 255, 0.75)';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    for (let wx = x0; wx <= x1; wx += 22) {
      const wy = WORLD.caveWaterY + Math.sin(wx * 0.05 + t * 3.2) * 1.4;
      if (wx === x0) ctx.moveTo(wx, wy);
      else ctx.lineTo(wx, wy);
    }
    ctx.stroke();

    // Wading splash ripples inside the cave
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
    // Warm outer ring glow
    ctx.strokeStyle = `rgba(255, 224, 108, ${(pulse.alpha * 0.4).toFixed(3)})`;
    ctx.lineWidth = 12;
    ctx.beginPath();
    ctx.arc(pulse.x, pulse.y, pulse.r, 0, Math.PI * 2);
    ctx.stroke();

    // Crisp hand-inked golden pulse ring
    ctx.strokeStyle = `rgba(255, 246, 178, ${(pulse.alpha * 0.95).toFixed(3)})`;
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.arc(pulse.x, pulse.y, pulse.r, 0, Math.PI * 2);
    ctx.stroke();

    // Subtle radial Norse rune ticks around expanding wave
    ctx.strokeStyle = `rgba(255, 214, 86, ${(pulse.alpha * 0.7).toFixed(3)})`;
    ctx.lineWidth = 2.2;
    for (let i = 0; i < 12; i++) {
      const a = (i * Math.PI) / 6;
      ctx.beginPath();
      ctx.moveTo(pulse.x + Math.cos(a) * (pulse.r - 6), pulse.y + Math.sin(a) * (pulse.r - 6));
      ctx.lineTo(pulse.x + Math.cos(a) * (pulse.r + 5), pulse.y + Math.sin(a) * (pulse.r + 5));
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

  _drawDarknessMask(ctx, game, darkness, vw, vh, zoom, viewLeft, viewTop, t) {
    if (typeof document === 'undefined') return;
    if (!this._lightCanvas) {
      this._lightCanvas = document.createElement('canvas');
      this._lightCtx = this._lightCanvas.getContext('2d');
    }
    // Half-resolution offscreen darkness mask keeps radial lighting butter-smooth at 60fps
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

    // Punch warm light pools out of darkness mask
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

    // Hero Tore's warm glowing Rune-Lantern pool!
    const raiseBoost = clamp(game.p.lanternRaise / 0.45, 0, 1) * 85;
    const flicker = Math.sin(t * 9.5) * 6;
    const lanternX = game.p.x + PHYS.PW * 0.5 + game.p.face * 12;
    const lanternY = game.p.y + PHYS.PH * 0.42;
    punch(lanternX, lanternY, 215 + raiseBoost + flicker, 1.0);

    if (game.pulse.active) {
      punch(game.pulse.x, game.pulse.y, game.pulse.r + 50, game.pulse.alpha * 0.9);
    }

    // Lit Vardes
    for (const v of game.world.vardes) {
      if (v.lit) punch(v.x, v.y - 44, 165 + Math.sin(t * 7 + v.x) * 6, 0.92);
    }

    // Cave glowing buoys
    for (const b of game.world.bouncers) {
      if (b.style === 'buoy') punch(b.x + b.w * 0.5, b.y + 10, 95, 0.72);
    }

    // Glowing shrines, lit runestones, fact stones & Great Lur
    for (const inter of game.world.interactables) {
      if (inter.type === 'shrine') punch(inter.x, inter.y - 52, 175, 0.95);
      else if (inter.type === 'runestone' && inter.lit) punch(inter.x, inter.y - 42, 145, 0.88);
      else if (inter.type === 'fact') punch(inter.x, inter.y - 30, 82, 0.62);
      else if (inter.type === 'lur') punch(inter.x, inter.y - 60, 210 + game.auroraBoost * 120, 0.95);
    }

    // Zone 5 Gildehall chandeliers
    if (game.zone.id === 'gildehall') {
      for (const cx of [5985, 6135, 6320]) {
        punch(cx, 185, 165, 0.8);
      }
    }

    lctx.restore();

    // Composite darkness mask onto main scene
    ctx.drawImage(this._lightCanvas, 0, 0, vw, vh);

    // Subtle warm golden lantern tint over Tore so dark caves feel cozy & luminous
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

      // Crisp Martin-Aas comic speech pill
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

  // =========================================================================
  // 7. INTERCONNECTED 5-ZONE WORLD MINIMAP (320×110 canvas)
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

    // Deep Nordic night parchment/chart backdrop
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, '#131d31');
    bg.addColorStop(1, '#0c1322');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Draw all 5 interconnected zone regions with subtle palette tints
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

      // Zone index badge (1..5)
      ctx.fillStyle = isActive ? '#ffe078' : 'rgba(220, 234, 248, 0.72)';
      ctx.font = 'bold 9px VikingText, system-ui, sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText(`${i + 1}`, rx + 3, ry + 2);
    }

    // Fjord water line & cave water line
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

    // Simplified terrain platforms (skip broken brittle barriers & gone storm slabs)
    for (const pl of game.world.platforms) {
      if (pl.kind === 'brittle' && pl.broken) continue;
      if (pl.kind === 'cracking' && pl.state === 'gone') continue;
      if (pl.kind === 'drawbridge' && pl.progress < 0.72) continue;

      const py = pl.kind === 'shield_dip' ? pl.baseY : pl.y;
      ctx.fillStyle =
        pl.kind === 'cave_stone' || pl.kind === 'cave_floor'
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

    // Vardes (Checkpoints): dim gray when unlit, glowing gold beacon when lit!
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

    // Discovered vs undiscovered Viking-fact stones & Great Lur
    for (const inter of game.world.interactables) {
      if (inter.type === 'fact') {
        const fx = mx(inter.x);
        const fy = my(inter.y - 28);
        const discovered = Boolean(inter.read || (game.factsRead && game.factsRead[inter.id]));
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

    // Tore's live pulsing crimson dot!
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

    // Compact bottom map legend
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
    ctx.arc(54, ly, 2.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#dce8f6';
    ctx.fillText('Varde', 60, ly);

    ctx.fillStyle = '#74f0b2';
    ctx.beginPath();
    ctx.arc(100, ly, 2.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#dce8f6';
    ctx.fillText('Vikingfakta', 106, ly);

    ctx.textAlign = 'right';
    ctx.fillStyle = '#ffd452';
    ctx.fillText(game.zone ? game.zone.shortName : '', w - 8, ly);

    ctx.restore();
  }
}

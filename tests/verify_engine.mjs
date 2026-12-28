import assert from 'node:assert/strict';
import { VikingGame, PHYS } from '../src/engine.js';
import { WORLD, ZONES } from '../src/world.js';

const DT = 1 / 60;
let passed = 0;
let failed = 0;

function runTest(name, fn) {
  try {
    fn();
    passed += 1;
    console.log(`PASS  ${name}`);
  } catch (err) {
    failed += 1;
    console.error(`FAIL  ${name}`);
    console.error(`      ${err.stack || err.message}`);
  }
}

function createPlayingGame({ withVoiceCallback = false } = {}) {
  const sounds = [];
  const voices = [];
  const game = withVoiceCallback
    ? new VikingGame(
        (kind, pitch) => sounds.push({ kind, pitch }),
        () => {},
        (voiceId) => voices.push(voiceId),
      )
    : new VikingGame((kind, pitch) => sounds.push({ kind, pitch }));
  game.startPlay();
  // Settle Tore cleanly onto z1_start floor
  for (let i = 0; i < 6; i++) game.step(DT);
  return { game, sounds, voices };
}

function stepN(game, n) {
  for (let i = 0; i < n; i++) game.step(DT);
}

// 1. Standing full jump apex (~110-125px), early releaseJump() short hop, & Wind-Leap Double-Jump
runTest('1. Full jump apex (~110-125px), variable short hop & Wind-Leap Double-Jump', () => {
  // Full held single jump
  const { game: gFull } = createPlayingGame();
  assert.equal(gFull.p.onFloor, true, 'Tore should start grounded');
  assert.equal(gFull.p.airJumpsLeft, 1, 'Wind-Leap double-jump should start ready');
  const startY = gFull.p.y;
  gFull.pressJump();
  let minYFull = startY;
  for (let i = 0; i < 60; i++) {
    gFull.step(DT);
    if (gFull.p.y < minYFull) minYFull = gFull.p.y;
  }
  const fullApex = startY - minYFull;
  assert.ok(
    fullApex >= 110 && fullApex <= 125,
    `Expected full jump apex in [110, 125] px, got ${fullApex.toFixed(2)} px`,
  );

  // Early-release short hop
  const { game: gShort } = createPlayingGame();
  const startYShort = gShort.p.y;
  gShort.pressJump();
  let minYShort = startYShort;
  for (let i = 0; i < 60; i++) {
    if (i === 4) gShort.releaseJump();
    gShort.step(DT);
    if (gShort.p.y < minYShort) minYShort = gShort.p.y;
  }
  const shortApex = startYShort - minYShort;
  assert.ok(
    shortApex < fullApex - 30 && shortApex >= 35,
    `Expected short hop in [35, ${(fullApex - 30).toFixed(1)}], got ${shortApex.toFixed(2)} px`,
  );

  // Wind-Leap Double-Jump
  const { game: gDouble, sounds } = createPlayingGame();
  const startYDouble = gDouble.p.y;
  gDouble.pressJump();
  stepN(gDouble, 18); // Near single-jump apex
  assert.equal(gDouble.p.onFloor, false, 'Tore should be mid-air before Wind-Leap');
  assert.equal(gDouble.p.airJumpsLeft, 1, 'Ground jump must keep airJumpsLeft === 1');

  gDouble.pressJump();
  gDouble.step(DT);
  assert.equal(gDouble.p.airJumpsLeft, 0, 'Wind-Leap must consume airJumpsLeft');
  assert.ok(gDouble.p.vy <= -500, `Wind-Leap should propel upward (vy <= -500), got ${gDouble.p.vy.toFixed(1)}`);
  assert.ok(gDouble.p.windRingTimer > 0, 'Wind-Leap should trigger windRingTimer');
  assert.ok(sounds.some((s) => s.kind === 'wind_jump'), 'Wind-Leap should play wind_jump sound');

  let minYDouble = gDouble.p.y;
  for (let i = 0; i < 70; i++) {
    gDouble.step(DT);
    if (gDouble.p.y < minYDouble) minYDouble = gDouble.p.y;
    if (gDouble.p.onFloor) break;
  }
  const doubleApex = startYDouble - minYDouble;
  assert.ok(
    doubleApex > fullApex + 65,
    `Expected Wind-Leap double-jump apex (${doubleApex.toFixed(1)}) > single apex + 65 (${(fullApex + 65).toFixed(1)})`,
  );
  assert.equal(gDouble.p.onFloor, true, 'Tore should land back on pier');
  assert.equal(gDouble.p.airJumpsLeft, 1, 'Landing must refresh airJumpsLeft to 1');
});

// 2. Coyote time (with Wind-Leap Double-Jump interaction)
runTest('2. Coyote time (within 115ms preserves airJumpsLeft; expired uses air jump or fails at 0)', () => {
  function walkOffPierEdge(delayFrames, initialAirJumps = 1) {
    const { game } = createPlayingGame();
    // Place Tore on z1_mid pier past crawler patrol (x=1150, y=550-PH; bridge_z1 is closed)
    game.p.x = 1150;
    game.p.y = 550 - PHYS.PH;
    game.p.vx = 0;
    game.p.vy = 0;
    stepN(game, 4);
    assert.equal(game.p.onFloor, true, 'Tore should be grounded on pier z1_mid');

    game.input.right = true;
    let walkedOff = false;
    for (let i = 0; i < 60; i++) {
      game.step(DT);
      if (!game.p.onFloor) {
        walkedOff = true;
        break;
      }
    }
    assert.equal(walkedOff, true, 'Tore should walk off pier edge');
    game.p.airJumpsLeft = initialAirJumps;

    stepN(game, delayFrames);
    assert.equal(game.p.onFloor, false, 'Tore should still be airborne before coyote jump');
    game.pressJump();
    game.step(DT);
    return game;
  }

  // Case A: Within 115ms (~83ms) -> executes coyote ground-jump & preserves airJumpsLeft === 1
  const gCoyote = walkOffPierEdge(4, 1);
  assert.ok(gCoyote.p.vy < -500, `Coyote jump within 115ms should launch, got vy=${gCoyote.p.vy.toFixed(1)}`);
  assert.equal(gCoyote.p.airJumpsLeft, 1, 'Coyote jump must preserve Wind-Leap airJumpsLeft === 1');

  // Case B: Expired coyote (~167ms) with airJumpsLeft === 1 -> consumes air jump
  const gAir = walkOffPierEdge(9, 1);
  assert.ok(gAir.p.vy < -500, `Expired coyote with air jump available should Wind-Leap, got vy=${gAir.p.vy.toFixed(1)}`);
  assert.equal(gAir.p.airJumpsLeft, 0, 'Expired coyote jump must consume airJumpsLeft (1 -> 0)');

  // Case C: Expired coyote (~167ms) with airJumpsLeft === 0 -> fails (stays falling)
  const gFail = walkOffPierEdge(9, 0);
  assert.ok(gFail.p.vy > 0, `Expired coyote with airJumpsLeft === 0 must fail (vy > 0), got vy=${gFail.p.vy.toFixed(1)}`);
});

// 3. Jump buffer (fires automatically on touchdown when airJumpsLeft === 0)
runTest('3. Jump buffer (~80ms before landing fires on touchdown when airJumpsLeft === 0)', () => {
  const { game } = createPlayingGame();
  game.p.x = 180;
  game.p.y = 560 - PHYS.PH - 38;
  game.p.vx = 0;
  game.p.vy = 440;
  game.p.onFloor = false;
  game.p.coyote = 0;
  game.p.airJumpsLeft = 0;

  game.pressJump();
  assert.equal(game.p.onFloor, false);
  assert.ok(game.p.jumpBuf > 0, 'jumpBuf should be armed');

  let touchedDownFrame = -1;
  let autoJumpedFrame = -1;
  for (let f = 1; f <= 12; f++) {
    game.step(DT);
    if (touchedDownFrame === -1 && game.p.onFloor) {
      touchedDownFrame = f;
    } else if (touchedDownFrame !== -1 && game.p.vy < -500) {
      autoJumpedFrame = f;
      break;
    }
  }
  assert.ok(touchedDownFrame >= 3 && touchedDownFrame <= 7, `Expected landing around frame 4-6, got ${touchedDownFrame}`);
  assert.equal(autoJumpedFrame, touchedDownFrame + 1, 'Buffered jump must fire automatically on touchdown');
});

// 4. Shield-dip (sh_1) dips when stepped on; bounce shield (b_pier) launches high & refreshes abilities
runTest('4. Shield-dip (sh_1) dips & bounce shield (b_pier) launches vy < -700 and refreshes air-jump/dash', () => {
  const { game } = createPlayingGame();
  const sh1 = game.world.platforms.find((p) => p.id === 'sh_1');
  assert.ok(sh1);

  game.p.x = 500;
  game.p.y = sh1.baseY - PHYS.PH - 10;
  game.p.vx = 0;
  game.p.vy = 160;
  game.p.onFloor = false;

  let maxDip = 0;
  for (let i = 0; i < 25; i++) {
    game.step(DT);
    if (sh1.dip > maxDip) maxDip = sh1.dip;
  }
  assert.equal(game.p.onFloor, true);
  assert.ok(maxDip > 8, `Expected sh_1 dip > 8px, got ${maxDip.toFixed(2)}`);

  const bPier = game.world.bouncers.find((b) => b.id === 'b_pier');
  assert.ok(bPier);
  game.p.x = 372;
  game.p.y = bPier.y - PHYS.PH - 14;
  game.p.vx = 0;
  game.p.vy = 200;
  game.p.onFloor = false;
  game.p.airJumpsLeft = 0;
  game.p.dashReady = false;

  let minVy = 0;
  for (let i = 0; i < 10; i++) {
    game.step(DT);
    if (game.p.vy < minVy) minVy = game.p.vy;
  }
  assert.ok(minVy < -700, `Expected b_pier launch vy < -700, got ${minVy.toFixed(1)}`);
  assert.ok(bPier.squash > 0);
  assert.equal(game.p.airJumpsLeft, 1, 'Bouncer should refresh airJumpsLeft');
  assert.equal(game.p.dashReady, true, 'Bouncer should refresh dashReady');
});

// 5. Zone 1 sail_crank lowers bridge_z1 (progress -> 1) so Tore crosses cleanly
runTest('5. Zone 1 sail_crank lowers bridge_z1 (progress -> 1) and Tore crosses cleanly', () => {
  const { game } = createPlayingGame();
  const bridge = game.world.platforms.find((p) => p.id === 'bridge_z1');
  assert.ok(bridge);
  assert.equal(bridge.open, false);
  assert.equal(bridge.progress, 0);

  // Stand right by sail_crank (x=1110, y=550), east of en_z1_crawler1 patrol
  game.p.x = 1098;
  game.p.y = 550 - PHYS.PH;
  stepN(game, 2);
  assert.equal(game.target?.id, 'sail_crank');

  game.pressLantern();
  assert.equal(game.solved.sail_crank, true);
  assert.equal(bridge.open, true);

  stepN(game, 45);
  assert.equal(bridge.progress, 1);

  game.input.right = true;
  let fell = false;
  for (let i = 0; i < 120; i++) {
    game.step(DT);
    if (game.p.y > 550 - PHYS.PH + 4) fell = true;
    if (game.p.x >= 1500) break;
  }
  game.input.right = false;
  assert.equal(fell, false);
  assert.ok(game.p.x >= 1500);
  assert.equal(game.p.onFloor, true);
});

// 6. Zone 2 dash_shrine unlocks hasDash & Skjold-Dash smashes brittle_cave
runTest('6. Zone 2 dash_shrine unlocks hasDash & Skjold-Dash smashes brittle_cave', () => {
  const { game } = createPlayingGame();
  const brittle = game.world.platforms.find((p) => p.id === 'brittle_cave');
  assert.ok(brittle);
  assert.equal(game.hasDash, false);
  assert.equal(brittle.broken, false);

  // Dash before unlock must do nothing
  game.pressDash();
  game.step(DT);
  assert.equal(game.p.dashTimer, 0, 'Dash must remain locked before shrine');

  game.p.x = 2730;
  game.p.y = 1030 - PHYS.PH;
  game.p.face = 1;
  stepN(game, 2);
  assert.equal(game.target?.id, 'dash_shrine');

  game.pressLantern();
  assert.equal(game.hasDash, true);
  assert.equal(game.solved.dash_shrine, true);
  assert.ok(game.dialogue, 'dash_shrine should open unlock dialogue');

  assert.equal(game.advanceDialogue(), false, 'Single-line unlock dialogue should close cleanly');
  assert.equal(game.dialogue, null);

  game.p.x = 2790;
  game.p.y = 1030 - PHYS.PH;
  game.p.face = 1;
  game.pressDash();
  stepN(game, 20);

  assert.equal(brittle.broken, true);
  assert.equal(game.solved.brittle_cave, true);
  assert.ok(game.p.x > 2855);
});

// 7. Combat & 4-Way Pogo: horizontal slash on crawler + spirit + magnetizing orbs; down-pogo on pogoNode, hazard & enemy
runTest('7. Combat & 4-Way Pogo (crawler slash/spirit/orbs + down-pogo on crystal, hazard, enemy & auto-pogo)', () => {
  const { game } = createPlayingGame();
  const crawler = game.world.enemies.find((e) => e.id === 'en_z1_crawler1');
  assert.ok(crawler && crawler.alive && crawler.hp === 2);

  // Horizontal slash damages crawler & grants spirit
  game.p.x = crawler.x - 46;
  game.p.y = 550 - PHYS.PH;
  game.p.face = 1;
  game.p.vx = 0;
  game.p.vy = 0;
  stepN(game, 2);

  const attacked1 = game.pressAttack(1, 0);
  assert.equal(attacked1, true);
  assert.equal(game.slash.active, true);
  assert.equal(crawler.hp, 1, 'First slash must reduce crawler HP from 2 to 1');
  assert.ok(crawler.hitFlash > 0);
  assert.equal(game.p.spirit, PHYS.SPIRIT_PER_HIT, 'Hitting crawler must generate SPIRIT_PER_HIT');

  // Wait out hitstop + attack cooldown, reposition beside crawler, deal lethal 2nd hit
  stepN(game, 20);
  game.p.x = crawler.x - 42;
  game.p.y = 550 - PHYS.PH;
  game.p.face = 1;
  const attacked2 = game.pressAttack(1, 0);
  assert.equal(attacked2, true);
  assert.equal(crawler.alive, false, 'Second slash must defeat crawler');
  assert.ok(game.orbs.length >= crawler.shardDrop, 'Defeating crawler must spawn Spirit Shards');

  // Let orbs float briefly then magnetize into Tore
  const spiritBeforeOrbs = game.p.spirit;
  stepN(game, 90);
  assert.ok(game.shards >= crawler.shardDrop, `Expected >=${crawler.shardDrop} shards collected, got ${game.shards}`);
  assert.ok(game.p.spirit > spiritBeforeOrbs, 'Collecting orbs must increase Rune-Spirit');

  // Downward Pogo off hanging Spirit Lantern Crystal (pogo_z1_roof)
  const node = game.world.pogoNodes.find((n) => n.id === 'pogo_z1_roof');
  assert.ok(node);
  game.p.x = node.x - PHYS.PW * 0.5;
  game.p.y = node.y - PHYS.PH - 18;
  game.p.vx = 0;
  game.p.vy = 180;
  game.p.onFloor = false;
  game.p.airJumpsLeft = 0;
  game.p.dashReady = false;
  game.p.attackCd = 0;

  assert.equal(game.pressAttack(0, 1), true);
  assert.ok(game.p.vy <= -500, `Pogo off Spirit Crystal must bounce vy <= -500, got ${game.p.vy}`);
  assert.equal(game.p.airJumpsLeft, 1, 'Pogo must refresh airJumpsLeft');
  assert.equal(game.p.dashReady, true, 'Pogo must refresh dashReady');
  assert.ok(node.hitTimer > 0, 'Spirit Crystal hitTimer should glow');

  // Downward Pogo off Thorn Hazard (haz_z1_upper) without taking damage
  const haz = game.world.hazards.find((h) => h.id === 'haz_z1_upper');
  assert.ok(haz);
  stepN(game, 20);
  game.p.x = haz.x + 12;
  game.p.y = haz.y - PHYS.PH - 14;
  game.p.vx = 0;
  game.p.vy = 170;
  game.p.onFloor = false;
  game.p.airJumpsLeft = 0;
  game.p.dashReady = false;
  game.p.attackCd = 0;
  const hpBefore = game.p.hp;

  assert.equal(game.pressAttack(0, 1), true);
  assert.ok(game.p.vy <= -500, `Pogo off hazard must bounce vy <= -500, got ${game.p.vy}`);
  assert.equal(game.p.airJumpsLeft, 1);
  assert.equal(game.p.dashReady, true);
  assert.equal(game.p.hp, hpBefore, 'Clean pogo off thorns must deal 0 damage to Tore');

  // Downward Pogo off an enemy (Storm Wisp en_z4_jelly1) + smart airborne auto-pogo check
  const jelly = game.world.enemies.find((e) => e.id === 'en_z4_jelly1');
  assert.ok(jelly && jelly.alive);
  stepN(game, 20);
  game.p.x = jelly.x;
  game.p.y = jelly.y - PHYS.PH - 14;
  game.p.vx = 0;
  game.p.vy = 160;
  game.p.onFloor = false;
  game.p.airJumpsLeft = 0;
  game.p.dashReady = false;
  game.p.attackCd = 0;

  // Omit explicit dirY to verify smart airborne auto-pogo also engages cleanly!
  assert.equal(game.pressAttack(), true);
  assert.equal(game.slash.dirY, 1, 'Airborne attack directly above enemy should auto-aim downward pogo');
  assert.ok(game.p.vy <= -500, `Pogo off enemy must bounce vy <= -500, got ${game.p.vy}`);
  assert.equal(jelly.hp, 1, 'Downward pogo must damage Storm Wisp');
  assert.equal(game.p.airJumpsLeft, 1);
  assert.equal(game.p.dashReady, true);
});

// 8. Shield Draugr (brute): frontal slash clanks (0 dmg), downward pogo & back-slash defeat it
runTest('8. Shield Draugr (brute): frontal slash clanks (0 dmg); down-pogo & back-slash defeat it', () => {
  const { game, sounds } = createPlayingGame();
  const brute = game.world.enemies.find((e) => e.id === 'en_z2_brute1');
  assert.ok(brute && brute.shielded && brute.hp === 4);

  // Face brute head-on from the front (brute faces -1, Tore stands to its left facing +1)
  brute.face = -1;
  game.p.x = brute.x - 42;
  game.p.y = 1030 - PHYS.PH;
  game.p.face = 1;
  game.p.onFloor = true;

  assert.equal(game.pressAttack(1, 0), true);
  assert.equal(brute.hp, 4, 'Frontal horizontal slash must clank for 0 damage');
  assert.ok(brute.clankTimer > 0, 'Shield Draugr clankTimer must trigger');
  assert.ok(sounds.some((s) => s.kind === 'clank'), 'Frontal block must emit clank sound');

  // Downward pogo over brute's head deals damage (4 -> 3)
  stepN(game, 20);
  game.p.x = brute.x + 4;
  game.p.y = brute.y - PHYS.PH - 14;
  game.p.vx = 0;
  game.p.vy = 180;
  game.p.onFloor = false;
  game.p.attackCd = 0;
  assert.equal(game.pressAttack(0, 1), true);
  assert.equal(brute.hp, 3, 'Downward pogo must bypass shield and reduce HP to 3');
  assert.ok(game.p.vy <= -500);

  // Back-slashes from behind brute defeat it (3 -> 2 -> 1 -> 0)
  for (let expectedHp = 2; expectedHp >= 0; expectedHp--) {
    stepN(game, 20);
    brute.face = -1;
    brute.state = 'recover';
    brute.stateTimer = 0.5;
    game.p.x = brute.x + brute.w + 10;
    game.p.y = 1030 - PHYS.PH;
    game.p.vx = 0;
    game.p.vy = 0;
    game.p.onFloor = true;
    game.p.face = -1;
    game.p.attackCd = 0;
    assert.equal(game.pressAttack(-1, 0), true);
    assert.equal(brute.hp, expectedHp, `Back-slash should reduce Shield Draugr HP to ${expectedHp}`);
  }
  assert.equal(brute.alive, false, 'Shield Draugr should be defeated at 0 HP');
});

// 9. Damage, Invulnerability frames, Spirit Focus Heal (pressHeal), & 0-HP Varde respawn
runTest('9. Damage, invuln i-frames, Focus Heal (35 spirit -> +1 HP) & 0-HP Varde respawn', () => {
  const { game, sounds } = createPlayingGame();
  const ice = game.world.hazards.find((h) => h.id === 'haz_z2_ice1');
  assert.ok(ice);
  assert.equal(game.p.hp, 5);

  // Touch hazard -> takes 1 damage & gains invuln i-frames
  game.p.x = ice.x + 12;
  game.p.y = ice.y - PHYS.PH + 10;
  game.step(DT);
  assert.equal(game.p.hp, 4, 'Hazard touch must reduce HP by 1');
  assert.ok(game.p.invuln > 0.9, `Expected invuln ~1.1s, got ${game.p.invuln.toFixed(2)}`);
  assert.ok(game.p.hurtFlash > 0);
  assert.ok(sounds.some((s) => s.kind === 'hurt'));

  // Re-touching hazard during invuln deals 0 additional damage
  game.hitstop = 0;
  game.p.x = ice.x + 12;
  game.p.y = ice.y - PHYS.PH + 10;
  game.step(DT);
  assert.equal(game.p.hp, 4, 'Invulnerability frames must prevent immediate second hit');

  // Focus Heal fails below 35 spirit, succeeds at >= 35 spirit
  game.p.spirit = 20;
  assert.equal(game.pressHeal(), false, 'Heal must fail when spirit < 35');
  assert.equal(game.p.hp, 4);

  game.p.spirit = 50;
  assert.equal(game.pressHeal(), true, 'Heal must succeed when spirit >= 35 and hp < maxHp');
  assert.equal(game.p.hp, 5, 'Heal must restore +1 HP');
  assert.equal(game.p.spirit, 50 - PHYS.HEAL_COST, 'Heal must deduct exactly 35 spirit');
  assert.ok(game.p.healFlash > 0);
  assert.ok(sounds.some((s) => s.kind === 'heal'));

  // Fatal damage at 1 HP respawns cleanly at Varde with full HP while keeping solved abilities
  game.hasDash = true;
  game.solved.sail_crank = true;
  game.p.hp = 1;
  game.p.invuln = 0;
  game.p.x = ice.x + 12;
  game.p.y = ice.y - PHYS.PH + 10;
  game.step(DT);
  assert.equal(game.p.hp, 5, '0-HP respawn must restore full HP');
  assert.equal(game.hasDash, true, '0-HP respawn must preserve hasDash');
  assert.equal(game.solved.sail_crank, true, '0-HP respawn must preserve solved puzzles');
});

// 10. Talking NPCs: multi-line advanceDialogue(), voice events (onVoice + voice_* fallback), & ambientBubble
runTest('10. Talking NPCs: multi-line advanceDialogue(), character voices & proximity ambientBubble', () => {
  // Explicit onVoice callback
  const { game, voices } = createPlayingGame({ withVoiceCallback: true });
  // Walk near Gyda the Seer Hen (x=285, y=560)
  game.p.x = 250;
  game.p.y = 560 - PHYS.PH;
  stepN(game, 15);
  assert.ok(game.ambientBubble, 'Proximity to NPC must populate game.ambientBubble');
  assert.equal(game.ambientBubble.npcId, 'npc_gyda');
  assert.ok(game.ambientBubble.alpha > 0.5);
  assert.ok(voices.includes('hen'), 'Approaching Gyda should trigger proximity hen voice chirp');

  // Open multi-line conversation with Gyda (3 lines: hen -> hero -> hen)
  voices.length = 0;
  assert.equal(game.target?.id, 'npc_gyda');
  game.pressLantern();
  assert.ok(game.dialogue);
  assert.equal(game.dialogue.index, 0);
  assert.equal(game.dialogue.total, 3);
  assert.equal(game.dialogue.voice, 'hen');
  assert.deepEqual(voices, ['hen']);

  assert.equal(game.advanceDialogue(), true);
  assert.equal(game.dialogue.index, 1);
  assert.equal(game.dialogue.voice, 'hero');
  assert.deepEqual(voices, ['hen', 'hero']);

  assert.equal(game.advanceDialogue(), true);
  assert.equal(game.dialogue.index, 2);
  assert.equal(game.dialogue.voice, 'hen');
  assert.deepEqual(voices, ['hen', 'hero', 'hen']);

  assert.equal(game.advanceDialogue(), false);
  assert.equal(game.dialogue, null, 'Advancing past final line must close dialogue');

  // Verify default voice_* fallback via onSound + new NPC Astrid the Shieldsmith
  const { game: g2, sounds: s2 } = createPlayingGame({ withVoiceCallback: false });
  g2.p.x = 1500;
  g2.p.y = 550 - PHYS.PH;
  stepN(g2, 10);
  assert.equal(g2.ambientBubble?.npcId, 'npc_astrid', 'Astrid proximity bubble should appear');
  assert.equal(g2.target?.id, 'npc_astrid');
  g2.pressLantern();
  assert.equal(g2.dialogue.total, 4, 'Astrid should have 4-line conversation');
  assert.ok(s2.some((s) => s.kind === 'voice_smith'), 'Default onSound fallback must emit voice_smith');
});

// 11. Zone 3 wall-slide & wall-jump on z3_wall_l/z3_wall_r + 3 Runestones open gate_ting
runTest('11. Zone 3 wall-slide/wall-jump on z3_wall_l & z3_wall_r + 3 Runestones open gate_ting', () => {
  const { game } = createPlayingGame();
  game.hasDash = true;

  // Wall-slide on z3_wall_l (x=3625..3663, y=270..470)
  game.p.x = 3666;
  game.p.y = 370;
  game.p.vx = 0;
  game.p.vy = 260;
  game.p.onFloor = false;
  game.input.left = true;
  stepN(game, 8);
  assert.equal(game.p.wallDir, -1);
  assert.ok(game.p.vy <= PHYS.WALL_SLIDE_SPEED + 1);

  // Wall-jump off z3_wall_l toward z3_wall_r (x=3810..3848, y=290..540)
  game.input.left = false;
  game.input.right = true;
  game.pressJump();
  game.step(DT);
  assert.ok(game.p.vx > 300 && game.p.vy < -500);

  let hitRightWall = false;
  let rightSlideCapped = false;
  for (let i = 0; i < 60; i++) {
    game.step(DT);
    if (game.p.wallDir === 1) {
      hitRightWall = true;
      if (game.p.vy >= PHYS.WALL_SLIDE_SPEED - 1 && game.p.vy <= PHYS.WALL_SLIDE_SPEED + 1) {
        rightSlideCapped = true;
        break;
      }
    }
  }
  assert.equal(hitRightWall, true);
  assert.equal(rightSlideCapped, true);

  game.input.right = false;
  game.pressJump();
  game.step(DT);
  assert.ok(game.p.vx < -300 && game.p.vy < -500);

  // Light all 3 Runestones -> opens gate_ting
  const gate = game.world.platforms.find((p) => p.id === 'gate_ting');
  assert.ok(gate && !gate.open);

  const runePositions = [
    { id: 'rune_1', x: 3490, y: 455 - PHYS.PH },
    { id: 'rune_2', x: 3720, y: 315 - PHYS.PH },
    { id: 'rune_3', x: 4050, y: 425 - PHYS.PH },
  ];
  runePositions.forEach((rp, idx) => {
    game.p.x = rp.x;
    game.p.y = rp.y;
    game.p.vx = 0;
    game.p.vy = 0;
    stepN(game, 2);
    assert.equal(game.target?.id, rp.id);
    game.pressLantern();
    assert.equal(game.litRunes, idx + 1);
    if (idx < 2) assert.equal(gate.open, false);
  });

  assert.equal(gate.open, true);
  assert.equal(game.solved.gate_ting, true);
  stepN(game, 75);
  assert.equal(gate.y, gate.openY);
});

// 12. Zone 4 cracking storm slab shakes & drops after 0.72s; respawn restores solid & preserves solved flags
runTest('12. Zone 4 crack_1 drops after 0.72s; respawn restores solid & preserves solved flags', () => {
  const { game } = createPlayingGame();
  game.hasDash = true;
  game.solved.gate_ting = true;
  game.checkpoint = { x: 4510 - PHYS.PW * 0.5, y: 500 - PHYS.PH - 2, id: 'varde_4' };

  const crack1 = game.world.platforms.find((p) => p.id === 'crack_1');
  assert.ok(crack1 && crack1.state === 'solid');

  game.p.x = 4950;
  game.p.y = 445 - PHYS.PH - 8;
  game.p.vx = 0;
  game.p.vy = 150;
  game.p.onFloor = false;

  stepN(game, 4);
  assert.equal(crack1.state, 'shaking');
  assert.equal(game.p.onFloor, true);

  stepN(game, 30);
  assert.equal(crack1.state, 'shaking');

  stepN(game, 20);
  assert.equal(crack1.state, 'gone');
  assert.equal(game.p.onFloor, false);

  game.respawnAtCheckpoint(true);
  assert.equal(crack1.state, 'solid');
  assert.equal(crack1.timer, 0);
  assert.equal(game.hasDash, true);
  assert.equal(game.solved.gate_ting, true);
});

// 13. Zone 5 Boss Jarl Skallagrim (arena + barrier + Phase 2 + defeat unlocks great_lur) + Lur once + resetFull
runTest('13. Zone 5 Boss Jarl Skallagrim (barrier, Phase 2, defeat) -> Great Lur ONCE -> resetFull()', () => {
  const { game } = createPlayingGame();
  game.teleportToZone('gildehall');

  const boss = game.world.boss;
  const barrier = game.world.platforms.find((p) => p.id === 'boss_barrier');
  assert.ok(boss && barrier);
  assert.equal(boss.active, false);
  assert.equal(boss.defeated, false);
  assert.equal(barrier.active, false);

  // Read Lore Stone 5 (x=5790, y=380) outside boss barrier
  game.p.x = 5776;
  game.p.y = 380 - PHYS.PH;
  stepN(game, 2);
  assert.equal(game.target?.id, 'fact_5');
  game.pressLantern();
  assert.equal(game.getFactsReadCount(), 1);
  game.advanceDialogue();
  assert.equal(game.dialogue, null);

  // Great Lur must remain locked before Jarl Skallagrim is defeated
  game.p.x = 6210;
  game.p.y = 380 - PHYS.PH;
  game._updateTarget();
  assert.notEqual(game.target?.id, 'great_lur', 'great_lur must not be targetable while boss stands');

  // Enter boss arena past arenaTriggerX (5856)
  game.p.x = 5875;
  game.p.y = 380 - PHYS.PH;
  stepN(game, 3);
  assert.equal(boss.active, true, 'Crossing arenaTriggerX must activate Jarl Skallagrim');
  assert.equal(boss.state, 'intro');
  assert.equal(barrier.active, true, 'Boss arena activation must seal boss_barrier');

  // Wait for intro to finish so boss enters combat
  stepN(game, 75);
  assert.notEqual(boss.state, 'intro');

  // Deal deterministic slash strikes through Phase 1 -> Phase 2 -> Defeat
  let sawPhase2 = false;
  for (let hit = 1; hit <= boss.maxHp; hit++) {
    stepN(game, 18);
    // Keep Tore safely beside boss facing it for each test strike
    game.p.invuln = 0.5;
    game.p.attackCd = 0;
    game.hitstop = 0;
    game.p.x = Math.max(5870, boss.x - 42);
    game.p.y = boss.y + boss.h - PHYS.PH;
    game.p.vx = 0;
    game.p.vy = 0;
    game.p.face = 1;
    assert.equal(game.pressAttack(1, 0), true, `Boss hit #${hit} should connect`);
    if (boss.hp <= Math.floor(boss.maxHp * 0.5) && boss.hp > 0) {
      assert.equal(boss.phase, 2, 'Reducing boss HP to <=50% must trigger Phase 2');
      sawPhase2 = true;
    }
  }
  assert.equal(sawPhase2, true, 'Must have observed Phase 2 transition');
  assert.equal(boss.hp, 0);
  assert.equal(boss.defeated, true, 'Boss must be defeated at 0 HP');
  assert.equal(boss.active, false);
  assert.equal(barrier.active, false, 'Defeating boss must open boss_barrier');
  assert.equal(game.solved.boss_skallagrim, true);

  // Collect some boss Spirit Shards so resetFull() proves shards -> 0
  stepN(game, 80);
  assert.ok(game.shards > 0, 'Boss defeat orbs should magnetize and increment shards');

  // Great Bronze Lur now unlocks and triggers strictly ONCE
  game.p.x = 6210;
  game.p.y = 380 - PHYS.PH;
  game.p.vx = 0;
  game.p.vy = 0;
  stepN(game, 2);
  assert.equal(game.target?.id, 'great_lur', 'Defeating boss must unlock great_lur');

  game.pressLantern();
  game.pressLantern();
  game.step(DT);
  game.pressLantern();
  assert.equal(game.finaleTriggered, true);
  assert.equal(game.lurCount, 1, 'great_lur must trigger strictly ONCE');

  stepN(game, 160);
  assert.equal(game.mode, 'finale');

  // Full reset clears ALL v1 + v2 state cleanly
  game.resetFull();
  assert.equal(game.mode, 'title');
  assert.equal(game.hasDash, false);
  assert.equal(game.litRunes, 0);
  assert.equal(game.shards, 0);
  assert.equal(game.p.hp, 5);
  assert.equal(game.p.spirit, 0);
  assert.equal(game.world.boss.defeated, false);
  assert.equal(game.world.boss.active, false);
  assert.equal(game.world.boss.hp, 18);
  assert.equal(game.finaleTriggered, false);
  assert.equal(game.lurCount, 0);
  assert.equal(game.getFactsReadCount(), 0);
  assert.equal(Object.keys(game.solved).length, 0);
});

// 14. Pause freezes physics, clearInputs() zeroes all latches, & Empowered Rune-Lantern Pulse stuns enemies
runTest('14. Pause freezes physics, clearInputs() zeroes latches & Empowered Rune-Lantern Pulse stuns', () => {
  const { game } = createPlayingGame();

  // clearInputs() zeroes left/right/up/down/jumpHeld
  game.input.right = true;
  game.input.up = true;
  game.input.down = true;
  game.input.jumpHeld = true;
  stepN(game, 15);
  assert.ok(game.p.vx > 150);

  game.clearInputs();
  assert.equal(game.input.left, false);
  assert.equal(game.input.right, false);
  assert.equal(game.input.up, false);
  assert.equal(game.input.down, false);
  assert.equal(game.input.jumpHeld, false);

  stepN(game, 30);
  assert.equal(game.p.vx, 0);

  // Pause freezes physics mid-jump
  game.input.right = true;
  game.pressJump();
  stepN(game, 6);
  assert.ok(game.p.vx > 0 && game.p.vy < 0);

  game.togglePause();
  assert.equal(game.mode, 'pause');
  const snap = { x: game.p.x, y: game.p.y, vx: game.p.vx, vy: game.p.vy };
  stepN(game, 60);
  assert.deepEqual({ x: game.p.x, y: game.p.y, vx: game.p.vx, vy: game.p.vy }, snap);

  game.togglePause();
  assert.equal(game.mode, 'play');
  stepN(game, 10);
  assert.notEqual(game.p.y, snap.y);

  // Empowered Rune-Lantern Pulse stuns & damages nearby enemy when spirit >= 25
  const crawler = game.world.enemies.find((e) => e.id === 'en_z1_crawler1');
  assert.ok(crawler && crawler.alive);
  game.p.x = crawler.x - 110;
  game.p.y = 550 - PHYS.PH;
  game.p.spirit = 40;
  game.target = null;
  game.pressLantern();
  assert.equal(game.pulse.active, true);
  assert.equal(game.pulse.empowered, true);
  assert.equal(game.p.spirit, 40 - PHYS.PULSE_COST);
  assert.equal(crawler.state, 'stunned');
  assert.ok(crawler.stunTimer > 1.5);
  assert.equal(crawler.hp, 1);
});

// 15. World metadata, English zone names, enemy types & portrait ID contract check
runTest('15. World metadata, 5 English zones, 4 enemy types & valid portrait IDs', () => {
  assert.equal(ZONES.length, 5);
  assert.ok(WORLD.width > 6000 && WORLD.waterY > 500);
  const { game } = createPlayingGame();
  const types = new Set(game.world.enemies.map((e) => e.type));
  for (const t of ['crawler', 'raven', 'brute', 'jelly']) {
    assert.ok(types.has(t), `Missing enemy type: ${t}`);
  }
  assert.ok(game.world.pogoNodes.length >= 8);
  assert.ok(game.world.hazards.length >= 5);

  const validPortraits = new Set(['hen', 'smith', 'skald', 'goat', 'hero', 'boss', 'lore']);
  for (const inter of game.world.interactables) {
    if (inter.type === 'npc') {
      for (const line of [...(inter.lines || []), ...(inter.solvedLines || [])]) {
        assert.ok(validPortraits.has(line.portrait), `Invalid NPC portrait ID "${line.portrait}" on ${inter.id}`);
      }
    }
  }
  // Check fact_1 dialogue portrait matches valid 7-portrait contract ('lore')
  game.p.x = 185 - 17;
  game.p.y = 390 - PHYS.PH;
  stepN(game, 2);
  game.pressLantern();
  assert.ok(game.dialogue && validPortraits.has(game.dialogue.portrait), `Invalid lore portrait "${game.dialogue?.portrait}"`);
});

console.log(`\nSummary: ${passed} passed, ${failed} failed (total ${passed + failed})`);
if (failed > 0) process.exit(1);

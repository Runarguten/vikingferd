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

function createPlayingGame() {
  const sounds = [];
  const game = new VikingGame((kind, pitch) => sounds.push({ kind, pitch }));
  game.startPlay();
  // Settle Tore cleanly onto z1_start floor
  for (let i = 0; i < 6; i++) game.step(DT);
  return { game, sounds };
}

function stepN(game, n) {
  for (let i = 0; i < n; i++) game.step(DT);
}

// 1. Variable jump height: full jump ~110-125px apex vs early releaseJump() short hop
runTest('1. Full jump apex (~110-125px) & early releaseJump() variable jump height', () => {
  // Full held jump
  const { game: gFull } = createPlayingGame();
  assert.equal(gFull.p.onFloor, true, 'Tore should start grounded');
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
    `Expected full jump apex in [110, 125] px, got ${fullApex.toFixed(2)} px`
  );

  // Early-release short hop (release after 4 frames ~67ms)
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
    shortApex < fullApex - 30,
    `Expected early releaseJump() hop (${shortApex.toFixed(2)} px) to be >30 px shorter than full jump (${fullApex.toFixed(2)} px)`
  );
  assert.ok(shortApex >= 35, `Short hop should still leave the ground meaningfully, got ${shortApex.toFixed(2)} px`);
});

// 2. Coyote time: walk off pier edge -> jump within 100ms succeeds; after 150ms fails
runTest('2. Coyote time (jump within 100ms succeeds; after 150ms fails)', () => {
  function walkOffPierEdge(delayFrames) {
    const { game } = createPlayingGame();
    // Place Tore on z1_mid pier (x=895..1200, y=550) approaching open right edge (bridge_z1 is closed)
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
    assert.equal(walkedOff, true, 'Tore should walk off pier edge into air');

    // Wait delayFrames after leaving the pier edge (1 frame already elapsed on departure)
    stepN(game, delayFrames);
    assert.equal(game.p.onFloor, false, 'Tore should still be airborne before coyote jump attempt');
    game.pressJump();
    game.step(DT);
    return game;
  }

  // Within 100ms: departure frame (16.7ms) + 4 more frames = ~83.3ms (< 115ms COYOTE_TIME)
  const gOk = walkOffPierEdge(4);
  assert.ok(gOk.p.vy < -500, `Expected coyote jump within 100ms to launch (vy < -500), got vy=${gOk.p.vy.toFixed(2)}`);

  // After 150ms: departure frame (16.7ms) + 9 more frames = ~166.7ms (> 150ms & > 115ms COYOTE_TIME)
  const gLate = walkOffPierEdge(9);
  assert.ok(gLate.p.vy > 0, `Expected late jump after 150ms to fail (vy > 0), got vy=${gLate.p.vy.toFixed(2)}`);
});

// 3. Jump buffer: press jump ~80ms before landing fires automatically on touchdown
runTest('3. Jump buffer (~80ms before landing fires automatically on touchdown)', () => {
  const { game } = createPlayingGame();
  // Drop Tore from ~38px above z1_start (y=560) with downward vy=440 -> ~78ms (5 frames) to touchdown
  game.p.x = 180;
  game.p.y = 560 - PHYS.PH - 38;
  game.p.vx = 0;
  game.p.vy = 440;
  game.p.onFloor = false;
  game.p.coyote = 0;

  // Press jump while still airborne ~80ms before landing
  game.pressJump();
  assert.equal(game.p.onFloor, false, 'Tore must be airborne when buffering jump');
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
  assert.ok(
    touchedDownFrame >= 3 && touchedDownFrame <= 7,
    `Expected touchdown in ~4-6 frames (~80ms), got frame ${touchedDownFrame}`
  );
  assert.equal(
    autoJumpedFrame,
    touchedDownFrame + 1,
    `Expected buffered jump to fire automatically on touchdown (frame ${touchedDownFrame + 1}), got ${autoJumpedFrame}`
  );
});

// 4. Shield-dip (sh_1) dips downward when stepped on; bounce shield (b_pier) launches high (vy < -700)
runTest('4. Shield-dip (sh_1) dips when stepped on; bounce shield (b_pier) launches vy < -700', () => {
  const { game } = createPlayingGame();
  const sh1 = game.world.platforms.find((p) => p.id === 'sh_1');
  assert.ok(sh1, 'sh_1 platform must exist');
  assert.equal(sh1.dip, 0, 'sh_1 should start undipped');

  // Drop Tore onto sh_1 (x=470..566, baseY=576)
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
  assert.equal(game.p.onFloor, true, 'Tore should stand on sh_1');
  assert.ok(maxDip > 8, `Expected sh_1 to dip downward (>8px), got maxDip=${maxDip.toFixed(2)}`);

  // Bounce shield b_pier (x=360..418, y=534, vy=-760)
  const bPier = game.world.bouncers.find((b) => b.id === 'b_pier');
  assert.ok(bPier, 'b_pier bouncer must exist');
  game.p.x = 372;
  game.p.y = bPier.y - PHYS.PH - 14;
  game.p.vx = 0;
  game.p.vy = 200;
  game.p.onFloor = false;

  let minVy = 0;
  for (let i = 0; i < 10; i++) {
    game.step(DT);
    if (game.p.vy < minVy) minVy = game.p.vy;
  }
  assert.ok(minVy < -700, `Expected b_pier to launch Tore with vy < -700, got minVy=${minVy.toFixed(2)}`);
  assert.ok(bPier.squash > 0, 'b_pier squash animation should trigger on bounce');
});

// 5. Zone 1 sail_crank lowers bridge_z1 (progress -> 1) so Tore crosses cleanly
runTest('5. Zone 1 sail_crank lowers bridge_z1 (progress -> 1) and Tore crosses cleanly', () => {
  const { game } = createPlayingGame();
  const bridge = game.world.platforms.find((p) => p.id === 'bridge_z1');
  assert.ok(bridge, 'bridge_z1 must exist');
  assert.equal(bridge.open, false);
  assert.equal(bridge.progress, 0);

  // Move Tore near sail_crank (x=1110, y=550)
  game.p.x = 1095;
  game.p.y = 550 - PHYS.PH;
  stepN(game, 2);
  assert.equal(game.target?.id, 'sail_crank', 'Target near crank should be sail_crank');

  game.pressLantern();
  assert.equal(game.solved.sail_crank, true);
  assert.equal(bridge.open, true);

  // Wait for drawbridge to lower fully (1 / 1.6 = 0.625s -> 45 frames is plenty)
  stepN(game, 45);
  assert.equal(bridge.progress, 1, `Expected bridge_z1.progress === 1, got ${bridge.progress}`);

  // Walk right cleanly across bridge_z1 (1200..1465) onto z1_east (1465..1660)
  game.input.right = true;
  let fellInWater = false;
  for (let i = 0; i < 120; i++) {
    game.step(DT);
    if (game.p.y > 550 - PHYS.PH + 4) fellInWater = true;
    if (game.p.x >= 1500) break;
  }
  game.input.right = false;
  assert.equal(fellInWater, false, 'Tore should not drop while crossing lowered bridge_z1');
  assert.ok(game.p.x >= 1500, `Expected Tore to reach z1_east (x>=1500), got x=${game.p.x.toFixed(1)}`);
  assert.equal(game.p.onFloor, true, 'Tore should be grounded on z1_east');
});

// 6. Zone 2 dash_shrine unlocks hasDash = true, and pressDash() smashes brittle_cave
runTest('6. Zone 2 dash_shrine unlocks hasDash & pressDash() smashes brittle_cave', () => {
  const { game } = createPlayingGame();
  const brittle = game.world.platforms.find((p) => p.id === 'brittle_cave');
  assert.ok(brittle, 'brittle_cave must exist');
  assert.equal(game.hasDash, false);
  assert.equal(brittle.broken, false);

  // Move Tore to dash_shrine (x=2745, y=1030) on z2_floor
  game.p.x = 2730;
  game.p.y = 1030 - PHYS.PH;
  game.p.face = 1;
  stepN(game, 2);
  assert.equal(game.target?.id, 'dash_shrine', 'Target should be dash_shrine');

  game.pressLantern();
  assert.equal(game.hasDash, true, 'dash_shrine should unlock hasDash');
  assert.equal(game.solved.dash_shrine, true);
  assert.ok(game.dialogue, 'dash_shrine should show unlock dialogue');

  // Dismiss dialogue so dash input executes
  game.pressLantern();
  assert.equal(game.dialogue, null, 'Dialogue should dismiss cleanly');

  // Position Tore right in front of brittle_cave (x=2855) facing right and Skjold-dash!
  game.p.x = 2790;
  game.p.y = 1030 - PHYS.PH;
  game.p.face = 1;
  game.pressDash();
  stepN(game, 20);

  assert.equal(brittle.broken, true, 'Skjold-dash must smash brittle_cave');
  assert.equal(game.solved.brittle_cave, true);
  assert.ok(game.p.x > 2855, `Tore should dash through broken brittle_cave, got x=${game.p.x.toFixed(1)}`);
});

// 7. Zone 3 wall-slide & wall-jump on z3_wall_l/z3_wall_r + 3 Runestones open gate_ting
runTest('7. Zone 3 wall-slide/wall-jump on z3_wall_l & z3_wall_r + 3 Runestones open gate_ting', () => {
  const { game } = createPlayingGame();
  game.hasDash = true;

  // Test wall-slide on z3_wall_l (x=3625..3663, y=270..470)
  game.p.x = 3666;
  game.p.y = 370;
  game.p.vx = 0;
  game.p.vy = 260;
  game.p.onFloor = false;
  game.input.left = true;
  stepN(game, 8);
  assert.equal(game.p.wallDir, -1, 'Tore should detect z3_wall_l (wallDir === -1)');
  assert.ok(
    game.p.vy <= PHYS.WALL_SLIDE_SPEED + 1,
    `Wall-slide should cap fall speed at ${PHYS.WALL_SLIDE_SPEED}, got vy=${game.p.vy.toFixed(2)}`
  );

  // Wall-jump off z3_wall_l toward z3_wall_r (x=3810..3848, y=290..540)
  game.input.left = false;
  game.input.right = true;
  game.pressJump();
  game.step(DT);
  assert.ok(game.p.vx > 300, `Wall-jump off z3_wall_l should push right (vx > 300), got vx=${game.p.vx.toFixed(1)}`);
  assert.ok(game.p.vy < -500, `Wall-jump off z3_wall_l should push up (vy < -500), got vy=${game.p.vy.toFixed(1)}`);

  // Continue across shaft until hitting z3_wall_r and sliding down it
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
  assert.equal(hitRightWall, true, 'Tore should reach z3_wall_r (wallDir === 1)');
  assert.equal(rightSlideCapped, true, 'Tore should wall-slide cleanly on z3_wall_r');

  // Wall-jump back left off z3_wall_r
  game.input.right = false;
  game.pressJump();
  game.step(DT);
  assert.ok(game.p.vx < -300, `Wall-jump off z3_wall_r should push left (vx < -300), got vx=${game.p.vx.toFixed(1)}`);
  assert.ok(game.p.vy < -500, `Wall-jump off z3_wall_r should push up (vy < -500), got vy=${game.p.vy.toFixed(1)}`);

  // Light all 3 Runestones (rune_1, rune_2, rune_3) and verify gate_ting opens
  const gate = game.world.platforms.find((p) => p.id === 'gate_ting');
  assert.ok(gate, 'gate_ting must exist');
  assert.equal(gate.open, false);
  assert.equal(gate.y, gate.restY);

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
    assert.equal(game.target?.id, rp.id, `Target should be ${rp.id}`);
    game.pressLantern();
    assert.equal(game.litRunes, idx + 1, `litRunes should be ${idx + 1}`);
    if (idx < 2) {
      assert.equal(gate.open, false, `gate_ting must stay closed with only ${idx + 1}/3 runes lit`);
    }
  });

  assert.equal(gate.open, true, 'gate_ting should open when all 3 Runestones are lit');
  assert.equal(game.solved.gate_ting, true);
  stepN(game, 75);
  assert.equal(gate.y, gate.openY, `gate_ting should finish rising to openY=${gate.openY}, got ${gate.y}`);
});

// 8. Zone 4 cracking storm slab shakes & drops after 0.72s and restores on respawn while preserving solved states
runTest('8. Zone 4 crack_1 shakes & drops after 0.72s; respawn restores solid & preserves solved state', () => {
  const { game } = createPlayingGame();
  // Establish solved progression & Zone 4 checkpoint
  game.hasDash = true;
  game.solved.gate_ting = true;
  game.checkpoint = { x: 4510 - PHYS.PW * 0.5, y: 500 - PHYS.PH - 2, id: 'varde_4' };

  const crack1 = game.world.platforms.find((p) => p.id === 'crack_1');
  assert.ok(crack1, 'crack_1 must exist');
  assert.equal(crack1.state, 'solid');

  // Drop Tore onto crack_1 (x=4900..5020, y=445)
  game.p.x = 4940;
  game.p.y = 445 - PHYS.PH - 8;
  game.p.vx = 0;
  game.p.vy = 150;
  game.p.onFloor = false;

  stepN(game, 4);
  assert.equal(crack1.state, 'shaking', 'Stepping on crack_1 should start shaking');
  assert.equal(game.p.onFloor, true, 'Tore should stand on crack_1 while shaking');

  // At ~0.50s (30 frames), slab should still be shaking
  stepN(game, 30);
  assert.equal(crack1.state, 'shaking', 'crack_1 should still be shaking before 0.72s');

  // After total > 0.72s (+20 frames -> ~0.83s), slab should drop to gone and Tore falls
  stepN(game, 20);
  assert.equal(crack1.state, 'gone', 'crack_1 should drop to state === "gone" after 0.72s');
  assert.equal(game.p.onFloor, false, 'Tore should fall once crack_1 drops');
  assert.ok(game.p.y > 445 - PHYS.PH, 'Tore should have fallen past crack_1 surface');

  // Respawn at checkpoint restores crack_1 cleanly while preserving solved states
  game.respawnAtCheckpoint(true);
  assert.equal(crack1.state, 'solid', 'respawnAtCheckpoint() must restore crack_1 to solid');
  assert.equal(crack1.timer, 0, 'respawnAtCheckpoint() must reset crack_1 timer to 0');
  assert.equal(game.hasDash, true, 'respawnAtCheckpoint() must preserve hasDash');
  assert.equal(game.solved.gate_ting, true, 'respawnAtCheckpoint() must preserve solved.gate_ting');
});

// 9. Zone 5 great_lur triggers strictly ONCE, enters finale mode, and resetFull() clears all state
runTest('9. Zone 5 great_lur triggers strictly ONCE -> finale mode -> resetFull() clears all state', () => {
  const { game } = createPlayingGame();
  // Set progression & read a fact stone first so resetFull() clears non-zero state
  game.hasDash = true;
  game.litRunes = 3;
  game.solved.gate_ting = true;

  // Read fact_5 (x=5955, y=380)
  game.p.x = 5940;
  game.p.y = 380 - PHYS.PH;
  stepN(game, 2);
  assert.equal(game.target?.id, 'fact_5', 'Target should be fact_5');
  game.pressLantern();
  assert.equal(game.getFactsReadCount(), 1, 'Reading fact_5 should increment getFactsReadCount() to 1');
  // Dismiss dialogue
  game.pressLantern();
  assert.equal(game.dialogue, null);

  // Approach great_lur (x=6225, y=380)
  game.p.x = 6210;
  game.p.y = 380 - PHYS.PH;
  stepN(game, 2);
  assert.equal(game.target?.id, 'great_lur', 'Target should be great_lur');

  // Blow the Great Lur twice in a row (and once more after a step)
  game.pressLantern();
  game.pressLantern();
  game.step(DT);
  game.pressLantern();

  assert.equal(game.finaleTriggered, true, 'finaleTriggered should be true');
  assert.equal(game.lurCount, 1, `great_lur must trigger strictly ONCE, got lurCount=${game.lurCount}`);

  // Step through 2.3s finale celebration timer -> mode becomes 'finale'
  stepN(game, 160);
  assert.equal(game.mode, 'finale', `Expected mode === 'finale', got '${game.mode}'`);

  // Full reset must clear all progression & state
  game.resetFull();
  assert.equal(game.mode, 'title');
  assert.equal(game.hasDash, false);
  assert.equal(game.litRunes, 0);
  assert.equal(game.finaleTriggered, false);
  assert.equal(game.lurCount, 0);
  assert.equal(game.getFactsReadCount(), 0);
  assert.equal(Object.keys(game.solved).length, 0);
});

// 10. Pause freezes physics; clearInputs() zeroes stuck movement
runTest('10. Pause freezes physics & clearInputs() zeroes stuck movement', () => {
  const { game } = createPlayingGame();

  // Test clearInputs() zeroes stuck movement inputs and decelerates player to rest
  game.input.right = true;
  game.input.jumpHeld = true;
  stepN(game, 15);
  assert.ok(game.p.vx > 150, 'Tore should be running right before clearInputs()');

  game.clearInputs();
  assert.equal(game.input.left, false);
  assert.equal(game.input.right, false);
  assert.equal(game.input.jumpHeld, false);

  stepN(game, 30);
  assert.equal(game.p.vx, 0, 'After clearInputs() and stepping, grounded velocity must decelerate cleanly to 0');

  // Test togglePause() freezes physics mid-jump
  game.input.right = true;
  game.pressJump();
  stepN(game, 6);
  assert.ok(game.p.vx > 0 && game.p.vy < 0, 'Tore should be mid-jump with non-zero velocity');

  game.togglePause();
  assert.equal(game.mode, 'pause');
  assert.equal(game.input.right, false, 'togglePause() should also clear held inputs');
  const snap = { x: game.p.x, y: game.p.y, vx: game.p.vx, vy: game.p.vy };

  stepN(game, 60);
  assert.deepEqual(
    { x: game.p.x, y: game.p.y, vx: game.p.vx, vy: game.p.vy },
    snap,
    'Physics state (x, y, vx, vy) must stay completely frozen while paused'
  );

  // Unpausing resumes physics cleanly
  game.togglePause();
  assert.equal(game.mode, 'play');
  stepN(game, 10);
  assert.notEqual(game.p.y, snap.y, 'Physics must resume moving after unpausing');
});

// 11. Sanity check on world metadata & zone transitions
runTest('11. World metadata & teleportToZone() invariants', () => {
  assert.equal(ZONES.length, 5, 'World must have exactly 5 zones');
  assert.ok(WORLD.width > 6000 && WORLD.waterY > 500);
  const { game } = createPlayingGame();
  game.teleportToZone('storm');
  assert.equal(game.zone.id, 'storm');
  assert.equal(game.hasDash, true, 'Teleporting to Zone 4 should grant Skjold-dash');
  assert.equal(game.mode, 'play');
});

console.log(`\nSummary: ${passed} passed, ${failed} failed (total ${passed + failed})`);
if (failed > 0) process.exit(1);

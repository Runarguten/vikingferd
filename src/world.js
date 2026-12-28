/**
 * Interconnected 5-zone Norse Viking world definition for Vikingferd (v2).
 * Every coordinate is hand-verified against jump reach (248px), Wind-Leap double-jump,
 * pogo bounce reach, bounce shield reach (328px), wall-jump height, and Skjold-Dash (~365px).
 * International English edition with expressive multi-line NPCs, Spirit Lantern pogo crystals,
 * thorn/ice hazards, 4 distinct Draugr/Storm enemies, and Zone 5 Boss Jarl Skallagrim.
 */

export const WORLD = {
  width: 6560,
  height: 1220,
  waterY: 642,
  caveWaterY: 1018,
};

export const ZONES = [
  {
    id: 'brygge',
    name: '1 · Viking Harbor & Boathouse',
    shortName: 'Viking Harbor',
    x0: 0, x1: 1650, y0: 0, y1: 720,
    spawn: { x: 135, y: 506 },
    palette: {
      skyTop: '#244b7a',
      skyMid: '#5a8bbd',
      skyLow: '#f6b779',
      horizon: '#ffe1a6',
      mountainFar: '#325478',
      mountainNear: '#213a56',
      waterTop: '#1d8ba8',
      waterDeep: '#0d4761',
      darkness: 0.0,
    },
  },
  {
    id: 'hola',
    name: '2 · The Sunken Longship Cave',
    shortName: 'Longship Cave',
    x0: 1520, x1: 3060, y0: 680, y1: 1220,
    spawn: { x: 1710, y: 970 },
    palette: {
      skyTop: '#0b1824',
      skyMid: '#122738',
      skyLow: '#173848',
      horizon: '#205261',
      mountainFar: '#0d202e',
      mountainNear: '#091622',
      waterTop: '#166b7d',
      waterDeep: '#072a38',
      darkness: 0.62,
    },
  },
  {
    id: 'tingplass',
    name: '3 · The Thingstead & Runestones',
    shortName: 'Thingstead',
    x0: 2980, x1: 4440, y0: 0, y1: 720,
    spawn: { x: 3130, y: 486 },
    palette: {
      skyTop: '#1c4452',
      skyMid: '#3a7a78',
      skyLow: '#8ec7a8',
      horizon: '#d8f0c8',
      mountainFar: '#234c4f',
      mountainNear: '#17373a',
      waterTop: '#1b7a78',
      waterDeep: '#0d3f44',
      darkness: 0.08,
    },
  },
  {
    id: 'storm',
    name: '4 · Thunderclouds & Serpent Strait',
    shortName: 'Serpent Strait',
    x0: 4440, x1: 5680, y0: 0, y1: 760,
    spawn: { x: 4510, y: 446 },
    palette: {
      skyTop: '#191736',
      skyMid: '#342c64',
      skyLow: '#6e4c85',
      horizon: '#c27c92',
      mountainFar: '#26204a',
      mountainNear: '#191536',
      waterTop: '#175e6b',
      waterDeep: '#092a38',
      darkness: 0.28,
    },
  },
  {
    id: 'gildehall',
    name: '5 · The Great Mead Hall',
    shortName: 'Great Mead Hall',
    x0: 5680, x1: 6560, y0: 0, y1: 720,
    spawn: { x: 5720, y: 326 },
    palette: {
      skyTop: '#0b132b',
      skyMid: '#162749',
      skyLow: '#2b4368',
      horizon: '#617a91',
      mountainFar: '#121f3a',
      mountainNear: '#0b1428',
      waterTop: '#143c5c',
      waterDeep: '#071c30',
      darkness: 0.16,
    },
  },
];

function makeEnemy({
  id, type, name, zone, x, y, w, h,
  patrolMin, patrolMax, hp, face = -1,
  shielded = false, shardDrop = 3,
}) {
  return {
    id,
    type,
    name,
    zone,
    x,
    y,
    w,
    h,
    spawnX: x,
    spawnY: y,
    homeY: y,
    patrolMin,
    patrolMax,
    vx: 0,
    vy: 0,
    face,
    hp,
    maxHp: hp,
    alive: true,
    state: 'patrol', // 'patrol' | 'telegraph' | 'attack' | 'recover' | 'stunned'
    stateTimer: 0,
    attackCd: 0.8,
    hitFlash: 0,
    stunTimer: 0,
    clankTimer: 0,
    animPhase: (x * 0.037) % (Math.PI * 2),
    shielded,
    shardDrop,
    targetX: x,
    targetY: y,
  };
}

export function createEnemiesData() {
  return [
    // --- ZONE 1: Viking Harbor ---
    makeEnemy({
      id: 'en_z1_crawler1',
      type: 'crawler',
      name: 'Draugr Skitterer',
      zone: 'brygge',
      x: 1005,
      y: 550 - 28,
      w: 36,
      h: 28,
      patrolMin: 955,
      patrolMax: 1055,
      hp: 2,
      face: -1,
      shardDrop: 3,
    }),
    makeEnemy({
      id: 'en_z1_crawler2',
      type: 'crawler',
      name: 'Draugr Skitterer',
      zone: 'brygge',
      x: 2080,
      y: 550 - 28,
      w: 36,
      h: 28,
      patrolMin: 1960,
      patrolMax: 2180,
      hp: 2,
      face: -1,
      shardDrop: 3,
    }),

    // --- ZONE 2: The Sunken Longship Cave ---
    makeEnemy({
      id: 'en_z2_crawler1',
      type: 'crawler',
      name: 'Draugr Skitterer',
      zone: 'hola',
      x: 1855,
      y: 1030 - 28,
      w: 36,
      h: 28,
      patrolMin: 1810,
      patrolMax: 1915,
      hp: 2,
      face: -1,
      shardDrop: 3,
    }),
    makeEnemy({
      id: 'en_z2_raven1',
      type: 'raven',
      name: 'Shadow Raven',
      zone: 'hola',
      x: 2290,
      y: 805,
      w: 38,
      h: 30,
      patrolMin: 2150,
      patrolMax: 2430,
      hp: 2,
      face: -1,
      shardDrop: 3,
    }),
    makeEnemy({
      id: 'en_z2_brute1',
      type: 'brute',
      name: 'Shield Draugr',
      zone: 'hola',
      x: 2565,
      y: 1030 - 56,
      w: 44,
      h: 56,
      patrolMin: 2515,
      patrolMax: 2675,
      hp: 4,
      face: -1,
      shielded: true,
      shardDrop: 5,
    }),

    // --- ZONE 3: The Thingstead & Runestones ---
    makeEnemy({
      id: 'en_z3_crawler1',
      type: 'crawler',
      name: 'Draugr Skitterer',
      zone: 'tingplass',
      x: 3475,
      y: 540 - 28,
      w: 36,
      h: 28,
      patrolMin: 3430,
      patrolMax: 3550,
      hp: 2,
      face: -1,
      shardDrop: 3,
    }),
    makeEnemy({
      id: 'en_z3_raven1',
      type: 'raven',
      name: 'Shadow Raven',
      zone: 'tingplass',
      x: 3735,
      y: 228,
      w: 38,
      h: 30,
      patrolMin: 3600,
      patrolMax: 3865,
      hp: 2,
      face: -1,
      shardDrop: 3,
    }),
    makeEnemy({
      id: 'en_z3_brute1',
      type: 'brute',
      name: 'Shield Draugr',
      zone: 'tingplass',
      x: 3720,
      y: 540 - 56,
      w: 44,
      h: 56,
      patrolMin: 3665,
      patrolMax: 3792,
      hp: 4,
      face: -1,
      shielded: true,
      shardDrop: 5,
    }),
    makeEnemy({
      id: 'en_z3_brute2',
      type: 'brute',
      name: 'Shield Draugr',
      zone: 'tingplass',
      x: 4130,
      y: 540 - 56,
      w: 44,
      h: 56,
      patrolMin: 4075,
      patrolMax: 4195,
      hp: 4,
      face: -1,
      shielded: true,
      shardDrop: 5,
    }),

    // --- ZONE 4: Thunderclouds & Serpent Strait ---
    makeEnemy({
      id: 'en_z4_jelly1',
      type: 'jelly',
      name: 'Storm Wisp',
      zone: 'storm',
      x: 4845,
      y: 432,
      w: 36,
      h: 36,
      patrolMin: 4815,
      patrolMax: 4880,
      hp: 2,
      face: -1,
      shardDrop: 3,
    }),
    makeEnemy({
      id: 'en_z4_jelly2',
      type: 'jelly',
      name: 'Storm Wisp',
      zone: 'storm',
      x: 5055,
      y: 382,
      w: 36,
      h: 36,
      patrolMin: 5025,
      patrolMax: 5092,
      hp: 2,
      face: -1,
      shardDrop: 3,
    }),
    makeEnemy({
      id: 'en_z4_raven1',
      type: 'raven',
      name: 'Shadow Raven',
      zone: 'storm',
      x: 5215,
      y: 288,
      w: 38,
      h: 30,
      patrolMin: 5115,
      patrolMax: 5340,
      hp: 2,
      face: -1,
      shardDrop: 3,
    }),
    makeEnemy({
      id: 'en_z4_jelly3',
      type: 'jelly',
      name: 'Storm Wisp',
      zone: 'storm',
      x: 5588,
      y: 348,
      w: 36,
      h: 36,
      patrolMin: 5555,
      patrolMax: 5628,
      hp: 2,
      face: -1,
      shardDrop: 4,
    }),
  ];
}

export function createBossData() {
  return {
    id: 'boss_skallagrim',
    name: 'Jarl Skallagrim',
    title: 'The Storm Draugr',
    zone: 'gildehall',
    active: false,
    defeated: false,
    phase: 1,
    x: 6260,
    y: 380 - 86,
    spawnX: 6260,
    spawnY: 380 - 86,
    w: 64,
    h: 86,
    floorY: 380,
    arenaTriggerX: 5856,
    arenaMinX: 5862,
    arenaMaxX: 6448,
    vx: 0,
    vy: 0,
    face: -1,
    hp: 18,
    maxHp: 18,
    state: 'idle', // 'idle' | 'intro' | 'stalk' | 'telegraph' | 'leap_slam' | 'charge' | 'storm_call' | 'recover' | 'defeated'
    nextAttack: null, // 'leap_slam' | 'charge' | 'storm_call'
    stateTimer: 0,
    hitFlash: 0,
    phaseFlash: 0,
    attackIndex: 0,
    animPhase: 0,
    onFloor: true,
    didSlam: false,
    stormBoltsSpawned: false,
  };
}

export function createWorldData() {
  // Static & dynamic platforms (top-left x, y, w, h, kind)
  const platforms = [
    // --- ZONE 1: Viking Harbor & Boathouse ---
    { id: 'z1_start', x: 0, y: 560, w: 430, h: 160, kind: 'pier', grass: true },
    { id: 'z1_wall_l', x: -40, y: 0, w: 40, h: 720, kind: 'stone' },
    // High boathouse roof for secret Viking Lore 1
    { id: 'z1_roof', x: 90, y: 390, w: 195, h: 26, kind: 'timber', oneWay: true },
    // Floating dip-shields across harbor water
    { id: 'sh_1', x: 470, y: 576, w: 96, h: 24, kind: 'shield_dip', baseY: 576, dip: 0, dipVel: 0 },
    { id: 'sh_2', x: 615, y: 564, w: 96, h: 24, kind: 'shield_dip', baseY: 564, dip: 0, dipVel: 0 },
    { id: 'sh_3', x: 760, y: 554, w: 96, h: 24, kind: 'shield_dip', baseY: 554, dip: 0, dipVel: 0 },
    // Mid pier with smiling dragon-prow longship & sail crank
    { id: 'z1_mid', x: 895, y: 550, w: 305, h: 170, kind: 'pier' },
    // Drawbridge lowered when sail crank is activated
    { id: 'bridge_z1', x: 1200, y: 550, w: 265, h: 24, kind: 'drawbridge', open: false, progress: 0 },
    // East harbor cliff & cave shaft top (Astrid stands here)
    { id: 'z1_east', x: 1465, y: 550, w: 195, h: 170, kind: 'cliff', grass: true },
    // Stepping ledges descending safely into Zone 2 sea cave
    { id: 'shaft_1', x: 1650, y: 675, w: 120, h: 22, kind: 'timber', oneWay: true },
    { id: 'shaft_2', x: 1580, y: 800, w: 125, h: 22, kind: 'timber', oneWay: true },
    { id: 'shaft_3', x: 1655, y: 920, w: 125, h: 22, kind: 'timber', oneWay: true },
    // Shaft walls framing Zone 2 cave ceiling & left side
    { id: 'cave_wall_l', x: 1500, y: 660, w: 70, h: 560, kind: 'cave_stone' },
    { id: 'cave_ceil_1', x: 1805, y: 550, w: 1185, h: 180, kind: 'cave_stone' },
    // Upper cliff walkway over cave (shortcut sealed by brittle wall until Skjold-Dash)
    { id: 'z1_top_short', x: 1805, y: 550, w: 1185, h: 36, kind: 'cliff', grass: true },

    // --- ZONE 2: The Sunken Longship Cave ---
    { id: 'z2_floor', x: 1560, y: 1030, w: 1520, h: 190, kind: 'cave_floor' },
    // Sunken longship deck ledges & upper Lore 2 alcove
    { id: 'z2_rib_1', x: 1870, y: 950, w: 130, h: 22, kind: 'timber', oneWay: true },
    { id: 'z2_shelf', x: 2350, y: 830, w: 300, h: 26, kind: 'cave_stone', oneWay: true },
    // Brittle driftwood barrier right of the Skjold-Dash shrine
    { id: 'brittle_cave', x: 2855, y: 880, w: 34, h: 150, kind: 'brittle', broken: false },
    // Brittle shortcut barrier on upper cliff (can be smashed from Zone 3 side for fast loop)
    { id: 'brittle_top', x: 2955, y: 420, w: 34, h: 130, kind: 'brittle', broken: false },
    // East exit chimney walls & ledges climbing out of Zone 2 up to Zone 3
    { id: 'cave_wall_r', x: 3060, y: 540, w: 60, h: 680, kind: 'cave_stone' },
    { id: 'chim_1', x: 2925, y: 920, w: 115, h: 22, kind: 'timber', oneWay: true },
    { id: 'chim_2', x: 2955, y: 805, w: 105, h: 22, kind: 'timber', oneWay: true },
    { id: 'chim_3', x: 2925, y: 690, w: 115, h: 22, kind: 'timber', oneWay: true },
    { id: 'chim_4', x: 2960, y: 585, w: 110, h: 22, kind: 'timber', oneWay: true },

    // --- ZONE 3: The Thingstead & Runestones ---
    { id: 'z3_ground_1', x: 2980, y: 540, w: 860, h: 190, kind: 'cliff', grass: true },
    // Mossy runestone ledges & vertical wall-jump chimney
    { id: 'z3_tier_1', x: 3430, y: 455, w: 155, h: 24, kind: 'stone', oneWay: true, grass: true },
    { id: 'z3_wall_l', x: 3625, y: 270, w: 38, h: 200, kind: 'stone' },
    { id: 'z3_wall_r', x: 3810, y: 290, w: 38, h: 250, kind: 'stone' },
    { id: 'z3_top_rune2', x: 3663, y: 315, w: 147, h: 24, kind: 'stone', oneWay: true, grass: true },
    { id: 'z3_fact3_ledge', x: 3435, y: 265, w: 185, h: 24, kind: 'timber', oneWay: true },
    // Ravine bridged by Skjold-Dash or pogo crystal to Rune 3 + east meadow to Bjarne & Thingstead Gate
    { id: 'z3_island', x: 3985, y: 425, w: 165, h: 28, kind: 'stone', grass: true },
    { id: 'z3_ground_2', x: 4050, y: 540, w: 410, h: 190, kind: 'cliff', grass: true },
    // Mossy stone gate (opened when all 3 Runestones awaken and Bjarne butts it)
    { id: 'gate_ting', x: 4330, y: 395, w: 42, h: 145, kind: 'gate', open: false, openY: 230, restY: 395 },

    // --- ZONE 4: Thunderclouds & Serpent Strait ---
    { id: 'z4_entry', x: 4440, y: 500, w: 205, h: 220, kind: 'cliff', grass: true },
    // Cracking storm-slate slabs over Midgard-Morten's strait
    { id: 'crack_1', x: 4900, y: 445, w: 120, h: 26, kind: 'cracking', state: 'solid', timer: 0 },
    { id: 'crack_2', x: 5095, y: 420, w: 120, h: 26, kind: 'cracking', state: 'solid', timer: 0 },
    // High mast-top secret platform for Lore Stone 4
    { id: 'z4_mast_top', x: 4950, y: 280, w: 165, h: 22, kind: 'timber', oneWay: true },
    // Stepping storm rock after bounce cloud 2 -> Skjold-Dash or pogo across to Great Mead Hall
    { id: 'z4_rock', x: 5400, y: 395, w: 115, h: 28, kind: 'stone' },

    // --- ZONE 5: The Great Mead Hall (Boss Arena & Finale) ---
    { id: 'z5_hall', x: 5680, y: 380, w: 880, h: 340, kind: 'hall_floor' },
    // Glowing rune barrier sealing the hall entrance during Jarl Skallagrim's fight
    { id: 'boss_barrier', x: 5820, y: 60, w: 26, h: 320, kind: 'boss_barrier', active: false },
    { id: 'z5_wall_r', x: 6530, y: 0, w: 50, h: 720, kind: 'stone' },
  ];

  // Springy bouncy Viking shields / sea buoys / storm clouds
  const bouncers = [
    { id: 'b_pier', x: 360, y: 534, w: 58, h: 26, style: 'shield', vy: -760, squash: 0 },
    { id: 'b_cave1', x: 2035, y: 972, w: 64, h: 26, style: 'buoy', vy: -740, squash: 0 },
    { id: 'b_cave2', x: 2215, y: 892, w: 64, h: 26, style: 'buoy', vy: -720, squash: 0 },
    { id: 'b_chim', x: 2910, y: 996, w: 62, h: 26, style: 'buoy', vy: -770, squash: 0 },
    { id: 'b_ting', x: 3565, y: 512, w: 58, h: 26, style: 'shield', vy: -780, squash: 0 },
    { id: 'b_cloud1', x: 4725, y: 488, w: 94, h: 30, style: 'cloud', vy: -780, squash: 0 },
    { id: 'b_cloud_hi', x: 4820, y: 360, w: 82, h: 28, style: 'cloud', vy: -720, squash: 0 },
    { id: 'b_cloud2', x: 5265, y: 430, w: 94, h: 30, style: 'cloud', vy: -790, squash: 0 },
  ];

  // Ori-style hanging Spirit Lantern Crystals (downward-slash pogo anchors!)
  const pogoNodes = [
    { id: 'pogo_z1_roof', x: 325, y: 445, r: 24, hitTimer: 0, orbCd: 0, glowPhase: 0.4, zone: 'brygge' },
    { id: 'pogo_z1_harbor', x: 690, y: 488, r: 24, hitTimer: 0, orbCd: 0, glowPhase: 1.5, zone: 'brygge' },
    { id: 'pogo_z2_wreck', x: 2150, y: 840, r: 24, hitTimer: 0, orbCd: 0, glowPhase: 2.3, zone: 'hola' },
    { id: 'pogo_z2_shrine', x: 2645, y: 920, r: 24, hitTimer: 0, orbCd: 0, glowPhase: 3.1, zone: 'hola' },
    { id: 'pogo_z3_ravine', x: 3910, y: 405, r: 24, hitTimer: 0, orbCd: 0, glowPhase: 4.0, zone: 'tingplass' },
    { id: 'pogo_z4_strait1', x: 4835, y: 425, r: 24, hitTimer: 0, orbCd: 0, glowPhase: 4.8, zone: 'storm' },
    { id: 'pogo_z4_mast', x: 5055, y: 345, r: 24, hitTimer: 0, orbCd: 0, glowPhase: 5.4, zone: 'storm' },
    { id: 'pogo_z4_final', x: 5575, y: 345, r: 24, hitTimer: 0, orbCd: 0, glowPhase: 6.1, zone: 'storm' },
  ];

  // Clearly telegraphed fjord-thorn & cave ice-spike beds (1 damage on touch, pogo-bounceable!)
  const hazards = [
    { id: 'haz_z1_upper', x: 2280, y: 532, w: 64, h: 18, kind: 'thorns', zone: 'brygge' },
    { id: 'haz_z2_ice1', x: 1968, y: 1012, w: 60, h: 18, kind: 'ice_spikes', zone: 'hola' },
    { id: 'haz_z2_ice2', x: 2350, y: 1012, w: 70, h: 18, kind: 'ice_spikes', zone: 'hola' },
    { id: 'haz_z3_thorns1', x: 3370, y: 522, w: 58, h: 18, kind: 'thorns', zone: 'tingplass' },
    { id: 'haz_z4_thorns', x: 4582, y: 482, w: 50, h: 18, kind: 'thorns', zone: 'storm' },
  ];

  // Stone cairn bonfire checkpoints (Vardes — restore full HP when lit or rested at!)
  const vardes = [
    { id: 'varde_1', x: 135, y: 560, lit: true, zone: 'brygge' },
    { id: 'varde_2', x: 1710, y: 1030, lit: false, zone: 'hola' },
    { id: 'varde_3', x: 3130, y: 540, lit: false, zone: 'tingplass' },
    { id: 'varde_4', x: 4510, y: 500, lit: false, zone: 'storm' },
    { id: 'varde_5', x: 5735, y: 380, lit: false, zone: 'gildehall' },
  ];

  // Contextual interactables: 4 expressive multi-line NPCs, crank, shrine, 3 runestones, 5 Viking lore stones, Great Lur
  const interactables = [
    {
      id: 'npc_gyda',
      type: 'npc',
      npcKind: 'hen',
      voice: 'hen',
      x: 285,
      y: 560,
      r: 84,
      name: 'Gyda the Seer Hen',
      prompt: 'Talk to Gyda',
      ambientBubble: 'Bawk! No horns on helmets!',
      ambientAlpha: 0,
      ambientChirpCd: 0,
      lines: [
        {
          speaker: 'Gyda the Seer Hen',
          portrait: 'hen',
          voice: 'hen',
          mood: 'excited',
          text: 'Bawk! Hear me, little Viking! Real Norse helmets NEVER had horns — an enemy axe would catch right on them!',
        },
        {
          speaker: 'Tore',
          portrait: 'hero',
          voice: 'hero',
          mood: 'happy',
          text: 'Good thing my iron nasal helm is smooth! Wait... how does a harbor hen know Viking history?',
        },
        {
          speaker: 'Gyda the Seer Hen',
          portrait: 'hen',
          voice: 'hen',
          mood: 'smug',
          text: 'I pecked runes off Odin’s porch! Now leap the bobbing shields, Wind-Leap high, slash any Draugr, and hoist the longship sail!',
        },
      ],
    },
    {
      id: 'sail_crank',
      type: 'crank',
      x: 1110,
      y: 550,
      r: 86,
      prompt: 'Hoist Sail & Lower Bridge',
      triggered: false,
    },
    {
      id: 'npc_astrid',
      type: 'npc',
      npcKind: 'smith',
      voice: 'smith',
      x: 1515,
      y: 550,
      r: 86,
      name: 'Astrid the Shieldsmith',
      prompt: 'Talk to Astrid',
      ambientBubble: 'Down-slash to pogo!',
      ambientAlpha: 0,
      ambientChirpCd: 0,
      lines: [
        {
          speaker: 'Astrid the Shieldsmith',
          portrait: 'smith',
          voice: 'smith',
          mood: 'warm',
          text: 'Well met, young Tore! Below this cliff yawns the Sunken Longship Cave — dark, briny, and stirring with Draugr.',
        },
        {
          speaker: 'Astrid the Shieldsmith',
          portrait: 'smith',
          voice: 'smith',
          mood: 'fierce',
          text: 'Remember your blade craft: strike DOWNWARD in mid-air to pogo-bounce off foes, jagged thorns, and hanging Spirit Crystals!',
        },
        {
          speaker: 'Tore',
          portrait: 'hero',
          voice: 'hero',
          mood: 'determined',
          text: 'Down-slash to bounce, gather Spirit Shards, and mend wounds with Rune-Spirit. Ready as steel!',
        },
        {
          speaker: 'Astrid the Shieldsmith',
          portrait: 'smith',
          voice: 'smith',
          mood: 'warm',
          text: 'Find the Wind-Shield Shrine deep inside. Its Skjold-Dash smashes rotted walls and zips clean behind Shield Draugr!',
        },
      ],
    },
    {
      id: 'dash_shrine',
      type: 'shrine',
      x: 2745,
      y: 1030,
      r: 90,
      prompt: 'Awaken Skjold-Dash Rune',
      triggered: false,
    },
    {
      id: 'npc_eirik',
      type: 'npc',
      npcKind: 'skald',
      voice: 'skald',
      x: 3270,
      y: 540,
      r: 88,
      name: 'Eirik the Skald',
      prompt: 'Talk to Eirik',
      ambientBubble: 'O! Three Runestones sleep!',
      ambientAlpha: 0,
      ambientChirpCd: 0,
      lines: [
        {
          speaker: 'Eirik the Skald',
          portrait: 'skald',
          voice: 'skald',
          mood: 'dramatic',
          text: 'HARK! A warrior rises from the sea cave, crimson cloak snapping like an epic saga in the northern gale!',
        },
        {
          speaker: 'Eirik the Skald',
          portrait: 'skald',
          voice: 'skald',
          mood: 'worried',
          text: 'Stubborn Bjarne the Goat guards the Thingstead Gate ahead, refusing to budge until all THREE Runestones blaze with golden light.',
        },
        {
          speaker: 'Tore',
          portrait: 'hero',
          voice: 'hero',
          mood: 'happy',
          text: 'Wall-jump up the cliff chimney, Skjold-Dash the ravine, and outsmart the Shield Draugr?',
        },
        {
          speaker: 'Eirik the Skald',
          portrait: 'skald',
          voice: 'skald',
          mood: 'excited',
          text: 'YES! Pogo over their iron shields or dash behind their backs — I shall sing twelve verses of your daring leaps!',
        },
      ],
    },
    { id: 'rune_1', type: 'runestone', x: 3505, y: 455, r: 80, prompt: 'Ignite Runestone (1/3)', lit: false, glyph: 'ᚠ' },
    { id: 'rune_2', type: 'runestone', x: 3735, y: 315, r: 80, prompt: 'Ignite Runestone (2/3)', lit: false, glyph: 'ᚢ' },
    { id: 'rune_3', type: 'runestone', x: 4065, y: 425, r: 80, prompt: 'Ignite Runestone (3/3)', lit: false, glyph: 'ᚦ' },
    {
      id: 'npc_bjarne',
      type: 'npc',
      npcKind: 'goat',
      voice: 'goat',
      x: 4235,
      y: 540,
      r: 90,
      name: 'Bjarne the Goat',
      prompt: 'Talk to Bjarne',
      ambientBubble: 'BAAA! Light all 3 Runes!',
      solvedAmbientBubble: 'BAAA! Gate is open, onward!',
      ambientAlpha: 0,
      ambientChirpCd: 0,
      lines: [
        {
          speaker: 'Bjarne the Goat',
          portrait: 'goat',
          voice: 'goat',
          mood: 'grumpy',
          text: 'BAAA! Not one hoof-step past this gate until all three Runestones blaze across the Thingstead!',
        },
        {
          speaker: 'Tore',
          portrait: 'hero',
          voice: 'hero',
          mood: 'happy',
          text: 'Hold your horns, Bjarne — Snute and I are waking them right now!',
        },
      ],
      solvedLines: [
        {
          speaker: 'Bjarne the Goat',
          portrait: 'goat',
          voice: 'goat',
          mood: 'excited',
          text: 'BAAA! Now THAT is proper Viking thunder! I headbutted the Thingstead Gate wide open for you!',
        },
        {
          speaker: 'Bjarne the Goat',
          portrait: 'goat',
          voice: 'goat',
          mood: 'smug',
          text: 'Bounce across the Storm Wisps and thunderclouds over Serpent Strait — and give Jarl Skallagrim a pogo-bonk from me!',
        },
      ],
    },
    {
      id: 'great_lur',
      type: 'lur',
      x: 6225,
      y: 380,
      r: 105,
      prompt: 'Sound the Great Bronze Lur',
      lockedPrompt: 'Defeat Jarl Skallagrim First!',
      triggered: false,
    },

    // 5 Optional witty & historically accurate Viking-age Lore Stones (also glowing lore crystals!)
    {
      id: 'fact_1',
      type: 'fact',
      x: 185,
      y: 390,
      r: 74,
      read: false,
      crystalHit: false,
      title: 'Viking Lore 1/5 · Saturday Bath!',
      prompt: 'Read Lore Stone',
      text: 'Did you know Vikings were surprisingly meticulous about grooming? They bathed every Saturday — the Old Norse word "laugardagr" literally means "washing day"!',
    },
    {
      id: 'fact_2',
      type: 'fact',
      x: 2500,
      y: 830,
      r: 74,
      read: false,
      crystalHit: false,
      title: 'Viking Lore 2/5 · The Sunstone',
      prompt: 'Read Lore Stone',
      text: 'Lost in thick Arctic fog? Norse navigators used a transparent calcite crystal called a "sólarsteinn" (sunstone) to polarize skylight and pinpoint the hidden sun!',
    },
    {
      id: 'fact_3',
      type: 'fact',
      x: 3525,
      y: 265,
      r: 74,
      read: false,
      crystalHit: false,
      title: 'Viking Lore 3/5 · Wind-Eye',
      prompt: 'Read Lore Stone',
      text: 'The English word "window" comes straight from Old Norse "vindauga" — literally a "wind-eye" opening in a longhouse roof to let hearth smoke out and fresh air in!',
    },
    {
      id: 'fact_4',
      type: 'fact',
      x: 5030,
      y: 280,
      r: 74,
      read: false,
      crystalHit: false,
      title: 'Viking Lore 4/5 · Bluetooth!',
      prompt: 'Read Lore Stone',
      text: 'King Harald Bluetooth still lives in your pocket! The Bluetooth emblem merges his Viking rune initials — H (ᚼ) and B (ᛒ) — stacked right on top of each other!',
    },
    {
      id: 'fact_5',
      type: 'fact',
      x: 5790,
      y: 380,
      r: 74,
      read: false,
      crystalHit: false,
      title: 'Viking Lore 5/5 · Vinland',
      prompt: 'Read Lore Stone',
      text: 'Around the year 1000, Leif Erikson and his crew sailed across the Atlantic to North America — naming it Vinland — nearly 500 years before Columbus!',
    },
  ];

  // Scenic swaying grass blades
  const grass = [];
  for (const p of platforms) {
    if (!p.grass) continue;
    const count = Math.floor(p.w / 28);
    for (let i = 1; i < count; i++) {
      grass.push({
        x: p.x + i * 28 + ((i * 17) % 11) - 5,
        y: p.y,
        h: 10 + ((i * 13) % 9),
        bend: 0,
        vel: 0,
      });
    }
  }

  const enemies = createEnemiesData();
  const boss = createBossData();
  const projectiles = [];

  return {
    platforms,
    bouncers,
    pogoNodes,
    hazards,
    vardes,
    interactables,
    grass,
    enemies,
    boss,
    projectiles,
  };
}

export function getZoneAt(x, y) {
  if (y > 690 && x >= 1500 && x <= 3120) return ZONES[1];
  for (const z of ZONES) {
    if (z.id === 'hola') continue;
    if (x >= z.x0 && x < z.x1) return z;
  }
  return x >= 5680 ? ZONES[4] : ZONES[0];
}

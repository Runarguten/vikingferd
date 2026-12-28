/**
 * Interconnected 5-zone Norwegian Viking world definition for Vikingferd.
 * Every coordinate is hand-verified against jump reach (248px), bounce reach (328px),
 * wall-jump height, and Skjold-dash reach (~365px).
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
    name: '1 · Vikingbryggja og Naustet',
    shortName: 'Vikingbryggja',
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
    name: '2 · Den sokne langskipshola',
    shortName: 'Langskipshola',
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
    name: '3 · Tingplassen og Runesteinane',
    shortName: 'Tingplassen',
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
    name: '4 · Tordenskyene og Sjøormsundet',
    shortName: 'Tordenskyene',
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
    name: '5 · Gildehallen på Høgda',
    shortName: 'Gildehallen',
    x0: 5680, x1: 6560, y0: 0, y1: 720,
    spawn: { x: 5765, y: 326 },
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

export function createWorldData() {
  // Static & dynamic platforms (top-left x, y, w, h, kind)
  const platforms = [
    // --- ZONE 1: Vikingbryggja og Naustet ---
    { id: 'z1_start', x: 0, y: 560, w: 430, h: 160, kind: 'pier', grass: true },
    { id: 'z1_wall_l', x: -40, y: 0, w: 40, h: 720, kind: 'stone' },
    // High boathouse roof for secret Viking Fact 1
    { id: 'z1_roof', x: 90, y: 390, w: 195, h: 26, kind: 'timber', oneWay: true },
    // Floating dip-shields across harbor water!
    { id: 'sh_1', x: 470, y: 576, w: 96, h: 24, kind: 'shield_dip', baseY: 576, dip: 0, dipVel: 0 },
    { id: 'sh_2', x: 615, y: 564, w: 96, h: 24, kind: 'shield_dip', baseY: 564, dip: 0, dipVel: 0 },
    { id: 'sh_3', x: 760, y: 554, w: 96, h: 24, kind: 'shield_dip', baseY: 554, dip: 0, dipVel: 0 },
    // Mid pier with smiling dragon-prow longship & sail crank
    { id: 'z1_mid', x: 895, y: 550, w: 305, h: 170, kind: 'pier' },
    // Drawbridge lowered when sail crank is activated!
    { id: 'bridge_z1', x: 1200, y: 550, w: 265, h: 24, kind: 'drawbridge', open: false, progress: 0 },
    // East harbor cliff & cave shaft top
    { id: 'z1_east', x: 1465, y: 550, w: 195, h: 170, kind: 'cliff', grass: true },
    // Stepping ledges descending safely into Zone 2 sea cave
    { id: 'shaft_1', x: 1650, y: 675, w: 120, h: 22, kind: 'timber', oneWay: true },
    { id: 'shaft_2', x: 1580, y: 800, w: 125, h: 22, kind: 'timber', oneWay: true },
    { id: 'shaft_3', x: 1655, y: 920, w: 125, h: 22, kind: 'timber', oneWay: true },
    // Shaft walls framing Zone 2 cave ceiling & left side
    { id: 'cave_wall_l', x: 1500, y: 660, w: 70, h: 560, kind: 'cave_stone' },
    { id: 'cave_ceil_1', x: 1805, y: 550, w: 1185, h: 180, kind: 'cave_stone' },
    // Upper cliff walkway over cave (shortcut sealed by brittle wall until Skjold-dash!)
    { id: 'z1_top_short', x: 1805, y: 550, w: 1185, h: 36, kind: 'cliff', grass: true },

    // --- ZONE 2: Den sokne langskipshola ---
    { id: 'z2_floor', x: 1560, y: 1030, w: 1520, h: 190, kind: 'cave_floor' },
    // Sunken longship deck ledges & upper Fact 2 alcove
    { id: 'z2_rib_1', x: 1870, y: 950, w: 130, h: 22, kind: 'timber', oneWay: true },
    { id: 'z2_shelf', x: 2350, y: 830, w: 300, h: 26, kind: 'cave_stone', oneWay: true },
    // Brittle driftwood barrier right of the Skjold-dash shrine!
    { id: 'brittle_cave', x: 2855, y: 880, w: 34, h: 150, kind: 'brittle', broken: false },
    // Brittle shortcut barrier on upper cliff (can be smashed from Zone 3 side for fast loop!)
    { id: 'brittle_top', x: 2955, y: 420, w: 34, h: 130, kind: 'brittle', broken: false },
    // East exit chimney walls & ledges climbing out of Zone 2 up to Zone 3
    { id: 'cave_wall_r', x: 3060, y: 540, w: 60, h: 680, kind: 'cave_stone' },
    { id: 'chim_1', x: 2925, y: 920, w: 115, h: 22, kind: 'timber', oneWay: true },
    { id: 'chim_2', x: 2955, y: 805, w: 105, h: 22, kind: 'timber', oneWay: true },
    { id: 'chim_3', x: 2925, y: 690, w: 115, h: 22, kind: 'timber', oneWay: true },
    { id: 'chim_4', x: 2960, y: 585, w: 110, h: 22, kind: 'timber', oneWay: true },

    // --- ZONE 3: Tingplassen og Runesteinane ---
    { id: 'z3_ground_1', x: 2980, y: 540, w: 860, h: 190, kind: 'cliff', grass: true },
    // Mossy runestone ledges & vertical wall-jump chimney
    { id: 'z3_tier_1', x: 3430, y: 455, w: 155, h: 24, kind: 'stone', oneWay: true, grass: true },
    { id: 'z3_wall_l', x: 3625, y: 270, w: 38, h: 200, kind: 'stone' },
    { id: 'z3_wall_r', x: 3810, y: 290, w: 38, h: 250, kind: 'stone' },
    { id: 'z3_top_rune2', x: 3663, y: 315, w: 147, h: 24, kind: 'stone', oneWay: true, grass: true },
    { id: 'z3_fact3_ledge', x: 3435, y: 265, w: 185, h: 24, kind: 'timber', oneWay: true },
    // Ravine bridged by Skjold-dash to Rune 3 + east meadow to Bjarne & Tingporten
    { id: 'z3_island', x: 3985, y: 425, w: 165, h: 28, kind: 'stone', grass: true },
    { id: 'z3_ground_2', x: 4050, y: 540, w: 410, h: 190, kind: 'cliff', grass: true },
    // Mossy stone gate (opened when all 3 Runestones awaken and Bjarne butts it!)
    { id: 'gate_ting', x: 4330, y: 395, w: 42, h: 145, kind: 'gate', open: false, openY: 230, restY: 395 },

    // --- ZONE 4: Tordenskyene og Sjøormsundet ---
    { id: 'z4_entry', x: 4440, y: 500, w: 205, h: 220, kind: 'cliff', grass: true },
    // Cracking storm-slate slabs over Midgard-Morten's strait!
    { id: 'crack_1', x: 4900, y: 445, w: 120, h: 26, kind: 'cracking', state: 'solid', timer: 0 },
    { id: 'crack_2', x: 5095, y: 420, w: 120, h: 26, kind: 'cracking', state: 'solid', timer: 0 },
    // High mast-top secret platform for Fact Stone 4
    { id: 'z4_mast_top', x: 4950, y: 280, w: 165, h: 22, kind: 'timber', oneWay: true },
    // Stepping storm rock after bounce cloud 2 -> Skjold-dash gap onto Gildehall cliff!
    { id: 'z4_rock', x: 5400, y: 395, w: 115, h: 28, kind: 'stone' },

    // --- ZONE 5: Gildehallen på Høgda (Finale) ---
    { id: 'z5_hall', x: 5680, y: 380, w: 880, h: 340, kind: 'hall_floor' },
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

  // Stone cairn checkpoints (Vardar)
  const vardes = [
    { id: 'varde_1', x: 135, y: 560, lit: true, zone: 'brygge' },
    { id: 'varde_2', x: 1710, y: 1030, lit: false, zone: 'hola' },
    { id: 'varde_3', x: 3130, y: 540, lit: false, zone: 'tingplass' },
    { id: 'varde_4', x: 4510, y: 500, lit: false, zone: 'storm' },
    { id: 'varde_5', x: 5765, y: 380, lit: false, zone: 'gildehall' },
  ];

  // Contextual interactables (crank, ability shrine, 3 runestones, 5 Viking-fact stones, NPCs, Great Hall Lur)
  const interactables = [
    {
      id: 'npc_gyda', type: 'npc', npcKind: 'hen', x: 285, y: 560, r: 78,
      name: 'Høna Gyda', prompt: 'Snakk med Gyda',
      lines: 'Klukk! Ekte vikinghjelmar hadde ALDRI horn — då set øksa seg berre fast! Hopp over skjolda bort til langskipet og bruk lykta på sveiva!',
    },
    {
      id: 'sail_crank', type: 'crank', x: 1110, y: 550, r: 86,
      prompt: 'Heis seglet og senk brua', triggered: false,
    },
    {
      id: 'dash_shrine', type: 'shrine', x: 2745, y: 1030, r: 90,
      prompt: 'Vekk Skjold-vindruna', triggered: false,
    },
    {
      id: 'npc_eirik', type: 'npc', npcKind: 'skald', x: 3270, y: 540, r: 82,
      name: 'Skalden Eirik', prompt: 'Snakk med Skalden',
      lines: 'Hei du! Tre runesteinar i skogen må tennast med lykta før Bukken Bjarne slepp deg forbi porten. Prøv vegg-hopp mellom klippene og Skjold-dash over juvet!',
    },
    { id: 'rune_1', type: 'runestone', x: 3505, y: 455, r: 80, prompt: 'Tenn runestein (1/3)', lit: false, glyph: 'ᚠ' },
    { id: 'rune_2', type: 'runestone', x: 3735, y: 315, r: 80, prompt: 'Tenn runestein (2/3)', lit: false, glyph: 'ᚢ' },
    { id: 'rune_3', type: 'runestone', x: 4065, y: 425, r: 80, prompt: 'Tenn runestein (3/3)', lit: false, glyph: 'ᚦ' },
    {
      id: 'npc_bjarne', type: 'npc', npcKind: 'goat', x: 4235, y: 540, r: 86,
      name: 'Bukken Bjarne', prompt: 'Snakk med Bjarne',
      lines: 'MÆÆÆ! Eg rører meg ikkje ein tomme før alle tre runesteinane lyser!',
      solvedLines: 'MÆÆÆ! Det var saker! Eg stanga opp porten for deg — god tur over Tordenskyene!',
    },
    {
      id: 'great_lur', type: 'lur', x: 6225, y: 380, r: 105,
      prompt: 'Blås i Den Store Bronseluren', triggered: false,
    },

    // 5 Optional hilarious & historically accurate Nynorsk Viking-age fact stones!
    {
      id: 'fact_1', type: 'fact', x: 185, y: 390, r: 74, read: false,
      title: 'Vikingfakta 1/5 · Reinhald!',
      prompt: 'Les runetavla',
      text: 'Visste du at vikingane var uvanleg nøye med vask og hår? Dei bada kvar laurdag — sjølve ordet «laurdag» kjem frå gamalnorsk «laugardagr», som tyder badedag!',
    },
    {
      id: 'fact_2', type: 'fact', x: 2500, y: 830, r: 74, read: false,
      title: 'Vikingfakta 2/5 · Solsteinen',
      prompt: 'Les runetavla',
      text: 'Visste du at vikingane kunne finne sola sjølv i tjukk tåke? Dei brukte ein gjennomsiktig krystall kalla «solstein» (islandsspat) som avslører lyset gjennom skyene!',
    },
    {
      id: 'fact_3', type: 'fact', x: 3525, y: 265, r: 74, read: false,
      title: 'Vikingfakta 3/5 · Vind-auge',
      prompt: 'Les runetavla',
      text: 'Visste du at engelske «window» kjem rett frå gamalnorsk «vindauga» — bokstaveleg talt eit auge for vinden i veggen på langhuset?',
    },
    {
      id: 'fact_4', type: 'fact', x: 5030, y: 280, r: 74, read: false,
      title: 'Vikingfakta 4/5 · Bluetooth!',
      prompt: 'Les runetavla',
      text: 'Visste du at Harald Blåtann lever vidare i mobilen din? Bluetooth-symbolet er faktisk vikingrunene H (ᚼ) og B (ᛒ) lagt rett oppå kvarandre!',
    },
    {
      id: 'fact_5', type: 'fact', x: 5955, y: 380, r: 74, read: false,
      title: 'Vikingfakta 5/5 · Vinland',
      prompt: 'Les runetavla',
      text: 'Visste du at Leiv Eiriksson og mannskapet hans segla heilt til Nord-Amerika (Vinland) rundt år 1000 — nesten 500 år før Columbus?',
    },
  ];

  // Scenic landmarks & swaying grass blades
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

  return { platforms, bouncers, vardes, interactables, grass };
}

export function getZoneAt(x, y) {
  if (y > 690 && x >= 1500 && x <= 3120) return ZONES[1];
  for (const z of ZONES) {
    if (z.id === 'hola') continue;
    if (x >= z.x0 && x < z.x1) return z;
  }
  return x >= 5680 ? ZONES[4] : ZONES[0];
}

# Vikingferd

**A hand-inked Norse Metroidvania** in the browser for mobile and desktop, blending responsive Hollow Knight × Ori combat and platforming with expressive storybook Viking charm. Guide young Viking **Tore** and his loyal pup **Snute** across five interconnected realms, defeat Draugr foes and **Jarl Skallagrim**, and sound the Great Bronze Lur!

**Play live in your browser:** https://runarguten.github.io/vikingferd/

## Features

- **Crisp Hollow Knight × Ori Movement & Combat**: Variable-height jump, coyote time, jump & dash buffering, **Wind-Leap Double-Jump**, wall-slide & wall-jump, **Skjold-Dash** (shatters rotted barriers and phases behind Shield Draugr), and **4-way Rune-Blade Crescent Slashes** with **Downward Pogo-Bouncing** off enemies, jagged thorns, and hanging Spirit Lantern Crystals!
- **Masks & Rune-Spirit System**: 5 Shield-Mask Hearts, a glowing circular **Rune-Spirit Vessel** filled by landing blade strikes and collecting magnetizing Ori-style Spirit Shards, **Focus Heal** (`35` Spirit → `+1` Mask), and an **Empowered Rune-Lantern Pulse** (`25` Spirit) that stuns and blasts nearby foes.
- **Expressive Talking NPCs**: Multi-line animated portrait conversations with synthesized melodic speech chirps and overhead proximity speech bubbles (`Gyda the Seer Hen`, `Astrid the Shieldsmith`, `Eirik the Skald`, and `Bjarne the Goat`).
- **Zero Downloads & Offline-Ready**: Pure HTML5 Canvas + ES modules + procedural Web Audio API sound design (no external audio downloads) + PWA manifest.

## Controls

### PC (Keyboard)
| Action | Keys |
|---|---|
| Move Left / Right | `A` / `D` or `←` / `→` |
| Aim Up / Down (4-Way Slash & Down-Pogo) | `W` / `↑` and `S` / `↓` |
| Jump / Wind-Leap Double-Jump / Wall-Jump | `Space` (tap for short hop, hold for full arc) |
| Rune-Blade Slash (auto-pogos above targets!) | `J` or `Z` |
| Skjold-Dash (unlocked in Zone 2) | `Shift`, `K`, or `X` |
| Focus Heal (costs 35 Rune-Spirit) | `F` or `Q` |
| Rune-Lantern / Talk / Interact / Advance Dialogue | `E` or `Enter` |
| Return to Last Varde Checkpoint | `R` |
| Mute / Unmute Sound | `M` |
| World Map, Zone Warp & Pause | `Esc` or `P` |

### Mobile (Multi-Touch)
- Ergonomic multi-touch thumb controls auto-enable on touchscreens (best played in **landscape**):
  - **Left thumb:** `◀`, `▶`, and compact `▼` (**Pogo** aim — hold while tapping Slash for manual Down-Pogo; airborne Slash also auto-pogos directly over enemies and Spirit Crystals).
  - **Right thumb:** Big **⚔ Slash** and **▲ Jump** buttons, plus **✨ Heal** (glows when ready), **🛡 Dash** (appears once unlocked), and **🔥 Lantern / Talk**.
- Toggle touch visibility, larger buttons, and **Reduced Motion** anytime in the Pause menu.

### Gamepad
- **Move & Aim:** Left Stick or D-Pad (includes Up/Down slash aim)
- **Jump / Release:** `A`
- **Rune-Blade Slash:** `X`
- **Skjold-Dash:** `B` or `RB`
- **Lantern / Talk:** `Y`
- **Focus Heal:** `LB`
- **Pause / Map:** `Start`

## The Five Realms & Boss Fight

1. **Viking Harbor & Boathouse** — Leap bobbing shields, chat with Gyda the Seer Hen, fight Draugr Skitterers, hoist the longship sail to lower the drawbridge, and learn pogo combat from Astrid the Shieldsmith.
2. **The Sunken Longship Cave** — Illuminate the misty sea cavern with your Rune-Lantern, evade Shadow Ravens and glacial spikes, outmaneuver a Shield Draugr, and awaken the **Skjold-Dash** shrine to smash through rotted timber.
3. **The Thingstead & Runestones** — Chain wall-jumps, pogo crystals, and Skjold-Dashes past Shield Draugr to ignite all three Runestones so stubborn Bjarne the Goat headbutts open the Thingstead Gate.
4. **Thunderclouds & Serpent Strait** — Bounce across storm clouds, crackling Storm Wisps, and crumbling slate over the sleeping sea serpent Midgard-Morten.
5. **The Great Mead Hall (Boss Fight & Finale)** — Confront **Jarl Skallagrim, The Storm Draugr** in a two-phase boss battle (leaping shockwave slams, horned-shield charges, and Phase 2 lightning calls) under the Aurora Borealis, then sound the **Great Bronze Lur**!

Five optional **Viking Lore Stones** (`ᚱ 0/5`) are also hidden across the realms, sharing witty real Norse history (*Saturday bathing, sunstones, "window" from vindauga, Harald Bluetooth's runes, and Vinland*).

## Running & Testing Locally

Serve the project over HTTP (required for ES modules):

```bash
python -m http.server 8000
```

Then open `http://localhost:8000` in your browser.

Run the deterministic engine, combat, boss, and NPC verification suite with Node.js:

```bash
node tests/verify_engine.mjs
```

## Audio & Font Attribution

- **Audio:** Original procedural Web Audio API foley, combat SFX, and character speech chirps (zero external audio files).
- **Fonts (SIL Open Font License 1.1):**
  - **Cormorant** (`assets/fonts/title.ttf`) — Copyright 2015 the Cormorant Project Authors. See [assets/fonts/OFL-Cormorant.txt](assets/fonts/OFL-Cormorant.txt).
  - **Jost** (`assets/fonts/text.ttf`) — Copyright 2020 The Jost Project Authors. See [assets/fonts/OFL-Jost.txt](assets/fonts/OFL-Jost.txt).

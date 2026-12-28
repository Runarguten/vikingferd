# Vikingferd

Eit handteikna norsk viking-eventyr i nettlesaren for både mobil og PC. Hjelp Tore og den trufaste valpen Snute frå vikingbryggja, gjennom den sokne langskipshola, over tingplassen og tordenskyene — heilt fram til Gildehallen på høgda!

**Spel direkte i nettlesaren:** https://runarguten.github.io/vikingferd/

## Kontrollar

### PC (tastatur)
- **Gå venstre / høgre:** `A` / `D` eller `←` / `→`
- **Hopp / vegghopp:** `Mellomrom`, `W` eller `↑` (kort eller langt trykk for variabel hopphøgde)
- **Skjold-dash:** `Shift`, `X` eller `K` (vert opplåst i sone 2)
- **Runelykt / snakk / samhandl:** `E` eller `Enter` (startar òg spelet frå tittelskjermen)
- **Tilbake til siste varde:** `R`
- **Lyd av/på:** `M`
- **Kart, soneval og pause:** `Esc` eller `P`

### Mobil (berøring)
- Fleirfinger-tommelknappar vert automatisk slått på på berøringsskjermar, slik at du kan halde rørsle og hopp/dash samstundes.
- Best oppleving i **landskapsmodus** (støttar òg installering som nettapp via `manifest.webmanifest`).
- I pausemenyen kan du slå av/på berøringsknappar, velje større knappar og aktivere **redusert rørsle**.

### Handkontroll (Gamepad)
- **Rørsle:** Venstre stikke eller styrekors (D-pad)
- **Hopp:** `A` (variabel hopphøgde ved slepp)
- **Skjold-dash:** `B` eller `RB`
- **Runelykt / snakk:** `X`
- **Tilbake til siste varde:** `Y`
- **Pause / kart:** `Start`

## Dei fem sonene

1. **Vikingbryggja og Naustet** — Hopp over gyngande vikingskjold, slå av ein prat med Høna Gyda og heis langskipsseglet for å senke brua.
2. **Den sokne langskipshola** — Lys opp grotta med runelykta, finn Skjold-vindruna og knus morkne treveggar med Skjold-dash.
3. **Tingplassen og Runesteinane** — Bruk vegghopp og Skjold-dash for å tenne dei tre runesteinane slik at Bukken Bjarne opnar tingporten.
4. **Tordenskyene og Sjøormsundet** — Sprett over tordenskyer og skjøre steinheller over den sovande sjøormen Midgard-Morten.
5. **Gildehallen på Høgda** — Stig opp under nordlyset og blås i Den Store Bronseluren!

Rundt om i dei fem sonene er det òg gøymt **5 runetavler med ekte vikingfakta** på nynorsk (laurdag, solsteinen, vindauga, Bluetooth og Vinland).

## Lokal køyring og testing

Start ei lokal tenar-økt i prosjektmappa (ES-modular krev HTTP):

```bash
python -m http.server 8000
```

Opne deretter `http://localhost:8000` i nettlesaren.

Køyr dei automatiserte fysikk- og framdriftstestane med Node.js:

```bash
node tests/verify_engine.mjs
```

## Lyd og skrifttypar

- **Lyd:** Original prosedyrebasert lyddesign generert lokalt med Web Audio API (ingen eksterne lydfiler eller musikkspor).
- **Skrifttypar (SIL Open Font License 1.1):**
  - **Cormorant** (`assets/fonts/title.ttf`) — Copyright 2015 the Cormorant Project Authors. Sjå [assets/fonts/OFL-Cormorant.txt](assets/fonts/OFL-Cormorant.txt).
  - **Jost** (`assets/fonts/text.ttf`) — Copyright 2020 The Jost Project Authors. Sjå [assets/fonts/OFL-Jost.txt](assets/fonts/OFL-Jost.txt).

# Feature F3 — Iteration: sound, frame-drop fixes, shortcuts, coffee & more parked cars

**Epic:** [epic-taxitaxi-threejs.md](epic-taxitaxi-threejs.md) (Approved)
**Feature ID:** F3
**Author:** Claude (Opus)
**Date:** 2026-11-26
**Status:** Complete

> Stack locked by F1/F2: TypeScript (strict) + Vite 8 + three 0.187 (WebGL2), HTML/CSS overlay
> UI, custom fixed-step sim, procedural models. F3 is the playtest-driven pass the epic left as a
> living checklist; this plan is its first checklist, built from the developer's F2 playtest
> ("playtesting ok"). Unlike F2, F3 **may change sim, level and config** — but every existing
> rule in epic §3 keeps its value; new rules (coffee) are additions. Audio uses the browser's
> Web Audio API only (no library); SFX mostly synthesised, music (and any SFX that synthesis
> can't make convincing) from downloaded CC0 / public-domain files recorded in `CREDITS.md`. Mobile performance budget (≥ 45 fps sustained) still a hard
> requirement. **No automated tests, manual verification only.**

---

## 1. Why (Step Goal)

**Before:** F2 delivered the detailed, playable city, and the developer's playtest is OK. Four
things are missing or wrong:

- **Silence.** There is no audio code at all. The epic's known F3 item (engine, crash,
  pick-up, drop-off, music) is still open, and there is no way to mute.
- **Hitches.** There is a visible frame drop when the game starts and when the taxi accelerates
  after a pick-up. The survey shows shader programs are already pre-compiled, so the hitches
  come from other first-use work:
  - geometry and texture uploads the first time an object is drawn (the destination beacon
    `CanvasTexture`, the pick-up marker hidden in the menu, buildings never seen by the menu
    camera);
  - per-building fade material clones being initialised on first fade (only building 0 is
    warmed). The lagging chase camera fades more buildings the faster the taxi goes;
  - a new passenger model built and disposed on every ride;
  - the mobile fullscreen resize;
  - HUD reflow when the passenger pill toggles `display`;
  - about 1 000+ short-lived objects allocated per frame or step in the fade test, the
    collider list, collision OBBs, camera and effects code, which cause GC pauses.
- **One way through the city.** Every block is closed. Its internal alleys are 2 m wide and
  the taxi is 1.9 m, so nothing rewards a risky line. Hitting walls costs nothing, so there is
  no risk/reward choice.
- **Sparse kerbs.** Only 23 parked cars stand in about 250 bays.

**After:**

- The game has a full sound set: an engine that follows speed and throttle, crash sounds
  scaled by impact (bigger for police), pick-up, drop-off, coffee, a low-time warning, game
  over and UI clicks, plus a copyright-free (CC0) music loop.
- Sound and music can each be turned off with toggles on the start screen and in the pause
  panel. The choice is saved across reloads.
- The start screen explains the controls for the current device, and `+N` popups show every
  time bonus.
- Start and pick-up/acceleration run without visible hitches. There is a warm-up frame,
  passenger visuals are pooled, fade materials are warmed, and hot paths allocate nothing per
  frame. The debug panel proves this with worst-frame time and GPU-resource counters.
- Four **shortcut passages** cut through side blocks: two covered tunnels under a building
  bridge and two open narrow alleys. Some have a parked van as a −5 s hazard, and they exit
  mid-block straight into cross traffic. **Coffee cups** sit in risky places (inside passages,
  in intersections, at the plaza edge). Each gives a small time bonus plus a short speed boost.
- About 55 parked cars line the streets.

---

## 2. Acceptance Criteria

**Sound**

- [x] **AC-1** (F3.1): Audio engine with buses and safe unlock.
  → `src/audio/audioEngine.ts` owns one lazily created `AudioContext`, with gain chain
  `sfxBus` + `musicBus` → `master` → `destination`.
  - Unlock: `resume()` on the first user gesture (Start click / tap, Enter/Space, any
    `pointerdown` on the overlay).
  - Suspend and resume follow pause/resume, the tab being hidden/visible, and the portrait
    overlay.
  - If Web Audio is missing or `resume()` rejects, the game runs silently with no errors.
  - Volumes come from `cfg.audio`.
  → Evidence: `src/audio/audioEngine.ts:62` (`unlock` creates the context on the first gesture, then resumes), `:70` (`setHidden` suspend / resume), wired in `src/audio/gameAudio.ts` (capture-phase `pointerdown` / `keydown`) and `src/game/game.ts` (rotate overlay + `onVisibility`). Headless: one context created at the first click, state `running`; no Web Audio = silent no-op (`failed` flag).
- [x] **AC-2** (F3.2): Engine sound.
  → `src/audio/engineSound.ts` runs a continuous voice (2 detuned oscillators → lowpass →
  gain) during `Playing` only, silent in menu, pause and game over.
  - Pitch and filter follow `|taxi.speed| / taxi.maxSpeed` between `audio.engineIdleHz` and
    `audio.engineMaxHz`, plus a throttle "load" term (louder and brighter while
    accelerating, softer while coasting).
  - The boost raises the top pitch.
  - Reversing gives a lower pitch.
  - Parameters are smoothed with `setTargetAtTime`, never stepped.
  → Evidence: `src/audio/engineSound.ts:49` (pitch / cutoff / level targets via `setTargetAtTime`, boost lifts pitch, reverse ×0.8, level 0 outside Playing); fed per frame from `src/audio/gameAudio.ts` `update`.
- [x] **AC-3** (F3.3): Event sounds.
  → `src/audio/sfx.ts` holds one synth recipe per sound (noise buffers and oscillators,
  created once and reused). `src/audio/gameAudio.ts` maps sim events to sounds:
  - `contact` static: thud plus scrape, volume scaled by `impactSpeed`; below
    `audio.minImpactSpeed` there is no sound.
  - `contact` civilian / parked: metal crash.
  - `contact` police: crash plus a short siren whoop.
  - `penaltyHit`: a descending "time lost" blip on top of the crash.
  - `pickedUp`: door thunk plus a rising two-note chime.
  - `delivered`: "ka-ching" arpeggio.
  - `coffeeCollected`: slurp / bubble up-sweep.
  - `gameOver`: descending three-note sting.
  - Start / Resume / Restart buttons: UI click.
  - Low-time warning: one tick per second while `timeLeft < audio.lowTimeWarning` (5 s),
    stopping when time goes back above it (Q8).
  - At most `audio.maxVoices` overlapping SFX; the oldest is dropped.
  - Any recipe that sounds too synthetic in playtest (most likely crash / engine) may be
    replaced by a downloaded CC0 sample in `src/assets/audio/`, played from a decoded
    `AudioBuffer` through the same `sfx.ts` API (Q1).
  → Evidence: Recipes `src/audio/sfx.ts:33` onward, voice limit `:103`; event mapping `src/audio/gameAudio.ts:70`; low-time tick `:115`; UI click via `Menus.onClick`. No CC0 SFX samples were needed.
- [x] **AC-4** (F3.4): Music.
  → `src/audio/music.ts` plays one downloaded **copyright-free loop** (CC0 / public domain,
  e.g. from OpenGameArt CC0 or Kenney; no CC-BY-NC, no "royalty-free with licence key")
  stored as `src/assets/audio/music-loop.ogg` (≤ 1.5 MB, plus `.mp3` fallback only if
  Safari needs it), on `musicBus` at low volume (Q2).
  - The file is fetched and decoded after the menu shows (not on the startup path), then
    looped seamlessly as an `AudioBufferSourceNode`.
  - It plays in Menu and Playing; it ducks during pause, stops on game over and restarts on
    Restart.
  - If the file fails to load, the game runs without music.
  - Source URL, author and licence go into `CREDITS.md`.
  → Evidence: `src/audio/music.ts:19` (prefetch after menu, decode on first gesture), loop `:67`; duck on pause / stop on game over / play on start in `src/audio/gameAudio.ts` `onPhase`; file `src/assets/audio/music-loop.mp3` (CC0 "Sunny City" by MintoDog, 1.1 MB).
- [x] **AC-5** (F3.5): Turning sound off.
  → Two independent toggles, **Sound** (all SFX + engine) and **Music**, shown as on/off
  switches on the **start screen** and in the **pause panel** only. There is no HUD button and
  no keyboard shortcut (Q3). Muting ramps gain to 0 over about 50 ms (no click). State is saved with
  `src/storage/settings.ts` under `cfg.storage.settingsKey`, read at load and applied before
  the first sound. It falls back to in-memory if storage is unavailable, mirroring
  `bestScore.ts`. Defaults are both on (Q3).
  → Evidence: Switches in `index.html` (start screen + pause panel, `data-setting`), kept in sync `src/ui/menus.ts:39`; persisted `src/storage/settings.ts:12`; gain ramps `src/audio/audioEngine.ts` `setSound` / `setMusic`. Headless: toggling Music saved `{"sound":true,"music":false}`; switches restored after reload.

**Frame drops**

- [x] **AC-6** (F3.6): Measurable hitches in the debug panel.
  → `src/ui/debugPanel.ts` adds:
  - worst frame time (ms) over the last 3 s;
  - `renderer.info.programs.length`;
  - `info.memory.geometries` / `textures`.
  `game.ts` records the frame delta per rAF.
  → Evidence: Worst frame `src/game/game.ts:287`, `gpu programs / geo / tex` line `:303`; raw frame time `src/game/gameLoop.ts` `lastFrameMs`.
- [x] **AC-7** (F3.7): Full GPU warm-up before the menu shows.
  → `SceneView.prepareWarmUp` + `game.ts`:
  - after `compile`, render **one real frame** behind the `#loading` screen with every mesh
    temporarily `frustumCulled = false`;
  - in that frame, every building is in its faded state (all per-building fade clones
    initialised), both markers, the coffee cups, the tunnel roofs, a pooled passenger and the
    effect pools are visible;
  - `webgl.initTexture` is called for every `CanvasTexture` (sign atlas, beacon);
  - culling, opacity and visibility are then restored.
  After the warm-up, the programs, geometries and textures counters do not grow during
  Menu → Playing → pick-up → drop-off → game over → Restart.
  → Evidence: `src/render/sceneView.ts:136` (`prepareWarmUp`: all hidden visuals shown, every building / bridge faded, culling off), `src/render/renderer.ts:105` (`warmUp`: compile + `initTexture` for every material texture + one real render). Headless: programs 20 / geometries 288 / textures 8 identical on the menu and after Start + 3 s of driving (desktop); mobile 20 / 289 / 7 before and after Start.
- [x] **AC-8** (F3.8): Passenger visuals pooled.
  → `src/render/passengerView.ts` builds a small pool (`visuals.passengerPoolSize`, 2: one
  waiting, one alighting) at startup.
  - A new ride re-skins a pooled model (vertex-colour / material-colour update from the ride
    seed) instead of building geometry and cloning materials.
  - No `dispose` or `new` during play.
  - Per-frame `Set` and `filter` allocations are removed.
  → Evidence: `src/render/passengerView.ts:68` (pool of `visuals.passengerPoolSize` prebuilt looks, round-robin `take`, no `dispose` / build during play, reused `visible` array).
- [x] **AC-9** (F3.9): No per-frame / per-step garbage in hot paths.
  → Use preallocated scratch objects and arrays in each of these places:
  - `buildingFade.ts`: an allocation-free slab test (no closures or arrays per test);
  - `cameraRig.ts` and `game.ts:189` (scratch `Vector3`s);
  - `sceneView.ts` light sync (no array literal per light);
  - `visualFactory.ts` lens keys (precomputed);
  - `world.ts`: the collider list is built once at reset, not spread every step; the `Set`
    is reused;
  - `collision.ts`: the taxi OBB is computed once per iteration, with a cheap AABB / radius
    reject before SAT;
  - `aiTraffic.ts`: forward / right vectors are cached per car per step;
  - `touch.ts`: no spread on read;
  - `effects.ts`: attributes are uploaded only while sparks are alive.
  Check with a DevTools Performance recording of 30 s of driving: no recurring minor-GC
  sawtooth tied to frames.
  → Evidence: Fade slab test `src/render/buildingFade.ts:27`; camera scratch `src/render/cameraRig.ts:48`; game scratch poses / targets `src/game/game.ts`; light axes constant + lens lookup `src/render/visualFactory.ts:143`; colliders built once + updated in place `src/sim/world.ts:118`, `src/sim/collision.ts:37` (reused taxi OBB and contact map); AI `src/sim/aiTraffic.ts:66`; touch `src/input/touch.ts`; input object reused `src/input/inputManager.ts:20`; effects upload only while alive `src/render/effects.ts:179`. DevTools Performance recording not done (headless).
- [ ] **AC-10** (F3.10): Hitch-free start.
  → Start / Restart:
  - the HUD and the passenger pill change through `visibility` / `opacity` / `transform`
    (no `display` toggling, so no reflow mid-play);
  - on mobile, the fullscreen / orientation resize is debounced into one `setSize`;
  - a short `camera.startFadeTime` (0.35 s) fade-from-black hides the menu-orbit → chase
    camera cut and the resize. The sim timer does not run until the fade ends (Q9).
  Target (dev desktop, debug panel): worst frame ≤ 25 ms in the 3 s after Start and in the
  3 s after a pick-up with full throttle. Phone: no visible hitch.
  → Evidence: HUD via `visibility` (`.hud-off`, `src/ui/hud.ts:26`); resize debounce `src/render/renderer.ts:25`; start fade + timer hold `src/game/game.ts:141`. **Worst-frame target not measured:** SwiftShader frames take 0.5–2 s, so the ≤ 25 ms check needs a real GPU / phone.
- [ ] **AC-11** (F3.11): Cheaper static shadows (desktop).
  → `createCityStatic` splits the merged street-furniture / parked-car batch into 4 quadrant
  chunks with their own bounding spheres. Frustum and shadow culling then skip off-screen
  chunks. Draw-call growth is ≤ +9 on the desktop tier.
  → Evidence: Quadrant chunks `src/render/models/geometryKit.ts:342`, used at `src/render/visualFactory.ts:117`. Headless desktop chase view: 161 draw calls (F2: 151) = +10, one over the +9 target (the two tunnel bridges add their own meshes in both passes); mobile chase 60 draws / 55k tris, within the F2 targets.

**Shortcuts**

- [x] **AC-12** (F3.12): Four passages through side blocks.
  → `src/level/cityLevel.ts`: in the 4 side blocks (bx, bz) = (1,0), (1,2), (0,1), (2,1),
  one of the 2 m alleys is widened to `PASSAGE_WIDTH` (5.5 m) by shrinking the two adjacent
  building pairs. Each passage connects the ring road to the inner road straight through the
  block:
  - (1,0) and (1,2) run along z (the x-split alley);
  - (0,1) and (2,1) run along x (the z-split alley).
  - The other alley of each block stays 2 m.
  - Passage walls are the existing building colliders, so scraping them costs nothing.
  - Lamps and parked cars within `PASSAGE_MOUTH_CLEAR` (5 m) of a mouth are removed, so the
    mouths open cleanly onto the sidewalk.
  - AI routes and spots are unchanged; no AI car enters a passage (Q6).
  - Passages are exported as `level.passages` (id, centre, axis, width, length) for decor and
    debug.
  → Evidence: `src/level/cityLevel.ts:180` (`PASSAGE_BLOCKS`, widened alley, `passages` export), mouth clearing `:336`. Scratch sim run: all 4 passages drivable end to end from both directions; lamps at all 8 mouths removed; no spot affected.
- [x] **AC-13** (F3.13): Two covered tunnels.
  → Passages (1,2) and (2,1) get a **building bridge** over the middle `tunnelLength` (14 m)
  of the passage: a render-only volume from `tunnelClearance` (4.5 m) up to the lower
  neighbour's height, with no collider.
  - `src/level/cityDecor.ts` emits `tunnels[]`. It forces the two split halves plus the
    bridge into one style / seed group (like corner L-pairs).
  - `buildingModel.ts` builds the bridge with the neighbours' facade style on both open
    faces, a dark soffit and a lit tunnel interior strip.
  - Passage floor uses alley paving (`groundModel.ts`), not sidewalk.
  → Evidence: Bridges `src/level/cityDecor.ts:366`, style sharing `:293`; elevated builder + soffit / light strip `src/render/models/buildingModel.ts:136`; alley paving `src/render/models/groundModel.ts:52`. Rendered close-ups checked (PA2 / PA4).
- [x] **AC-14** (F3.14): Tunnel roof fades over the taxi.
  → `buildingFade.ts` slab test takes `yMin` (0 for buildings, `tunnelClearance` for bridges).
  A bridge between camera and taxi fades like a building, so the taxi stays visible inside a
  tunnel. Bridges implement `FadeTarget` and are part of the warm-up (AC-7).
  → Evidence: `yMin` slab `src/render/buildingFade.ts:27`; bridges added as fade entries `src/render/sceneView.ts:83`. Close-up: the bridge fades while the taxi is under it.
- [x] **AC-15** (F3.15): Passages are risky.
  → The open passages (1,0) and (0,1) each hold one parked delivery van (`ParkedCar`, same
  hitbox, render picks a van body). It is placed against one wall, leaving about 3.5 m of
  clearance, so a hit costs −5 s under the existing parked-car rule. Each passage interior
  also holds one coffee spot (AC-16), so the reward sits next to the risk. Passage exits
  meet two-way traffic mid-block (no signal).
  → Evidence: Vans `src/level/cityLevel.ts:373` + van body `src/render/models/vehicleModels.ts:73`. Scratch sim: driving into the PA1 van → `penaltyHit parked −5`; the free side (≈ 3.6 m) passes cleanly.

**Coffee**

- [x] **AC-16** (F3.16): Coffee pickups in the sim.
  → New `src/sim/coffee.ts` and `World.coffee` state.
  - `level.coffeeSpots` is a curated list of about 14 risky points: 4 passage interiors,
    centres of signalled intersections, plaza-edge corners, opposite-lane kerbs.
  - `cfg.coffee.activeCount` (4) cups are active at once, drawn at random with
    `cfg.coffee.minSpacing` between them.
  - The taxi collects a cup when within `cfg.coffee.triggerRadius` (2.2 m), at any speed.
  - A collected cup respawns at a different free spot `cfg.coffee.respawnTime` (12 s) later,
    at least `cfg.coffee.respawnMinDistance` (40 m) from the taxi.
  - Restart resets all cups.
  - Emits `coffeeCollected { spotId, x, z, timeBonus }`.
  - Coffee works the same during hit cooldown and is independent of rides and bonus decay.
  → Evidence: `src/sim/coffee.ts:49` (collect / respawn), spot choice `:25`, spots `src/level/cityLevel.ts:456`; wired in `src/sim/world.ts` after rides. Scratch sim: 14 spots, 4 active, collected cup respawned at a different spot after 12 s with ≥ 35 m spacing; restart re-rolls cups.
- [x] **AC-17** (F3.17): Coffee effect.
  → On collect:
  - `addTime(cfg.coffee.timeBonus)` (3 s) — still clamped to the 30 s cap (epic rule kept);
  - `taxi.boostTime = cfg.coffee.boostTime` (4 s). While boosted, `taxiPhysics.ts` uses
    `maxSpeed × coffee.boostSpeedMul` (1.3) and `accel × coffee.boostAccelMul` (1.5);
  - when the boost ends, the speed cap returns to normal over `coffee.boostFadeTime` (1 s)
    instead of the current instant clamp at `taxiPhysics.ts:19`;
  - steering authority keeps using the base `maxSpeed`;
  - collecting again while boosted refreshes the timer (it does not stack).
  `boostTime` resets in `resetTaxi`.
  → Evidence: `src/sim/taxiPhysics.ts:18` (boosted cap / accel, eased cap), `src/sim/vehicle.ts:22` (`boostTime`, `speedCap`, reset). Scratch sim: cap 20.8 m/s for 4 s then back to 16.0 within 1 s; time 29 → 30.0 (capped, event reports +1.0).
- [x] **AC-18** (F3.18): Coffee visuals and feedback.
  → `src/render/models/coffeeModel.ts`: a takeaway cup (sleeve, lid, steam wisps) about
  0.8 m tall over a small glowing ground ring, slowly spinning and bobbing. One pooled visual
  per coffee spot is created at startup and toggled with `visible`, so the cups are in the
  warm-up.
  - On collect: a `+3.0` popup in a new green `popup bonus` style, plus a small burst from
    the effects pool.
  - The same green `popup bonus` appears on `pickedUp` and `delivered` with the ride bonus
    (`+16.0`, `+14.4`, …; shows the amount actually added after the 30 s cap, Q10).
  - While boosted: a HUD coffee badge with a draining bar, and the taxi gets a subtle speed
    trail (pooled).
  - The compass is unchanged (it points only to the ride target).
  - `?debug` draws coffee spots and passages.
  → Evidence: Cup `src/render/models/coffeeModel.ts:54`, pooled per spot + ring pulse `src/render/sceneView.ts:209`, trail `:224`, burst `src/render/effects.ts:250`, bonus popups `src/game/game.ts:222` + `src/ui/popups.ts:3`, HUD badge `src/ui/hud.ts`, debug `src/render/debugDraw.ts:69`. Close-ups show cup + ring on the plaza and in PA1, orange trail behind the boosted taxi.

**Parked cars**

- [x] **AC-19** (F3.19): More parked cars.
  → The `cityLevel.ts` parked-car rule changes from `k % 4 === 1` (one per stretch) to a
  denser deterministic pattern, giving about 55 cars on both sides of all streets (Q7).
  - Still skips `reservedAlongStrip(…, 6.5)` near spots and the passage mouths.
  - Leaves the last bay before every intersection / crosswalk free.
  - Colours keep cycling through `CAR_COLORS`.
  - Render, colliders and blob shadows follow automatically (level data only).
  - The mobile tier stays within the F2 guide targets.
  → Evidence: `src/level/cityLevel.ts:342` → 54 parked cars (52 + 2 vans, was 23); no overlaps with other colliders (scratch sim); mobile chase 60 draws / 55k tris.

**Start screen**

- [x] **AC-21** (F3.21): Controls explained on the start page.
  → `index.html` start screen gets a compact controls card under the Start button, styled
  like the F2 panels and readable at 844 × 390 without covering Start:
  - desktop (no coarse pointer): key caps `W` accelerate, `S` brake / reverse, `A` / `D`
    steer, `Esc` / `P` pause (arrow keys noted as alias);
  - touch (`pointer: coarse`): a small two-half phone diagram — auto-accelerate, hold
    left / right to steer, hold both to brake / reverse;
  - one goal line: pick up passengers, drop them off, avoid traffic (−5 s, police −10 s);
  - one tips line: coffee = +3 s and a speed boost; passages through buildings are
    shortcuts.
  The device variant is chosen by `matchMedia('(pointer: coarse)')` in `src/ui/menus.ts`.
  → Evidence: `index.html:53` controls card (keyboard + touch variants, goal + tip lines), variant `src/ui/menus.ts:48`, styles in `src/style.css`. Screenshots: 1024 × 576 keyboard card; 844 × 390 touch card, Start fully visible (y 197–251).

**Docs**

- [x] **AC-20** (F3.20): Credits.
  → `CREDITS.md` lists every downloaded audio file (music loop and any CC0 SFX samples) with
  source URL, author and licence, and states that the other sounds are synthesised at
  runtime in `src/audio/`.
  → Evidence: `CREDITS.md`: music track with source, author, licence (CC0); sound effects synthesised in `src/audio/`.

---

## 3. Out of Scope (Postponed)

- Reworking F2 models, tuning driving feel / timing numbers beyond the new coffee and boost
  values, other readability polish: **later F3 checklist items**, appended to this plan or
  a follow-up F3 plan when the developer reports them.
- Ramps, jumps, destructible props, police chases, AI cars using the passages: not requested.
- A "New best!" label on game over: not requested.
- HUD mute button and mute keyboard shortcut: rejected (Q3); toggles live on the start
  screen and pause panel only.
- Ambient pedestrians, day/night, weather: not in the epic.
- Volume sliders: on/off toggles only.
- Vercel deployment and the README play/deploy section: **F4**.
- Automated tests of any kind: project directive, not planned in any step.

---

## 4. Technical Decisions

Adopted from epic §3 without restating: sim separate from presentation, data-driven level,
single tuning config, fixed-timestep + interpolation, input abstraction, debug overlay,
performance budget, `CREDITS.md`, English, metres and seconds, no telemetry. F2 decisions kept:
procedural models, typed visual handles, `cityDecor.ts` for render-only data, shared materials.

| Component | Choice / Implementation |
|---|---|
| Audio API | Raw **Web Audio API**, no library (Howler / Tone not needed). One `AudioContext`, master / sfx / music gain buses. |
| Sound source | **Procedural synthesis at runtime** by default (Q1): oscillators, filtered noise buffers (generated once), envelopes. Downloaded **CC0** samples (e.g. Kenney audio packs) allowed per sound where synthesis falls short, as small `.ogg` files in `src/assets/audio/` imported via Vite and decoded once into `AudioBuffer`s. |
| Music source | One downloaded **CC0 / public-domain** loop (Q2), `src/assets/audio/music-loop.ogg`, fetched + decoded after the menu shows, looped via `AudioBufferSourceNode`. Licence must allow public web use without attribution conditions we can't meet; recorded in `CREDITS.md`. |
| Audio wiring | `src/audio/gameAudio.ts` is the only consumer. `game.ts` hands it the step events (`contact`, `penaltyHit`, `pickedUp`, `delivered`, `coffeeCollected`, `gameOver`), phase changes (from the existing `shownPhase` diff), and per-frame `taxi.speed`, `boostTime`, throttle / brake and `timeLeft`. The sim never imports audio. |
| Settings persistence | `src/storage/settings.ts`: `{ sound: boolean, music: boolean }` JSON under `taxitaxi.settings`, try/catch with in-memory fallback (same pattern as `bestScore.ts`). |
| Mute UI | On/off switches (`<button role="switch" aria-checked>`) on the start screen and in the pause panel, both bound to the same settings; no HUD button, no key (Q3). |
| Controls card | Static markup in `index.html`, two variants (keyboard / touch); `menus.ts` shows one via `matchMedia('(pointer: coarse)')`. |
| GPU warm-up | `compile` + one real render with culling disabled + `initTexture` behind `#loading`. Verified by the debug counters. |
| GC hygiene | Module-level scratch `Vector2`/`Vector3`/arrays; collider list built at reset; no closures or spreads in per-frame / per-step code. |
| Passages | Level-data change (shrunken buildings + `passages[]`). No new collision type: walls are existing building OBBs. |
| Tunnels | Render-only bridge volume in `cityDecor.tunnels`, fade via `yMin`; no collider, so the sim is unaware of roofs. |
| Coffee | Sim module with its own RNG draw from the existing world RNG. The effect goes through the existing `addTime` (cap kept) and a new `TaxiState.boostTime`. |
| Static batch | Quadrant chunks for culling (AC-11). |

**Conventions & Notes:**
*   All new numbers go in `gameConfig.ts` (`audio`, `coffee`, `camera.startFadeTime`,
    `visuals.passengerPoolSize`, `storage.settingsKey`); passage / tunnel geometry constants
    live with the other layout constants in `cityLevel.ts`.
*   No allocation in per-frame or per-step code, including the new audio and coffee code.
*   Audio parameter changes use `setTargetAtTime` / `linearRampToValueAtTime` (no zipper
    noise, no clicks).
*   Every new visual (cups, bridges, trail, coffee burst) is created at startup and included
    in the warm-up.
*   **Notes for the epic:**
    1. Add the coffee rows to §3 Game rules: +3 s capped, 4 s boost ×1.3 speed, 4 active
       cups, respawn 12 s.
    2. The §4 `LevelDefinition` gains `passages` and `coffeeSpots`; `GameSession` / `World`
       gains coffee state; `TaxiState` gains `boostTime`.
    3. The level layout is no longer frozen after F2: F3 changes passages and parked cars.
    4. The F1 / F2 epic notes are still not applied.

---

## 5. Data Model (Additions/Modifications)

```text
[Existing - Modifying] GameConfig                    src/config/gameConfig.ts
  ...(all existing rule values unchanged)...
  + audio     { master 0.8, sfx 0.9, music 0.35,
                engineIdleHz 55, engineMaxHz 180, engineBoostHz 220, engineVolume 0.25,
                minImpactSpeed 1.5, maxVoices 12, lowTimeWarning 5,
                musicPauseDuck 0.3 }
  + coffee    { activeCount 4, triggerRadius 2.2, minSpacing 35, respawnTime 12,
                respawnMinDistance 40, timeBonus 3, boostTime 4,
                boostSpeedMul 1.3, boostAccelMul 1.5, boostFadeTime 1 }
  camera  + startFadeTime 0.35
  visuals + passengerPoolSize 2, coffeeSpinHz 0.4, tunnelClearance 4.5, tunnelLength 14
  storage + settingsKey 'taxitaxi.settings'
  (starting values; tuned by playtest)

[Existing - Modifying] LevelDefinition               src/level/types.ts
  + passages     Passage[]
  + coffeeSpots  CoffeeSpot[]
  buildings      side-block buildings next to passages are narrower (values change)
  parkedCars     ~23 → ~55 entries; 2 vans inside open passages
  obstacles      lamps near passage mouths removed

[New] Passage                                        src/level/types.ts
  id      string            'PA1'..'PA4'
  x, z    number            centre
  axis    'x' | 'z'         direction of travel
  width   number            5.5
  length  number            block depth (42)
  covered boolean           true for (1,2) and (2,1)

[New] CoffeeSpot
  id      string            'C01'..'C14'
  x, z    number

[Existing - Modifying] ParkedCar
  + body?  'van'            render hint only; hitbox unchanged

[Existing - Modifying] TaxiState                     src/sim/vehicle.ts
  + boostTime   number      seconds of boost left (0 = none)

[New] CoffeeState (World.coffee)                     src/sim/coffee.ts
  cups    { spotId, active: boolean, respawnIn: number }[]

[Existing - Modifying] SimEvent                      src/sim/events.ts
  + coffeeCollected { spotId, x, z, timeBonus }

[Existing - Modifying] CityDecor                     src/level/cityDecor.ts
  + tunnels      { passageId, x, z, axis, width, length, yMin, yMax, style, seed }[]
  + passageFloors FlatStrip[]

[New] Settings (persisted)                           src/storage/settings.ts
  sound  boolean  default true
  music  boolean  default true
```

---

## 6. File Plan (Concrete Changes)

Closest analogues:
- `src/storage/bestScore.ts` for settings;
- `rides.ts` `reachedSpot` + the marker handling in `sceneView.ts` for coffee;
- `popups.ts` for the bonus popup;
- the corner L-pair handling in `cityLevel.ts` / `cityDecor.ts` for the passage splits and
  tunnel style grouping.

| Action | Path | Change / Note |
|--------|------|---------------|
| **Config & level** | | |
| Modify | `src/config/gameConfig.ts` | add `audio`, `coffee` sections; `camera.startFadeTime`; `visuals` additions; `storage.settingsKey` |
| Modify | `src/level/types.ts` | `Passage`, `CoffeeSpot`, `ParkedCar.body`, `LevelDefinition.passages/coffeeSpots`, `CityDecor.tunnels/passageFloors` |
| Modify | `src/level/cityLevel.ts` | `PASSAGE_WIDTH`, `PASSAGE_MOUTH_CLEAR`; widen one alley in the 4 side blocks (block loop ~:173); export `passages`; denser parked-car rule + 2 passage vans; skip lamps / parked cars at mouths; `coffeeSpots` list |
| Modify | `src/level/cityDecor.ts` | `tunnels[]`, `passageFloors`, force style / seed groups for passage halves + bridge, treat passage sides as non-street in `streetSides` |
| **Sim** | | |
| New | `src/sim/coffee.ts` | cup state, spawn / respawn with spacing, collect check, emits `coffeeCollected` |
| Modify | `src/sim/events.ts` | add `coffeeCollected` |
| Modify | `src/sim/vehicle.ts` | `TaxiState.boostTime`, reset in `resetTaxi` |
| Modify | `src/sim/taxiPhysics.ts` | boosted cap / accel, smooth cap fade-out (replaces instant clamp at :19), steer authority on base `maxSpeed` |
| Modify | `src/sim/world.ts` | step coffee after rides; collider list built once at reset; reuse the `Set`; reset coffee on restart |
| Modify | `src/sim/collision.ts` | taxi OBB once per iteration, AABB / radius pre-reject |
| Modify | `src/sim/aiTraffic.ts` | cache forward / right per car per step |
| **Audio** | | |
| New | `src/audio/audioEngine.ts` | context, buses, unlock / suspend / resume, mute ramps |
| New | `src/audio/sfx.ts` | synth recipes + shared noise buffers, voice limit |
| New | `src/audio/engineSound.ts` | continuous engine voice driven by speed / throttle / boost |
| New | `src/audio/music.ts` | fetch + decode the CC0 loop after menu shows, seamless loop, duck / stop / restart |
| New | `src/assets/audio/music-loop.ogg` | downloaded CC0 / public-domain music loop (≤ 1.5 MB) |
| New | `src/assets/audio/*.ogg` (only if needed) | individual CC0 SFX samples replacing weak synth recipes; each listed in `CREDITS.md` |
| New | `src/audio/gameAudio.ts` | event → sound mapping, phase handling, low-time ticks, settings apply |
| New | `src/storage/settings.ts` | load / save `{ sound, music }` with fallback |
| **Input & UI** | | |
| Modify | `src/input/touch.ts` | remove per-read spread |
| Modify | `index.html` | `Sound` / `Music` switches in pause panel and start screen, start-screen controls card (keyboard + touch variants, goal + tips lines), coffee badge, start-fade overlay |
| Modify | `src/style.css` | switch styling, controls card (key caps, phone diagram), `popup bonus` (green), coffee badge + bar, fade overlay; HUD state changes via `visibility` / `opacity` |
| Modify | `src/ui/menus.ts` | wire switches (start + pause share settings) + UI click callback; pick controls variant via `matchMedia('(pointer: coarse)')`; hide `#loading` after warm-up frame |
| Modify | `src/ui/hud.ts` | coffee badge / bar, passenger pill without `display` toggle |
| Modify | `src/ui/popups.ts` | `bonus` variant |
| Modify | `src/ui/debugPanel.ts` | worst frame (3 s), programs, geometries, textures |
| **Render** | | |
| New | `src/render/models/coffeeModel.ts` | cup + lid + sleeve + steam + ground ring |
| Modify | `src/render/models/buildingModel.ts` | bridge / tunnel volume builder (facades, soffit, interior strip) |
| Modify | `src/render/models/groundModel.ts` | passage floor paving |
| Modify | `src/render/models/vehicleModels.ts` | van body for `ParkedCar.body === 'van'` |
| Modify | `src/render/visualFactory.ts` | coffee visual, bridge `BuildingVisual`, precomputed lens keys, quadrant-chunked static batch |
| Modify | `src/render/sceneView.ts` | pooled coffee visuals (spin / bob / visibility), bridges as fade targets, full warm-up frame in `prepareWarmUp`, boost trail, no per-light array |
| Modify | `src/render/passengerView.ts` | passenger pool, re-skin per ride, no per-frame `Set` / `filter` |
| Modify | `src/render/buildingFade.ts` | `yMin` per target, allocation-free slab test |
| Modify | `src/render/cameraRig.ts` | scratch vectors |
| Modify | `src/render/effects.ts` | upload attributes only while alive; coffee burst + speed-trail variants |
| Modify | `src/render/debugDraw.ts` | coffee spots + passages |
| **Glue** | | |
| Modify | `src/game/game.ts` | create `GameAudio`; feed events, phase, per-frame state; unlock on Start / confirm; warm-up render + `initTexture`; start fade gating the timer; debounced resize; frame-time history for debug; green bonus popups on `coffeeCollected`, `pickedUp`, `delivered`; scratch vectors at :189 |
| Modify | `src/game/gameLoop.ts` | expose last frame delta for debug worst-frame; tell audio when the tab is hidden |
| **Docs** | | |
| Modify | `CREDITS.md` | music loop + any CC0 SFX (source URL, author, licence); other sounds synthesised at runtime |

---

## 7. Manual Verification (No Tests)

Desktop: `npm run dev`. Phone: `npm run dev:host`, LAN URL in landscape. `?debug` where noted.
`npm run build` (strict `tsc` + `vite build`) must pass before each round.

- [ ] **Verify AC-1:**
  - Load the page: silence, and no console errors.
  - Click Start: music and engine start.
  - Pause (Esc), hide the tab, rotate the phone to portrait: audio stops. Resume: it comes
    back.
  - In Firefox with `media.webaudio.enabled=false`: the game runs silently with no errors.
- [ ] **Verify AC-2:** idle hum at standstill; pitch rises smoothly to the top while holding W;
  it relaxes when W is released; brighter in boost; lower when reversing; no engine in the menu
  or on game over. On the phone (auto-accelerate) the pitch follows speed.
- [ ] **Verify AC-3:** drive into a wall slowly (silent below threshold), then fast (loud thud);
  hit a civilian car (crash + blip), a parked car (crash + blip), police (crash + siren whoop +
  blip); hit again during cooldown (crash, no blip); pick-up chime, drop-off ka-ching, coffee
  slurp; let time drop under 5 s (ticks each second, stop after a pick-up); game-over sting;
  button clicks.
- [ ] **Verify AC-4:** music loops in the menu and while driving with no audible seam after
  3 minutes; ducks on pause; stops on game over; restarts on Restart; DevTools network shows
  the music file loading after the menu appeared; block the file → game runs, no music, no
  errors.
- [ ] **Verify AC-5:** start screen `Sound` / `Music` switches each toggle independently (no
  click noise); pause panel switches show the same state and change it too; no mute button
  in the HUD; reload → choices kept; private window with storage blocked → switches still
  work for the session.
- [ ] **Verify AC-6/7:** `?debug`: note the programs / geometries / textures after the loading
  screen. Play Menu → Start → pick-up → drop-off → coffee → hit → game over → Restart. The
  counters never increase.
- [ ] **Verify AC-8:** play 10 rides: each passenger looks different; geometries count stable;
  no `dispose` in a Performance recording.
- [ ] **Verify AC-9:** DevTools → Performance, 30 s of driving through dense blocks: no
  regular minor-GC events; JS heap flat (no sawtooth).
- [ ] **Verify AC-10:** Start → short fade from black, the timer starts after the fade;
  worst-frame ≤ 25 ms over the first 3 s. Pick up a passenger and floor it down a street lined
  with buildings → worst-frame ≤ 25 ms. On the phone: no visible stutter at Start or after a
  pick-up; HUD does not jump when the passenger pill appears.
- [ ] **Verify AC-11:** `?debug` desktop draw-call count within +9 of F2 (151); FPS unchanged
  or better; shadows still correct at chunk borders.
- [ ] **Verify AC-12:** drive through each of the 4 passages from both ends; taxi fits with
  room to spare at low speed; walls are solid but cost no time; mouths are free of lamps and
  parked cars; `?debug` shows `passages` and no AI route inside; rides / spots unchanged.
- [ ] **Verify AC-13/14:** in the 2 covered passages a bridge spans the alley with matching
  facades; while the taxi is under it the bridge fades and the taxi stays visible; after the
  exit it returns; no hitch on the first fade of a bridge.
- [ ] **Verify AC-15:** in the 2 open passages a parked van stands against one wall; scraping
  past is possible; hitting it costs −5 s, sparks and sound; exiting a passage meets
  cross-traffic in both directions.
- [ ] **Verify AC-16/17:** 4 cups visible; drive through one at full speed → collected, `+3.0`
  green popup, time +3 (never above 30.0), top speed visibly higher for 4 s (`?debug` speed
  ≈ 20.8 m/s) then eases back without a jolt; a second cup during boost refreshes the timer;
  the collected cup reappears elsewhere after about 12 s, not right next to the taxi; Restart
  resets the cups.
- [ ] **Verify AC-18:** cups spin and bob with steam; HUD coffee badge drains during boost;
  speed trail behind the taxi only while boosted; compass still points to the ride target;
  `?debug` draws coffee spots. Pick-up / drop-off show green `+16.0` / `+14.4` popups; with
  time near the cap the popup shows the amount actually added.
- [ ] **Verify AC-19:** both kerbs of every street noticeably fuller (about 55 cars); no parked
  car in a spot's pick-up zone, at a passage mouth or in the last bay before a crosswalk;
  hitting one costs −5 s; mobile tier draw calls / triangles still within the F2 targets.
- [ ] **Verify AC-20:** every file from `git ls-files | grep -iE "\.(ogg|mp3|wav)$"` has a
  `CREDITS.md` entry with source URL and a CC0 / public-domain licence.
- [ ] **Verify AC-21:** desktop start screen shows the keyboard card (W / S / A / D, Esc / P,
  arrows alias), goal and tips lines; phone (or DevTools touch emulation, landscape
  844 × 390) shows the touch diagram instead; Start button stays visible and tappable.

---

## 8. Open Questions

Resolved by the developer on 2026-11-26. Q11 and Q12 were not answered explicitly; the
proposed defaults apply.

- [x] **Q1:** Sound source. **Resolved:** procedural Web Audio synthesis by default; downloaded
  CC0 samples are allowed where synthesis falls short.
- [x] **Q2:** Music. **Resolved:** yes, one downloaded copyright-free (CC0 / public-domain)
  loop with its own Music toggle, credited in `CREDITS.md`.
- [x] **Q3:** Mute controls. **Resolved:** `Sound` and `Music` toggles on the start screen and
  in the pause panel only. No HUD button, no keyboard shortcut. Default on, persisted.
- [x] **Q4:** Coffee effect. **Resolved:** +3 s (capped at 30 s) plus a 4 s boost (×1.3 top
  speed, ×1.5 acceleration).
- [x] **Q5:** Coffee spawning. **Resolved:** 4 active cups out of about 14 curated risky spots;
  respawn 12 s later at another spot ≥ 40 m from the taxi; reset on Restart.
- [x] **Q6:** Shortcuts. **Resolved:** as proposed:
  - 4 passages (5.5 m wide) through the side blocks;
  - 2 covered tunnels and 2 open alleys, each open alley with a parked van and a coffee cup;
  - mid-block exits into cross traffic;
  - no AI inside the passages;
  - wall scrapes stay free.
- [x] **Q7:** Parked cars. **Resolved:** about 55 total.
- [x] **Q8:** Low-time warning. **Resolved:** yes, a tick each second under 5 s.
- [x] **Q9:** Start fade. **Resolved:** yes, a 0.35 s fade from black with the timer held.
- [x] **Q10:** Bonus popups. **Resolved:** yes, green `+N` popups on pick-up, drop-off and
  coffee (AC-18).
- [x] **Q11:** F2 phone measurements. **Default applied:** treated as passed; re-checked after
  F3 via AC-10.
- [x] **Q12:** Branch. **Default applied:** implement on `main`, as in F1 / F2.
- [x] **Added by developer:** explain the controls on the start page (AC-21).

---

## 9. Post-Implementation Notes

Implemented 2026-11-26 on `main` (Q12).

**What was built:**
- Audio (`src/audio/`): Web Audio engine with sfx / music buses, synthesised SFX, engine voice,
  low-time tick, and the CC0 music loop. Sound / Music switches live on the start screen and in
  the pause panel, persisted by `src/storage/settings.ts`.
- Frame drops:
  - full GPU warm-up behind the loading screen;
  - pooled passenger looks;
  - allocation-free fade test, collisions, AI, input, camera and effects;
  - HUD toggled by visibility;
  - debounced resize;
  - 0.35 s start fade that holds the timer;
  - debug panel shows worst frame and GPU counters.
- Shortcuts: 4 passages (5.5 m) through the side blocks, 2 covered by building bridges that fade
  over the taxi, 2 open ones with a delivery van; alley paving.
- Coffee: 14 risky spots, 4 cups active; +3 s (capped) and a 4 s boost (×1.3 speed, ×1.5
  accel) with an eased cap; cup model, ring, burst, trail, HUD badge, green `+N` popups (also on
  pick-up / drop-off).
- 54 parked cars (was 23).
- Controls card on the start screen (keyboard or touch variant).

**How it was verified:**
- `npm run build` clean (strict `tsc` + `vite build`).
- A scratch sim script (bundled with rolldown from the repo sources into the session scratchpad,
  not committed) drove through every passage both ways, hit the van, collected coffee, checked
  boost / cap easing / respawn / spacing, and checked no parked car or coffee spot overlaps a
  collider.
- Headless Chrome (Playwright, SwiftShader) against the running dev server:
  - desktop and 844 × 390 touch emulation, menu → Start → drive → pause → reload;
  - GPU counters constant after warm-up;
  - one AudioContext created at the first click and running;
  - settings persisted;
  - no console errors.
- Close-up renders were made through a route-intercepted page (no repo file). They covered the
  passages, bridges, van, coffee cup and trail.
- Nothing test-related was added to the repo.

**Deviations from the plan:**
- **Passenger pool.** 8 prebuilt looks handed out round-robin (`passengerPoolSize: 8`) instead
  of 2 re-skinned models. Re-skinning would change vertex counts (optional bag), and 8 looks
  keep consecutive passengers different.
- **Music format.** One 112 kbps MP3 (1.1 MB; plays in every browser incl. Safari) instead of
  OGG + MP3. The source "Sunny City" by MintoDog is CC0, recorded in `CREDITS.md`.
- **AudioContext timing.** Created on the first gesture (not at startup), so Chrome logs no
  autoplay warning. The music bytes are prefetched after the menu shows and decoded at that
  gesture.
- **Pause vs hidden.** Pause ducks the music and silences the engine; the context is only
  suspended while the tab is hidden or the portrait overlay shows.
- **Event payloads.** `pickedUp` / `delivered` gained `added` (time actually gained after the
  cap) for the bonus popups. `TaxiState` gained `speedCap` (eased boost cap). Reversing is not
  boosted.
- **Bridges and neighbours.** Each covered passage crosses the block's other alley, so the
  bridge touches 4 buildings. Only the two probed at the passage middle share its style.
- **Traffic at passage exits.** Inner passage mouths meet one-way traffic (routes R3 / R4 / R5);
  ring mouths meet two-way traffic.
- **Van clearance.** The van leaves ≈ 3.6 m free. The exact passage centreline clips it by
  0.1 m, so the player must steer to the free side (intended risk).
- **Coffee cup size.** The cup is drawn ×1.8 so it reads from the chase camera. The cup and
  trail sit above the sidewalk / paving height.
- **Debug panel.** Its lines are built in `game.ts` (`debugPanel.ts` unchanged). It also shows
  `cap`, `boost` and the coffee cups.

**Follow-ups for the developer:**
- **Measure on real hardware (AC-10).** With `npm run dev:host` + `?debug`, check worst frame
  ≤ 25 ms after Start and after a pick-up at full throttle, and the phone FPS budget.
  SwiftShader cannot judge this.
- **AC-11 is 1 draw call over the +9 target** on desktop (161 vs 151). The likely source is
  the tunnel bridges.
- **Listen to the sounds and music:**
  - confirm they sound right in a real browser;
  - check the loop seam: MP3 encoder padding may leave a ~25 ms seam at the 80 s loop point;
  - any weak synth recipe can be swapped for a Kenney CC0 sample (Q1).
- **Re-roll side effect.** The denser parked-car rule renumbers parked-car ids, so their body
  types and colours re-rolled.
- **Epic doc.** The epic notes from §4 (coffee rules, `passages` / `coffeeSpots`, layout no
  longer frozen) plus the F1 / F2 notes are still to be applied to the epic.

**Playtest follow-up (2026-11-26):**
- **Brakes twice as strong:** `taxi.brakeDecel` raised from 14 to 28 in `src/config/gameConfig.ts`.
- **4 more shortcuts:** one per corner block (`PA5`–`PA8` in `PASSAGE_BLOCKS`, `src/level/cityLevel.ts`). There are now 8 passages:
  - 4 are covered: `PA2`, `PA4`, `PA5`, `PA8`;
  - 4 are open, each with a van: `PA1`, `PA3`, `PA6`, `PA7`.
- **Corner-block axes:** chosen so that no passage mouth opens onto a pick-up spot.
- **Knock-on effects:**
  - coffee spots went from 14 to 18 (each passage gets one);
  - parked cars went from 54 to 48, because the new mouths keep their bays clear.
- **Verification:** the scratch sim drove all 8 passages with no wall contacts. Close-up renders of `PA5`, `PA6` and `PA8` looked right.

**Playtest follow-up 2 (2026-11-26):**
- **Hit cars stop for 10 s:** an AI car hit by the taxi stays stopped and pushable for 10 s (`vehicles.hitStunTime`).
  - It slides to a stop (`knockFriction`) and never goes through buildings or parked cars.
  - When the 10 s end, it merges back onto its lane over `recoverTime` (1.5 s).
  - Logic: `stepStunned` in `src/sim/aiTraffic.ts`, `World.stun` in `src/sim/world.ts`.
- **AI cars are half the taxi's mass** (`vehicles.aiMassRatio: 0.5`). `resolveTaxi` in `src/sim/collision.ts` splits the overlap by mass and exchanges momentum, so the taxi shoves cars and keeps most of its speed.
- **AI cars stop only on contact (developer request).** The old "hold while the next move would overlap the taxi" check is removed. A car drives until it touches the taxi, and that contact stuns it. A taxi parked in a lane therefore gets bumped, which costs −5 s once the cooldown is over.
- **Parked cars stay immovable.** They are baked into the merged static mesh.
- **Scratch-sim result:** head-on ram at full speed gave one −5 s, and the car was knocked back at 7.7 m/s. The taxi kept 9.5 m/s. The car stayed put while the taxi reversed, then merged back after 10 s and waited without contact. A 3 s sideways shove moved a car 10 m with no wall penetration.

**Playtest follow-up 3 (2026-11-26) — fun riders:**
- **Cabriolet taxi.** No roof or pillars, just a windshield, an open cockpit (red seats and a steering wheel) and a roll bar carrying the TAXI sign (`cockpit` and `TAXI_COCKPIT` in `src/render/models/vehicleModels.ts`). The hitbox is unchanged.
- **Driver.** A driver in a yellow cap now sits behind the wheel, with hands on the wheel that follow the steering.
- **Passenger.** While on board, the ride's passenger sits on the back bench. It reuses the passenger's own pooled look, handed over by `PassengerView` to `RiderView`.
- **G-forces.**
  - Both riders lean with the taxi's sideways and forward acceleration, read from the sim's yaw rate and speed change. They sit on underdamped springs, so they wobble.
  - The driver leans moderately.
  - The passenger over-reacts ×2.8: slides across the bench, leans out over the door, arms flying.
- **Crashes.** Every crash jolts both riders.
  - Above 4 m/s, the passenger is flung out and hangs from the roll bar by one hand for 2.6 s. The body trails behind the car like a flag (more at speed), legs flapping and the free arm flailing. Then they drop back into the seat.
- **Code.** `src/render/riderView.ts` drives all of this, render only, and the sim is untouched. Tuning lives in `gameConfig.visuals.rider*`.
- **Verification.** Close-up renders of the seated pose, both turn directions, the chase-camera view and the crash hang.

**Playtest follow-up 4 (2026-11-26) — parties:**
- **Driver.** Now wears a white shirt and dark trousers, plus the yellow cap.
- **Parties of 1–3.** Each ride's passenger is now a party of 1–3 people, with the size and seats seeded by the sim passenger id.
  - The party waits side by side at the kerb, everyone waving.
  - They walk to the door together.
  - They sit on distinct random seats: the front passenger seat or the back bench left, middle or right.
  - The same people step out at the destination: the riding party is handed over to the alighting passenger, so the colours match.
- **Party in motion.**
  - Each rider leans and slides with slightly different spring tuning.
  - On a hard crash, all of them hang from the roll bar at spread-out hand holds.
- **Look pool.** `visuals.passengerPoolSize` is now 9 (three parties of up to 3), and blob shadows cover each party member.
- **Code.** `src/render/passengerView.ts` (parties) and `src/render/riderView.ts` (up to 3 riders), plus `TAXI_COCKPIT.seats` in `src/render/models/vehicleModels.ts`.
- **Verification.** Renders of a 3-person party waiting, seated, turning and hanging.

**Playtest follow-up 5 (2026-11-26):** more coffee. There are now 8 cups out at a time instead of 4 (`coffee.activeCount`). A collected cup respawns after 8 s instead of 12 s. The minimum distance between cups is now 25 m instead of 35 m; when that cannot be met, a respawning cup goes to the free spot farthest from the taxi.

**Playtest follow-up 6 (2026-11-26):** phones get a closer chase camera, set by `camera.mobileChase` = height 14 / distance 7 / look-ahead 5 (desktop stays at 22 / 10 / 4). `CameraRig` picks it when the render tier is `mobile`. In an 844 × 390 emulation the taxi is now drawn about 1.6× larger.

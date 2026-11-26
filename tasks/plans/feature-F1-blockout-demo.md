# Feature F1 — Blockout demo: full gameplay with hitbox-only graphics

**Epic:** [epic-taxitaxi-threejs.md](epic-taxitaxi-threejs.md) (Approved)
**Feature ID:** F1
**Author:** Claude (Opus)
**Date:** 2026-11-26
**Status:** Complete

> Stack locked: TypeScript (strict) + Vite + three.js (WebGL2), static output only, HTML/CSS overlay
> UI, custom 2D arcade physics (no physics library). Greenfield repo — this feature creates the
> whole project scaffold. Every visible object is a coloured box sized like its future model.
> **No automated tests, manual verification only** (project directive; overrides the epic's
> Vitest line — see §4 notes for epic).

---

## 1. Why (Step Goal)

**Before:** the repository holds only a README, a `.gitignore` and the Unity prototype recording.
No code, no build, nothing playable.

**After:** a browser build of TaxiTaxi in which **every rule and system from the epic works**,
drawn entirely with primitive coloured boxes:

- A small, closed, looping city (ring road with curved corners, street grid, four signalled
  crossings, central planter plaza) defined in one level-data module.
- A drivable taxi (desktop WASD/arrows, mobile landscape touch with auto-accelerate) followed by a
  steep chase camera; buildings fade when they hide the taxi.
- AI civilian and police cars looping fixed routes and obeying traffic lights, parked cars,
  solid street furniture.
- The full taxi ride loop (visible passenger pick-up → destination drop-off), the timer / bonus
  decay / cap / penalty / cooldown rules, compass, HUD, start and game-over screens, best score
  in `localStorage`.
- A debug overlay for tuning.

Its purpose is the epic's **playtest gate**: the developer plays full sessions on desktop and a
real phone and judges whether the game is fun and usable *before* any art is made in F2. The
simulation/presentation split, single tuning config and render-binding seam built here are what
let F2 swap boxes for models without touching gameplay.

---

## 2. Acceptance Criteria

**Scaffold & architecture**

- [x] **AC-1** (F1.1): Project builds and runs as a static site.
  → `npm install` then `npm run dev` serves the game; `npm run dev:host` exposes it on the LAN for
  phone testing; `npm run build` runs `tsc --noEmit` (strict) then `vite build` into `dist/` with
  no errors; `vite.config.ts` uses `base: './'` so `dist/` works from any static host path.
  → Evidence: `package.json:8` (dev:host), `vite.config.ts:3` (base), `npm run build` passes (tsc strict + vite build).
- [x] **AC-2** (F1.2): Simulation is separate from presentation.
  → Everything under `src/sim/`, `src/level/`, `src/config/` imports nothing from `three` or the
  DOM. The render layer (`src/render/`) and UI (`src/ui/`) only read sim state / consume sim
  events.
  → Evidence: grep for `three`/`document.`/`window.` in `src/sim`, `src/level`, `src/config` → no matches.
- [x] **AC-3** (F1.3): Fixed-timestep simulation with interpolated rendering.
  → `src/game/gameLoop.ts` steps the sim at `config.sim.stepHz` (60 Hz) with an accumulator,
  frame time clamped to `config.sim.maxFrameTime` (0.25 s); every dynamic vehicle keeps previous
  and current transform; the renderer draws `lerp(prev, curr, alpha)`. Gameplay (timer, speeds)
  behaves identically at 30/60/120 fps.
  → Evidence: `src/game/gameLoop.ts:50` (accumulator), `src/render/sceneView.ts:84` (interpolatedPose), `src/sim/world.ts` storePrevious.
- [x] **AC-4** (F1.4): Single tuning config.
  → Every gameplay number (rules table, ride trigger/spacing, taxi driving, AI speeds and
  spacing, light phases, camera, fade, feedback timings, quality tiers, vehicle/obstacle
  dimensions) lives in `src/config/gameConfig.ts`; no magic numbers for these in other modules.
  → Evidence: `src/config/gameConfig.ts:103`.
- [x] **AC-5** (F1.5): Render-binding seam.
  → `src/render/visualFactory.ts` exposes `createVisual(kind, options)` returning an
  `Object3D` per entity kind (`taxi`, `civilian`, `police`, `parked`, `passenger`, `building`,
  `obstacle:*`, `spotMarker`, `destinationMarker`, `trafficLightHead`). F1's implementation returns
  boxes whose size equals the entity's hitbox / footprint from config or level data. No other
  module constructs entity meshes directly.
  → Evidence: `src/render/visualFactory.ts:85` (createVisual), `:132` (createInstancedVisual); entity meshes only created there (sceneView builds flat static ground only).

**Level**

- [x] **AC-6** (F1.6): Data-driven, closed, looping city.
  → `src/level/cityLevel.ts` exports one `LevelDefinition` (shape in §5) containing nodes/roads,
  building footprints, static obstacles, spawn, routes, traffic lights, parked cars, AI car
  placements and spots. Layout (proposal, Q3): ring road centreline at ±90 m with 20 m-radius
  curved corners; internal streets at x = ±30 and z = ±30 forming a 3×3 block grid inside the
  ring; centre block is a plaza with planters; 4 four-way crossings at (±30, ±30) are signalled;
  internal streets meet the ring at 8 unsignalled T-junctions. Roads 12 m kerb-to-kerb
  (2.5 m parking strip + 3.5 m lane + 3.5 m lane + 2.5 m parking strip, right-hand traffic),
  3 m sidewalks. A continuous ring of perimeter buildings outside the ring road closes the city;
  the taxi cannot leave the map.
  → Evidence: `src/level/cityLevel.ts:396` (LevelDefinition), perimeter wall `:213`, spawn `:291`; sanity script: no route/spawn/spot overlaps with statics.
- [x] **AC-7** (F1.7): Level renders as boxes.
  → Ground, road surfaces, sidewalks and lane markings are merged static meshes (flat boxes,
  distinct greys / white); each building is a box of its footprint × height (heights vary
  8–30 m, set in level data); lamps, signal poles, planters are `InstancedMesh` boxes.
  → Evidence: `src/render/sceneView.ts:134` (merged ground/plaza/roads/markings, building boxes, instanced lamps/poles/planters/parked).

**Driving & camera**

- [x] **AC-8** (F1.8): Desktop controls.
  → W/↑ accelerate, S/↓ brake then reverse once stopped (speed < `taxi.stopThreshold`) while held,
  A/← and D/→ steer; no key = coast (speed decays by `taxi.coastDecel`). No auto-accelerate on
  desktop.
  → Evidence: `src/sim/taxiPhysics.ts:14`, `src/input/keyboard.ts`; headless check: W → 16 m/s, release coasts, S → −5 m/s reverse.
- [x] **AC-9** (F1.9): Mobile landscape touch controls.
  → Pointer Events track all active touches: touch on left half = `steerLeft`, right half =
  `steerRight`, both halves = `brake` (reverse once stopped, while held, straight only). Taxi
  auto-accelerates whenever not braking. Releasing returns to accelerating.
  → Evidence: `src/input/touch.ts:11`, `src/input/inputManager.ts:17`; mobile emulation: auto 8.1 m/s, both sides → −5 m/s, release → forward.
- [x] **AC-10** (F1.10): Input abstraction.
  → `src/input/inputManager.ts` produces one `InputState` (`throttle`, `brake`, `steerLeft`,
  `steerRight`, `mode: 'keyboard' | 'touch'`) per step; sim reads only `InputState`. Mode follows
  the last-used device (a touch switches to `touch` = auto-accelerate; a key press switches to
  `keyboard`).
  → Evidence: `src/input/inputManager.ts:17` (mode = last-used device).
- [x] **AC-11** (F1.11): Mobile page hygiene.
  → Viewport meta disables zoom; `touch-action: none`, `user-select: none`,
  `overscroll-behavior: none`, `-webkit-touch-callout: none` on the game root; `gesturestart` and
  multi-touch `touchmove` default prevented (iOS). Portrait orientation on a touch device pauses
  the game and shows a full-screen instruction overlay ("Rotate your device — TaxiTaxi is played
  in landscape" with a rotate icon). Back in landscape the overlay hides and the pause menu
  (AC-27b) is shown, so the player resumes deliberately (Q6).
  → Evidence: `src/style.css:18`, `src/input/touch.ts:30`, `src/ui/rotateOverlay.ts:22`; emulation: pinch keeps scale 1, portrait → overlay + paused, landscape → pause menu.
- [x] **AC-12** (F1.12): Taxi arcade driving model.
  → `src/sim/taxiPhysics.ts`: scalar speed along heading, acceleration / brake / coast decel,
  max forward and reverse speeds, steer angle eased toward target at `taxi.steerSpeed`, yaw rate
  from a bicycle model (`speed × tan(steer) / wheelbase`) with steering authority reduced at
  high speed. No lateral slip in F1.
  → Evidence: `src/sim/taxiPhysics.ts:33` (bicycle yaw, speed-scaled authority).
- [x] **AC-13** (F1.13): Chase camera.
  → `src/render/cameraRig.ts`: camera sits `camera.distance` behind and `camera.height` above
  the taxi, looking at a point `camera.lookAhead` ahead; yaw follows taxi heading with
  exponential smoothing so the view rotates with the taxi (steep top-down, as in the prototype).
  → Evidence: `src/render/cameraRig.ts:70` (chase target), smoothed yaw in `update`.
- [x] **AC-14** (F1.14): Building fade.
  → Each rendered frame, `src/render/buildingFade.ts` tests segments from the camera to the
  taxi centre and taxi roof against every building's 3D box (slab test on level data); hit
  buildings animate opacity toward `fade.opacity` (0.3), others back to 1 at `fade.speed`.
  Material switches to `transparent` / `depthWrite: false` only while opacity < 1.
  → Evidence: `src/render/buildingFade.ts:37` (slab test + opacity animation).

**Collisions & traffic**

- [x] **AC-15** (F1.15): Solid world.
  → `src/sim/collision.ts`: 2D OBB-vs-OBB separating-axis test on the ground plane. Taxi vs
  buildings, perimeter, lamps, poles, planters, parked cars and AI cars: taxi is pushed out along
  the minimum-penetration axis and its speed is reduced / slightly bounced
  (`taxi.collisionBounce`). Static obstacles never penalise. Brute-force pair checks (object
  counts are small; no broadphase in F1).
  → Evidence: `src/sim/collision.ts:40`; scenarios: building hit no penalty + bounce, planter at 16 m/s no tunnelling, wall scrape slides.
- [x] **AC-16** (F1.16): AI traffic on looped routes.
  → `src/sim/aiTraffic.ts`: each AI car follows its route polyline by arc-length distance
  (exact path following, no steering controller), accelerating toward its kind's cruise speed.
  Routes are built in `src/level/routeBuilder.ts` from node sequences: lane centre offset 1.75 m
  right of road centreline, arcs at turns and ring corners, stop lines 8 m before signalled
  crossing centres. Civilian cars come in several colours; police cars are distinct
  (blue/white box with a bar on top). Routes together cover every street segment and both axes of
  every signalled crossing.
  → Evidence: `src/sim/aiTraffic.ts:16`, `src/level/routeBuilder.ts:33`; 300 s sim: no stuck cars.
- [x] **AC-17** (F1.17): AI obeys lights and spacing, ignores the taxi.
  → AI car approaching a stop line on red (or amber when it can still stop at `aiBrakeDecel`)
  brakes to stop at the line (`StoppedAtRed`), resumes on green. Spacing: forward sensor box finds
  the nearest *AI* car ahead and limits speed to keep `followDistance`; AI cars never physically
  collide with each other. If blocked for `blockedGhostTimeout` s (deadlock), the sensor is
  ignored until clear. AI never steers or brakes for the taxi; it only holds position while its
  next move would overlap the taxi (no push-through, no avoidance — Q10). Police never chase.
  → Evidence: `src/sim/aiTraffic.ts:43` (red/amber), `:49` (spacing), `:78` (ghost), `:94` (hold on taxi); 120 s sim: 0 red-light crossings; AI queues behind stopped taxi.
- [x] **AC-18** (F1.18): Traffic lights.
  → `src/sim/trafficLights.ts`: per crossing, two opposed phases (NS / EW):
  `Green → Amber → Red → Green` using `trafficLights.green/amber/allRed` durations and a
  per-light phase offset from level data. Box signal heads on corner poles show the current
  colour (emissive red/amber/green). The taxi is never penalised for running a red.
  → Evidence: `src/sim/trafficLights.ts:25`, heads coloured at `src/render/sceneView.ts:194`.
- [x] **AC-19** (F1.19): Parked cars.
  → Static vehicles of kind `parked` at positions/headings from level data in parking strips,
  boxes sized like civilian cars, various colours, solid.
  → Evidence: `src/level/cityLevel.ts:296` (23 parked), solid via `src/sim/world.ts:64`; scenario: parked hit −5.

**Rides & rules**

- [x] **AC-20** (F1.20): Spot selection.
  → `src/sim/rides.ts` picks spots at random from the curated `level.spots` (≈16, Q4): pick-up
  ≥ `rides.minPickupDistance` (60 m) straight-line from the taxi and ≠ the last drop-off;
  drop-off ≥ `rides.minRideDistance` (80 m) from the pick-up. If no spot qualifies, the
  farthest candidate is used. Spots sit at kerbs, never in intersections or on parked cars.
  → Evidence: `src/sim/rides.ts:27`; scenario: 10 rides, all spacing rules held.
- [x] **AC-21** (F1.21): Ride loop.
  → `WaitingForPickup → OnBoard`: taxi centre within `rides.triggerRadius` of the pick-up spot
  and |speed| ≤ `rides.triggerMaxSpeed` (Q1) → time += bonus(n), clamped to cap.
  `OnBoard → Delivered`: same trigger at drop-off → time += bonus(n), clamped; score += 1;
  n += 1; next pick-up chosen immediately (`Delivered` is a single-step transition into the next
  `WaitingForPickup`). The taxi never has to wait for boarding (Q2).
  → Evidence: `src/sim/world.ts:142`, `src/sim/rides.ts:44`; scenario: fast pass ignored, slow pick-up/drop-off fire, score +1.
- [x] **AC-22** (F1.22): Visible passenger.
  → Passenger box (0.5 × 0.5 × 1.8 m) on the sidewalk at the pick-up spot, bobbing ("waving")
  while `Waiting`; on pick-up it slides to the taxi door over `rides.boardingDuration` and
  disappears (`Boarding → InTaxi`); HUD shows a passenger-on-board indicator; on drop-off a box
  appears at the taxi door, slides to the kerb over `rides.alightingDuration` and fades
  (`Alighting → gone`). A translucent pick-up zone marker is drawn at the waiting spot; the
  drop-off spot shows a destination marker (translucent ground square + tall thin column, visible
  over roofs).
  → Evidence: `src/sim/passenger.ts:55`, `src/render/sceneView.ts:215` (passenger), `:204` (markers), HUD indicator `src/ui/hud.ts`.
- [x] **AC-23** (F1.23): Timer and bonus.
  → Timer starts at 30.0, counts down in sim time only while `Playing`, can never exceed 30.0.
  bonus(n) = `max(8, 16 × 0.9^(n−1))` from `rules.bonusStart/bonusDecay/bonusMin`, applied at
  both pick-up and drop-off of ride n. HUD shows `Time: 28.3` (one decimal, rounded up so `0.0`
  appears only at game over).
  → Evidence: `src/sim/rules.ts:7`, `:12` (cap), `src/ui/hud.ts:7` (ceil format); scenario bonuses 16 … 8.50, 8, 8, 8; cap 25+16 → 30.
- [x] **AC-24** (F1.24): Penalties and cooldown.
  → On the first step of a new contact between taxi and a vehicle: civilian (moving) −5 s,
  parked −5 s, police −10 s, only if cooldown is 0; a penalised hit starts a 10 s cooldown during
  which no penalties of any kind apply (collisions still physical). Time ≤ 0 after a penalty ends
  the game immediately.
  → Evidence: `src/sim/world.ts:115`, `:131`; scenarios: civ −5 + 10 s cooldown, no penalty in cooldown, police −10, lethal hit → instant game over.
- [x] **AC-25** (F1.25): Hit feedback (Q11).
  → **Sparks:** burst at the contact point on every new vehicle contact and on static contacts
  above `feedback.sparkMinImpactSpeed` (3 m/s). Sparks must read more strongly than the models:
  `THREE.Points` with large screen-space size (`feedback.sparkSize` px), bright yellow-white
  additive blending, `depthTest: false` so they draw on top of vehicles and buildings, short
  gravity arc over `feedback.sparkDuration`. Count `feedback.sparkCount`, or
  `feedback.policeSparkCount` (with added red/blue sparks) on police hits.
  → **Screen overlay:** full-screen HTML flash layer: on a penalised hit a short red edge
  vignette flash (`feedback.hitOverlayDuration`); on a police hit a bigger, longer red/blue
  pulsing flash (`feedback.policeOverlayDuration`).
  → **Camera shake:** `src/render/cameraRig.ts` adds a decaying random offset. A "big impact"
  (any contact with impact speed ≥ `feedback.bigImpactSpeed`, vehicle or static) shakes with
  `feedback.shakeAmplitude` / `feedback.shakeDuration`; a police hit always shakes with the
  larger `feedback.policeShakeAmplitude` / `feedback.policeShakeDuration`. Shake is
  presentation-only (never moves the simulation).
  → **Cooldown & popup:** taxi flashes at `feedback.flashHz` for the whole cooldown; floating
  `−5` / `−10` HTML text at the taxi's projected screen position, rising and fading over
  `feedback.popupDuration` (`−10` larger, red).
  → Evidence: `src/render/effects.ts:46` (sparks, `depthTest: false` at `:74`), `src/ui/hitOverlay.ts:7`, `src/render/cameraRig.ts:27` (shake), dispatch `src/game/game.ts:136`, flash `src/render/sceneView.ts:183`, popup `src/ui/popups.ts:7`; headless screenshot shows sparks over car, `−5`, flashing taxi.
- [x] **AC-26** (F1.26): Compass.
  → `src/ui/compass.ts`: round indicator (left-middle of the screen, like the prototype) with an
  arrow rotated by the angle from the camera's forward direction to the current target
  (passenger while empty, destination while occupied). Colour-coded: green = go to passenger,
  orange = go to destination.
  → Evidence: `src/ui/compass.ts:11` (camera-relative angle, pickup/dropoff colour).

**Session, screens, persistence**

- [x] **AC-27** (F1.27): Game phases.
  → `Menu → Playing ⇄ Paused`, `Playing → GameOver → Playing (Restart)`. Menu shows title
  `TaxiTaxi` and a `Start` button over a showcase shot of the map (Q8): a separate menu camera
  (`camera.menuShot`) slowly orbiting high above the plaza at an angle, with AI traffic and
  lights running; the taxi waits at spawn. Start resets traffic and switches to the chase
  camera. Game over shows `GAME OVER`, `Score: N`, `Best: M` and `Restart` over the scene (traffic
  keeps running behind it). Enter / Space also activate Start / Restart.
  → Evidence: `src/ui/menus.ts:24`, menu orbit `src/render/cameraRig.ts:38`, Enter/Space `src/game/game.ts:110`.
- [x] **AC-27b** (F1.27b): Pause (Q6).
  → A pause button (top-right HUD, large enough to tap on a phone) and Esc / P on desktop switch
  `Playing → Paused`: simulation stops (timer, traffic, cooldown frozen) and a pause menu shows
  `PAUSED`, `Resume` and `Restart`. Resume / Esc / P return to `Playing` exactly where it left
  off. The game also enters `Paused` automatically when the tab is hidden or the phone turns to
  portrait (AC-11). Touches on the pause button / menus never count as steering input.
  → Evidence: pause button `src/ui/hud.ts:19`, Esc/P `src/game/game.ts:70`, tab hidden `src/game/gameLoop.ts:20`, portrait `src/game/game.ts:66`; headless: timer frozen while paused, resume continues.
- [x] **AC-28** (F1.28): Restart semantics.
  → Restart resets time (30.0), score, ride counter n = 1, cooldown, passenger/ride state, taxi
  to the single fixed spawn (position, heading, speed 0); AI cars to their initial route
  positions; traffic lights to their initial phases. Start from Menu does the same reset.
  → Evidence: `src/sim/world.ts:70` (reset), `src/game/game.ts:91`; scenario: restart → 30.0, score 0, taxi at spawn, AI at start distance.
- [x] **AC-29** (F1.29): Best score.
  → `src/storage/bestScore.ts` reads `localStorage['taxitaxi.bestScore']` at load and writes it
  on game over when beaten; every access is wrapped in try/catch and falls back to an in-memory
  value so the game works with storage unavailable (private mode).
  → Evidence: `src/storage/bestScore.ts:6`, save `src/game/game.ts:151`; headless: seeded best 2 shown on game over; localStorage throwing → game plays, no errors.
- [x] **AC-30** (F1.30): HUD.
  → HTML overlay top-left: `Time: 28.3` and `Score: 0` (white, readable at phone size, as in the
  prototype), passenger-on-board indicator, compass, pause button top-right. Plain styling only
  (F2 styles it).
  → Evidence: `src/ui/hud.ts:11`, `index.html` HUD markup; readable at 844×390 emulation.

**Debug & performance**

- [x] **AC-31** (F1.31): Debug overlay.
  → Toggled with the backtick key (`` ` ``) or enabled at load with `?debug` in the URL. Draws
  hitboxes of all vehicles and obstacles, route polylines and stop lines, every spot (current
  pick-up / drop-off highlighted) and light states; HTML panel shows FPS, phase, time, ride n,
  current bonus, cooldown remaining, taxi speed, input mode, quality tier. Hidden by default.
  → Evidence: `src/render/debugDraw.ts:34`, `?debug` `src/game/game.ts:74`, backtick `src/input/keyboard.ts:24`, panel `src/game/game.ts:209`.
- [ ] **AC-32** (F1.32): Performance tiers.
  → `src/render/renderer.ts` picks a tier (`mobile` if coarse pointer / touch-primary, else
  `desktop`): device pixel ratio clamped (`render.<tier>.dprMax`, 2 desktop / 1.5 mobile),
  antialias and the single directional shadow map on desktop only. Static geometry merged or
  instanced. Target: 60 fps desktop, never sustained below ~45 fps on a mid-range phone in
  landscape (FPS read from the debug panel).
  → Evidence: Tiers/DPR/shadows `src/render/renderer.ts:31-32`, instancing `src/render/visualFactory.ts:132`. **Frame-rate target not measured**: only headless software rendering was available (5–12 fps under SwiftShader, not representative). Needs a real desktop + mid-range phone check.
- [ ] **AC-33** (F1.33): Playtest exit criterion.
  → The developer plays full sessions (start → several rides → game over → restart) on desktop
  and on a real phone over `npm run dev:host`, and judges fun/usability. Rule or feel changes
  from that playtest are made in F1 (config values first) before F2 starts.
  → Evidence: **Pending developer playtest** on desktop and a real phone (`npm run dev:host`).

---

## 3. Out of Scope (Postponed)

- Detailed models for buildings, street furniture, vehicles, passengers, destination marker;
  lighting/sky polish; styled hit sparks; styled HUD/menus; GLB loading and compression
  (meshopt/Draco, KTX2) → **F2**.
- `CREDITS.md` (no third-party assets in F1) → **F2**.
- Sound (engine, crash, pick-up, drop-off, music) → **F3**.
- Final tuning of driving feel and timing numbers beyond the playtest gate; readability polish;
  extra feedback such as a `+16.0` bonus popup or distance-to-target readout → **F3** candidates.
- Vercel deployment, production smoke test, README play/deploy section → **F4** (F4 may run
  early to put an F1 build on a phone).
- Automated tests of any kind (project directive) → not planned in any step.
- Settings screen, leaderboard, accounts, analytics → not in this epic.

---

## 4. Technical Decisions

Adopted verbatim from epic §3: TypeScript + Vite, static `dist/`; three.js WebGL2 without an
engine; HTML/CSS overlay UI; simulation separate from presentation; data-driven level; single
tuning config; fixed-timestep simulation with interpolation; input abstraction; debug overlay;
locked game rules; controls; camera & fade; performance budget; no analytics; English; metres
and seconds.

| Component | Choice / Implementation |
|---|---|
| Package manager / runtime | **npm**, Node 24 (installed: v24.13.0). Exact versions pinned in `package.json` at scaffold time (latest stable `three`, `@types/three`, `vite`, `typescript`). |
| Language settings | `tsconfig.json`: `strict`, `noUncheckedIndexedAccess`, `module`/`moduleResolution` `bundler`, target ES2022. |
| Physics | **No physics library** (the epic's one-time decision). Custom 2D ground-plane model: kinematic taxi (bicycle model), path-following AI, OBB SAT collision with push-out. Reason: arcade feel needs full control, bodies are few and box-shaped, and a library adds weight on mobile for nothing we use. |
| Coordinate convention | three.js world, y up, ground plane x/z. Heading `h` in radians; forward vector `(sin h, cos h)` in (x, z); mesh `rotation.y = h`; box visuals built facing +z. |
| Simulation step | 60 Hz fixed, accumulator, max 0.25 s frame time (tab-switch / hitch never causes catch-up spirals or timer jumps). |
| Collision shapes | Every vehicle, building and obstacle is a 2D OBB (centre, half-extents, heading); heights used only for rendering and fade. |
| AI movement | Arc-length path following on pre-built lane polylines (≈2 m waypoint spacing, arcs at turns); AI–AI spacing by forward sensor, no AI–AI physical collision. |
| Sim → presentation | `World.step()` returns a typed event list (`penaltyHit`, `contact`, `pickedUp`, `delivered`, `gameOver`); render/UI react to events and read state, never mutate it. |
| Render | Single `WebGLRenderer`, `MeshStandardMaterial` with few shared materials (one per colour); hemisphere + one directional light; shadows desktop-tier only. |
| UI | Plain DOM elements in `index.html`, styled by `src/style.css`; no UI framework. |
| Randomness | `Math.random` injected into `rides.ts` as a function parameter (so debug can force spots if needed). |
| Persistence | `localStorage` key `taxitaxi.bestScore`, integer, try/catch with in-memory fallback. |
| Fullscreen | On Start / Restart on touch devices, best-effort `requestFullscreen()` + `screen.orientation.lock('landscape')`; failures ignored (iOS unsupported) — Q7. |

**Conventions & Notes:**
*   `src/sim/`, `src/level/`, `src/config/` must not import `three` or touch the DOM.
*   No gameplay number outside `src/config/gameConfig.ts`; level geometry numbers live only in
    `src/level/cityLevel.ts`.
*   Entity meshes are only created through `src/render/visualFactory.ts` (the F2 swap point).
*   Box visuals use the exact hitbox / footprint dimensions; F2 must not change them.
*   Pausing is a game phase (`paused`): no sim steps, timer frozen. Entered by the pause button,
    Esc / P, tab hidden, or portrait orientation; left only by Resume (or Restart). Rendering
    continues so overlays stay responsive; the loop's accumulator is reset on resume so no time
    is caught up (Q6).
*   Hit feedback (sparks, overlay flash, camera shake, popups) is presentation-only, driven by
    sim events (`contact` carries impact speed and other-vehicle kind; `penaltyHit` carries
    kind and amount).
*   Dev-only `console` output allowed; nothing else is logged.
*   **Notes for the epic:** (1) §3 "Tests: Vitest…" conflicts with the project no-tests
    directive — F1 creates no tests and no Vitest dependency; the epic line should be removed.
    (2) Physics decision recorded here: no physics library. (3) Deferred item 1 (traffic/spot
    counts) gets starting values here (Q4) and final values after the F1 playtest. (4) §5 game
    phase machine gains `Playing ⇄ Paused` (pause button, Esc/P, tab hidden, portrait).
    (5) Hit feedback in the rules table grows to: sparks drawn on top of models, screen overlay
    flash, camera shake on big impacts, stronger variant of all three on police hits.
    (6) Start screen background is a showcase map shot with live traffic.

---

## 5. Data Model (Additions/Modifications)

All entities are new (greenfield), as introduced by epic §4. No database; plain TypeScript types.
Shapes below are the contract; field names may gain helpers but not lose meaning.

```text
[New] GameConfig                                  src/config/gameConfig.ts
  sim           { stepHz 60, maxFrameTime 0.25 }
  rules         { startTime 30, maxTime 30, bonusStart 16, bonusDecay 0.9, bonusMin 8,
                  penaltyCivilian 5, penaltyParked 5, penaltyPolice 10, hitCooldown 10 }
  rides         { triggerRadius 5, triggerMaxSpeed 5, minPickupDistance 60, minRideDistance 80,
                  boardingDuration 0.6, alightingDuration 0.8 }
  taxi          { length 4.5, width 1.9, height 1.5, wheelbase 2.7, maxSpeed 16,
                  maxReverseSpeed 5, accel 6, brakeDecel 14, coastDecel 2.5,
                  maxSteerAngle 0.6, steerSpeed 3, highSpeedSteerFactor 0.5,
                  stopThreshold 0.3, collisionBounce 0.3 }
  vehicles      { civilian {length 4.4, width 1.8, height 1.5, cruiseSpeed 9},
                  police   {length 4.8, width 1.9, height 1.6, cruiseSpeed 11},
                  parked   {length 4.4, width 1.8, height 1.5},
                  aiAccel 3, aiBrakeDecel 8, followDistance 6, blockedGhostTimeout 4 }
  obstacles     { lamp {0.3,0.3,5}, signalPole {0.3,0.3,4.5}, planter {4,4,0.8} }   (w,d,h)
  passenger     { width 0.5, depth 0.5, height 1.8 }
  trafficLights { green 8, amber 2, allRed 1 }
  camera        { height 22, distance 10, lookAhead 4, fov 50, yawSmoothing 4,
                  positionSmoothing 8,
                  menuShot {centerX 0, centerZ 0, radius 110, height 70, orbitSpeed 0.05} }
  fade          { opacity 0.3, speed 6 }
  feedback      { flashHz 8, popupDuration 1.0,
                  sparkCount 40, policeSparkCount 90, sparkSize 14, sparkDuration 0.5,
                  sparkMinImpactSpeed 3,
                  hitOverlayDuration 0.3, policeOverlayDuration 0.9,
                  bigImpactSpeed 7, shakeAmplitude 0.35, shakeDuration 0.3,
                  policeShakeAmplitude 0.9, policeShakeDuration 0.6 }
  render        { desktop {dprMax 2, antialias true, shadows true},
                  mobile  {dprMax 1.5, antialias false, shadows false} }
  storage       { bestScoreKey 'taxitaxi.bestScore' }
  (all values are starting points; tuned at the F1 playtest and in F3)

[New] LevelDefinition                             src/level/types.ts, data in src/level/cityLevel.ts
  bounds         { minX, maxX, minZ, maxZ }
  spawn          { x, z, heading }
  nodes          RoadNode[]      { id, x, z, signalled: boolean }
  roads          RoadSegment[]   { id, fromNode, toNode, curve?: {centerX, centerZ, radius} }
  buildings      Building[]      { id, x, z, width, depth, height, heading }
  obstacles      StaticObstacle[]{ id, kind: 'lamp'|'signalPole'|'planter'|'perimeter', x, z,
                                   width, depth, height, heading }
  parkedCars     ParkedCar[]     { id, x, z, heading, color }
  trafficLights  TrafficLight[]  (below)
  routes         Route[]         (below)
  aiCars         AiCarPlacement[]{ id, routeId, kind: 'civilian'|'police', startDistance, color }
  spots          Spot[]          (below)

[New] Spot
  id             string          'S01'..'S16'
  x, z           number          kerbside point in the parking strip where the taxi stops
  heading        number          direction of travel along the kerb
  passengerX/Z   number          sidewalk point where the passenger waits / alights

[New] Route
  id             string
  nodeSequence   string[]        closed loop of RoadNode ids (authoring form)
  points         Vec2[]          built lane-centre polyline (routeBuilder output)
  cumulative     number[]        arc length at each point; length = loop length
  stopLines      { distance, lightId, axis: 'ns'|'ew' }[]

[New] TrafficLight
  id, nodeId     string
  phaseOffset    number          seconds into the cycle at reset
  (runtime)      nsState, ewState: 'green'|'amber'|'red', cycleTime

[New] Vehicle                                     src/sim/vehicle.ts
  id             string
  kind           'taxi'|'civilian'|'police'|'parked'
  x, z, heading  number          current transform
  prevX, prevZ, prevHeading      previous-step transform (interpolation)
  speed          number          m/s along heading (negative = reverse)
  halfLength, halfWidth          hitbox
  color          string
  ai?            { routeId, distance, state: 'driving'|'stoppedAtRed', blockedTime }
  taxi?          { steerAngle, contacts: Set<string> }   (contacts → detect new hits)

[New] Passenger
  state          'waiting'|'boarding'|'inTaxi'|'alighting'|'gone'
  x, z           number          current visual position
  stateTime      number          seconds in current state

[New] Ride
  number         n (1-based)
  pickupSpotId, dropoffSpotId    string
  bonus          number          bonus(n), computed once per ride
  state          'waitingForPickup'|'onBoard'|'delivered'

[New] GameSession
  phase          'menu'|'playing'|'paused'|'gameOver'
  timeLeft       number
  score          number
  rideCount      number          completed rides
  cooldown       number          seconds remaining (0 = Normal)
  bestScore      number          loaded at start, updated at game over

[New] InputState
  throttle, brake, steerLeft, steerRight   boolean
  mode           'keyboard'|'touch'

[New] RenderBinding                               src/render/visualFactory.ts
  createVisual(kind, options) → Object3D   (F1: boxes; F2: models)
```

---

## 6. File Plan (Concrete Changes)

Greenfield; there is no existing analogue in the repo. Visual reference: the prototype video
(HUD text top-left, round green compass left-middle, steep chase camera, parked cars along kerbs,
planter plaza, curved corner roads).

| Action | Path | Change / Note |
|--------|------|---------------|
| Modify | `.gitignore` | add `node_modules/`, `dist/`, `.idea/` |
| Modify | `README.md` | short "Develop" section: `npm install`, `npm run dev`, `npm run dev:host` (phone on LAN), `npm run build`, `?debug` / backtick (F4 adds play/deploy) |
| New | `package.json` | scripts `dev`, `dev:host` (`vite --host`), `build` (`tsc --noEmit && vite build`), `preview`; deps `three`; devDeps `vite`, `typescript`, `@types/three` (exact versions) |
| New | `tsconfig.json` | strict settings per §4 |
| New | `vite.config.ts` | `base: './'` |
| New | `index.html` | viewport meta (no zoom), canvas container, HUD / compass / menu / game-over / rotate-overlay / debug-panel / popup-layer elements, `src/main.ts` entry; title `TaxiTaxi` |
| New | `src/style.css` | full-screen fixed layout, no scroll/select/touch-action, HUD, compass, menus, popups, rotate overlay (portrait media query, touch only), debug panel |
| New | `src/main.ts` | bootstraps `Game` |
| **Config** | | |
| New | `src/config/gameConfig.ts` | `GameConfig` type + the single exported `gameConfig` object (§5) |
| **Level** | | |
| New | `src/level/types.ts` | `LevelDefinition`, `RoadNode`, `RoadSegment`, `Building`, `StaticObstacle`, `ParkedCar`, `TrafficLight`, `Route`, `AiCarPlacement`, `Spot`, `Vec2` |
| New | `src/level/cityLevel.ts` | the city data: nodes, roads, buildings (incl. perimeter ring), obstacles (lamps, signal poles, plaza planters), parked cars, lights, route node sequences, AI car placements, 16 spots, spawn |
| New | `src/level/routeBuilder.ts` | node sequence → lane-centre polyline with right-hand offset, corner/turn arcs, cumulative arc length, stop lines before signalled nodes; `pointAt(route, distance)` |
| **Simulation** | | |
| New | `src/sim/math2d.ts` | Vec2 helpers, OBB type, OBB corners, SAT overlap with min-penetration axis, segment helpers |
| New | `src/sim/collision.ts` | taxi vs static / vehicle resolution (push-out, speed response), contact-set diffing for new-hit detection, contact point |
| New | `src/sim/vehicle.ts` | `Vehicle` type, factories for taxi / AI / parked from config + level, `storePrevious()` |
| New | `src/sim/taxiPhysics.ts` | input → steer/throttle/brake/reverse, bicycle-model integration, auto-accelerate in `touch` mode |
| New | `src/sim/trafficLights.ts` | phase machine per crossing, `stateFor(lightId, axis)` |
| New | `src/sim/aiTraffic.ts` | path following, stop-line braking, forward-sensor spacing, ghost timeout, hold-on-taxi-overlap |
| New | `src/sim/rules.ts` | pure functions: `bonusForRide(n, cfg)`, `addTime(t, dt, cfg)` (cap), `penaltyFor(kind, cfg)`, `tickTimer`, `tickCooldown` |
| New | `src/sim/rides.ts` | `Ride` state, spot selection with spacing + fallback, trigger check |
| New | `src/sim/passenger.ts` | passenger visual state machine and positions |
| New | `src/sim/session.ts` | `GameSession`, phase transitions, reset |
| New | `src/sim/events.ts` | `SimEvent` union |
| New | `src/sim/world.ts` | `World`: owns all sim state; `reset()`, `step(dt, input): SimEvent[]` (order: lights → AI → taxi → collisions/penalties → rides → timer/game over) |
| **Input** | | |
| New | `src/input/inputState.ts` | `InputState` type + neutral value |
| New | `src/input/keyboard.ts` | WASD + arrows key tracking, backtick debug toggle, Enter/Space confirm |
| New | `src/input/touch.ts` | Pointer Events multi-touch, left/right half mapping, iOS gesture prevention |
| New | `src/input/inputManager.ts` | merges devices into one `InputState`, last-used mode |
| **Render** | | |
| New | `src/render/renderer.ts` | `WebGLRenderer`, quality tier, DPR clamp, resize, lights, shadow setup |
| New | `src/render/visualFactory.ts` | `RenderBinding` / `createVisual` box implementation, shared colour materials |
| New | `src/render/sceneView.ts` | builds static scene from level (merged ground/roads/sidewalks/markings, buildings, instanced obstacles, parked cars, light heads), syncs dynamic visuals with interpolation, markers, passenger, light colours |
| New | `src/render/cameraRig.ts` | steep smoothed chase camera, menu showcase orbit shot, decaying camera shake (normal / police); exposes camera yaw for the compass |
| New | `src/render/buildingFade.ts` | segment-vs-box occlusion test, per-building opacity animation |
| New | `src/render/effects.ts` | on-top additive spark bursts (normal / police variant), taxi flash during cooldown |
| New | `src/render/debugDraw.ts` | hitbox / route / stop-line / spot / light-state line visuals, toggled |
| **UI** | | |
| New | `src/ui/hud.ts` | `Time:` / `Score:` text, passenger indicator, pause button |
| New | `src/ui/compass.ts` | arrow rotation and colour by target type |
| New | `src/ui/menus.ts` | start, pause and game-over screens; Start / Resume / Restart buttons |
| New | `src/ui/popups.ts` | floating `−5` / `−10` at projected taxi position |
| New | `src/ui/hitOverlay.ts` | full-screen red vignette flash (hit) and red/blue pulse (police) |
| New | `src/ui/rotateOverlay.ts` | portrait detection on touch devices, landscape instructions overlay, pause callback |
| New | `src/ui/debugPanel.ts` | FPS and state readout |
| **Glue & storage** | | |
| New | `src/storage/bestScore.ts` | safe `load()` / `save()` around `localStorage` |
| New | `src/game/gameLoop.ts` | `requestAnimationFrame` loop, accumulator, alpha, accumulator reset on resume, `visibilitychange` → pause |
| New | `src/game/game.ts` | wires World, input, render, UI; handles phase changes (incl. pause), Start/Resume/Restart, best score, fullscreen request, event dispatch to effects/overlay/shake/popups |

---

## 7. Manual Verification (No Tests)

Run `npm run dev` for desktop checks and `npm run dev:host` + open the LAN URL on a phone for
mobile checks. Use `?debug` where noted.

- [ ] **Verify AC-1:** `npm install && npm run build` → exits 0, `dist/index.html` exists;
  `npx vite preview` serves a working game.
- [ ] **Verify AC-2:** `grep -rE "from 'three'|document\.|window\." src/sim src/level src/config`
  → no matches.
- [ ] **Verify AC-3:** with `?debug`, drive a fixed lap on a 60 Hz and a 120 Hz display (or
  throttle via DevTools CPU 4× slowdown) → same top speed in the panel; timer drains 10.0 s in
  10 real seconds.
- [ ] **Verify AC-4:** change `rules.startTime` to 20 and `taxi.maxSpeed` to 25 in
  `gameConfig.ts` → game starts at 20.0 and taxi is faster; revert.
- [ ] **Verify AC-5:** `grep -rn "new Mesh\|new InstancedMesh" src` → only in
  `visualFactory.ts` / `sceneView.ts` (static geometry) / `debugDraw.ts` / `effects.ts`; with
  `?debug`, hitbox outlines coincide with box visuals for every vehicle and obstacle.
- [ ] **Verify AC-6/7:** drive the full ring road and every internal street; curved corners
  present; plaza with planters in the centre; 4 crossings with lights; try to leave the map at
  several points → always blocked by buildings.
- [ ] **Verify AC-8:** desktop: W accelerates, release → coasts to a stop, S brakes then reverses
  after stopping, A/D and arrow keys steer; no movement without input.
- [ ] **Verify AC-9:** phone landscape: no touch → taxi accelerates; hold left/right half →
  steers; hold both → brakes, then reverses straight; release → accelerates forward again.
- [ ] **Verify AC-10:** on a touch laptop, tap screen → auto-accelerate starts; press a key →
  auto-accelerate stops (debug panel shows mode switch).
- [ ] **Verify AC-11:** phone: pinch, double-tap, long-press and swipe during play → no zoom,
  scroll, text selection or callout; rotate to portrait → landscape instructions overlay, timer
  and traffic frozen; rotate back → pause menu shown, Resume continues from the same time.
- [ ] **Verify AC-12/13:** taxi turns tighter at low speed than at high speed; camera stays
  steeply above and behind, rotates smoothly with the taxi, no jitter at 60 fps.
- [ ] **Verify AC-14:** drive behind a tall building relative to the camera → it fades to
  semi-transparent, returns to opaque once clear; other buildings unaffected.
- [ ] **Verify AC-15:** drive into a building, lamp, planter → taxi stops/bounces, no time lost,
  no tunnelling at max speed; scrape along a wall → slides without sticking.
- [ ] **Verify AC-16/17/18:** with `?debug`, watch a crossing: lights cycle green → amber → red
  with opposed axes; AI cars stop at the stop line on red, queue with gaps, go on green; police
  cars drive their routes; park the taxi in a lane → AI car stops behind it without steering
  around; drive through a red → no penalty.
- [ ] **Verify AC-17 (deadlock):** watch traffic for 5 minutes in `?debug` → no permanently
  stuck AI cars.
- [ ] **Verify AC-19:** parked cars stand in parking strips; hitting one costs 5 s (outside
  cooldown).
- [ ] **Verify AC-20:** with `?debug`, complete 10 rides → every pick-up is ≥ 60 m from the taxi,
  every drop-off ≥ 80 m from its pick-up, no pick-up equals the previous drop-off.
- [ ] **Verify AC-21/22:** drive past the passenger fast → nothing; slow below 5 m/s within
  5 m → passenger slides to taxi, HUD shows on-board indicator, time +16.0 (capped at 30),
  destination marker appears; deliver → passenger walks to kerb and fades, score 1, new
  passenger waiting elsewhere.
- [ ] **Verify AC-23:** with `?debug`, read bonus for rides 1–9 → 16, 14.4, 12.96, 11.66, 10.50,
  9.45, 8.50, 8, 8; time never shows above 30.0.
- [ ] **Verify AC-24/25:** hit a civilian car → bright sparks visible on top of the boxes, red
  edge flash, `−5` popup, taxi flashes 10 s; hit another car within those 10 s → sparks but no
  time lost and no overlay; ram a wall at full speed → camera shakes, sparks, no time lost;
  scrape slowly along a wall → no sparks, no shake; after cooldown hit a police car → `−10`,
  bigger red/blue spark burst, red/blue pulsing overlay and a clearly stronger shake; with < 5 s
  left hit a car → instant GAME OVER.
- [ ] **Verify AC-26:** compass arrow points at the waiting passenger (green), then at the
  destination (orange) after pick-up; stays correct while the camera rotates.
- [ ] **Verify AC-27/28:** load → Menu over a slowly orbiting overview shot of the city with
  traffic and lights running; Start → chase camera, time 30.0, score 0, taxi at spawn, traffic
  reset; let time run out → GAME OVER with score and best; Restart (button and Enter) → all
  values reset, taxi at spawn, traffic back at initial positions.
- [ ] **Verify AC-27b:** during play tap the pause button (phone) / press Esc and P (desktop)
  → `PAUSED` menu, timer, traffic and cooldown flashing frozen; wait 10 s, Resume → time
  unchanged from the moment of pausing; Restart from pause → fresh session; switch browser tab
  and come back → game is paused; tapping the pause button never steers the taxi.
- [ ] **Verify AC-29:** score 2, reload page → game-over screen later shows Best: 2; open in a
  private window / with storage blocked in DevTools → game still plays, no console errors.
- [ ] **Verify AC-30:** phone: Time/Score readable without zooming; HUD does not cover the taxi.
- [ ] **Verify AC-31:** backtick toggles overlay on desktop; `?debug` shows it on phone;
  hitboxes, routes, spots, lights and panel values all visible and updating.
- [ ] **Verify AC-32:** desktop debug panel ~60 fps; mid-range phone in landscape stays ≥ 45 fps
  during a 3-minute session in dense traffic; panel shows `mobile` tier.
- [ ] **Verify AC-33:** developer plays several full sessions on desktop and phone and records
  fun/usability notes; agreed tweaks applied in `gameConfig.ts` / level data.

---

## 8. Open Questions

All resolved by the developer on 2026-11-26.

- [x] **Q1:** What counts as "reaching" a pick-up / drop-off spot? **Resolved:** taxi centre
  within 5 m of the spot **and** speed ≤ 5 m/s (slow down, no full stop). Both values in config.
- [x] **Q2:** Must the taxi wait while the passenger boards / alights? **Resolved:** no — bonus
  and state change apply instantly; boarding (0.6 s) and alighting (0.8 s) are purely visual.
- [x] **Q3:** Map layout and size. **Resolved:** ring road at ±90 m with curved corners, internal
  streets at ±30 m (3×3 blocks), central planter plaza, 4 signalled crossings, 8 unsignalled
  T-junctions, perimeter buildings closing the city (~230 m across, one ring lap ≈ 45 s at top
  speed).
- [x] **Q4:** Starting counts (epic deferred item 1). **Resolved:** 16 spots, 10 civilian AI
  cars, 3 police cars, ~24 parked cars, on 5 routes (ring clockwise, ring counter-clockwise, loop
  around the plaza, west loop, east loop); tuned during the playtest.
- [x] **Q5:** Are sidewalks and the plaza drivable? **Resolved:** sidewalks drivable with no
  penalty and no kerb physics; the plaza interior is blocked by solid planters, with only its
  edge walkways reachable.
- [x] **Q6:** Pause behaviour. **Resolved (changed):** there is a pause button (plus Esc / P) with
  a pause menu (Resume / Restart); portrait orientation pauses the game and shows landscape
  instructions; tab hidden also pauses. → AC-11, AC-27b.
- [x] **Q7:** Fullscreen on phones. **Resolved:** best-effort `requestFullscreen()` + landscape
  lock on Start/Restart (works on Android Chrome, ignored on iOS Safari).
- [x] **Q8:** Menu background. **Resolved (changed):** a showcase shot of the map — slowly
  orbiting overview camera — with traffic running. → AC-27.
- [x] **Q9:** Compass look. **Resolved:** round indicator at left-middle like the prototype,
  green arrow toward the passenger, orange toward the destination.
- [x] **Q10:** AI vs a taxi blocking its lane. **Resolved:** AI does not steer or brake for the
  taxi but holds position while its next move would overlap the taxi (the hit itself is
  penalised as normal).
- [x] **Q11:** Hit effects. **Resolved (extended):** sparks on every new vehicle contact and on
  static contacts above 3 m/s; sparks must be more visible than the models (drawn on top,
  large, additive); plus a screen overlay flash and a simple camera shake on big impacts; a
  police hit gets a bigger version of all three. → AC-25.

---

## 9. Post-Implementation Notes

Implemented 2026-11-26 on `main` (developer chose not to branch).

**Built:** full blockout game per §2 — TypeScript strict + Vite 8.4.0 + three 0.187.0 (TypeScript 7.0.2), 42 source modules under `src/` split into `config/`, `level/`, `sim/` (no three/DOM), `input/`, `render/`, `ui/`, `storage/`, `game/`.

**How it was verified:** `npm run build` clean; headless Chrome (Playwright from the local npx cache, SwiftShader) for desktop and 844×390 mobile emulation; throwaway scripts in the session scratchpad that bundle the sim and replay rule scenarios (rides, bonus decay, cap, penalties, cooldown, lethal hit, collisions, red-light compliance, AI hold, restart). Nothing test-related was added to the repo.

**Deviations / decisions taken during implementation:**
- 5 AI routes as proposed, but the plaza loop was replaced by a "cross loop" over both east–west streets (`R5`) so every street segment and both axes of every crossing are covered.
- Spawn moved from the parking strip into the northbound lane of x = 30 (no AI route uses it): the first test drive from the strip went straight into a parked car.
- `StaticObstacle.kind` has no `perimeter` value: the perimeter is made of ordinary buildings (so it also fades). Diagonal buildings fill the open ground outside each curved ring corner.
- Config gained a few keys beyond §5: `taxi.contactMargin`, `vehicles.aiComfortDecel/sensorRange/sensorHalfWidth/ghostDuration`; `vehicles.followDistance` is the bumper gap (3 m) rather than 6 m. Spark size/duration raised to 18 px / 0.6 s and sparks keep full brightness for the first half of their life (first screenshot looked dim).
- `src/vite-env.d.ts` added (Vite client types, needed for the CSS import).
- three r187 removed `PCFSoftShadowMap`; `PCFShadowMap` is used.
- An AI car that drives into the stopped taxi counts as hitting a moving car (−5/−10), consistent with AC-24.

**Follow-ups for the developer:**
- AC-32 frame rate and AC-33 playtest need a real browser/phone; headless rendering could not measure them.
- Passenger boarding/alighting animation and the destination column were checked in sim state only, not seen on screen — look at them in the playtest.
- Production bundle is 586 kB (three.js); Vite prints a chunk-size warning, harmless for now.
- Epic notes from §4 still to apply to the epic document (Vitest line, Paused phase, hit feedback, menu shot).

# Feature F2 — Detailing: detailed city, vehicles & characters

**Epic:** [epic-taxitaxi-threejs.md](epic-taxitaxi-threejs.md) (Approved)
**Feature ID:** F2
**Author:** Claude (Opus)
**Date:** 2026-11-26
**Status:** Complete

> Stack locked by F1: TypeScript (strict) + Vite 8 + three 0.187 (WebGL2), HTML/CSS overlay UI,
> custom sim. F2 is a **presentation-only** step: it replaces every box visual with a detailed
> model behind the F1 render-binding seam. `src/sim/`, `src/input/`, `src/storage/`, level
> geometry values and every gameplay number in `gameConfig.ts` stay untouched; hitboxes do not
> change. Mobile performance budget (≥ 45 fps sustained, mid-range phone, landscape) is a hard
> requirement. **No automated tests, manual verification only.**

---

## 1. Why (Step Goal)

**Before:** F1 delivers the complete game — every rule, the ride loop, traffic, lights, HUD,
menus, debug overlay — but everything is a flat-coloured box on a grey ground plane. There are
no sidewalks or kerbs, no crosswalks, no sky, no environment lighting, no tone mapping, mobile
has no shadows of any kind, the HUD and menus are plain system-font text, and the area outside
the perimeter is an empty plane (very visible in the orbiting menu shot).

**After:** the same game, with identical simulation and hitboxes, now looks like the
"impressively modelled detailed city" the epic promises:

- Detailed buildings fitted exactly to their footprints: shopfronts with awnings and signs at
  street level, storeys of windows, cornices, and rich rooftops (the camera mostly sees roofs).
- A real street surface: asphalt, raised sidewalks with kerbs, lane and parking markings,
  zebra crossings, paved plaza with planters, trees, flowers and a fountain.
- Modelled street furniture: street lamps, traffic-light poles whose heads show
  red / amber / green, planters.
- Modelled taxi, civilian cars (several body types), police cars with flashing light bars,
  parked cars; wheels spin and steer, brake / reverse lights react.
- Animated low-poly passengers (waiting & waving, walking to the door, stepping out),
  a stylised pick-up zone and a destination beacon visible over roofs.
- Sky, sun, environment light, tone mapping, shadows on desktop and blob shadows on mobile,
  a backdrop skyline outside the perimeter, punchier hit sparks.
- A styled HUD, compass, pause button, start / pause / game-over screens and rotate overlay.

This is the hand-off the F1 seam was built for: the developer should be able to diff F2 and
see no change under `src/sim/`.

---

## 2. Acceptance Criteria

**Seam & invariants**

- [x] **AC-1** (F2.1): Gameplay untouched.
  → No file under `src/sim/`, `src/input/`, `src/storage/` changes. In `src/level/cityLevel.ts`
  the only change is `export` on existing layout constants (no value changes). In
  `src/config/gameConfig.ts` only the `render` tier block grows and a new `visuals` section is
  added; every existing key keeps its value. `LevelDefinition` and all hitbox dimensions are
  unchanged.
  → Evidence: `git diff --stat HEAD -- src/sim src/input src/storage` → empty; `src/level/cityLevel.ts` diff is `export` keywords only (diffed with them stripped); `src/config/gameConfig.ts:21` / `:220` only add tier fields and the `visuals` section, existing values unchanged.
- [x] **AC-2** (F2.2): Models fit their hitboxes.
  → Every vehicle, building and obstacle model uses the F1 pivot convention (origin on the
  ground, centred on the footprint, +z forward, metres, `rotation.y = heading`) and is built
  **at unit scale from the entity's dimensions** — never by non-uniformly scaling a model.
  Bodies fill the footprint (length / width within ±0.1 m; mirrors may overhang ≤ 0.15 m).
  Parts above the hitbox (roof sign, light bar, lamp arm, tree canopy, awnings) are allowed.
  With `?debug`, hitbox outlines coincide with model bodies.
  → Evidence: builders take the entity's dimensions at unit scale: `src/render/models/buildingModel.ts:79` (core box = footprint × height), `src/render/models/vehicleModels.ts:86` (body extruded at ±width/2 over ±length/2, wheels flush at +0.01 m, mirrors +0.08 m); `?debug` screenshot shows taxi / car hitbox outlines on the model bodies.
- [x] **AC-3** (F2.3): Render-binding seam stays the single swap point, generalised for models.
  → `src/render/visualFactory.ts` still owns every entity visual. `createVisual` returns
  typed visual handles instead of bare meshes: `VehicleVisual` (root, wheels, light
  materials, own flash materials), `BuildingVisual` (implements `FadeTarget.setOpacity`),
  `PassengerVisual`, `TrafficLightVisual` (`setState(color)`), `MarkerVisual`. No code outside
  `src/render/` reads `.material` or casts `as Mesh`; `sceneView.ts` / `buildingFade.ts` talk
  to handles only.
  → Evidence: typed handles `src/render/visualFactory.ts:36` (Vehicle/Building/Passenger/TrafficLight/Marker), consumed by `src/render/sceneView.ts` and `src/render/buildingFade.ts:55`; `grep -rn "as Mesh\|\.material" src | grep -v src/render/` → nothing.

**City & environment**

- [x] **AC-4** (F2.4): Detailed buildings.
  → `src/render/models/buildingModel.ts` generates each building procedurally from its
  `Building` def plus its decor entry (style, street-facing sides, storey height, seed):
  - street-facing sides: ground-floor shopfront (glass, door, awning, sign board with a label
    from a shared canvas atlas), upper storeys with window grid, sills, cornice;
  - sides facing alleys / outside the city: plain wall with sparse windows (cheaper);
  - roof: parapet plus props chosen by seed — AC units, vents, water tank, stair hut,
    antennas, solar panels, roof garden on some low buildings;
  - at least 5 visually distinct styles (e.g. shop row, office tower, apartment block,
    brick corner building, hotel), assigned deterministically so the city is the same every
    load; 4 rotated diagonal corner fillers and split L-corner pairs read as one coherent
    corner.
  Geometry is merged into ≤ 2 meshes per building (opaque vertex-coloured body + glass).
  `detail: 'low'` tier swaps inset window geometry for flat window quads and halves rooftop
  props.
  → Evidence: `src/render/models/buildingModel.ts:79` (styles `:31`, shopfront / awning / sign `:176`, roof + props `:232`); street sides `src/level/cityDecor.ts:223`; L-corner pairs share style/seed `src/level/cityDecor.ts:253`. 5 styles in use (24 shopRow, 16 brickCorner, 14 apartment, 12 hotel, 10 office); deterministic seeds.
- [x] **AC-5** (F2.5): Building fade still works on models.
  → `buildingFade.ts` keeps its slab test on level data and drives `BuildingVisual.setOpacity`.
  Buildings share one opaque material set; a building that starts fading switches to its own
  lazily created transparent material clones, and switches back once fully opaque. Transparent
  variants are pre-compiled at startup so the first fade never hitches.
  → Evidence: `src/render/buildingFade.ts:55` → `BuildingVisual.setOpacity` `src/render/visualFactory.ts:149` (shared opaque materials, per-building transparent clones); pre-warm `src/render/sceneView.ts:98` + `src/game/game.ts:78`.
- [x] **AC-6** (F2.6): Street surface.
  → `src/render/models/groundModel.ts` replaces the F1 flat layers: asphalt roads (straights +
  ring arcs), sidewalks as slabs 0.06 m high with a bevelled kerb edge (taxi stays at y = 0 —
  sidewalks remain drivable as in F1), lane centre dashes, lane edge lines, parking-bay ticks
  in parking strips, zebra crossings on all approaches of the 4 signalled crossings, plaza
  paving pattern, ground beyond the perimeter. Merged into few meshes; no z-fighting at the
  chase camera or menu shot.
  → Evidence: `src/render/models/groundModel.ts:18` (asphalt, sidewalk slabs at `visuals.sidewalkHeight`, kerbs `:73`, paint `:52`); polygons / crosswalks / edge lines / parking ticks from `src/level/cityDecor.ts:329`. No z-fighting seen in chase or menu screenshots.
- [x] **AC-7** (F2.7): Street furniture.
  → `src/render/models/streetFurniture.ts`, all instanced with unit-scale parts (pole, arm,
  head…), placed at the existing obstacle positions:
  - street lamp: pole + arm over the road + lamp head;
  - traffic light: pole + head facing the traffic it controls (facing derived in
    `cityDecor.ts` from `axis` and pole position); head shows separate red / amber / green
    lenses — the active lens is emissive, the others dark;
  - plaza planters: stone planter box with, by deterministic pattern, a tree, shrubs or
    flower bed; the centre planter is a fountain. Everything decorative stands inside the
    solid 4 × 4 m footprint (canopies may overhang, max radius 3 m).
  → Evidence: `src/render/models/streetFurniture.ts:29` (lamps with arms, poles + mast arms, signal heads `:62` with switchable lit lenses, planters `:90`: 12 trees, 20 shrubs, 16 flower beds, central fountain); head facing / arm `src/level/cityDecor.ts:288`. Merged instead of instanced — see §9.
- [x] **AC-8** (F2.8): Backdrop.
  → `src/render/models/backdrop.ts` fills the ground outside the perimeter ring (out of reach
  of the taxi) with low-poly building silhouettes so the menu orbit and the edges of the chase
  view never show an empty plane. One or two merged meshes, no shadows.
  → Evidence: `src/render/models/backdrop.ts:13`; menu screenshot shows the skyline ring instead of an empty plane.
- [x] **AC-9** (F2.9): Lighting, sky and shadows.
  → `src/render/renderer.ts` + new `src/render/sky.ts`: sRGB output, ACES filmic tone mapping
  with `visuals.exposure`; environment map from `PMREMGenerator` + `RoomEnvironment` generated
  once at startup (`visuals.envIntensity`); gradient sky dome (cheap shader) with fog colour
  matched to the horizon; warm directional sun + hemisphere fill. Desktop keeps the moving
  shadow map (`setShadowFocus`). Mobile (`blobShadows: true`) draws soft blob shadows under
  every vehicle and passenger via one `InstancedMesh` (`src/render/blobShadows.ts`) and gets
  darker building bases baked into vertex colours.
  → Evidence: `src/render/renderer.ts:40` (sRGB, ACES, exposure), PMREM `RoomEnvironment` `:53`, gradient sky `src/render/sky.ts:9` with matching fog, blob shadows `src/render/blobShadows.ts:31`, base darkening `src/render/models/buildingModel.ts:123`.

**Vehicles**

- [x] **AC-10** (F2.10): Vehicle models.
  → `src/render/models/vehicleModels.ts`:
  - taxi: yellow sedan, checker stripe, lit `TAXI` roof sign;
  - civilian: ≥ 3 body types (sedan, hatchback, small SUV / van) sharing the 4.4 × 1.8 ×
    1.5 m footprint, body colour from level data (`AiCarPlacement.color`), type chosen
    deterministically per car id;
  - police: distinct livery (white / dark blue), light bar on the roof;
  - parked: the same civilian body types, colour from `ParkedCar.color`, rendered as
    instanced parts (body takes `instanceColor`, details / wheels / glass do not).
  Each model = body (vertex colours) + glass + 4 separate wheels + light lenses
  (headlights, tail / brake lights).
  → Evidence: `src/render/models/vehicleModels.ts:86` (taxi stripe + lit TAXI sign, police livery + POLICE roof label + bar, sedan / hatch / SUV profiles `:44`); parked cars baked into the static batch `src/render/visualFactory.ts:76`.
- [x] **AC-11** (F2.11): Vehicle animation (render-side only).
  → `src/render/vehicleAnimator.ts` reads `Vehicle` state only: wheels spin by
  `speed · dt / visuals.wheelRadius`; taxi front wheels follow `taxi.steerAngle`; AI front
  wheels follow yaw rate derived from `heading − prevHeading`; brake lights glow when the
  render-tracked speed drops faster than `visuals.brakeLightDecel`, or the AI is
  `stoppedAtRed`; reverse lights glow when `speed < 0`; police light bars alternate red / blue
  at `visuals.policeLightHz`.
  → Evidence: `src/render/vehicleAnimator.ts:36` (spin), `:61` (AI steer from yaw rate; taxi uses `taxi.steerAngle`), `:52` (brake / reverse), `:56` (police bar).
- [x] **AC-12** (F2.12): Taxi cooldown flash works on the model.
  → Same behaviour as F1 (`feedback.flashHz`, whole cooldown) on the taxi's own cloned
  materials, collected once at creation (no per-frame traversal); no other car flashes.
  → Evidence: `src/render/visualFactory.ts:198` (taxi owns cloned materials) + `:243` (`setFlash` on the pre-collected list); driven from `src/render/sceneView.ts:128`.

**Characters & markers**

- [x] **AC-13** (F2.13): Passenger character.
  → `src/render/models/passengerModel.ts`: low-poly person (head, hair, torso, arms, legs as
  separate parts, no skinning) fitting the 0.5 × 0.5 × 1.8 m box, with appearance (skin,
  hair, shirt, trousers, optional bag) varied per ride by a seed. `src/render/passengerView.ts`
  poses it from the sim's `Passenger` state:
  `waiting` = faces the street, idle sway + waving arm; `boarding` = walk cycle toward the
  taxi door, scales / fades into the door at the end; `inTaxi` = hidden;
  `alighting` = appears at the door, walk cycle toward the kerb, fades at the end;
  `gone` = removed. Facing derived from movement / spot heading.
  → Evidence: `src/render/models/passengerModel.ts:29` (seeded look, limb pivots), poses `src/render/passengerView.ts:50` (wave, walk cycle, step / fade into the door, step out + fade); seen in close-up screenshot.
- [x] **AC-14** (F2.14): Pick-up and destination markers.
  → `src/render/models/markerModels.ts`: pick-up zone = glowing ring on the ground with a
  slow pulse (`visuals.markerPulseHz`), radius = `rides.triggerRadius`; destination = ground
  ring with rotating chevrons plus a tall soft-edged beacon column (additive, height
  `visuals.beaconHeight`) visible over roofs from the chase camera. Green / orange colour
  coding matches the compass.
  → Evidence: `src/render/models/markerModels.ts:51` (pulsing ring), `:70` (ring + rotating chevrons + additive beacon `visuals.beaconHeight`).

**Effects & UI**

- [x] **AC-15** (F2.15): Styled hit sparks.
  → `src/render/effects.ts`: sparks are pooled (no geometry / material allocation per hit),
  drawn as velocity-stretched streaks plus a short bright flash glow at the contact point and
  a small grey smoke puff on big impacts. All F1 rules kept: on top of models
  (`depthTest: false`), screen-size readable, police variant bigger with red / blue.
  → Evidence: `src/render/effects.ts:46` (pooled heads + streaks), `:178` (glow, smoke on big impacts, police variant); screenshot shows the bursts drawn over the taxi.
- [x] **AC-16** (F2.16): Styled HUD and screens.
  → `index.html` + `src/style.css` (+ small changes in `src/ui/*.ts`): one self-hosted display
  font (Q5); `Time` / `Score` in a rounded dark panel with tabular digits; passenger-on-board
  badge with a person icon (inline SVG); compass as a dial with ring, tick and arrow, green /
  orange kept; pause button with an SVG pause icon; start screen with a TaxiTaxi logo
  (checker band, CSS only) and styled Start button; pause and game-over panels styled to
  match; rotate overlay styled. Everything readable at 844 × 390, safe-area insets kept, no
  layout change that covers the taxi. Element ids stay the same.
  → Evidence: `src/style.css:1` (`@font-face` Fredoka), HUD panel `index.html:20`, compass dial `src/style.css:159`, SVG pause / passenger icons, logo, styled pause / game-over / rotate screens; checked at 844 × 390.

**Performance & tooling**

- [x] **AC-17** (F2.17): Quality tiers extended.
  → `GameConfig.render.<tier>` gains `detail: 'high' | 'low'`, `shadowMapSize`,
  `blobShadows`. Desktop: high / 2048 / false. Mobile: low / 0 / true. All model builders
  take the tier.
  → Evidence: `src/config/gameConfig.ts:21` (`detail`, `shadowMapSize`, `blobShadows`); debug panel shows `desktop (high detail)` / `mobile (low detail)`.
- [ ] **AC-18** (F2.18): Startup.
  → `index.html` shows a `#loading` screen ("Loading city…") until the scene is built;
  `src/main.ts` defers `Game` construction one frame so the screen paints, `game.ts` hides it
  after `renderer.compile(scene, camera)` has pre-warmed all programs (incl. transparent
  building and effect materials). Startup on a mid-range phone ≤ 3 s.
  → Evidence: `index.html:69` `#loading`, `src/main.ts:5` (two frames before build), compile + hide `src/game/game.ts:78`/`:81`. Headless startup 0.8–1.0 s on the dev machine; **mid-range phone not measured**.
- [x] **AC-19** (F2.19): Render stats in the debug panel.
  → `src/ui/debugPanel.ts` additionally shows `renderer.info` draw calls and triangles per
  frame.
  → Evidence: `src/game/game.ts:223` (`draws` / `tris` from `renderer.webgl.info`).
- [ ] **AC-20** (F2.20): Mobile performance budget held.
  → Chase view: ≥ 45 fps sustained on a mid-range phone in landscape over a 3-minute session
  with dense traffic; desktop 60 fps. Guide targets (debug panel): chase view ≤ 150 draw
  calls / ≤ 300 k triangles on the mobile tier; menu orbit (whole city) see Q7. If detail and
  frame rate conflict, frame rate wins (epic §6): reduce the mobile tier first.
  → Evidence: Headless (SwiftShader) only: mobile tier chase 41 draw calls / 39k triangles, menu 236 / 66k (both incl. debug overlay); desktop chase 151 / 148k. **FPS on a real desktop GPU and a mid-range phone not measured.**
- [x] **AC-21** (F2.21): Credits.
  → `CREDITS.md` at repo root lists every third-party asset with source and licence (with the
  proposed defaults: the display font only, OFL) and states that all models are procedurally
  generated in `src/render/models/`.
  → Evidence: `CREDITS.md` (Fredoka, OFL 1.1; all models procedural).

---

## 3. Out of Scope (Postponed)

- Reworking models that look wrong after playtest, tuning visuals and driving / timing
  numbers, readability polish → **F3**.
- Sound (engine, crash, pick-up, drop-off, music) → **F3**.
- New gameplay-visible feedback not in F1: low-time warning, `+16.0` bonus popup, "New best!"
  label, distance readout → **F3** candidates.
- Ambient pedestrians, extra moving traffic, day / night cycle, weather → not in the epic;
  **F3** candidates if playtest asks.
- New solid obstacles (street trees, benches, bins, signs on drivable ground) — would change
  gameplay; not in F2 (Q3). **F3** may add them as level data if wanted.
- Any change to the level layout, hitbox sizes, spot list or routes → frozen since F1.
- GLB loading / compression pipeline (meshopt, Draco, KTX2) → not needed with procedural
  models (Q1); added only if Q1 picks third-party GLBs.
- Vercel deployment, README play / deploy section → **F4**.
- Automated tests of any kind (project directive) → not planned in any step.

---

## 4. Technical Decisions

Adopted from epic §3 without restating: simulation separate from presentation, data-driven
level, single tuning config, fixed-timestep + interpolation, input abstraction, debug
overlay, performance budget, licensed assets recorded in `CREDITS.md`, English, metres and
seconds. F1 decisions kept: pivot / heading convention, `World.step()` events, plain DOM UI.

| Component | Choice / Implementation |
|---|---|
| Asset source | **Procedural models built in TypeScript** at startup (`src/render/models/`), low-poly stylised, vertex-coloured (proposal, Q1). Exact fit to every footprint, per-part control (wheels, lenses, fade), zero licence risk, no binary assets, small bundle. Blender (installed) not needed. |
| Geometry building | `src/render/models/geometryKit.ts`: helpers producing `BufferGeometry` parts (box, bevelled box, cylinder, prism, quad) with baked vertex colours, transformed and merged via `three/examples/jsm/utils/BufferGeometryUtils.mergeGeometries`. Built once per unique shape and shared. |
| Materials | Small fixed set in `src/render/models/materials.ts`: `body` (MeshStandard, `vertexColors`, `flatShading`), `glass` (low roughness, env-reflective), `emissiveLens` per light colour, `foliage`, `water`, `ground`. Clones only where per-entity state is needed: taxi flash, fading building, passenger opacity, traffic-light lenses (per light × axis). |
| Static batching | Repeated objects (lamps, traffic-light poles, planters, trees, parked cars) are `InstancedMesh` per part with **position + heading only** (no hitbox scale baked in). Buildings are individual meshes (≤ 2 each) because they fade individually. Ground, markings and backdrop are merged. |
| Determinism | All variation (building style, roof props, car body type, planter content) from a seeded PRNG (`visuals.seed`) keyed by entity id → same city every load. Passenger look seeded by ride number (render-side). |
| Decor data | New three-free module `src/level/cityDecor.ts` derives render-only layout data from `cityLevel` + its exported layout constants: sidewalk / kerb polygons, crosswalks, parking-bay ticks, building street-facing sides + style + storey height, traffic-head facing, planter contents. Not read by the sim. |
| Sign labels | One shared `CanvasTexture` atlas of generic English shop labels (`CAFE`, `PIZZA`, `BAKERY`, `HOTEL`, `BOOKS`, `FLOWERS`, `BANK`, `BAR`, …), no real brands (Q8). |
| Lighting | ACES filmic tone mapping, sRGB output, PMREM `RoomEnvironment` env map, hemisphere + warm directional sun, gradient sky dome + matching fog. |
| Shadows | Desktop: existing moving `PCFShadowMap` (size from tier). Mobile: instanced blob shadows + vertex-colour ambient darkening at building bases. |
| Fade strategy | Opaque shared materials by default; per-building transparent clones created on first fade and pre-compiled at startup. |
| Animation | Plain transform animation in the render layer (no skinning, no `AnimationMixer`); state read from `Vehicle`, `Passenger`, `world.lights`, `world.ride`. |
| Effects | Pooled spark streaks (single `Points`/`InstancedMesh` buffer reused), additive glow sprite, smoke puff; `depthTest: false`, `renderOrder 999` kept. |
| Font | One OFL display font self-hosted as `src/assets/fonts/*.woff2`, imported via CSS `@font-face` (Vite bundles it); system-ui fallback (Q5). |

**Conventions & Notes:**
*   Nothing under `src/sim/`, `src/input/`, `src/storage/` is edited; render code may read but
    never mutate sim state.
*   Every render-only tuning number (exposure, sun, sky, wheel radius, light Hz, marker pulse,
    beacon height, seed, prop density) lives in `gameConfig.visuals`; colours live in
    `src/render/models/palette.ts`.
*   Models are built at unit scale from entity dimensions; never scale a model
    non-uniformly to fit a hitbox.
*   Only `src/render/` touches three.js materials; handles expose intent methods
    (`setOpacity`, `setFlash`, `setState`, `pose`).
*   All geometry and materials are created once and shared; per-frame code allocates nothing.
*   Watch z-fighting: ground layers spaced ≥ 0.01 m, markings drawn with `polygonOffset`.
*   **Notes for the epic:** (1) F2 picks procedural models as the asset source (epic §3 lists it
    as allowed); GLB tooling stays unused unless F3 needs a third-party model. (2) Render-only
    decor data lives in `src/level/cityDecor.ts`, separate from `LevelDefinition`.
    (3) `RenderBinding` grows into typed visual handles. (4) The F1 epic notes (remove the
    Vitest line, `Paused` phase, extended hit feedback, menu showcase shot) are still not
    applied to the epic document.

---

## 5. Data Model (Additions/Modifications)

No simulation or level-definition changes. Additions are render-only.

```text
[Existing - Modifying] GameConfig                 src/config/gameConfig.ts
  ...(all existing sections and values unchanged)...
  render.desktop  { dprMax 2, antialias true, shadows true,
                    + detail 'high', shadowMapSize 2048, blobShadows false }
  render.mobile   { dprMax 1.5, antialias false, shadows false,
                    + detail 'low', shadowMapSize 0, blobShadows true }
  + visuals       { seed 7, exposure 1.0, envIntensity 0.6,
                    sunIntensity 2.4, hemiIntensity 1.0,
                    fogNear 180, fogFar 420,
                    wheelRadius 0.33, brakeLightDecel 3, policeLightHz 3,
                    passengerWaveHz 2, passengerWalkHz 3,
                    markerPulseHz 1.2, beaconHeight 30,
                    storeyHeight 3.2, roofPropDensity 1.0 }
  (starting values; tuned in F3)

[Existing - Modifying] QualityTier                src/config/gameConfig.ts
  + detail        'high' | 'low'
  + shadowMapSize number
  + blobShadows   boolean

[Existing - Modifying] cityLevel layout constants src/level/cityLevel.ts
  existing private consts (GRID, road / parking / lane / sidewalk widths, lamp and
  signal-pole offsets) become `export` — values unchanged

[New] CityDecor (render-only, three-free)         src/level/types.ts, data in src/level/cityDecor.ts
  sidewalks      Polygon2[]        sidewalk slabs derived from roads + 3 m width
  kerbs          Polyline2[]       kerb edges
  crosswalks     { x, z, heading, width, length }[]
  parkingTicks   { x, z, heading }[]
  buildings      Map<buildingId, BuildingDecor>
  trafficHeads   { lightId, axis, x, z, facing }[]
  planters       Map<obstacleId, 'tree' | 'shrubs' | 'flowers' | 'fountain'>

[New] BuildingDecor
  style          'shopRow' | 'office' | 'apartment' | 'brickCorner' | 'hotel'
  streetSides    ('front' | 'back' | 'left' | 'right')[]   sides facing a road
  storeys        number
  seed           number

[New] Visual handles (render layer)               src/render/visualFactory.ts
  FadeTarget         { setOpacity(o: number) }
  BuildingVisual     { root: Object3D } & FadeTarget
  VehicleVisual      { root, wheels[4], frontWheels[2], setFlash(on), setLights(brake, reverse),
                       setPoliceBar(phase) }
  PassengerVisual    { root, pose(state, stateTime, facing, opacity) }
  TrafficLightVisual { root, setState(color) }
  MarkerVisual       { root, update(time) }
```

---

## 6. File Plan (Concrete Changes)

Closest analogue: F1's `src/render/visualFactory.ts` (one builder per kind) and
`src/render/sceneView.ts` (`FlatBuilder` merged layers, instanced obstacles). Mirror their
structure; move the box builders out and replace them with model builders.

| Action | Path | Change / Note |
|--------|------|---------------|
| **Config & level (data only)** | | |
| Modify | `src/config/gameConfig.ts` | extend `QualityTier` + `render` tiers; add `visuals` section (§5); no existing value changes |
| Modify | `src/level/cityLevel.ts` | `export` existing layout constants only |
| Modify | `src/level/types.ts` | add `CityDecor`, `BuildingDecor`, `Polygon2`, `Polyline2` types |
| New | `src/level/cityDecor.ts` | derives `CityDecor` from `cityLevel` (sidewalks, kerbs, crosswalks, parking ticks, building styles / street sides / storeys, traffic-head facing, planter contents); seeded, three-free |
| **Model builders** | | |
| New | `src/render/models/palette.ts` | colour palette (building facades, roofs, cars, skin / clothes, foliage, signs) |
| New | `src/render/models/materials.ts` | shared material set + clone helpers for taxi flash, building fade, lenses, passenger |
| New | `src/render/models/geometryKit.ts` | vertex-coloured primitive parts, transform + merge helpers, seeded PRNG |
| New | `src/render/models/signAtlas.ts` | canvas texture atlas of shop labels + UV lookup |
| New | `src/render/models/buildingModel.ts` | procedural building (styles, shopfront, awning, sign, windows, cornice, roof props, roof garden), detail tiers, ≤ 2 meshes |
| New | `src/render/models/groundModel.ts` | asphalt, sidewalks + kerbs, markings, crosswalks, parking ticks, plaza paving, outer ground (replaces `FlatBuilder` use in sceneView) |
| New | `src/render/models/streetFurniture.ts` | lamp, traffic-light pole + head with 3 lenses, planter variants (tree / shrubs / flowers / fountain); instanced part sets |
| New | `src/render/models/vehicleModels.ts` | taxi, 3 civilian body types, police; part geometries shared; instanced parked-car part sets |
| New | `src/render/models/passengerModel.ts` | low-poly person parts + appearance variants |
| New | `src/render/models/markerModels.ts` | pick-up pulse ring, destination ring + chevrons + beacon column |
| New | `src/render/models/backdrop.ts` | merged skyline silhouettes outside the perimeter |
| **Render layer** | | |
| Modify | `src/render/visualFactory.ts` | replace box builders with model builders; return typed handles (§5); rewrite `setFlash` on pre-collected taxi materials; `createInstancedVisual` → instanced part sets without hitbox scaling |
| Modify | `src/render/sceneView.ts` | build static scene from model builders + `cityDecor`; use handles for buildings, lights, passengers, markers; drop `as Mesh` casts and direct `.material` access; call animators |
| New | `src/render/vehicleAnimator.ts` | wheel spin / steer, brake & reverse lights (render-side speed history), police bar phase |
| New | `src/render/passengerView.ts` | passenger lifecycle (create / pose / remove) moved out of sceneView; idle, wave, walk poses |
| Modify | `src/render/buildingFade.ts` | operate on `FadeTarget` handles; slab test unchanged |
| Modify | `src/render/renderer.ts` | tone mapping, output colour space, PMREM env map, sun / hemisphere from `visuals`, shadow map size from tier, `compile` helper |
| New | `src/render/sky.ts` | gradient sky dome + fog colour |
| New | `src/render/blobShadows.ts` | instanced blob shadows for vehicles and passenger (mobile tier) |
| Modify | `src/render/effects.ts` | pooled streak sparks, glow flash, smoke puff; police variant |
| **UI & glue** | | |
| Modify | `index.html` | `#loading` screen, inline SVG icons (pause, passenger), logo markup, font preload |
| Modify | `src/style.css` | full styling pass (§2 AC-16), `@font-face` |
| New | `src/assets/fonts/` (one `.woff2` file, Q5) | self-hosted display font |
| Modify | `src/ui/hud.ts` | badge / panel markup hooks (text updates unchanged) |
| Modify | `src/ui/compass.ts` | dial structure (rotation + colour logic unchanged) |
| Modify | `src/ui/menus.ts` | hide `#loading`; new markup hooks for styled panels |
| Modify | `src/ui/debugPanel.ts` | draw calls + triangles from `renderer.info` |
| Modify | `src/main.ts` | paint loading screen, then construct `Game` on the next frame |
| Modify | `src/game/game.ts` | pass tier / decor to `SceneView`; pre-compile; hide loading; feed `renderer.info` to debug panel |
| **Docs** | | |
| New | `CREDITS.md` | third-party asset list (font) + note that all models are procedural |

---

## 7. Manual Verification (No Tests)

Desktop: `npm run dev`. Phone: `npm run dev:host`, open the LAN URL in landscape. Use `?debug`
where noted. `npm run build` must pass (strict `tsc` + `vite build`) before each check round.

- [ ] **Verify AC-1:** `git diff --stat a4d88d5 -- src/sim src/input src/storage` → empty;
  `git diff a4d88d5 -- src/level/cityLevel.ts` → only `export` keywords;
  `git diff a4d88d5 -- src/config/gameConfig.ts` → only additions in `render` tiers / `visuals`.
  Play a full session: rides, bonus, penalties, cooldown, game over behave exactly as in F1.
- [ ] **Verify AC-2:** `?debug` → for taxi, each civilian body type, police, parked cars,
  buildings, lamps, poles, planters the hitbox outline matches the model body; nothing
  stretched or squashed.
- [ ] **Verify AC-3:** `grep -rn "as Mesh\|\.material" src --include=*.ts | grep -v src/render/`
  → no matches.
- [ ] **Verify AC-4:** drive every street: shopfronts, awnings, signs face the road, alley /
  outer sides are plain, rooftops are varied, ≥ 5 styles visible, corner L-pairs and diagonal
  fillers look like one building; reload → identical city.
- [ ] **Verify AC-5:** drive behind tall buildings → whole building (incl. roof props, glass)
  fades and returns; no hitch on the first fade; neighbouring buildings stay opaque.
- [ ] **Verify AC-6:** sidewalks with kerbs, lane / edge / parking markings, zebra crossings at
  the 4 signalled crossings, paved plaza; no flicker at chase camera or menu orbit; driving
  onto sidewalks still works with no penalty.
- [ ] **Verify AC-7:** lamps with arms over the road; at each crossing, heads face their
  traffic and only the correct lens lights, in sync with AI stopping (`?debug` light state);
  plaza shows trees / shrubs / flowers and a central fountain; hitting a planter behaves as in
  F1.
- [ ] **Verify AC-8:** menu orbit → skyline around the city, no empty plane at the horizon.
- [ ] **Verify AC-9:** sunny sky gradient, fog blends into horizon, glass reflects; desktop
  shows sun shadows under cars and buildings; phone shows blob shadows under vehicles and the
  passenger.
- [ ] **Verify AC-10/11:** taxi with stripe and lit roof sign; ≥ 3 civilian body types in
  level colours; police livery; parked cars in their colours. Wheels turn with speed, taxi
  front wheels steer with input, brake lights on when braking / stopped at red, reverse
  lights when reversing, police bars flash red / blue.
- [ ] **Verify AC-12:** hit a civilian car → taxi flashes for the whole 10 s cooldown; no other
  car flashes.
- [ ] **Verify AC-13:** passenger waves at the kerb facing the street; on pick-up walks to the
  door and disappears; on drop-off steps out, walks to the kerb, fades; next ride's passenger
  looks different.
- [ ] **Verify AC-14:** pick-up ring pulses green around the passenger spot; after pick-up the
  orange destination ring + beacon appears and the beacon is visible over roofs from a few
  blocks away.
- [ ] **Verify AC-15:** hit a car → streak sparks + glow on top of the models, `−5`; hard wall
  hit → sparks + smoke puff + shake; police hit → bigger red / blue burst. Spam hits for a
  minute → no frame drop or memory growth (DevTools memory).
- [ ] **Verify AC-16:** phone 844 × 390 and desktop: HUD panel, badge, compass dial, pause
  icon, start logo, pause and game-over panels, rotate overlay all styled, readable, nothing
  covers the taxi; font loads (and falls back with the network blocked after first load).
- [ ] **Verify AC-17:** `?debug` panel shows tier `mobile` on the phone with low detail (flat
  windows) and `desktop` with high detail.
- [ ] **Verify AC-18:** reload on phone → "Loading city…" appears immediately, game menu within
  3 s; no hitch on first hit / first fade.
- [ ] **Verify AC-19/20:** `?debug` on a mid-range phone, landscape, 3-minute session in dense
  traffic → FPS ≥ 45 sustained, draw calls / triangles within targets; desktop 60 fps; menu
  orbit per Q7.
- [ ] **Verify AC-21:** `CREDITS.md` lists the font with source URL and licence; no other
  third-party files in the repo (`git ls-files | grep -iE "\.(glb|gltf|png|jpg|woff2)$"` → only
  the font).

---

## 8. Open Questions

All resolved by the developer on 2026-11-26 (every proposal accepted).

- [x] **Q1:** Asset source. **Resolved:** all models procedural in TypeScript (stylised
  low-poly, vertex-coloured, exact hitbox fit, no GLB pipeline).
- [x] **Q2:** F1 gate. **Resolved:** developer confirmed the F1 checks / playtest are all good;
  layout and hitboxes are frozen, F2 may start.
- [x] **Q3:** Decor on drivable ground. **Resolved:** no new solids; decor only inside existing
  solid footprints, flat on the ground, on roofs, or outside the perimeter.
- [x] **Q4:** Look. **Resolved:** bright sunny afternoon, stylised low-poly, saturated palette.
- [x] **Q5:** HUD font. **Resolved:** self-hosted OFL **Fredoka**, recorded in `CREDITS.md`,
  system-ui fallback.
- [x] **Q6:** Police light bars. **Resolved:** always flashing red / blue.
- [x] **Q7:** Menu orbit performance. **Resolved:** 30 fps floor on the phone for the menu shot;
  if missed, tighten `camera.menuShot` or reduce backdrop detail on mobile.
- [x] **Q8:** Shop signs. **Resolved:** generic English words only, no real brands.
- [x] **Q9:** Sidewalk height. **Resolved:** 0.06 m visual slab with bevelled kerb; taxi stays at
  y = 0.

---

## 9. Post-Implementation Notes

Implemented 2026-11-26 on `main`, as the developer chose.

**What was built:**
- Every box visual is now a procedural low-poly model built in TypeScript at startup:
  - `src/render/models/` holds the toolkit, palette, sign atlas, materials, and the building, ground, street-furniture, vehicle, passenger, marker and backdrop models.
  - Render-only decor data comes from the new `src/level/cityDecor.ts`.
- The render layer talks to typed handles from `src/render/visualFactory.ts`.
- New render modules:
  - `vehicleAnimator.ts`, `passengerView.ts`, `blobShadows.ts`, `sky.ts`;
  - pooled `effects.ts`;
  - tone-mapped, image-based-lit `renderer.ts`.
- The HUD and all screens are restyled with Fredoka.
- Nothing under `src/sim/`, `src/input/` or `src/storage/` changed.

**How it was verified:**
- `npm run build` is clean (strict `tsc` + `vite build`).
- Headless Chrome (Playwright from the npx cache, SwiftShader) was run against `vite preview`:
  - desktop and 844 × 390 mobile emulation: menu orbit, driving, pause, game over, portrait rotate overlay;
  - no console errors.
- A temporary close-up viewer page (served by the existing dev server, deleted afterwards) was used to inspect the vehicles, passengers, markers, signals and sparks.
- Small bundling scripts in the session scratchpad counted triangles (buildings: 108k desktop / 31k mobile) and checked the decor data.
- Nothing test-related was added to the repo.

**Deviations from the plan:**
- **Merged instead of instanced.** Street furniture and parked cars are merged into the static batch (one draw call per material) rather than instanced. Each lamp and signal needs its own arm direction, and merging is cheaper in draw calls. Parked-car paint is baked into vertex colours instead of using `instanceColor`.
- **Factory API.** `createVisual(kind, options)` is replaced by typed per-kind factories:
  - `createCityStatic`
  - `createBuildingVisual`
  - `createVehicleVisual`
  - `createPassengerVisual`
  - `createPickupMarker` / `createDestinationMarker`
- **Data-shape changes:**
  - `BuildingSide` uses `'+x' | '-x' | '+z' | '-z'` (local axes) instead of front/back/left/right.
  - `CityDecor` gained `lamps` (arm heading), `edgeLines` and the `FlatStrip` type.
  - Traffic heads carry `armHeading` / `armLength`.
  - `cityLevel.ts` also exports `streets` / `Street` and `PERIMETER_OUTER` (still `export` keywords only).
  - `visuals` gained `sidewalkHeight`, `groundFloorHeight` and `brakeLightHold`.
- **Corner L-pairs** (two touching boxes) share one style and seed so each corner reads as one building.
- **Font file.** It was obtained with `npm pack @fontsource-variable/fredoka` (no dependency added). There is no `<link rel="preload">`, because Vite hashes the file name; `font-display: swap` is used instead.
- **`src/ui/compass.ts` unchanged.** The dial is CSS-only.
- **Spark tails are thin.** Spark streak tails are 1 px lines (WebGL line width), so they are subtle. The large additive spark heads and the glow carry the effect.
- **Bug fixed during verification.** The spark pools first used `Float32BufferAttribute`, which copies its array, so sparks never moved. They now use `BufferAttribute`.

**Follow-ups for the developer:**
- **AC-18 / AC-20 need real devices.** Measure frame rate on a desktop GPU and on a mid-range phone with `npm run dev:host` + `?debug` (FPS, draws, tris), and phone startup time. If the phone is under budget, reduce the mobile tier first:
  - roof props (`roofPropDensity`);
  - window rows;
  - backdrop.
- **Plain perimeter corners.** 8 perimeter corner buildings face no road (their probe point lands on the curve's outer edge), so they get plain facades. Look at them in the menu orbit.
- **Bundle size.** The bundle is 666 kB (175 kB gzip), with Vite's chunk-size warning as before.
- **Epic doc.** The epic notes from F1 and F2 §4 are still to be applied to the epic document.

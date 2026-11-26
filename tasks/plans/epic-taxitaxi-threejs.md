# Epic: TaxiTaxi in three.js — rebuild the Unity taxi game for web & mobile (4 steps)

**Slug:** taxitaxi-threejs
**Features:** F1–F4 (4 steps)
**Author:** Claude (Opus)
**Date:** 2026-11-26
**Status:** Approved

---

## 1. Why this epic exists (Vision & Context)

**Context / assignment.** TaxiTaxi exists today as a Unity 6.3 prototype (reference recording:
`plans/taxitaxi - MainScene - … 2026-03-22 09-06-49.mp4`). It is a short, time-attack arcade game:
a yellow taxi drives around a small low-poly city, collects checkpoints to extend a countdown
timer and loses time when it crashes into traffic. This epic **rebuilds the game from scratch in
three.js** so it runs in a browser on desktop and on phones, with a much richer, detailed city.
Nothing from the Unity project is ported as code; the video plus the rules agreed in this
session are the specification.

What the Unity prototype does (observed in the video) and the rebuild keeps:
- Start screen (title + Start), in-game HUD (`Time` with one decimal, `Score`), game-over screen
  (score, best score, Restart). The "GAME OWER" typo is fixed to "GAME OVER".
- Chase camera above and behind the taxi at a steep angle, rotating with the taxi.
- AI traffic (civilian cars in several colours + police cars) driving the streets, working
  traffic lights, a direction indicator pointing to the current objective.
- One active objective at a time; spark effect on collisions.

What the rebuild changes / adds (agreed in this session):
- **Real taxi fantasy:** every ride has a visible passenger pick-up *and* a drop-off destination,
  so it reads clearly as "do as many taxi rides as possible".
- New timing rules (bonus decay, hit cooldown, distinct police penalty — see §3 Game rules).
- **Compass** that always points to the next destination (pick-up or drop-off).
- Buildings fade when they hide the taxi.
- Mobile landscape touch controls; must run smoothly on a mid-range phone.
- A detailed, impressive city instead of the prototype's simple blocks.

**User outcome.** A player opens a URL on desktop or phone, taps Start, and plays short
time-attack sessions: pick up passengers, deliver them, avoid traffic, chase a better score
than their saved best.

**Delivery strategy.** Four sequential steps, each leaving a playable build:
1. A **blockout demo** where every rule and system works but everything is primitive boxes —
   used by the developer to test whether the game is fun and usable *before* any art.
2. **Detailing**: replace the boxes with a detailed city, vehicles and people, without changing
   gameplay.
3. **Iteration**: fix weak models, tune, and add whatever playtesting shows was forgotten.
4. **Deployment**: a simple, mostly manual publish to Vercel as a static page.

---

## 2. Steps in this Epic (Milestones)

| ID | Step / Feature | Title | Status | Summary |
|----|----------------|-------|--------|---------|
| F1 | Blockout demo | Full gameplay with hitbox-only graphics | open | Project scaffold, map layout (roads loop, blocks, intersections, plaza), taxi driving, AI traffic on looped routes with traffic lights, parked cars, police, curated pick-up/drop-off spots, passenger ride loop, timer/bonus/penalty/cooldown rules, compass, start/HUD/game-over screens, desktop + mobile landscape controls, building fade, debug overlay. Every object is a coloured box sized like its future model. Exit criterion: developer can play full sessions on desktop and phone and judge usability. |
| F2 | Detailing | Detailed city, vehicles & characters | open | Swap every box for a real model behind the same gameplay data: city buildings and street furniture (lights, poles, planters, trees, signs, road markings, kerbs), taxi, civilian cars, police cars, parked cars, passengers (waiting / boarding / leaving), destination marker, lighting/sky/shadows, hit sparks, HUD styling. Hitboxes stay unchanged. Must still hit the mobile performance budget. |
| F3 | Iteration | Fix models, tune, add forgotten pieces | open | Playtest-driven pass: replace or rework models that look wrong, tune driving feel and timing numbers, polish readability (passenger, compass, fade), fix bugs, add items found missing in F1/F2 playtests. Known scope item: **sound** (engine, crash, pick-up, drop-off, music). Scope is a living checklist agreed with the developer at the start of F3. |
| F4 | Deployment | Static build on Vercel | open | Production build, small manual Vercel publish (import repo or CLI), smoke test on desktop + real phone, short README section with play/deploy instructions. |

---

## 3. Cross-Cutting Decisions (Global Architecture)

### Tech stack
- **Language/build:** TypeScript + Vite. Static output only (`dist/`), no backend, no database.
- **Rendering:** three.js (WebGL2). No game engine on top.
- **Physics:** custom arcade physics written in the project (kinematic taxi with simple
  velocity/steering model, 2D collision on the ground plane using boxes/OBBs). No physics
  library unless F1 planning finds a concrete reason — that decision is made once in the F1 plan.
- **UI:** HTML/CSS overlay for HUD, menus and touch zones (not rendered in WebGL).
- **Tests:** Vitest for pure game-rule logic (timer, bonus decay, penalties, cooldown, ride
  state, spot selection). Visual/feel testing is manual playtesting.
- **Assets (F2+):** glTF/GLB. Source is the implementer's choice per asset — CC0 packs
  (e.g. Kenney, Quaternius), procedural geometry, or hand-built — as long as the licence allows
  public web use. Every third-party asset is recorded in a `CREDITS.md`.
- **Hosting:** Vercel, static site (F4).

### Architecture patterns
- **Simulation is separate from presentation.** Gameplay runs on plain data (positions,
  hitboxes, routes, spots, state). The render layer only reads that data and draws it. F1 draws
  boxes; F2 swaps in models **without touching gameplay code or hitbox sizes**. This is the
  decision that makes the F1 → F2 hand-off safe.
- **Data-driven level.** Road layout, building footprints, AI routes, traffic-light placement,
  parked cars, spawn point and pick-up/drop-off spots live in one level-definition module/file.
  Visual detail in F2 is placed against this same layout.
- **Single tuning config.** Every gameplay number (times, bonus, decay, penalties, cooldown,
  car speeds, steering, camera offsets, fade thresholds) lives in one config module so F3
  tuning never requires hunting through code.
- **Fixed-timestep simulation** with rendering interpolated, so gameplay is the same at 30, 60
  or 120 fps.
- **Input abstraction.** Keyboard and touch both map to the same actions
  (`steerLeft`, `steerRight`, `brake/reverse`); game code never reads raw devices.
- **Debug overlay** (toggle via key / URL flag): hitboxes, routes, spot list, current target,
  cooldown, FPS. Built in F1, kept (hidden) for F3 tuning.

### Game rules (locked; source of truth for every feature)
| Rule | Value |
|---|---|
| Starting time | 30.0 s |
| Time cap | 30.0 s — time can never exceed it |
| Timer display | counts down in real time, one decimal |
| Game over | timer reaches 0 (including instantly from a penalty) |
| Ride | pick up passenger at spot A → drive to drop-off spot B → delivered |
| Score | +1 **only on drop-off** |
| Time bonus | awarded at **both** pick-up and drop-off, then clamped to the 30 s cap |
| Bonus size | ride *n* gives `max(8, 16 × 0.9^(n−1))` s at pick-up **and** at drop-off (decay is per ride: 16, 14.4, 12.96, 11.66, 10.50, 9.45, 8.50, then 8 for every ride after) |
| Hit moving civilian car | −5 s |
| Hit parked car | −5 s |
| Hit police car | −10 s |
| Hit anything else (buildings, poles, lights, planters…) | no penalty (solid, physical only) |
| Hit cooldown | 10 s after a penalised hit, no further penalties of any kind (collisions still physical) |
| Hit feedback | spark effect, taxi flashes during cooldown, floating `−5` / `−10` |
| Spawn | single fixed spawn point; Restart always returns there |
| Restart | resets time, score, ride counter/bonus, cooldown, taxi position; traffic resets to start |
| Best score | saved in browser storage (`localStorage`) so it survives a page reload; no leaderboard, no account. Game must still work if storage is unavailable (private mode) |
| Spots | pick-up and drop-off chosen at random from a curated list of logical kerbside spots, with minimum spacing (from the taxi, and between pick-up and drop-off) so rides are never trivial |
| Compass | always points from the taxi to the current target (passenger while empty, destination while occupied) |
| AI traffic | civilian + police cars follow fixed looped routes, stop at red lights, do **not** react to the taxi; police do not chase |
| Traffic lights | functional for AI; the taxi is never penalised for running a red |
| Difficulty | no ramp other than the bonus decay |

### Controls
- **Mobile (landscape only):** taxi accelerates automatically; touch right half = steer right,
  left half = steer left, both = brake, and reverse once stopped. Portrait shows a "rotate your
  device" overlay. Page must not scroll, zoom or select text during play.
- **Desktop:** full WASD (arrow keys as alias), **no auto-accelerate**: W accelerate,
  S brake → reverse once stopped, A/D steer. Releasing W lets the taxi coast/slow down.

### Camera & visibility
- Steep top-down chase camera behind the taxi, rotating with it (as in the prototype).
- Any building between camera and taxi fades to semi-transparent and back.

### Performance budget (applies from F1, enforced in F2/F3)
- Smooth play (target 60 fps, never sustained below ~45) on a mid-range phone in landscape.
- Means available to every step: instancing / merged static geometry, few materials, texture
  atlases, compressed GLB (meshopt/Draco) and textures (KTX2), clamped device pixel ratio,
  limited real-time shadows, simple quality tiers (desktop vs mobile).

### Logging / auditing
- No analytics, no telemetry, no backend logging. Dev-only console output and the debug overlay.

### Conventions
- Code, file names and comments in English. All player-facing text in English.
- Units: metres and seconds in all config and level data.

---

## 4. Shared Data Model Evolution

There is no database; these are the core in-game data structures.

| Entity | Introduced In | Consumed By | Notes (Purpose) |
|--------|---------------|-------------|-----------------|
| `GameConfig` | F1 | F1–F3 | All tuning numbers (rules table above, driving, camera, fade, AI speeds). F3 tunes values only. |
| `LevelDefinition` | F1 | F1–F3 | Roads/lanes, building footprints, static obstacles, spawn point, references to routes, lights, parked cars, spots. F2 places detail against it. |
| `Spot` | F1 | F1–F3 | Curated kerbside location + facing; usable as pick-up and/or drop-off. |
| `Route` | F1 | F1–F3 | Closed loop of waypoints for one AI car or a group of cars. |
| `TrafficLight` | F1 | F1–F3 | Intersection signal with phase timing; AI cars stop on red. |
| `Vehicle` (kinds: `taxi`, `civilian`, `police`, `parked`) | F1 | F1–F3 | Transform, velocity, hitbox. Kind drives penalty size and visuals. |
| `Passenger` | F1 | F1–F3 | Waiting / on board / leaving; box in F1, animated character in F2. |
| `Ride` | F1 | F1–F3 | Pick-up spot, drop-off spot, ride number, bonus for this ride, state (§5). |
| `GameSession` | F1 | F1–F3 | Time left, score, ride count, cooldown remaining, game phase (§5). |
| `BestScore` (persisted) | F1 | F1–F3 | Single number in `localStorage`; read at load, written on game over when beaten. |
| `InputState` | F1 | F1–F3 | Abstract actions from keyboard or touch. |
| `RenderBinding` / asset manifest | F1 (box visuals) | F2, F3 | Maps each entity kind to its visual (box in F1, GLB model in F2); lets F2 swap visuals without touching simulation. |
| `CREDITS.md` asset list | F2 | F3, F4 | Licence/source of every third-party asset. |

---

## 5. State Changes / Workflows

* **Game phase:** `Menu → Playing → GameOver → Playing (Restart) …`
  (`Playing → GameOver` when time ≤ 0; Restart resets everything except session best score.)
* **Ride:** `WaitingForPickup → OnBoard → Delivered → (next Ride) WaitingForPickup`
  - `WaitingForPickup → OnBoard`: taxi reaches the passenger's spot → +bonus(ride n).
  - `OnBoard → Delivered`: taxi reaches the drop-off spot → +bonus(ride n), +1 score,
    ride counter n → n+1, new pick-up chosen from the spot list (spacing rules applied).
  - Game over at any state ends the ride; Restart starts ride 1 again.
* **Passenger (visual):** `Waiting (waving at kerb) → Boarding → InTaxi (HUD indicator) → Alighting → gone`
* **Taxi hit status:** `Normal → (penalised hit) → Cooldown (10 s, flashing) → Normal`
  (hits during `Cooldown` are physical only, no penalty.)
* **Taxi drive (input-level):**
  - Mobile: `Accelerating (default) ⇄ Braking (both sides held) → Reversing (only after stopped, while held) → Accelerating (released)`
  - Desktop: `Coasting (no key) ⇄ Accelerating (W) ⇄ Braking (S) → Reversing (S held after stopped)`
* **Traffic light:** `Green → Amber → Red → Green` (per intersection, cross-street phases opposed).
* **AI car:** `Driving route → StoppedAtRed → Driving route` (loops forever, ignores the taxi).
* **Building visibility:** `Opaque ⇄ Faded` (faded while it blocks the camera's view of the taxi).

---

## 6. Environment Specifics & Constraints

- **Platforms:** modern desktop browsers (Chrome, Firefox, Safari, Edge) and mobile browsers
  (Chrome Android, Safari iOS). Mobile is **landscape only**.
- **Performance is a hard requirement**, not polish: the detailed city of F2 must still run
  smoothly on a mid-range phone. If detail and frame rate conflict, frame rate wins, with a
  higher quality tier allowed on desktop.
- **Map:** small, roads join up in loops, no outer edge reachable (city closed by buildings).
  Layout inspired by the prototype: street grid with signalled intersections, a central plaza /
  planter park, curved corner roads, shopfronts with awnings.
- **Assets & licensing:** only assets licensed for public web distribution; recorded in
  `CREDITS.md`. Unity prototype assets are used only if their licence permits web use.
- **Single-player, offline-capable static page;** no accounts, no multi-tenancy, no
  localisation (English only). The only persisted data is the best score in `localStorage`.
- **Accessibility:** readable HUD at phone size, compass and passenger state readable at a
  glance; no other formal accessibility requirement stated.

### Resolved decisions (2026-11-26)
- Desktop uses full WASD with W to accelerate; only mobile auto-accelerates.
- Confirmed defaults: working traffic lights; AI ignores the taxi; hit feedback = sparks +
  flash + popup; no difficulty ramp beyond bonus decay.
- Sound is out of scope for F1/F2; planned for F3.
- Best score persists across reloads via `localStorage`.

### Deferred items (decide during the named step)
1. **Traffic and spot counts (F1):** how many AI cars, parked cars and spots; tuned during F1
   playtesting.
2. **Vercel setup (F4):** GitHub import vs `vercel` CLI; no remote is configured yet. Decided
   when F4 is planned.

---

## 7. Implementation Order (Dependency Graph)

```text
F1 Blockout demo ──► (developer playtest gate: is it fun & usable?) ──► F2 Detailing ──► F3 Iteration ──► F4 Deployment
                                                                         │
                                                                         └─ F4 can be done early (deploy the F1 or F2 build)
                                                                            to playtest on real phones; final publish after F3.
```

- **F1 is strictly first** and contains all gameplay; it ends with a developer playtest on
  desktop and a real phone. Rule/feel changes found there are made in F1 before moving on.
- **F2 depends on F1** being accepted: it relies on the frozen level layout, hitbox sizes and
  render-binding seam. Inside F2, work can run in parallel: city/environment, vehicles,
  characters/markers, lighting/effects/HUD styling.
- **F3 depends on F2** (it iterates on the models F2 produced) and on playtest feedback.
- **F4 is technically independent** (static build + Vercel) and may be run early as a
  preview deploy for phone testing; the final production publish happens after F3.
